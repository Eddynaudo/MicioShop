-- 20 · Regali: richiesta più completa e idee libere dell'assistente
-- · via/frazione, tipo di luogo e accesso obbligatori per organizzare il giro
-- · "Raccontaci chi è" e il racconto dell'occasione obbligatori (servono all'assistente e allo staff)
-- · budget facoltativo ("avevi un'idea di prezzo?"): il prezzo lo decide lo staff; senza indicazione budget_cents = 2147483647 e budget_indicato = false
-- · le idee dell'assistente sono idee, non offerte: niente prezzo né disponibilità; lo staff le valuta e le trasforma in proposta

alter table public.gift_requests add column if not exists place_type text check (place_type in ('casa','condominio','casa_indipendente','attivita','ufficio','altro'));
alter table public.gift_requests add column if not exists access_notes text;
alter table public.gift_requests add column if not exists story text;
alter table public.gift_requests add column if not exists budget_indicato boolean not null default true;
alter table public.gift_requests add column if not exists ai_ideas jsonb;
alter table public.gift_requests add column if not exists chosen_idea jsonb;

-- pulizia delle idee che arrivano dal browser (max 6, solo testo)
create or replace function private._ideas(p jsonb) returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'title', public._clean_text(x->>'title', 80), 'description', public._clean_text(x->>'description', 400),
      'why', public._clean_text(x->>'why', 200), 'category', public._clean_text(x->>'category', 20), 'partner', public._clean_text(x->>'partner', 80)))), '[]')
  from (select x from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]' end) x
        where jsonb_typeof(x) = 'object' and public._clean_text(x->>'title', 80) is not null limit 6) t
$$;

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
  -- budget facoltativo: senza indicazione (o oltre il massimo automatico) non filtra per prezzo
  begin budget := round(nullif(p->>'budget_cents', '')::numeric)::int; exception when others then budget := null; end;
  if budget is null or budget <= 0 or budget > coalesce((c->>'budgetMaxCent')::int, 100000) then budget := 2147483647; end if;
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
    score := score * 100 + case when budget = 2147483647 then 0 else (total * 100 / budget)::int end;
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
  -- budget facoltativo: il prezzo lo decide lo staff; senza indicazione non c'è tetto
  begin v_budget := round(nullif(p->>'budget_cents', '')::numeric)::int; exception when others then v_budget := null; end;
  if v_budget is not null and v_budget <= 0 then v_budget := null; end if;
  if public._clean_text(p->>'address_area', 80) is null then raise exception 'Scrivi la via o la frazione: ci serve per organizzare il giro'; end if;
  if coalesce(p->>'place_type', '') not in ('casa','condominio','casa_indipendente','attivita','ufficio','altro') then raise exception 'Indica il tipo di luogo della consegna'; end if;
  if length(coalesce(public._clean_text(p->>'occasion_note', 600), '')) < 15 then raise exception 'Raccontaci qualcosa in più sull''occasione (almeno una frase)'; end if;
  if length(coalesce(public._clean_text(p->>'story', 800), '')) < 20 then raise exception 'Raccontaci chi è la persona che riceve il regalo (almeno una frase)'; end if;
  if public._clean_text(p->'buyer'->>'name', 120) is null then raise exception 'Scrivi il tuo nome'; end if;
  if v_phone is null or length(regexp_replace(v_phone, '\D', '', 'g')) < 6 then raise exception 'Scrivi il tuo cellulare: ti contattiamo solo per questo regalo'; end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email non valida'; end if;
  if public._clean_text(p->'recipient'->>'name', 120) is null or public._clean_text(p->'recipient'->>'address', 300) is null then
    raise exception 'Scrivi nome e indirizzo di chi riceve il regalo'; end if;
  if card is not null and not coalesce((p->'card'->>'approved')::boolean, false) then raise exception 'Conferma il testo del biglietto prima di inviare'; end if;
  perform private._hit('req:' || regexp_replace(v_phone, '\D', '', 'g'), 5, interval '1 hour');
  perform private._hit('req:all', 60, interval '10 minutes');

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
    billing, consent_terms_at, consent_privacy_at, consent_marketing, place_type, access_notes, story, budget_indicato, ai_ideas, chosen_idea)
  values (z->>'comune', public._clean_text(p->>'address_area', 80), d, v_band, public._clean_text(p->>'relation', 30), public._clean_text(p->>'age_band', 20),
    coalesce(public._clean_text(p->>'occasion', 30), 'solo_pensiero'), public._clean_text(p->>'occasion_note', 600), coalesce(v_budget, 2147483647),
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
    now(), now(), coalesce((p->>'accept_marketing')::boolean, false),
    p->>'place_type', public._clean_text(p->>'access_notes', 300), public._clean_text(p->>'story', 800), v_budget is not null,
    private._ideas(p->'ai_ideas'), (select x from jsonb_array_elements(private._ideas(jsonb_build_array(p->'chosen_idea'))) x limit 1))
  returning * into req;

  perform private._audit('gift_request', req.id, 'creata', jsonb_build_object('offer', o.code, 'state', st));
  perform private._outbox('req-ricevuta-' || req.id, 'whatsapp', 'acquirente', 'Richiesta ' || req.code,
    'Ciao ' || split_part(req.buyer_name, ' ', 1) || ', abbiamo ricevuto la tua richiesta di regalo ' || req.code || ' per il ' || to_char(req.day, 'DD/MM') ||
    '. Verifichiamo disponibilità e prezzo finale e ti mandiamo la proposta da confermare. Nessun pagamento finché non la approvi. — MicioShop', 'gift_request', req.id);
  -- se ha scelto un'offerta acquistabile subito, prepara la bozza di preventivo: lo staff la controlla e la invia
  if o.id is not null and st = 'pronto' then perform private._quote_autobuild(req.id); end if;
  return jsonb_build_object('code', req.code, 'token', req.token);
end $$;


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
      'occasion', r.occasion, 'budget_cents', case when r.budget_indicato then r.budget_cents end, 'recipient_name', r.recipient_name, 'created_at', r.created_at),
    'quote', case when v.id is not null then jsonb_build_object('token', v.token, 'status', case when v.status = 'pronto' and v.valid_until < now() then 'scaduto' else v.status end,
      'gross_cents', v.gross_cents, 'valid_until', v.valid_until, 'version', v.version) end,
    'order', case when o.id is not null then jsonb_build_object('code', o.code, 'token', o.token, 'payment_status', o.payment_status, 'fulfillment_status', o.fulfillment_status,
      'pay_link', case when o.payment_status in ('in_attesa','fallito') and o.fulfillment_status <> 'annullato' then o.pay_link end, 'pay_deadline', o.pay_deadline,
      'total_cents', o.total_cents, 'vat_cents', o.vat_cents, 'day', o.day, 'band_label', o.snapshot->'delivery'->>'band_label', 'items', o.snapshot->'items',
      'exception', o.exception is not null) end);
end $$;


-- negozi partner per l'assistente (solo la funzione server): servono a proporre idee realizzabili vicino
create or replace function public.ai_partners() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then raise exception 'Permesso negato'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'kind', kind, 'categories', categories, 'zones', zones,
      'address', coalesce(pickup_address, address), 'notes', left(notes, 300), 'status', agreement_status) order by name), '[]')
    from public.partners where agreement_status in ('attivo','in_trattativa','da_verificare'));
end $$;

-- contesto per l'aiuto allo staff: ora con racconto, luogo, idee e negozi partner (sempre senza contatti)
create or replace function public.ai_staff_context(p_request uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.gift_requests;
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  select * into r from public.gift_requests where id = p_request;
  if not found then raise exception 'Richiesta non trovata'; end if;
  return jsonb_build_object(
    'request', jsonb_build_object('code', r.code, 'occasion', r.occasion, 'relation', r.relation, 'age_band', r.age_band,
       'budget_cents', case when r.budget_indicato then r.budget_cents end, 'zone', r.zone, 'day', r.day, 'band', r.band, 'place_type', r.place_type,
       'prefs', r.prefs, 'story', r.story, 'buyer_first_name', split_part(r.buyer_name, ' ', 1), 'recipient_first_name', split_part(r.recipient_name, ' ', 1),
       'occasion_note', r.occasion_note, 'staff_notes', r.staff_notes, 'card_text', r.card_text, 'status', r.status,
       'ai_ideas', r.ai_ideas, 'chosen_idea', r.chosen_idea),
    'catalog', public.gift_catalog(),
    'partners', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'kind', kind, 'categories', categories, 'zones', zones, 'address', coalesce(pickup_address, address), 'notes', left(notes, 300))), '[]')
                 from public.partners where agreement_status in ('attivo','in_trattativa','da_verificare')));
end $$;
