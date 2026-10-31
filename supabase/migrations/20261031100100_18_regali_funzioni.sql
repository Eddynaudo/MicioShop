-- MicioShop · 18 · Servizio REGALI: funzioni server (il server decide prezzi, date, capacità e permessi)
-- Nessuna AI: i suggerimenti usano regole deterministiche sul catalogo verificato.

-- ===================== configurazione e date =====================
create or replace function public._gzone(p_zone text) returns jsonb language sql stable security definer set search_path = public as $$
  select z from jsonb_array_elements(coalesce(public._rcfg()->'zone', '[]')) z where lower(z->>'comune') = lower(btrim(coalesce(p_zone, ''))) limit 1
$$;
create or replace function public._gband(p_band text) returns jsonb language sql stable security definer set search_path = public as $$
  select b from jsonb_array_elements(coalesce(public._rcfg()->'fasce', '[]')) b where b->>'id' = p_band limit 1
$$;
create or replace function public._rome_today() returns date language sql stable as $$ select (now() at time zone 'Europe/Rome')::date $$;
-- inizio della fascia come istante assoluto: gestisce da solo l'ora legale
create or replace function public._band_start(p_day date, p_band text) returns timestamptz language sql stable security definer set search_path = public as $$
  select ((p_day::timestamp + make_interval(hours => coalesce((public._gband(p_band)->>'inizio')::int, 9))) at time zone 'Europe/Rome')
$$;
-- il comune consegna quel giorno? (giorni del comune, chiusure generali, finestra prenotabile)
create or replace function public._gday_ok(p_zone text, p_day date) returns boolean language sql stable security definer set search_path = public as $$
  select p_day >= public._rome_today()
     and p_day <= public._rome_today() + coalesce((public._rcfg()->>'giorniPrenotabili')::int, 30)
     and extract(isodow from p_day)::int in (select (jsonb_array_elements_text(coalesce(public._gzone(p_zone)->'giorni', '[]')))::int)
     and not (coalesce(public._settings()->'chiusure', '[]') ? to_char(p_day, 'YYYY-MM-DD'))
$$;
create or replace function public._slot_used(p_zone text, p_day date, p_band text, p_except uuid default null) returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from public.slot_holds h
  where lower(h.zone) = lower(p_zone) and h.day = p_day and h.band = p_band and h.version_id is distinct from p_except
    and (h.status = 'confermata' or (h.status = 'attiva' and h.expires_at > now()))
$$;
create or replace function public._slot_left(p_zone text, p_day date, p_band text, p_except uuid default null) returns int language sql stable security definer set search_path = public as $$
  select greatest(0, coalesce((public._gband(p_band)->>'capacita')::int, 0) - public._slot_used(p_zone, p_day, p_band, p_except))
$$;
create or replace function public._offer_used(p_offer uuid, p_day date, p_except uuid default null) returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from public.slot_holds h
  where h.day = p_day and p_offer = any(h.offer_ids) and h.version_id is distinct from p_except
    and (h.status = 'confermata' or (h.status = 'attiva' and h.expires_at > now()))
$$;

-- stato pubblico di un'offerta: 'pronto' (acquistabile con prezzo finale), 'su_richiesta', oppure null (non proponibile)
create or replace function public._offer_state(o public.offers, p public.partners) returns text language sql stable security definer set search_path = public as $$
  select case
    when not o.published or o.availability in ('non_attiva','esaurita') then null
    when p.agreement_status <> 'attivo' or (p.agreement_valid_until is not null and p.agreement_valid_until < public._rome_today()) then null
    when o.valid_until is not null and o.valid_until < public._rome_today() then null
    when o.availability = 'confermata' and o.valid_until is not null and o.last_verified_at is not null
         and o.last_verified_at >= now() - make_interval(days => coalesce((public._rcfg()->>'verificaMaxGiorni')::int, 14)) then 'pronto'
    else 'su_richiesta' end
$$;
-- l'offerta si può consegnare in quel comune, giorno e fascia? restituisce null se sì, altrimenti il motivo
create or replace function public._offer_date_block(o public.offers, p public.partners, p_zone text, p_day date, p_band text, p_except uuid default null)
returns text language plpgsql stable security definer set search_path = public as $$
declare lead int := greatest(o.lead_time_hours, p.lead_time_hours, coalesce((public._rcfg()->>'preavvisoOre')::int, 24));
begin
  if cardinality(p.zones) > 0 and not exists (select 1 from unnest(p.zones) z where lower(z) = lower(p_zone)) then return 'zona'; end if;
  if public._band_start(p_day, p_band) < now() + make_interval(hours => lead) then return 'preavviso'; end if;
  if not (extract(isodow from p_day)::int = any(p.open_days)) or p_day = any(p.closures) then return 'partner_chiuso'; end if;
  if o.valid_until is not null and o.valid_until < p_day then return 'listino_scaduto'; end if;
  if o.daily_capacity is not null and public._offer_used(o.id, p_day, p_except) >= o.daily_capacity then return 'esaurito_giorno'; end if;
  if p.daily_capacity is not null and (select count(*) from public.slot_holds h where h.day = p_day and h.version_id is distinct from p_except
        and (h.status = 'confermata' or (h.status = 'attiva' and h.expires_at > now()))
        and h.offer_ids && array(select id from public.offers where partner_id = p.id)) >= p.daily_capacity then return 'esaurito_giorno'; end if;
  return null;
end $$;

create or replace function public._hit(p_key text, p_max int, p_window interval) returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.rate_hits where at < now() - interval '1 day';
  if (select count(*) from public.rate_hits where key = p_key and at > now() - p_window) >= p_max then
    raise exception 'Troppe richieste in poco tempo: riprova tra qualche minuto';
  end if;
  insert into public.rate_hits(key) values (p_key);
end $$;
create or replace function public._audit(p_entity text, p_id uuid, p_action text, p_detail jsonb default null) returns void language sql security definer set search_path = public as $$
  insert into public.audit_events(entity, entity_id, action, detail) values (p_entity, p_id, p_action, p_detail)
$$;
create or replace function public._outbox(p_key text, p_channel text, p_to text, p_subject text, p_body text, p_type text, p_id uuid) returns void language sql security definer set search_path = public as $$
  insert into public.notification_outbox(dedupe_key, channel, to_hint, subject, body, related_type, related_id)
  values (p_key, p_channel, p_to, p_subject, p_body, p_type, p_id) on conflict (dedupe_key) do nothing
$$;
create or replace function public._eur(p_cents bigint) returns text language sql immutable as $$
  select translate(to_char(p_cents / 100.0, 'FM999,990.00'), ',.', '.,') || ' €'
$$;

-- ===================== lettura pubblica =====================
create or replace function public.gift_config() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c jsonb := public._rcfg(); days jsonb := '[]'; z jsonb; d date; bands jsonb; b jsonb;
begin
  for z in select * from jsonb_array_elements(coalesce(c->'zone', '[]')) loop
    for d in select generate_series(public._rome_today(), public._rome_today() + coalesce((c->>'giorniPrenotabili')::int, 30), interval '1 day')::date loop
      if public._gday_ok(z->>'comune', d) then
        bands := '[]';
        for b in select * from jsonb_array_elements(coalesce(c->'fasce', '[]')) loop
          bands := bands || jsonb_build_object('id', b->>'id',
            'ok', public._band_start(d, b->>'id') >= now() + make_interval(hours => coalesce((c->>'preavvisoOre')::int, 24))
                  and public._slot_left(z->>'comune', d, b->>'id') > 0);
        end loop;
        days := days || jsonb_build_object('zone', z->>'comune', 'day', d, 'bands', bands);
      end if;
    end loop;
  end loop;
  return jsonb_build_object(
    'zone', (select coalesce(jsonb_agg(jsonb_build_object('comune', x->>'comune', 'consegnaCent', (x->>'consegnaCent')::int, 'esclusioni', coalesce(x->'esclusioni', '[]'))), '[]') from jsonb_array_elements(coalesce(c->'zone', '[]')) x),
    'fasce', (select coalesce(jsonb_agg(jsonb_build_object('id', x->>'id', 'label', x->>'label')), '[]') from jsonb_array_elements(coalesce(c->'fasce', '[]')) x),
    'servizioCent', coalesce((c->>'servizioCent')::int, 0), 'budgetMinCent', coalesce((c->>'budgetMinCent')::int, 2500), 'budgetMaxCent', coalesce((c->>'budgetMaxCent')::int, 100000),
    'preavvisoOre', coalesce((c->>'preavvisoOre')::int, 24), 'giorni', days,
    'confezioni', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'description', description, 'price_cents', price_cents) order by sort, price_cents), '[]')
                   from public.offer_options where offer_id is null and kind = 'confezione' and active),
    'categorie', (select coalesce(jsonb_object_agg(category, n), '{}') from (select o.category, count(*) n from public.offers o join public.partners p on p.id = o.partner_id
                   where public._offer_state(o, p) is not null group by o.category) t));
end $$;

create or replace function public._offer_public(o public.offers, p public.partners) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', o.id, 'code', o.code, 'title', o.title, 'summary', o.summary, 'description', o.description, 'contents', o.contents,
    'category', o.category, 'styles', o.styles, 'colors', o.colors, 'occasions', o.occasions, 'contains', o.contains, 'allergens_note', o.allergens_note,
    'price_cents', o.price_cents, 'includes_wrap', o.includes_wrap, 'personalizable', o.personalizable, 'personalization_note', o.personalization_note,
    'image_path', o.image_path, 'image_is_illustrative', o.image_is_illustrative,
    'lead_time_hours', greatest(o.lead_time_hours, p.lead_time_hours, coalesce((public._rcfg()->>'preavvisoOre')::int, 24)),
    'state', public._offer_state(o, p),
    'options', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'name', x.name, 'description', x.description, 'price_cents', x.price_cents) order by x.sort), '[]')
                from public.offer_options x where x.offer_id = o.id and x.active))
$$;

create or replace function public.gift_catalog() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public._offer_public(o, p) || jsonb_build_object(
      -- prezzo "da" solo se acquistabile subito: prodotto + servizio + la consegna più economica tra i comuni serviti
      'from_total_cents', case when public._offer_state(o, p) = 'pronto' then o.price_cents + coalesce((public._rcfg()->>'servizioCent')::int, 0)
         + (select min((z->>'consegnaCent')::int) from jsonb_array_elements(coalesce(public._rcfg()->'zone', '[]')) z
            where cardinality(p.zones) = 0 or exists (select 1 from unnest(p.zones) pz where lower(pz) = lower(z->>'comune'))) end)
    order by o.sort, o.price_cents), '[]')
  from public.offers o join public.partners p on p.id = o.partner_id
  where public._offer_state(o, p) is not null
$$;

-- ===================== suggerimenti (regole, niente AI) =====================
create or replace function public.gift_suggest(p jsonb) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c jsonb := public._rcfg(); v_zone text := btrim(coalesce(p->>'zone', '')); d date; v_band text := p->>'band';
  budget int; z jsonb; deliv int; serv int := coalesce((c->>'servizioCent')::int, 0);
  cats text[] := coalesce(array(select jsonb_array_elements_text(p->'prefs'->'categories')), '{}');
  avoid_cats text[] := coalesce(array(select jsonb_array_elements_text(p->'prefs'->'avoid_categories')), '{}');
  avoid text[] := coalesce(array(select jsonb_array_elements_text(p->'prefs'->'avoid')), '{}');
  colors text[] := coalesce(array(select jsonb_array_elements_text(p->'prefs'->'colors')), '{}');
  styles text[] := coalesce(array(select jsonb_array_elements_text(p->'prefs'->'styles')), '{}');
  personal boolean := coalesce((p->'prefs'->>'personalizzato')::boolean, false);
  excl uuid[] := coalesce(array(select (jsonb_array_elements_text(p->'exclude'))::uuid), '{}');
  occ text := coalesce(p->>'occasion', 'solo_pensiero');
  wrap public.offer_options; wrap_cents int := 0;
  r record; st text; blk text; total int; reasons jsonb; score int; v_out jsonb := '[]';
  n_all int := 0; n_cat int := 0; n_date int := 0; n_budget int := 0; cheapest int; blocks jsonb := '{}';
begin
  z := public._gzone(v_zone);
  if z is null then raise exception 'Per ora consegniamo a Chiavari e Lavagna. Per altri comuni inviaci una richiesta: ti rispondiamo noi'; end if;
  begin d := (p->>'day')::date; exception when others then raise exception 'Scegli il giorno di consegna'; end;
  if d is null or not public._gday_ok(v_zone, d) then raise exception 'In quel giorno non consegniamo a %: scegline un altro', z->>'comune'; end if;
  if public._gband(v_band) is null then raise exception 'Scegli la fascia oraria'; end if;
  begin budget := round((p->>'budget_cents')::numeric)::int; exception when others then raise exception 'Scrivi il budget in euro, per esempio 50'; end;
  if budget is null or budget < coalesce((c->>'budgetMinCent')::int, 2500) then
    raise exception 'Il budget minimo è %, tutto compreso', public._eur(coalesce((c->>'budgetMinCent')::int, 2500)); end if;
  if budget > coalesce((c->>'budgetMaxCent')::int, 100000) then
    raise exception 'Per budget oltre % scrivici: prepariamo una proposta su misura', public._eur(coalesce((c->>'budgetMaxCent')::int, 100000)); end if;
  deliv := coalesce((z->>'consegnaCent')::int, 0);
  if p->>'wrap_option_id' is not null and p->>'wrap_option_id' <> '' then
    select * into wrap from public.offer_options where id = (p->>'wrap_option_id')::uuid and offer_id is null and kind = 'confezione' and active;
  end if;

  for r in select o, pa from public.offers o join public.partners pa on pa.id = o.partner_id where not (o.id = any(excl)) loop
    st := public._offer_state(r.o, r.pa);
    continue when st is null;
    n_all := n_all + 1;
    -- preferenze esplicite: categorie, categorie da evitare, contenuti da evitare, occasione
    continue when cardinality(cats) > 0 and not ('non_so' = any(cats)) and not ((r.o).category = any(cats)) and not (personal and (r.o).personalizable);
    continue when (r.o).category = any(avoid_cats);
    continue when (r.o).contains && avoid;
    continue when cardinality((r.o).occasions) > 0 and not (occ = any((r.o).occasions)) and occ <> 'altro';
    n_cat := n_cat + 1;
    blk := public._offer_date_block(r.o, r.pa, v_zone, d, v_band);
    if blk is not null then blocks := blocks || jsonb_build_object(blk, coalesce((blocks->>blk)::int, 0) + 1); continue; end if;
    n_date := n_date + 1;
    wrap_cents := case when wrap.id is not null and not (r.o).includes_wrap then wrap.price_cents else 0 end;
    total := (r.o).price_cents + wrap_cents + serv + deliv;
    cheapest := least(coalesce(cheapest, total), total);
    continue when total > budget;
    n_budget := n_budget + 1;
    reasons := '[]'; score := 0;
    if cardinality(cats) > 0 and (r.o).category = any(cats) then reasons := reasons || to_jsonb('È nella categoria che hai scelto'::text); score := score + 3; end if;
    if personal and (r.o).personalizable then reasons := reasons || to_jsonb('Si può personalizzare'::text); score := score + 3; end if;
    if (r.o).colors && colors then reasons := reasons || to_jsonb(('Colori che preferisci: ' || array_to_string(array(select unnest((r.o).colors) intersect select unnest(colors)), ', '))::text); score := score + 2; end if;
    if (r.o).styles && styles then reasons := reasons || to_jsonb(('Stile ' || array_to_string(array(select unnest((r.o).styles) intersect select unnest(styles)), ', '))::text); score := score + 2; end if;
    if cardinality((r.o).occasions) > 0 and occ = any((r.o).occasions) then reasons := reasons || to_jsonb('Pensato per questa occasione'::text); score := score + 2; end if;
    if cardinality(avoid) > 0 then reasons := reasons || to_jsonb(('Senza: ' || array_to_string(avoid, ', '))::text); end if;
    if st = 'pronto' then score := score + 1; end if;
    -- preferisce chi usa bene il budget senza superarlo
    score := score * 100 + (total * 100 / budget);
    v_out := v_out || jsonb_build_object('offer', public._offer_public(r.o, r.pa), 'state', st, 'score', score, 'reasons', reasons,
      'total_cents', total, 'breakdown', jsonb_build_array(
        jsonb_build_object('label', (r.o).title, 'cents', (r.o).price_cents),
        jsonb_build_object('label', case when (r.o).includes_wrap then 'Confezione inclusa' when wrap.id is not null then 'Confezione: ' || wrap.name else 'Confezione semplice inclusa nel servizio' end, 'cents', wrap_cents),
        jsonb_build_object('label', 'Servizio e cura del regalo', 'cents', serv),
        jsonb_build_object('label', 'Consegna a ' || (z->>'comune'), 'cents', deliv)));
  end loop;

  v_out := coalesce((select jsonb_agg(e.val order by (e.val->>'score')::int desc) from (select val from jsonb_array_elements(v_out) as a(val) order by (val->>'score')::int desc limit 3) e), '[]');
  return jsonb_build_object('proposals', v_out, 'diagnostic', jsonb_build_object(
    'catalogo', n_all, 'dopo_preferenze', n_cat, 'dopo_data', n_date, 'entro_budget', n_budget,
    'minimo_possibile_cents', cheapest, 'blocchi_data', blocks,
    'motivo', case when n_all = 0 then 'catalogo_vuoto' when n_cat = 0 then 'preferenze' when n_date = 0 then 'data' when n_budget = 0 then 'budget' end));
end $$;

-- ===================== richiesta del cliente =====================
create or replace function public.gift_request_create(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare c jsonb := public._rcfg(); v_zone text := btrim(coalesce(p->>'zone', '')); d date; v_band text := p->>'band'; v_budget int; z jsonb;
  o public.offers; pa public.partners; st text; v_email text := lower(public._clean_text(p->'buyer'->>'email', 160)); v_phone text := public._clean_text(p->'buyer'->>'phone', 40);
  card text := public._clean_text(p->'card'->>'text', 600); cust uuid; req public.gift_requests; opts uuid[] := '{}';
begin
  if coalesce(p->>'website', '') <> '' then raise exception 'Richiesta non valida'; end if; -- campo trappola per i robot
  if not coalesce((p->>'accept_terms')::boolean, false) or not coalesce((p->>'accept_privacy')::boolean, false) then
    raise exception 'Per inviare la richiesta accetta condizioni e informativa privacy'; end if;
  z := public._gzone(v_zone);
  if z is null then raise exception 'Per ora consegniamo a Chiavari e Lavagna'; end if;
  begin d := (p->>'day')::date; exception when others then d := null; end;
  if d is null or not public._gday_ok(v_zone, d) or public._gband(v_band) is null then raise exception 'Scegli un giorno e una fascia validi'; end if;
  begin v_budget := round((p->>'budget_cents')::numeric)::int; exception when others then v_budget := null; end;
  if v_budget is null or v_budget < coalesce((c->>'budgetMinCent')::int, 2500) then raise exception 'Il budget minimo è %', public._eur(coalesce((c->>'budgetMinCent')::int, 2500)); end if;
  if public._clean_text(p->'buyer'->>'name', 120) is null then raise exception 'Scrivi il tuo nome'; end if;
  if v_phone is null or length(regexp_replace(v_phone, '\D', '', 'g')) < 6 then raise exception 'Scrivi il tuo cellulare: ti contattiamo solo per questo regalo'; end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email non valida'; end if;
  if public._clean_text(p->'recipient'->>'name', 120) is null or public._clean_text(p->'recipient'->>'address', 300) is null then
    raise exception 'Scrivi nome e indirizzo di chi riceve il regalo'; end if;
  if card is not null and not coalesce((p->'card'->>'approved')::boolean, false) then raise exception 'Conferma il testo del biglietto prima di inviare'; end if;
  perform public._hit('req:' || regexp_replace(v_phone, '\D', '', 'g'), 5, interval '1 hour');
  perform public._hit('req:all', 60, interval '10 minutes');

  if p->>'offer_id' is not null and p->>'offer_id' <> '' then
    select * into o from public.offers where id = (p->>'offer_id')::uuid;
    if found then
      select * into pa from public.partners where id = o.partner_id;
      st := public._offer_state(o, pa);
      if st is null then o := null; end if;
    end if;
    opts := coalesce(array(select x.id from public.offer_options x where x.active and x.id = any(coalesce(array(select (jsonb_array_elements_text(p->'option_ids'))::uuid), '{}'))
              and (x.offer_id is null or x.offer_id = o.id)), '{}');
  end if;

  -- cliente (solo chi compra; chi riceve non diventa mai un contatto marketing)
  if auth.uid() is not null then select id into cust from public.customers where auth_id = auth.uid(); end if;
  if cust is null then
    select id into cust from public.customers where (v_email is not null and lower(customers.email) = v_email)
       or regexp_replace(coalesce(customers.phone, ''), '\D', '', 'g') = regexp_replace(v_phone, '\D', '', 'g') order by auth_id nulls last limit 1;
  end if;
  if cust is null then
    insert into public.customers(name, email, phone, city, promo_ok, source, privacy_at)
    values (public._clean_text(p->'buyer'->>'name', 120), v_email, v_phone, z->>'comune', coalesce((p->>'accept_marketing')::boolean, false), 'regalo', now())
    returning id into cust;
  elsif coalesce((p->>'accept_marketing')::boolean, false) then
    update public.customers set promo_ok = true where id = cust;
  end if;

  insert into public.gift_requests(zone, address_area, day, band, relation, age_band, occasion, occasion_note, budget_cents, prefs, chosen_offer_id, chosen_option_ids,
    card_text, card_signature, card_source, card_approved, surprise, discreet_contact,
    buyer_name, buyer_email, buyer_phone, customer_id, recipient_name, recipient_phone, recipient_address, recipient_notes, delivery_instructions, authorized_contact,
    billing, consent_terms_at, consent_privacy_at, consent_marketing)
  values (z->>'comune', public._clean_text(p->>'address_area', 80), d, v_band, public._clean_text(p->>'relation', 30), public._clean_text(p->>'age_band', 20),
    coalesce(public._clean_text(p->>'occasion', 30), 'solo_pensiero'), public._clean_text(p->>'occasion_note', 300), v_budget,
    jsonb_build_object('categories', coalesce(p->'prefs'->'categories', '[]'), 'avoid_categories', coalesce(p->'prefs'->'avoid_categories', '[]'),
      'avoid', coalesce(p->'prefs'->'avoid', '[]'), 'colors', coalesce(p->'prefs'->'colors', '[]'), 'styles', coalesce(p->'prefs'->'styles', '[]'),
      'personalizzato', coalesce((p->'prefs'->>'personalizzato')::boolean, false), 'note', public._clean_text(p->'prefs'->>'note', 300),
      'wrap_option_id', nullif(p->>'wrap_option_id', '')),
    o.id, opts, card, public._clean_text(p->'card'->>'signature', 80), case when card is null then 'nessuno' else coalesce(nullif(p->'card'->>'source', ''), 'cliente') end,
    coalesce((p->'card'->>'approved')::boolean, false) and card is not null,
    coalesce((p->>'surprise')::boolean, true), coalesce((p->>'discreet_contact')::boolean, true),
    public._clean_text(p->'buyer'->>'name', 120), v_email, v_phone, cust,
    public._clean_text(p->'recipient'->>'name', 120), public._clean_text(p->'recipient'->>'phone', 40), public._clean_text(p->'recipient'->>'address', 300),
    public._clean_text(p->'recipient'->>'notes', 200), public._clean_text(p->'recipient'->>'instructions', 300), public._clean_text(p->'recipient'->>'authorized', 120),
    case when jsonb_typeof(p->'billing') = 'object' then jsonb_build_object('name', public._clean_text(p->'billing'->>'name', 120), 'tax_id', public._clean_text(p->'billing'->>'tax_id', 30),
      'address', public._clean_text(p->'billing'->>'address', 200), 'sdi', public._clean_text(p->'billing'->>'sdi', 20)) end,
    now(), now(), coalesce((p->>'accept_marketing')::boolean, false))
  returning * into req;

  perform public._audit('gift_request', req.id, 'creata', jsonb_build_object('offer', o.code, 'state', st));
  perform public._outbox('req-ricevuta-' || req.id, 'whatsapp', 'acquirente', 'Richiesta ' || req.code,
    'Ciao ' || split_part(req.buyer_name, ' ', 1) || ', abbiamo ricevuto la tua richiesta di regalo ' || req.code || ' per il ' || to_char(req.day, 'DD/MM') ||
    '. Verifichiamo disponibilità e prezzo finale e ti mandiamo la proposta da confermare. Nessun pagamento finché non la approvi. — MicioShop', 'gift_request', req.id);
  -- se ha scelto un'offerta acquistabile subito, prepara la bozza di preventivo: lo staff la controlla e la invia
  if o.id is not null and st = 'pronto' then perform public._quote_autobuild(req.id); end if;
  return jsonb_build_object('code', req.code, 'token', req.token);
end $$;

-- ===================== preventivi =====================
create or replace function public._quote_totals(p_version uuid) returns void language plpgsql security definer set search_path = public as $$
declare v public.quote_versions; q public.quotes; r public.gift_requests; c jsonb := public._rcfg(); g bigint; n bigint; t bigint; cost bigint; pay_cost bigint;
begin
  select * into v from public.quote_versions where id = p_version;
  select * into q from public.quotes where id = v.quote_id;
  select * into r from public.gift_requests where id = q.request_id;
  select coalesce(sum(gross_cents), 0), coalesce(sum(net_cents), 0), coalesce(sum(vat_cents), 0), coalesce(sum(cost_cents), 0) into g, n, t, cost from public.quote_items where version_id = p_version;
  -- costi interni stimati oltre ai partner: commissioni di pagamento e logistica (impostazioni)
  pay_cost := round(g * coalesce((c->>'costoPagamentoPct')::numeric, 0) / 100) + coalesce((c->>'costoLogisticaCent')::int, 0);
  update public.quote_versions set gross_cents = g, net_cents = n, vat_cents = t, cost_cents = cost + pay_cost,
    margin_cents = n - cost - pay_cost, margin_pct = case when n > 0 then round((n - cost - pay_cost) * 100.0 / n, 2) else 0 end,
    over_budget = g > r.budget_cents,
    pickups = (select count(distinct partner_id) from public.quote_items where version_id = p_version and partner_id is not null)
  where id = p_version;
end $$;

-- p: {day, band, zone?, valid_hours?, change_reason?, note_for_client?, items:[{kind, offer_id?, option_id?, qty?, unit_cents?, cost_cents?, vat_rate?, description?, override_reason?}]}
create or replace function public.gift_quote_build(p_request uuid, p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare r public.gift_requests; q public.quotes; v_id uuid; it jsonb; o public.offers; x public.offer_options; c jsonb := public._rcfg();
  v_kind text; qty int; unit bigint; vat numeric; v_cost bigint; descr text; partner uuid; gross bigint; i int := 0; z jsonb; v_zone text; d date; v_band text;
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  select * into r from public.gift_requests where id = p_request for update;
  if not found then raise exception 'Richiesta non trovata'; end if;
  if r.status in ('chiusa','annullata','accettata') then raise exception 'La richiesta è % : non si preparano altri preventivi', r.status; end if;
  v_zone := coalesce(nullif(p->>'zone', ''), r.zone); d := coalesce(nullif(p->>'day', '')::date, r.day); v_band := coalesce(nullif(p->>'band', ''), r.band);
  z := public._gzone(v_zone);
  if z is null or public._gband(v_band) is null then raise exception 'Comune o fascia non validi'; end if;
  if jsonb_array_length(coalesce(p->'items', '[]')) = 0 then raise exception 'Aggiungi almeno una voce'; end if;
  select * into q from public.quotes where request_id = r.id for update;
  if not found then insert into public.quotes(request_id) values (r.id) returning * into q; end if;
  if q.status = 'accettato' then raise exception 'Preventivo già accettato: per cambiare serve un nuovo ordine'; end if;
  -- le bozze precedenti non inviate diventano superate
  update public.quote_versions set status = 'superato' where quote_id = q.id and status in ('bozza','da_verificare');
  insert into public.quote_versions(quote_id, version, zone, day, band, change_reason, note_for_client, created_by,
    valid_until)
  values (q.id, (select coalesce(max(version), 0) + 1 from public.quote_versions where quote_id = q.id), z->>'comune', d, v_band,
    public._clean_text(p->>'change_reason', 300), public._clean_text(p->>'note_for_client', 500), auth.uid(),
    case when p->>'valid_hours' is not null then now() + make_interval(hours => (p->>'valid_hours')::int) end)
  returning id into v_id;
  for it in select * from jsonb_array_elements(p->'items') loop
    i := i + 1; v_kind := it->>'kind'; qty := greatest(1, least(50, coalesce((it->>'qty')::int, 1))); partner := null;
    if v_kind = 'offerta' then
      select * into o from public.offers where id = (it->>'offer_id')::uuid;
      if not found then raise exception 'Offerta non trovata (riga %)', i; end if;
      descr := o.title; partner := o.partner_id; vat := o.vat_rate; v_cost := o.cost_cents::bigint * qty;
      unit := coalesce((it->>'unit_cents')::bigint, o.price_cents);
      if unit <> o.price_cents and public._clean_text(it->>'override_reason', 200) is null then raise exception 'Prezzo diverso dal listino per "%": scrivi il motivo', o.title; end if;
    elsif v_kind in ('opzione','confezione') then
      select * into x from public.offer_options where id = (it->>'option_id')::uuid and active;
      if not found then raise exception 'Opzione non trovata (riga %)', i; end if;
      descr := x.name; vat := x.vat_rate; v_cost := x.cost_cents::bigint * qty; unit := coalesce((it->>'unit_cents')::bigint, x.price_cents);
      if x.offer_id is not null then select partner_id into partner from public.offers where id = x.offer_id; end if;
      if unit <> x.price_cents and public._clean_text(it->>'override_reason', 200) is null then raise exception 'Prezzo diverso dal listino per "%": scrivi il motivo', x.name; end if;
    elsif v_kind = 'servizio' then
      descr := coalesce(public._clean_text(it->>'description', 120), 'Servizio e cura del regalo'); vat := coalesce((c->>'ivaServizi')::numeric, 22);
      unit := coalesce((it->>'unit_cents')::bigint, (c->>'servizioCent')::bigint, 0); v_cost := coalesce((it->>'cost_cents')::bigint, 0);
    elsif v_kind = 'consegna' then
      descr := 'Consegna a ' || (z->>'comune'); vat := coalesce((c->>'ivaServizi')::numeric, 22);
      unit := coalesce((it->>'unit_cents')::bigint, (z->>'consegnaCent')::bigint, 0); v_cost := coalesce((it->>'cost_cents')::bigint, 0);
    elsif v_kind in ('urgenza','altro','sconto') then
      descr := public._clean_text(it->>'description', 120);
      if descr is null then raise exception 'Scrivi la descrizione della voce % (%)', i, v_kind; end if;
      vat := coalesce((it->>'vat_rate')::numeric, (c->>'ivaServizi')::numeric, 22);
      unit := (it->>'unit_cents')::bigint; v_cost := coalesce((it->>'cost_cents')::bigint, 0);
      if unit is null then raise exception 'Scrivi l''importo della voce %', i; end if;
      if v_kind = 'sconto' then unit := -abs(unit); qty := 1; v_cost := 0; end if;
    else raise exception 'Tipo di voce non valido: %', v_kind;
    end if;
    gross := unit * qty;
    insert into public.quote_items(version_id, sort, kind, offer_id, option_id, partner_id, description, qty, unit_cents, vat_rate, cost_cents, gross_cents, net_cents, vat_cents, price_override_reason)
    values (v_id, i, v_kind, case when v_kind = 'offerta' then o.id end, case when v_kind in ('opzione','confezione') then x.id end, partner, descr, qty, unit, vat, v_cost,
      gross, public._cents_net(gross, vat), gross - public._cents_net(gross, vat), public._clean_text(it->>'override_reason', 200));
  end loop;
  perform public._quote_totals(v_id);
  if (select gross_cents from public.quote_versions where id = v_id) <= 0 then raise exception 'Il totale deve essere maggiore di zero'; end if;
  update public.quotes set status = 'bozza' where id = q.id;
  update public.gift_requests set status = 'in_lavorazione' where id = r.id and status = 'nuova';
  perform public._audit('quote_version', v_id, 'bozza_creata', jsonb_build_object('request', r.code));
  return v_id;
end $$;

-- bozza automatica dall'offerta scelta dal cliente (stesse regole dei preventivi manuali)
create or replace function public._quote_autobuild(p_request uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare r public.gift_requests; items jsonb := '[]'; oid uuid; q_id uuid; v_id uuid; c jsonb := public._rcfg();
begin
  select * into r from public.gift_requests where id = p_request;
  if r.chosen_offer_id is null then return null; end if;
  items := items || jsonb_build_object('kind', 'offerta', 'offer_id', r.chosen_offer_id);
  foreach oid in array r.chosen_option_ids loop items := items || jsonb_build_object('kind', 'opzione', 'option_id', oid); end loop;
  if r.prefs->>'wrap_option_id' is not null and not (select includes_wrap from public.offers where id = r.chosen_offer_id) then
    items := items || jsonb_build_object('kind', 'confezione', 'option_id', r.prefs->>'wrap_option_id'); end if;
  if coalesce((c->>'servizioCent')::int, 0) > 0 then items := items || jsonb_build_object('kind', 'servizio'); end if;
  items := items || jsonb_build_object('kind', 'consegna');
  -- costruzione senza controllo del ruolo (chiamata interna dalla richiesta del cliente)
  insert into public.quotes(request_id) values (r.id) on conflict (request_id) do nothing;
  select id into q_id from public.quotes where request_id = r.id;
  insert into public.quote_versions(quote_id, version, zone, day, band, change_reason)
  values (q_id, 1, r.zone, r.day, r.band, 'Bozza automatica dall''offerta scelta dal cliente') returning id into v_id;
  insert into public.quote_items(version_id, sort, kind, offer_id, option_id, partner_id, description, qty, unit_cents, vat_rate, cost_cents, gross_cents, net_cents, vat_cents)
  select v_id, row_number() over (order by t.ord), t.kind, t.offer_id, t.option_id, t.partner_id, t.descr, 1, t.unit, t.vat, t.cost, t.unit, public._cents_net(t.unit, t.vat), t.unit - public._cents_net(t.unit, t.vat)
  from (
    select 'offerta' kind, o.id offer_id, null::uuid option_id, o.partner_id, o.title descr, o.price_cents::bigint unit, o.vat_rate vat, o.cost_cents::bigint cost, 1 ord from public.offers o where o.id = r.chosen_offer_id
    union all select case when x.kind = 'confezione' then 'confezione' else 'opzione' end, null, x.id, (select partner_id from public.offers where id = x.offer_id), x.name, x.price_cents, x.vat_rate, x.cost_cents, 2
      from public.offer_options x where x.active and (x.id = any(r.chosen_option_ids) or (x.id::text = r.prefs->>'wrap_option_id' and not (select includes_wrap from public.offers where id = r.chosen_offer_id)))
    union all select 'servizio', null, null, null, 'Servizio e cura del regalo', (c->>'servizioCent')::bigint, coalesce((c->>'ivaServizi')::numeric, 22), 0, 3 where coalesce((c->>'servizioCent')::int, 0) > 0
    union all select 'consegna', null, null, null, 'Consegna a ' || r.zone, (public._gzone(r.zone)->>'consegnaCent')::bigint, coalesce((c->>'ivaServizi')::numeric, 22), 0, 4
  ) t order by t.ord;
  perform public._quote_totals(v_id);
  update public.quotes set current_version = 0 where id = q_id;
  return v_id;
end $$;

create or replace function public.gift_quote_send(p_version uuid, p_override text default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare v public.quote_versions; q public.quotes; r public.gift_requests; c jsonb := public._rcfg(); ov text := public._clean_text(p_override, 300); body text; it record; blk text;
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  select * into v from public.quote_versions where id = p_version for update;
  if not found or v.status <> 'bozza' then raise exception 'Si può inviare solo una bozza'; end if;
  select * into q from public.quotes where id = v.quote_id for update;
  select * into r from public.gift_requests where id = q.request_id;
  if not public._gday_ok(v.zone, v.day) then raise exception 'Il giorno di consegna non è più valido: crea una nuova versione con un''altra data'; end if;
  -- ogni offerta deve essere ancora proponibile e consegnabile in quella data
  for it in select o, pa from public.quote_items i join public.offers o on o.id = i.offer_id join public.partners pa on pa.id = o.partner_id where i.version_id = v.id loop
    if public._offer_state(it.o, it.pa) is null then raise exception '"%" non è proponibile (offerta non attiva, partner non attivo o listino scaduto)', (it.o).title; end if;
    blk := public._offer_date_block(it.o, it.pa, v.zone, v.day, v.band);
    if blk is not null and ov is null then raise exception '"%" non è consegnabile in quella data (%). Cambia data o scrivi il motivo per forzare', (it.o).title, blk; end if;
  end loop;
  if v.pickups > coalesce((c->>'maxPuntiRitiro')::int, 2) and ov is null then raise exception 'Più di % punti di ritiro: scrivi il motivo per inviare comunque', coalesce((c->>'maxPuntiRitiro')::int, 2); end if;
  if (v.margin_pct < coalesce((c->>'margineMinPct')::numeric, 25) or v.margin_cents < coalesce((c->>'margineMinCent')::int, 800)) and ov is null then
    raise exception 'Margine sotto la soglia (% € · % %%): rivedi i prezzi o scrivi il motivo per inviare comunque', round(v.margin_cents / 100.0, 2), v.margin_pct; end if;
  if v.over_budget and ov is null then raise exception 'Il totale supera il budget del cliente (%): scrivi il motivo; il cliente lo vedrà evidenziato', public._eur(r.budget_cents); end if;
  update public.quote_versions set status = 'superato' where quote_id = q.id and id <> v.id and status in ('bozza','da_verificare','pronto');
  update public.slot_holds set status = 'rilasciata' where status = 'attiva' and version_id in (select id from public.quote_versions where quote_id = q.id and id <> v.id);
  update public.quote_versions set status = 'pronto', override_reason = ov, sent_at = now(), sent_by = auth.uid(),
    valid_until = coalesce(valid_until, now() + make_interval(hours => coalesce((c->>'validitaPreventivoOre')::int, 48)))
  where id = v.id returning * into v;
  update public.quotes set status = 'pronto', current_version = v.version where id = q.id;
  update public.gift_requests set status = 'preventivo_inviato' where id = r.id;
  body := 'Ciao ' || split_part(r.buyer_name, ' ', 1) || ', ecco la proposta per il tuo regalo (' || q.code || ' v' || v.version || '): totale ' || public._eur(v.gross_cents) ||
    ' tutto compreso, consegna il ' || to_char(v.day, 'DD/MM') || '. Valida fino al ' || to_char(v.valid_until at time zone 'Europe/Rome', 'DD/MM HH24:MI') ||
    '. Guardala e confermala qui: {LINK}' || case when v.over_budget then ' (supera il budget che avevi indicato: te lo segnaliamo nella proposta)' else '' end || ' — MicioShop';
  perform public._outbox('preventivo-' || v.id, 'whatsapp', 'acquirente', 'Proposta ' || q.code, body, 'quote_version', v.id);
  if r.buyer_email is not null then perform public._outbox('preventivo-mail-' || v.id, 'email', 'acquirente', 'La proposta per il tuo regalo · ' || q.code, body, 'quote_version', v.id); end if;
  perform public._audit('quote_version', v.id, 'inviata', jsonb_build_object('override', ov, 'gross', v.gross_cents, 'margin', v.margin_cents));
  return jsonb_build_object('token', v.token, 'body', body);
end $$;

-- vista del cliente con il link della proposta (token della versione)
create or replace function public.quote_view(p_token text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v public.quote_versions; q public.quotes; r public.gift_requests; cur public.quote_versions; o public.gift_orders;
begin
  select * into v from public.quote_versions where token = p_token and status <> 'bozza';
  if not found then raise exception 'Proposta non trovata'; end if;
  select * into q from public.quotes where id = v.quote_id;
  select * into r from public.gift_requests where id = q.request_id;
  select * into o from public.gift_orders where quote_version_id = v.id;
  if v.status = 'superato' then
    select * into cur from public.quote_versions where quote_id = q.id and status in ('pronto','accettato') order by version desc limit 1;
    return jsonb_build_object('superato', true, 'nuova', cur.token);
  end if;
  return jsonb_build_object('code', q.code, 'version', v.version, 'status', case when v.status = 'pronto' and v.valid_until < now() then 'scaduto' else v.status end,
    'valid_until', v.valid_until, 'zone', v.zone, 'day', v.day, 'band', v.band, 'band_label', public._gband(v.band)->>'label',
    'gross_cents', v.gross_cents, 'vat_cents', v.vat_cents, 'net_cents', v.net_cents, 'over_budget', v.over_budget, 'budget_cents', r.budget_cents,
    'note_for_client', v.note_for_client, 'change_reason', case when v.version > 1 then v.change_reason end,
    'items', (select coalesce(jsonb_agg(jsonb_build_object('kind', i.kind, 'description', i.description, 'qty', i.qty, 'gross_cents', i.gross_cents, 'vat_rate', i.vat_rate,
               'contents', (select contents from public.offers where id = i.offer_id), 'allergens_note', (select allergens_note from public.offers where id = i.offer_id),
               'image_path', (select image_path from public.offers where id = i.offer_id), 'image_is_illustrative', (select image_is_illustrative from public.offers where id = i.offer_id))
               order by i.sort), '[]') from public.quote_items i where i.version_id = v.id),
    'recipient_name', r.recipient_name, 'card_text', r.card_text, 'card_signature', r.card_signature, 'occasion', r.occasion,
    'slot_left', public._slot_left(v.zone, v.day, v.band, v.id) > 0,
    'order', case when o.id is not null then jsonb_build_object('code', o.code, 'token', o.token) end);
end $$;

-- il cliente accetta: blocca la fascia (in modo atomico) e crea l'ordine con la fotografia immutabile della proposta
create or replace function public.quote_accept(p_token text, p jsonb default '{}') returns jsonb language plpgsql security definer set search_path = public as $$
declare v public.quote_versions; q public.quotes; r public.gift_requests; o public.gift_orders; it record; offers uuid[]; v_exp timestamptz; c jsonb := public._rcfg(); snap jsonb; cost bigint;
begin
  if not coalesce((p->>'accept_terms')::boolean, false) then raise exception 'Per confermare accetta le condizioni di vendita'; end if;
  select * into v from public.quote_versions where token = p_token for update;
  if not found then raise exception 'Proposta non trovata'; end if;
  select * into o from public.gift_orders where quote_version_id = v.id;
  if found then return jsonb_build_object('code', o.code, 'token', o.token, 'gia', true); end if; -- idempotente
  if v.status = 'superato' then raise exception 'Questa proposta è stata aggiornata: apri la versione nuova'; end if;
  if v.status <> 'pronto' then raise exception 'Questa proposta non si può più confermare (%)', v.status; end if;
  if v.valid_until < now() then
    update public.quote_versions set status = 'scaduto' where id = v.id;
    raise exception 'La proposta è scaduta: scrivici e te ne prepariamo una aggiornata';
  end if;
  select * into q from public.quotes where id = v.quote_id for update;
  select * into r from public.gift_requests where id = q.request_id;
  -- componenti ancora disponibili?
  for it in select o2, pa from public.quote_items i join public.offers o2 on o2.id = i.offer_id join public.partners pa on pa.id = o2.partner_id where i.version_id = v.id loop
    if public._offer_state(it.o2, it.pa) is null or coalesce(public._offer_date_block(it.o2, it.pa, v.zone, v.day, v.band, v.id) not in ('preavviso') or v.override_reason is null, false) and public._offer_date_block(it.o2, it.pa, v.zone, v.day, v.band, v.id) is not null then
      update public.quotes set status = 'da_verificare' where id = q.id;
      perform public._audit('quote_version', v.id, 'accettazione_bloccata', jsonb_build_object('offerta', (it.o2).code));
      raise exception 'Un elemento della proposta non è più disponibile per quella data: ti mandiamo noi un''alternativa da approvare';
    end if;
  end loop;
  offers := array(select distinct offer_id from public.quote_items where version_id = v.id and offer_id is not null);
  -- serializza chi prenota la stessa fascia o la stessa offerta nello stesso giorno: due clienti non possono prendere l'ultimo posto
  perform pg_advisory_xact_lock(hashtext('slot|' || lower(v.zone) || '|' || v.day || '|' || v.band));
  perform pg_advisory_xact_lock(hashtext('offer|' || x || '|' || v.day)) from unnest(offers) x order by x;
  if public._slot_left(v.zone, v.day, v.band, v.id) <= 0 then raise exception 'La fascia scelta si è appena esaurita: scrivici e ti proponiamo un altro orario'; end if;
  for it in select o2, pa from public.offers o2 join public.partners pa on pa.id = o2.partner_id where o2.id = any(offers) loop
    if public._offer_date_block(it.o2, it.pa, v.zone, v.day, v.band, v.id) = 'esaurito_giorno' then raise exception '"%" si è appena esaurito per quel giorno', (it.o2).title; end if;
  end loop;
  v_exp := least(now() + make_interval(hours => coalesce((c->>'pagamentoEntroOre')::int, 24)), public._band_start(v.day, v.band) - interval '3 hours');
  if v_exp <= now() then raise exception 'Non c''è più tempo per preparare il regalo per quella fascia: scrivici'; end if;
  insert into public.slot_holds(version_id, zone, day, band, offer_ids, status, expires_at) values (v.id, v.zone, v.day, v.band, offers, 'attiva', v_exp)
  on conflict (version_id) do update set status = 'attiva', expires_at = excluded.expires_at;
  select coalesce(sum(cost_cents), 0) into cost from public.quote_items where version_id = v.id;
  snap := jsonb_build_object('quote', q.code, 'version', v.version, 'accepted_at', now(),
    'items', (select jsonb_agg(to_jsonb(i) - 'cost_cents' order by i.sort) from public.quote_items i where i.version_id = v.id),
    'totals', jsonb_build_object('gross', v.gross_cents, 'net', v.net_cents, 'vat', v.vat_cents),
    'delivery', jsonb_build_object('zone', v.zone, 'day', v.day, 'band', v.band, 'band_label', public._gband(v.band)->>'label'),
    'recipient', jsonb_build_object('name', r.recipient_name, 'phone', r.recipient_phone, 'address', r.recipient_address, 'notes', r.recipient_notes,
       'instructions', r.delivery_instructions, 'authorized', r.authorized_contact, 'surprise', r.surprise, 'discreet', r.discreet_contact),
    'buyer', jsonb_build_object('name', r.buyer_name, 'email', r.buyer_email, 'phone', r.buyer_phone, 'billing', r.billing),
    'card', jsonb_build_object('text', r.card_text, 'signature', r.card_signature, 'approved', r.card_approved),
    'occasion', r.occasion, 'note_for_client', v.note_for_client);
  insert into public.gift_orders(quote_version_id, request_id, customer_id, snapshot, total_cents, net_cents, vat_cents, cost_est_cents, pay_deadline, zone, day, band)
  values (v.id, r.id, r.customer_id, snap, v.gross_cents, v.net_cents, v.vat_cents, cost, v_exp, v.zone, v.day, v.band) returning * into o;
  update public.quote_versions set status = 'accettato', accepted_at = now() where id = v.id;
  update public.quotes set status = 'accettato' where id = q.id;
  update public.gift_requests set status = 'accettata' where id = r.id;
  insert into public.fulfillment_events(gift_order_id, kind, to_status, reason) values (o.id, 'creato', 'da_confermare', 'Proposta accettata dal cliente');
  perform public._audit('gift_order', o.id, 'creato', jsonb_build_object('version', v.id, 'hold_until', v_exp));
  perform public._outbox('ordine-' || o.id, 'whatsapp', 'acquirente', 'Ordine ' || o.code,
    'Grazie ' || split_part(r.buyer_name, ' ', 1) || '! Il tuo regalo ' || o.code || ' è riservato fino al ' || to_char(v_exp at time zone 'Europe/Rome', 'DD/MM HH24:MI') ||
    '. Ti mandiamo adesso il link per pagare ' || public._eur(o.total_cents) || ': lo prepariamo appena risulta pagato. — MicioShop', 'gift_order', o.id);
  return jsonb_build_object('code', o.code, 'token', o.token);
end $$;

-- stato visibile al cliente (link della richiesta o dell'ordine)
create or replace function public.gift_track(p_token text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.gift_requests; o public.gift_orders; v public.quote_versions;
begin
  select * into o from public.gift_orders where token = p_token;
  if found then select * into r from public.gift_requests where id = o.request_id;
  else
    select * into r from public.gift_requests where token = p_token;
    if not found then raise exception 'Link non valido'; end if;
    select * into o from public.gift_orders where request_id = r.id order by created_at desc limit 1;
  end if;
  select v2.* into v from public.quote_versions v2 join public.quotes q on q.id = v2.quote_id where q.request_id = r.id and v2.status in ('pronto','accettato','scaduto') order by v2.version desc limit 1;
  return jsonb_build_object('request', jsonb_build_object('code', r.code, 'status', r.status, 'day', r.day, 'band_label', public._gband(r.band)->>'label', 'zone', r.zone,
      'occasion', r.occasion, 'budget_cents', r.budget_cents, 'recipient_name', r.recipient_name, 'created_at', r.created_at),
    'quote', case when v.id is not null then jsonb_build_object('token', v.token, 'status', case when v.status = 'pronto' and v.valid_until < now() then 'scaduto' else v.status end,
      'gross_cents', v.gross_cents, 'valid_until', v.valid_until, 'version', v.version) end,
    'order', case when o.id is not null then jsonb_build_object('code', o.code, 'token', o.token, 'payment_status', o.payment_status, 'fulfillment_status', o.fulfillment_status,
      'pay_link', case when o.payment_status in ('in_attesa','fallito') and o.fulfillment_status <> 'annullato' then o.pay_link end, 'pay_deadline', o.pay_deadline,
      'total_cents', o.total_cents, 'vat_cents', o.vat_cents, 'day', o.day, 'band_label', o.snapshot->'delivery'->>'band_label', 'items', o.snapshot->'items',
      'exception', o.exception is not null) end);
end $$;

create or replace function public.my_gifts() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', r.code, 'token', r.token, 'status', r.status, 'day', r.day, 'recipient_name', r.recipient_name, 'created_at', r.created_at,
      'order', (select jsonb_build_object('code', o.code, 'token', o.token, 'payment_status', o.payment_status, 'fulfillment_status', o.fulfillment_status, 'total_cents', o.total_cents)
                from public.gift_orders o where o.request_id = r.id order by o.created_at desc limit 1)) order by r.created_at desc), '[]')
  from public.gift_requests r join public.customers c on c.id = r.customer_id
  where auth.uid() is not null and c.auth_id = auth.uid()
$$;

-- ===================== pagamenti, rimborsi, stati (solo staff) =====================
create or replace function public.gift_set_paylink(p_order uuid, p_link text) returns void language plpgsql security definer set search_path = public as $$
declare l text := btrim(coalesce(p_link, ''));
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  if l !~ '^https://[^\s<>"]+$' then raise exception 'Incolla un link https valido'; end if;
  update public.gift_orders set pay_link = l where id = p_order and payment_status in ('in_attesa','fallito','non_pagato');
  if not found then raise exception 'Ordine non trovato o già pagato'; end if;
  perform public._audit('gift_order', p_order, 'link_pagamento', null);
end $$;

-- pagamento verificato dallo staff sul pannello del provider (il redirect o uno screenshot non bastano)
create or replace function public.gift_mark_paid(p_order uuid, p_amount bigint, p_reference text, p_key text) returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.gift_orders; h public.slot_holds; ref text := public._clean_text(p_reference, 120); k text := coalesce(nullif(btrim(p_key), ''), 'pay-' || p_order || '-' || coalesce(ref, ''));
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  if ref is null then raise exception 'Scrivi il riferimento del pagamento (ID transazione del provider)'; end if;
  if exists (select 1 from public.payment_events where idempotency_key = k) then
    select * into o from public.gift_orders where id = p_order;
    return jsonb_build_object('gia_registrato', true, 'payment_status', o.payment_status);
  end if;
  select * into o from public.gift_orders where id = p_order for update;
  if not found then raise exception 'Ordine non trovato'; end if;
  if p_amount is null or p_amount <> o.total_cents - o.paid_cents then raise exception 'L''importo deve essere quello ancora da pagare: %', public._eur(o.total_cents - o.paid_cents); end if;
  insert into public.payment_events(gift_order_id, kind, amount_cents, reference, idempotency_key) values (o.id, 'pagamento', p_amount, ref, k);
  select * into h from public.slot_holds where version_id = o.quote_version_id for update;
  update public.gift_orders set paid_cents = paid_cents + p_amount, payment_status = 'pagato', paid_at = now() where id = o.id;
  insert into public.fulfillment_events(gift_order_id, kind, reason) values (o.id, 'pagamento', 'Pagamento registrato: ' || ref);
  if o.fulfillment_status = 'annullato' then
    update public.gift_orders set exception = 'pagato_dopo_annullo' where id = o.id;
  elsif h.status = 'attiva' and h.expires_at > now() then
    update public.slot_holds set status = 'confermata' where id = h.id;
    update public.gift_orders set fulfillment_status = 'confermato', exception = null where id = o.id;
    insert into public.fulfillment_events(gift_order_id, kind, from_status, to_status, reason) values (o.id, 'stato', 'da_confermare', 'confermato', 'Pagato entro la scadenza');
    perform public._outbox('pagato-' || o.id, 'whatsapp', 'acquirente', 'Pagamento ricevuto',
      'Pagamento ricevuto per ' || o.code || ': il regalo è confermato per il ' || to_char(o.day, 'DD/MM') || '. — MicioShop', 'gift_order', o.id);
  else
    -- pagato dopo la scadenza della prenotazione: nessuna promessa automatica, va in coda eccezioni
    update public.gift_orders set exception = 'pagamento_dopo_scadenza' where id = o.id;
    insert into public.fulfillment_events(gift_order_id, kind, reason) values (o.id, 'eccezione', 'Pagamento arrivato dopo la scadenza della prenotazione');
  end if;
  perform public._audit('gift_order', o.id, 'pagato', jsonb_build_object('amount', p_amount, 'ref', ref));
  select * into o from public.gift_orders where id = o.id;
  return jsonb_build_object('payment_status', o.payment_status, 'fulfillment_status', o.fulfillment_status, 'exception', o.exception);
end $$;

-- eccezione "pagato dopo la scadenza": conferma solo se la fascia è ancora libera, altrimenti nuova data o rimborso
create or replace function public.gift_resolve_exception(p_order uuid, p_action text, p_reason text, p_day date default null, p_band text default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.gift_orders; why text := public._clean_text(p_reason, 300); d date; b text;
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  if why is null then raise exception 'Scrivi come hai risolto con il cliente'; end if;
  select * into o from public.gift_orders where id = p_order for update;
  if o.exception is null then raise exception 'Nessuna eccezione da risolvere'; end if;
  if p_action = 'conferma' then
    if o.payment_status <> 'pagato' then raise exception 'L''ordine non risulta pagato'; end if;
    d := coalesce(p_day, o.day); b := coalesce(p_band, o.band);
    perform pg_advisory_xact_lock(hashtext('slot|' || lower(o.zone) || '|' || d || '|' || b));
    if not public._gday_ok(o.zone, d) or public._slot_left(o.zone, d, b, o.quote_version_id) <= 0 then raise exception 'Fascia non disponibile: scegline un''altra o rimborsa'; end if;
    update public.slot_holds set status = 'confermata', day = d, band = b where version_id = o.quote_version_id;
    update public.gift_orders set exception = null, fulfillment_status = 'confermato', day = d, band = b where id = o.id;
    insert into public.fulfillment_events(gift_order_id, kind, from_status, to_status, reason) values (o.id, 'stato', o.fulfillment_status, 'confermato', 'Eccezione risolta: ' || why);
  elsif p_action = 'chiudi' then
    update public.gift_orders set exception = null where id = o.id;
    insert into public.fulfillment_events(gift_order_id, kind, reason) values (o.id, 'eccezione', 'Chiusa: ' || why);
  else raise exception 'Azione non valida';
  end if;
  perform public._audit('gift_order', o.id, 'eccezione_risolta', jsonb_build_object('azione', p_action, 'motivo', why));
  select * into o from public.gift_orders where id = o.id;
  return to_jsonb(o) - 'snapshot';
end $$;

create or replace function public.gift_refund(p_order uuid, p_amount bigint, p_reason text, p_key text) returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.gift_orders; why text := public._clean_text(p_reason, 300); k text := nullif(btrim(coalesce(p_key, '')), '');
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  if why is null then raise exception 'La motivazione del rimborso è obbligatoria'; end if;
  if k is null then raise exception 'Chiave di idempotenza mancante'; end if;
  if exists (select 1 from public.payment_events where idempotency_key = k) then
    select * into o from public.gift_orders where id = p_order; return jsonb_build_object('gia_registrato', true, 'refunded_cents', o.refunded_cents); end if;
  select * into o from public.gift_orders where id = p_order for update;
  if p_amount is null or p_amount <= 0 then raise exception 'Importo non valido'; end if;
  if o.refunded_cents + p_amount > o.paid_cents then raise exception 'Non puoi rimborsare più di quanto incassato (resta %)', public._eur(o.paid_cents - o.refunded_cents); end if;
  insert into public.payment_events(gift_order_id, kind, amount_cents, reason, idempotency_key) values (o.id, 'rimborso', p_amount, why, k);
  update public.gift_orders set refunded_cents = refunded_cents + p_amount,
    payment_status = case when refunded_cents + p_amount = paid_cents then 'rimborsato' else 'parzialmente_rimborsato' end where id = o.id;
  insert into public.fulfillment_events(gift_order_id, kind, reason) values (o.id, 'rimborso', public._eur(p_amount) || ' · ' || why);
  perform public._audit('gift_order', o.id, 'rimborso', jsonb_build_object('amount', p_amount, 'motivo', why));
  select * into o from public.gift_orders where id = o.id;
  return jsonb_build_object('payment_status', o.payment_status, 'refunded_cents', o.refunded_cents);
end $$;

create or replace function public.gift_order_transition(p_order uuid, p_to text, p_reason text default null, p_override boolean default false) returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.gift_orders; why text := public._clean_text(p_reason, 300); ok boolean;
begin
  select * into o from public.gift_orders where id = p_order for update;
  if not found then raise exception 'Ordine non trovato'; end if;
  if not (public.is_manager() or (public.my_role() = 'autista' and o.driver_id = auth.uid() and p_to = 'in_consegna')) then raise exception 'Permesso negato'; end if;
  ok := case o.fulfillment_status
    when 'da_confermare' then p_to in ('confermato','annullato')
    when 'confermato' then p_to in ('in_preparazione','annullato')
    when 'in_preparazione' then p_to in ('pronto_ritiro','in_consegna','annullato')
    when 'pronto_ritiro' then p_to in ('in_consegna','annullato')
    when 'consegna_fallita' then p_to in ('in_consegna','annullato')
    else false end;
  if not ok then raise exception 'Passaggio non consentito: da % a %', o.fulfillment_status, p_to; end if;
  if p_to = 'confermato' and (o.payment_status <> 'pagato' or o.exception is not null) and not (p_override and why is not null) then
    raise exception 'Si conferma solo un ordine pagato (o con eccezione per motivo scritto)'; end if;
  if p_to = 'in_preparazione' and o.payment_status <> 'pagato' and not (p_override and why is not null) then
    raise exception 'Non si prepara prima del pagamento: per un''eccezione scrivi il motivo'; end if;
  if p_to = 'annullato' and why is null then raise exception 'La motivazione dell''annullamento è obbligatoria'; end if;
  update public.gift_orders set fulfillment_status = p_to where id = o.id;
  if p_to = 'annullato' then
    update public.slot_holds set status = 'rilasciata' where version_id = o.quote_version_id;
    update public.partner_orders set status = 'annullato' where gift_order_id = o.id and status in ('richiesto','accettato','pronto');
  end if;
  insert into public.fulfillment_events(gift_order_id, kind, from_status, to_status, reason) values (o.id, 'stato', o.fulfillment_status, p_to, why);
  perform public._audit('gift_order', o.id, 'stato', jsonb_build_object('da', o.fulfillment_status, 'a', p_to, 'override', p_override, 'motivo', why));
  return jsonb_build_object('fulfillment_status', p_to);
end $$;

create or replace function public.gift_delivery_attempt(p_order uuid, p_outcome text, p_note text default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.gift_orders; to_st text;
begin
  select * into o from public.gift_orders where id = p_order for update;
  if not found then raise exception 'Ordine non trovato'; end if;
  if not (public.is_manager() or (public.my_role() = 'autista' and o.driver_id = auth.uid())) then raise exception 'Permesso negato'; end if;
  if o.fulfillment_status <> 'in_consegna' then raise exception 'Prima metti l''ordine «in consegna»'; end if;
  if p_outcome not in ('consegnato','destinatario_assente','indirizzo_errato','rifiutato','altro') then raise exception 'Esito non valido'; end if;
  if p_outcome <> 'consegnato' and public._clean_text(p_note, 300) is null then raise exception 'Scrivi cosa è successo'; end if;
  insert into public.delivery_attempts(gift_order_id, outcome, note, driver_id) values (o.id, p_outcome, public._clean_text(p_note, 300), auth.uid());
  to_st := case when p_outcome = 'consegnato' then 'consegnato' else 'consegna_fallita' end;
  update public.gift_orders set fulfillment_status = to_st where id = o.id;
  insert into public.fulfillment_events(gift_order_id, kind, from_status, to_status, reason) values (o.id, 'consegna', 'in_consegna', to_st, coalesce(public._clean_text(p_note, 300), p_outcome));
  return jsonb_build_object('fulfillment_status', to_st);
end $$;

create or replace function public.gift_assign_driver(p_order uuid, p_driver uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  if p_driver is not null and not exists (select 1 from public.profiles where id = p_driver and active) then raise exception 'Autista non valido'; end if;
  update public.gift_orders set driver_id = p_driver where id = p_order;
  perform public._audit('gift_order', p_order, 'autista', jsonb_build_object('driver', p_driver));
end $$;

create or replace function public.gift_order_note(p_order uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  update public.gift_orders set internal_notes = coalesce(public._clean_text(p->>'internal_notes', 1000), internal_notes),
    cost_actual_cents = coalesce((p->>'cost_actual_cents')::bigint, cost_actual_cents),
    card_printed = coalesce((p->>'card_printed')::boolean, card_printed) where id = p_order;
end $$;

create or replace function public.gift_partner_order(p_order uuid, p_partner uuid, p_status text, p_cost bigint default null, p_note text default null) returns uuid language plpgsql security definer set search_path = public as $$
declare po public.partner_orders; o public.gift_orders;
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  select * into o from public.gift_orders where id = p_order;
  if p_status not in ('richiesto','accettato','rifiutato','pronto','ritirato','annullato') then raise exception 'Stato non valido'; end if;
  select * into po from public.partner_orders where gift_order_id = p_order and partner_id = p_partner and status <> 'annullato' order by created_at desc limit 1 for update;
  if not found then
    insert into public.partner_orders(gift_order_id, partner_id, status, cost_cents, note, items)
    values (p_order, p_partner, p_status, coalesce(p_cost, 0), public._clean_text(p_note, 300),
      (select coalesce(jsonb_agg(jsonb_build_object('description', i->>'description', 'qty', i->'qty')), '[]') from jsonb_array_elements(o.snapshot->'items') i where i->>'partner_id' = p_partner::text))
    returning * into po;
  else
    update public.partner_orders set status = p_status, cost_cents = coalesce(p_cost, cost_cents), note = coalesce(public._clean_text(p_note, 300), note) where id = po.id returning * into po;
  end if;
  if p_status = 'rifiutato' and o.payment_status = 'pagato' then
    update public.gift_orders set exception = 'partner_rifiuta' where id = p_order;
    insert into public.fulfillment_events(gift_order_id, kind, reason) values (p_order, 'eccezione', 'Il partner ha rifiutato: serve alternativa approvata dal cliente o rimborso');
  end if;
  insert into public.fulfillment_events(gift_order_id, kind, to_status, reason) values (p_order, 'partner', p_status, (select name from public.partners where id = p_partner));
  return po.id;
end $$;

create or replace function public.outbox_set(p_id uuid, p_status text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  if p_status not in ('inviato_manualmente','annullato','bozza') then raise exception 'Stato non valido'; end if;
  update public.notification_outbox set status = p_status, sent_at = case when p_status = 'inviato_manualmente' then now() end, sent_by = case when p_status = 'inviato_manualmente' then auth.uid() end where id = p_id;
end $$;

-- ===================== autista: solo le proprie consegne, niente prezzi né biglietto =====================
create or replace function public.driver_gift_jobs(p_day date) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'code', o.code, 'day', o.day, 'band_label', o.snapshot->'delivery'->>'band_label', 'zone', o.zone,
      'status', o.fulfillment_status, 'recipient', (o.snapshot->'recipient') - 'discreet'::text,
      'pickups', (select coalesce(jsonb_agg(jsonb_build_object('partner', pa.name, 'address', coalesce(pa.pickup_address, pa.address), 'status', po.status)), '[]')
                  from public.partner_orders po join public.partners pa on pa.id = po.partner_id where po.gift_order_id = o.id and po.status <> 'annullato'),
      'items', (select coalesce(jsonb_agg(jsonb_build_object('description', i->>'description', 'qty', i->'qty')), '[]') from jsonb_array_elements(o.snapshot->'items') i where i->>'kind' in ('offerta','opzione','confezione'))
    ) order by o.band, o.code), '[]')
  from public.gift_orders o
  where o.day = p_day and o.fulfillment_status not in ('da_confermare','annullato')
    and (public.is_manager() or (public.my_role() = 'autista' and o.driver_id = auth.uid()))
$$;

-- ===================== cruscotto =====================
create or replace function public.gift_dashboard(p_month date default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare m0 date := date_trunc('month', coalesce(p_month, public._rome_today()))::date; m1 date := (date_trunc('month', coalesce(p_month, public._rome_today())) + interval '1 month')::date;
  t date := public._rome_today(); res jsonb;
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  select jsonb_build_object(
    'richieste_nuove', (select count(*) from public.gift_requests where status in ('nuova','in_lavorazione')),
    'bozze_da_inviare', (select count(*) from public.quote_versions where status = 'bozza'),
    'preventivi_in_scadenza', (select count(*) from public.quote_versions where status = 'pronto' and valid_until between now() and now() + interval '12 hours'),
    'in_attesa_pagamento', (select count(*) from public.gift_orders where payment_status = 'in_attesa' and fulfillment_status <> 'annullato'),
    'da_preparare', (select count(*) from public.gift_orders where payment_status = 'pagato' and fulfillment_status = 'confermato'),
    'consegne_oggi', (select count(*) from public.gift_orders where day = t and fulfillment_status not in ('annullato','da_confermare')),
    'ritardi', (select count(*) from public.gift_orders where day < t and fulfillment_status not in ('consegnato','annullato')),
    'eccezioni', (select count(*) from public.gift_orders where exception is not null),
    'rimborsi_da_fare', (select count(*) from public.gift_orders where fulfillment_status = 'annullato' and paid_cents > refunded_cents),
    'partner_da_confermare', (select count(*) from public.partner_orders po join public.gift_orders o on o.id = po.gift_order_id where po.status = 'richiesto' and o.day <= t + 2),
    'bozze_messaggi', (select count(*) from public.notification_outbox where status = 'bozza'),
    'mese', jsonb_build_object('da', m0,
      'incassi_lordi', (select coalesce(sum(case when kind = 'pagamento' then amount_cents when kind = 'rimborso' then -amount_cents else 0 end), 0) from public.payment_events where at >= m0 and at < m1),
      'ricavi_netti', (select coalesce(sum(round(o.net_cents * (o.paid_cents - o.refunded_cents)::numeric / nullif(o.total_cents, 0))), 0) from public.gift_orders o where o.paid_at >= m0 and o.paid_at < m1),
      'costi', (select coalesce(sum(coalesce(o.cost_actual_cents, o.cost_est_cents)), 0) from public.gift_orders o where o.paid_at >= m0 and o.paid_at < m1 and o.fulfillment_status <> 'annullato'),
      'ordini_pagati', (select count(*) from public.gift_orders o where o.paid_at >= m0 and o.paid_at < m1))) into res;
  res := jsonb_set(res, '{mese,margine}', to_jsonb((res->'mese'->>'ricavi_netti')::bigint - (res->'mese'->>'costi')::bigint));
  return res;
end $$;

-- ===================== pulizia automatica: prenotazioni e proposte scadute =====================
create or replace function public.gift_housekeeping() returns jsonb language plpgsql security definer set search_path = public as $$
declare a int; b int; c int;
begin
  if auth.uid() is not null and not public.is_manager() then raise exception 'Permesso negato'; end if;
  -- libera le fasce prenotate e non pagate in tempo (mai quelle di un ordine pagato)
  with x as (update public.slot_holds h set status = 'rilasciata' where h.status = 'attiva' and h.expires_at < now()
       and not exists (select 1 from public.gift_orders o where o.quote_version_id = h.version_id and o.payment_status = 'pagato') returning h.version_id)
  select count(*) into a from x;
  update public.gift_orders o set exception = 'scadenza_pagamento' where o.payment_status = 'in_attesa' and o.exception is null and o.fulfillment_status = 'da_confermare'
    and o.pay_deadline < now();
  get diagnostics b = row_count;
  with y as (update public.quote_versions set status = 'scaduto' where status = 'pronto' and valid_until < now() returning quote_id)
  select count(*) into c from y;
  update public.quotes q set status = 'scaduto' where status = 'pronto' and not exists (select 1 from public.quote_versions v where v.quote_id = q.id and v.status = 'pronto');
  return jsonb_build_object('fasce_liberate', a, 'ordini_scaduti', b, 'preventivi_scaduti', c);
end $$;
select cron.schedule('regali-pulizia', '*/10 * * * *', 'select public.gift_housekeeping()');

-- ===================== permessi di esecuzione =====================
-- funzioni interne che scrivono: mai richiamabili da fuori
revoke execute on function public._quote_autobuild(uuid), public._hit(text, int, interval), public._audit(text, uuid, text, jsonb),
  public._outbox(text, text, text, text, text, text, uuid), public._quote_totals(uuid), public.gift_housekeeping() from public, anon, authenticated;
-- funzioni dello staff: niente accesso anonimo (dentro controllano comunque il ruolo)
revoke execute on function public.gift_quote_build(uuid, jsonb), public.gift_quote_send(uuid, text), public.gift_set_paylink(uuid, text),
  public.gift_mark_paid(uuid, bigint, text, text), public.gift_resolve_exception(uuid, text, text, date, text), public.gift_refund(uuid, bigint, text, text),
  public.gift_order_transition(uuid, text, text, boolean), public.gift_delivery_attempt(uuid, text, text), public.gift_assign_driver(uuid, uuid),
  public.gift_order_note(uuid, jsonb), public.gift_partner_order(uuid, uuid, text, bigint, text), public.outbox_set(uuid, text),
  public.driver_gift_jobs(date), public.gift_dashboard(date) from public, anon;
grant execute on function public.gift_quote_build(uuid, jsonb), public.gift_quote_send(uuid, text), public.gift_set_paylink(uuid, text),
  public.gift_mark_paid(uuid, bigint, text, text), public.gift_resolve_exception(uuid, text, text, date, text), public.gift_refund(uuid, bigint, text, text),
  public.gift_order_transition(uuid, text, text, boolean), public.gift_delivery_attempt(uuid, text, text), public.gift_assign_driver(uuid, uuid),
  public.gift_order_note(uuid, jsonb), public.gift_partner_order(uuid, uuid, text, bigint, text), public.outbox_set(uuid, text),
  public.driver_gift_jobs(date), public.gift_dashboard(date) to authenticated;
grant execute on function public.gift_config(), public.gift_catalog(), public.gift_suggest(jsonb), public.gift_request_create(jsonb),
  public.quote_view(text), public.quote_accept(text, jsonb), public.gift_track(text), public.my_gifts() to anon, authenticated;
