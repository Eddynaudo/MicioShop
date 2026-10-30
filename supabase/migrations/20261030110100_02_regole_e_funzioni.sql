-- MicioShop · 02 · Regole automatiche, registro non modificabile, zone e giorni di consegna,
-- ordini, abbonamenti, funzioni per cliente e staff, report mensile.

-- ===== CHI STA AGENDO =====
create or replace function public.actor() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(
    (select jsonb_build_object('id', id, 'role', role, 'name', name) from public.profiles where id = auth.uid()),
    jsonb_build_object('id', null,
      'role', coalesce(nullif(current_setting('app.actor_role', true), ''), 'sistema'),
      'name', nullif(current_setting('app.actor_name', true), '')))
$$;

create or replace function public._settings() returns jsonb language sql stable security definer set search_path = public as
$$ select coalesce((select data from public.settings where id = 1), '{}'::jsonb) $$;

-- ===== ZONE E GIORNI DI CONSEGNA =====
-- settings.data.zone = [{"comune":"Chiavari","cap":["16043"],"giorni":[3,5]}, ...]  (giorni: 1 = lunedì ... 7 = domenica)
create or replace function public.zone_of(p_city text) returns jsonb language sql stable security definer set search_path = public as $$
  select z from jsonb_array_elements(coalesce(public._settings()->'zone', '[]')) z
  where lower(z->>'comune') = lower(trim(coalesce(p_city, ''))) limit 1
$$;

-- Prima data utile da p_from in poi nei giorni del comune, saltando i giorni di chiusura
create or replace function public._zone_date(p_city text, p_from date) returns date language sql stable security definer set search_path = public as $$
  select d::date from generate_series(p_from::timestamp, (p_from + 70)::timestamp, interval '1 day') d
  where extract(isodow from d)::int in (select (jsonb_array_elements_text(coalesce(public.zone_of(p_city)->'giorni', '[]')))::int)
    and not (coalesce(public._settings()->'chiusure', '[]') ? to_char(d, 'YYYY-MM-DD'))
  order by d limit 1
$$;

-- Ordini entro l'ora limite (default 12:00) → da domani; dopo → da dopodomani
create or replace function public.earliest_date() returns date language sql stable security definer set search_path = public as $$
  select (now() at time zone 'Europe/Rome')::date
    + case when extract(hour from now() at time zone 'Europe/Rome') < coalesce((public._settings()->>'oraLimite')::int, 12) then 1 else 2 end
$$;

create or replace function public.delivery_dates(p_city text, p_count int default 6) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare d date; res jsonb := '[]'; i int := 0;
begin
  if public.zone_of(p_city) is null then raise exception 'Il comune scelto non è tra quelli serviti'; end if;
  d := public._zone_date(p_city, public.earliest_date());
  while d is not null and i < least(greatest(coalesce(p_count, 6), 1), 12) loop
    res := res || to_jsonb(to_char(d, 'YYYY-MM-DD'));
    i := i + 1;
    d := public._zone_date(p_city, d + 1);
  end loop;
  return res;
end $$;

-- ===== GUARDIA SUGLI ORDINI =====
create or replace function public.orders_before_insert() returns trigger language plpgsql set search_path = public as $$
begin
  new.status := 'nuovo'; new.history := jsonb_build_object('nuovo', now());
  new.created_at := now(); new.updated_at := now();
  new.delivered_at := null; new.closed_at := null; new.status_reason := null;
  new.customer_dispute := null; new.customer_dispute_at := null;
  return new;
end $$;

-- Importi, codice e dati del cliente non si toccano; gli stati seguono un percorso preciso;
-- annullo e rimborso richiedono una motivazione; l'autista può solo partire, consegnare o segnalare il mancato recapito.
create or replace function public.orders_guard() returns trigger language plpgsql set search_path = public as $$
declare ok boolean; r text := public.my_role(); cust boolean := coalesce(current_setting('app.customer_action', true), '') = '1';
begin
  if new.id <> old.id or new.code <> old.code or new.token <> old.token or new.source <> old.source
     or new.subtotal <> old.subtotal or new.discount <> old.discount or new.delivery_fee <> old.delivery_fee or new.total <> old.total
     or new.vat_rate <> old.vat_rate or new.taxable <> old.taxable or new.vat_amount <> old.vat_amount
     or new.coupon_code is distinct from old.coupon_code or new.payment <> old.payment
     or new.customer_name <> old.customer_name or new.phone <> old.phone or new.city <> old.city or new.zip <> old.zip
     or new.subscription_id is distinct from old.subscription_id or new.created_at <> old.created_at or new.created_by is distinct from old.created_by then
    raise exception 'I dati economici e identificativi di un ordine non si possono modificare';
  end if;
  if r = 'autista' and (new.delivery_date <> old.delivery_date or new.driver_id is distinct from old.driver_id
     or new.address <> old.address or new.address_notes is distinct from old.address_notes or new.notes is distinct from old.notes) then
    raise exception 'L''autista può solo aggiornare lo stato della consegna';
  end if;
  if new.delivery_date <> old.delivery_date then
    if old.status not in ('nuovo','confermato') then raise exception 'La data si può cambiare solo prima della partenza'; end if;
    if new.delivery_date < (now() at time zone 'Europe/Rome')::date then raise exception 'La data di consegna è nel passato'; end if;
  end if;
  new.updated_at := now();
  new.history := old.history;
  new.delivered_at := old.delivered_at;
  new.closed_at := old.closed_at;
  if not cust then
    new.customer_dispute := old.customer_dispute; new.customer_dispute_at := old.customer_dispute_at;
  end if;
  if new.status <> old.status then
    ok := case old.status
      when 'nuovo' then new.status in ('confermato','annullato')
      when 'confermato' then new.status in ('in_consegna','consegnato','annullato')
      when 'in_consegna' then new.status in ('consegnato','confermato','annullato')
      when 'consegnato' then new.status = 'rimborsato'
      else false end;
    if not ok then raise exception 'Passaggio di stato non consentito: % -> %', old.status, new.status; end if;
    if r = 'autista' and not ((old.status = 'confermato' and new.status = 'in_consegna')
                             or (old.status = 'in_consegna' and new.status in ('consegnato','confermato'))) then
      raise exception 'L''autista può solo partire, consegnare o segnalare una consegna non riuscita';
    end if;
    if old.status = 'in_consegna' and new.status = 'confermato'
       and (length(trim(coalesce(new.delivery_note, ''))) < 3 or new.delivery_note is not distinct from old.delivery_note) then
      raise exception 'Scrivi perché la consegna non è riuscita';
    end if;
    if new.status in ('annullato','rimborsato') then
      if length(trim(coalesce(new.status_reason, ''))) < 5 then raise exception 'Serve una motivazione di almeno 5 caratteri'; end if;
      new.closed_at := now();
      new.payment_status := case when old.payment_status in ('pagato','incassato') then 'rimborsato' else old.payment_status end;
    else
      new.status_reason := old.status_reason;
      new.payment_status := old.payment_status;
    end if;
    if new.status = 'consegnato' then
      new.delivered_at := now(); new.closed_at := now();
      if old.payment_status = 'da_incassare' then new.payment_status := 'incassato'; end if;
    end if;
    new.history := old.history || jsonb_build_object(new.status, now());
  else
    new.status_reason := old.status_reason;
    new.payment_status := old.payment_status;
  end if;
  return new;
end $$;

-- Ogni passaggio rilevante finisce nel registro (chi, cosa, quando, perché)
create or replace function public.orders_log() returns trigger language plpgsql security definer set search_path = public as $$
declare a jsonb := public.actor(); aid uuid := (a->>'id')::uuid; arole text := a->>'role'; aname text := a->>'name';
begin
  if tg_op = 'INSERT' then
    insert into public.order_events(order_id, actor_id, actor_role, actor_name, action, to_status, details)
    values (new.id, aid, arole, coalesce(aname, new.customer_name), 'ordine creato', 'nuovo',
      jsonb_build_object('codice', new.code, 'origine', new.source, 'totale', new.total, 'imponibile', new.taxable, 'iva', new.vat_amount,
        'pagamento', new.payment, 'stato_pagamento', new.payment_status, 'consegna', new.delivery_date, 'comune', new.city));
    return new;
  end if;
  if new.status <> old.status then
    insert into public.order_events(order_id, actor_id, actor_role, actor_name, action, from_status, to_status, reason, details)
    values (new.id, aid, arole, aname,
      case when old.status = 'in_consegna' and new.status = 'confermato' then 'consegna non riuscita' else 'cambio stato' end,
      old.status, new.status,
      case when new.status in ('annullato','rimborsato') then new.status_reason
           when old.status = 'in_consegna' and new.status = 'confermato' then new.delivery_note end,
      jsonb_build_object('stato_pagamento', new.payment_status));
    -- un ordine annullato prima della consegna rimette i prodotti in magazzino
    if new.status = 'annullato' then
      update public.products p set stock = p.stock + i.qty
      from (select product_id, sum(qty)::int qty from public.order_items where order_id = new.id group by product_id) i
      where p.id = i.product_id;
    end if;
  end if;
  if new.driver_id is distinct from old.driver_id then
    insert into public.order_events(order_id, actor_id, actor_role, actor_name, action, details)
    values (new.id, aid, arole, aname, case when new.driver_id is null then 'consegna tolta all''autista' else 'consegna assegnata' end,
      jsonb_build_object('autista', (select name from public.profiles where id = new.driver_id)));
  end if;
  if new.delivery_date <> old.delivery_date then
    insert into public.order_events(order_id, actor_id, actor_role, actor_name, action, details)
    values (new.id, aid, arole, aname, 'data di consegna cambiata', jsonb_build_object('da', old.delivery_date, 'a', new.delivery_date));
  end if;
  if new.customer_dispute is not null and old.customer_dispute is null then
    insert into public.order_events(order_id, actor_id, actor_role, actor_name, action, reason)
    values (new.id, aid, arole, aname, 'problema segnalato dal cliente', new.customer_dispute);
  end if;
  return new;
end $$;

create or replace function public.block_change() returns trigger language plpgsql set search_path = public as $$
begin raise exception '%', tg_argv[0]; end $$;

create or replace function public.touch_updated() returns trigger language plpgsql set search_path = public as
$$ begin new.updated_at := now(); return new; end $$;

create trigger orders_bi before insert on public.orders for each row execute function public.orders_before_insert();
create trigger orders_bu before update on public.orders for each row execute function public.orders_guard();
create trigger orders_ai after insert on public.orders for each row execute function public.orders_log();
create trigger orders_au after update on public.orders for each row execute function public.orders_log();
create trigger orders_no_delete before delete on public.orders for each row execute function public.block_change('Gli ordini non si cancellano: annullali o rimborsali con una motivazione');
create trigger items_locked before update or delete on public.order_items for each row execute function public.block_change('Le righe di un ordine non si possono modificare');
create trigger events_locked before update or delete on public.order_events for each row execute function public.block_change('Il registro degli ordini non si può modificare');
create trigger subs_no_delete before delete on public.subscriptions for each row execute function public.block_change('Gli abbonamenti non si cancellano: annullali');
create trigger products_touch before update on public.products for each row execute function public.touch_updated();
create trigger settings_touch before update on public.settings for each row execute function public.touch_updated();

-- ===== ORDINE E ABBONAMENTO COME JSON (uso interno) =====
create or replace function public.order_json(p_id uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select to_jsonb(o) || jsonb_build_object(
    'items', coalesce((select jsonb_agg(to_jsonb(i) order by i.name) from public.order_items i where i.order_id = o.id), '[]'),
    'driver', (select jsonb_build_object('name', p.name) from public.profiles p where p.id = o.driver_id),
    'subscription_code', (select s.code from public.subscriptions s where s.id = o.subscription_id))
  from public.orders o where o.id = p_id
$$;

create or replace function public.subscription_json(p_id uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select to_jsonb(s) || jsonb_build_object(
    'lines', coalesce((select jsonb_agg(jsonb_build_object('id', x->>'id', 'qty', (x->>'qty')::int,
        'name', p.name, 'brand', p.brand, 'size', p.size, 'price', p.price, 'species', p.species,
        'available', coalesce(p.available, false)) order by p.name)
      from jsonb_array_elements(s.items) x left join public.products p on p.id = x->>'id'), '[]'),
    'last_orders', coalesce((select jsonb_agg(jsonb_build_object('code', o.code, 'delivery_date', o.delivery_date, 'status', o.status, 'total', o.total) order by o.delivery_date desc)
      from (select * from public.orders where subscription_id = s.id order by delivery_date desc limit 5) o), '[]'))
  from public.subscriptions s where s.id = p_id
$$;

create or replace function public._new_code(p_prefix text) returns text language plpgsql volatile security definer set search_path = public as $$
declare v text;
begin
  loop
    v := p_prefix || '-' || (10000 + floor(random() * 90000))::int;
    exit when not exists (select 1 from public.orders where code = v) and not exists (select 1 from public.subscriptions where code = v);
  end loop;
  return v;
end $$;

create or replace function public._clean_pets(p jsonb) returns jsonb language sql immutable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'nome', left(trim(x->>'nome'), 40),
      'specie', case when x->>'specie' = 'cane' then 'cane' else 'gatto' end,
      'note', left(trim(coalesce(x->>'note', '')), 200))), '[]')
  from (select x from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) x
        where coalesce(trim(x->>'nome'), '') <> '' limit 6) t
$$;

-- ===== CREAZIONE ORDINE (uso interno): il server ricalcola prezzi, sconti, consegna e IVA =====
create or replace function public._make_order(p jsonb, p_source text, p_date date, p_sub uuid, p_sub_pct numeric)
returns uuid language plpgsql security definer set search_path = public as $$
declare s jsonb := public._settings(); z jsonb := public.zone_of(p->>'city');
  it jsonb; pr public.products; v_qty int; v_sub numeric := 0; lines jsonb := '[]';
  v_pct numeric := coalesce(p_sub_pct, 0); v_label text; v_coupon public.coupons; v_coupon_code text;
  v_disc numeric; v_fee numeric := 0; v_total numeric; v_rate numeric; v_taxable numeric;
  v_pay text := coalesce(p->>'payment', 'alla_consegna'); v_id uuid; v_code text;
begin
  if z is null then raise exception 'Il comune scelto non è tra quelli serviti'; end if;
  if coalesce(trim(p->>'customer_name'), '') = '' or coalesce(trim(p->>'phone'), '') = '' then raise exception 'Nome e telefono sono obbligatori'; end if;
  if length(regexp_replace(p->>'phone', '\D', '', 'g')) < 6 then raise exception 'Numero di telefono non valido'; end if;
  if coalesce(trim(p->>'address'), '') = '' then raise exception 'L''indirizzo di consegna è obbligatorio'; end if;
  if v_pay not in ('carta_online','alla_consegna') then raise exception 'Metodo di pagamento non valido'; end if;
  if jsonb_typeof(p->'items') <> 'array' or jsonb_array_length(p->'items') = 0 then raise exception 'Il carrello è vuoto'; end if;
  if jsonb_array_length(p->'items') > 40 then raise exception 'Troppi prodotti in un solo ordine'; end if;

  for it in select * from jsonb_array_elements(p->'items') loop
    select * into pr from public.products where id = it->>'id';
    if not found or not pr.available then
      if p_source = 'abbonamento' then continue; end if;
      raise exception 'Un prodotto del carrello non è più disponibile%', coalesce(': ' || pr.name, '');
    end if;
    v_qty := greatest(1, least(20, coalesce((it->>'qty')::int, 1)));
    if p_source <> 'abbonamento' and pr.stock < v_qty then
      raise exception '%: disponibili solo % pezzi', pr.name, greatest(pr.stock, 0);
    end if;
    v_sub := v_sub + pr.price * v_qty;
    lines := lines || jsonb_build_object('id', pr.id, 'qty', v_qty);
  end loop;
  if jsonb_array_length(lines) = 0 then raise exception 'Nessun prodotto disponibile in questa consegna'; end if;
  if p_source <> 'abbonamento' and v_sub < coalesce((s->>'ordineMinimo')::numeric, 0) then
    raise exception 'L''ordine minimo è di % €', to_char(coalesce((s->>'ordineMinimo')::numeric, 0), 'FM999990.00');
  end if;

  if v_pct > 0 then v_label := 'Abbonamento -' || to_char(v_pct, 'FM990.##') || '%'; end if;
  if p_source <> 'abbonamento' and nullif(trim(p->>'coupon'), '') is not null then
    select * into v_coupon from public.coupons where code = upper(trim(p->>'coupon')) and active;
    if not found then raise exception 'Codice sconto non valido'; end if;
    if v_coupon.first_order_only and exists (select 1 from public.orders o
         where regexp_replace(o.phone, '\D', '', 'g') = regexp_replace(p->>'phone', '\D', '', 'g') and o.status <> 'annullato') then
      raise exception 'Il codice % vale solo per il primo ordine', v_coupon.code;
    end if;
    v_pct := v_pct + v_coupon.percent;
    v_coupon_code := v_coupon.code;
    v_label := concat_ws(' + ', v_label, 'Codice ' || v_coupon.code || ' -' || to_char(v_coupon.percent, 'FM990.##') || '%');
  end if;
  v_pct := least(v_pct, 50);
  v_disc := round(v_sub * v_pct / 100, 2);
  if (v_sub - v_disc) < coalesce((s->>'sogliaConsegnaGratis')::numeric, 0) then v_fee := coalesce((s->>'costoConsegna')::numeric, 0); end if;
  v_total := v_sub - v_disc + v_fee;
  v_rate := coalesce((s->>'ivaPercent')::numeric, 22);
  v_taxable := round(v_total / (1 + v_rate / 100), 2);
  v_code := public._new_code('MS');

  insert into public.orders(code, source, customer_name, phone, email, city, zip, address, address_notes, delivery_date,
    subtotal, discount, discount_label, delivery_fee, total, vat_rate, taxable, vat_amount, coupon_code,
    payment, payment_status, card_brand, card_last4, subscription_id, pets, notes, created_by)
  values (v_code, p_source, left(trim(p->>'customer_name'), 120), left(trim(p->>'phone'), 40), nullif(left(trim(coalesce(p->>'email', '')), 200), ''),
    z->>'comune', coalesce(nullif(trim(p->>'zip'), ''), z->'cap'->>0), left(trim(p->>'address'), 300), nullif(left(trim(coalesce(p->>'address_notes', '')), 300), ''),
    p_date, v_sub, v_disc, v_label, v_fee, v_total, v_rate, v_taxable, v_total - v_taxable, v_coupon_code,
    v_pay, case when v_pay = 'carta_online' then 'pagato' else 'da_incassare' end,
    case when v_pay = 'carta_online' then left(p->>'card_brand', 20) end,
    case when v_pay = 'carta_online' then right(coalesce(p->>'card_last4', ''), 4) end,
    p_sub, public._clean_pets(p->'pets'), nullif(left(trim(coalesce(p->>'notes', '')), 500), ''), auth.uid())
  returning id into v_id;

  insert into public.order_items(order_id, product_id, name, brand, size, unit_price, qty)
  select v_id, pr2.id, pr2.name, pr2.brand, pr2.size, pr2.price, (l->>'qty')::int
  from jsonb_array_elements(lines) l join public.products pr2 on pr2.id = l->>'id';

  update public.products p set stock = p.stock - t.qty
  from (select l->>'id' id, sum((l->>'qty')::int)::int qty from jsonb_array_elements(lines) l group by l->>'id') t
  where p.id = t.id;

  return v_id;
end $$;

-- ===== FUNZIONI PER IL CLIENTE =====
-- Ordine dal sito (o ordine telefonico inserito dallo staff). Con "every_weeks" crea anche l'abbonamento.
create or replace function public.place_order(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_source text := 'sito'; v_date date := nullif(p->>'delivery_date', '')::date; v_weeks int := nullif(p->>'every_weeks', '')::int;
  v_pct numeric := 0; v_sub_id uuid; v_items jsonb; v_id uuid; z jsonb := public.zone_of(p->>'city');
begin
  if p->>'source' = 'telefono' then
    if not public.is_manager() then raise exception 'Permesso negato'; end if;
    v_source := 'telefono';
  end if;
  if z is null then raise exception 'Il comune scelto non è tra quelli serviti'; end if;
  if v_date is null or not (public.delivery_dates(p->>'city', 12) ? to_char(v_date, 'YYYY-MM-DD')) then
    raise exception 'Scegli una data di consegna valida per il tuo comune';
  end if;
  if v_source = 'sito' then
    perform set_config('app.actor_role', 'cliente', true);
    perform set_config('app.actor_name', left(trim(coalesce(p->>'customer_name', '')), 120), true);
  end if;
  if v_weeks is not null then
    if v_weeks not in (2,4,6) then raise exception 'Frequenza non valida: ogni 2, 4 o 6 settimane'; end if;
    select coalesce(jsonb_agg(jsonb_build_object('id', pr.id, 'qty', greatest(1, least(20, coalesce((x->>'qty')::int, 1))))), '[]')
      into v_items
    from jsonb_array_elements(p->'items') x join public.products pr on pr.id = x->>'id' and pr.available and pr.subscribable;
    if jsonb_array_length(v_items) = 0 then raise exception 'Nessun prodotto del carrello si può mettere in abbonamento'; end if;
    v_pct := coalesce((public._settings()->>'scontoAbbonamento')::numeric, 0);
    insert into public.subscriptions(code, customer_name, phone, email, city, zip, address, address_notes, items, every_weeks, next_date,
      payment, card_brand, card_last4, pets, orders_count)
    values (public._new_code('AB'), left(trim(p->>'customer_name'), 120), left(trim(p->>'phone'), 40), nullif(left(trim(coalesce(p->>'email', '')), 200), ''),
      z->>'comune', coalesce(nullif(trim(p->>'zip'), ''), z->'cap'->>0), left(trim(coalesce(p->>'address', '')), 300), nullif(left(trim(coalesce(p->>'address_notes', '')), 300), ''),
      v_items, v_weeks, public._zone_date(z->>'comune', v_date + v_weeks * 7),
      coalesce(p->>'payment', 'alla_consegna'),
      case when p->>'payment' = 'carta_online' then left(p->>'card_brand', 20) end,
      case when p->>'payment' = 'carta_online' then right(coalesce(p->>'card_last4', ''), 4) end,
      public._clean_pets(p->'pets'), 1)
    returning id into v_sub_id;
  end if;
  v_id := public._make_order(p, v_source, v_date, v_sub_id, v_pct);
  return public.order_json(v_id) || jsonb_build_object('subscription',
    (select jsonb_build_object('code', code, 'token', token, 'next_date', next_date, 'every_weeks', every_weeks) from public.subscriptions where id = v_sub_id));
end $$;

create or replace function public.my_orders(p_tokens uuid[]) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.order_json(o.id) order by o.created_at desc), '[]')
  from public.orders o where o.token = any(p_tokens) and o.created_at > now() - interval '180 days'
$$;

create or replace function public.my_subscriptions(p_tokens uuid[]) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.subscription_json(s.id) order by s.created_at desc), '[]')
  from public.subscriptions s where s.token = any(p_tokens)
$$;

-- Il cliente può annullare prima del giorno di consegna, o segnalare un problema entro 7 giorni
create or replace function public.customer_update(p_token uuid, p_action text, p_text text default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  select * into o from public.orders where token = p_token;
  if not found then raise exception 'Ordine non trovato'; end if;
  perform set_config('app.actor_role', 'cliente', true);
  perform set_config('app.actor_name', o.customer_name, true);
  if p_action = 'annulla' then
    if o.status not in ('nuovo','confermato') or o.delivery_date <= (now() at time zone 'Europe/Rome')::date then
      raise exception 'Puoi annullare solo prima del giorno di consegna: scrivici su WhatsApp'; end if;
    update public.orders set status = 'annullato',
      status_reason = 'Annullato dal cliente' || coalesce(': ' || nullif(left(trim(coalesce(p_text, '')), 300), ''), '')
    where id = o.id;
  elsif p_action = 'problema' then
    if o.status <> 'consegnato' or o.delivered_at < now() - interval '7 days' then
      raise exception 'Puoi segnalare un problema entro 7 giorni dalla consegna'; end if;
    if length(trim(coalesce(p_text, ''))) < 5 then raise exception 'Descrivi il problema in almeno 5 caratteri'; end if;
    if o.customer_dispute is not null then raise exception 'Hai già segnalato un problema per questo ordine'; end if;
    perform set_config('app.customer_action', '1', true);
    update public.orders set customer_dispute = left(trim(p_text), 1000), customer_dispute_at = now() where id = o.id;
  else
    raise exception 'Azione non valida';
  end if;
  return public.order_json(o.id);
end $$;

-- Gestione abbonamento: dal cliente (con il suo codice segreto) o dallo staff (con l'id)
create or replace function public.subscription_action(p_token uuid, p_id uuid, p_action text, p_value text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v public.subscriptions; mgr boolean := public.is_manager(); v_items jsonb; v_date date;
begin
  if p_id is not null then
    if not mgr then raise exception 'Permesso negato'; end if;
    select * into v from public.subscriptions where id = p_id for update;
  else
    select * into v from public.subscriptions where token = p_token for update;
  end if;
  if not found then raise exception 'Abbonamento non trovato'; end if;
  if v.status = 'annullato' then raise exception 'Questo abbonamento è annullato'; end if;

  if p_action = 'salta' then
    if v.status <> 'attivo' then raise exception 'L''abbonamento è in pausa'; end if;
    update public.subscriptions set next_date = public._zone_date(city, next_date + every_weeks * 7) where id = v.id;
  elsif p_action = 'pausa' then
    update public.subscriptions set status = 'in_pausa' where id = v.id;
  elsif p_action = 'riattiva' then
    update public.subscriptions set status = 'attivo', last_issue = null,
      next_date = public._zone_date(city, greatest(next_date, public.earliest_date())) where id = v.id;
  elsif p_action = 'annulla' then
    update public.subscriptions set status = 'annullato',
      status_reason = coalesce(nullif(left(trim(coalesce(p_value, '')), 300), ''), case when mgr then 'Annullato dallo staff' else 'Annullato dal cliente' end)
    where id = v.id;
  elsif p_action = 'frequenza' then
    if p_value not in ('2','4','6') then raise exception 'Frequenza non valida: ogni 2, 4 o 6 settimane'; end if;
    update public.subscriptions set every_weeks = p_value::int where id = v.id;
  elsif p_action = 'data' then
    v_date := nullif(p_value, '')::date;
    if v_date is null or not (public.delivery_dates(v.city, 12) ? to_char(v_date, 'YYYY-MM-DD')) then
      raise exception 'Scegli una data di consegna valida per il tuo comune'; end if;
    update public.subscriptions set next_date = v_date where id = v.id;
  elsif p_action = 'prodotti' then
    select coalesce(jsonb_agg(jsonb_build_object('id', pr.id, 'qty', greatest(1, least(20, coalesce((x->>'qty')::int, 1))))), '[]')
      into v_items
    from jsonb_array_elements(coalesce(p_value::jsonb, '[]')) x join public.products pr on pr.id = x->>'id' and pr.available and pr.subscribable
    where coalesce((x->>'qty')::int, 0) > 0;
    if jsonb_array_length(v_items) = 0 then raise exception 'L''abbonamento deve avere almeno un prodotto'; end if;
    update public.subscriptions set items = v_items where id = v.id;
  else
    raise exception 'Azione non valida';
  end if;
  update public.subscriptions set updated_at = now() where id = v.id;
  return public.subscription_json(v.id);
end $$;

-- ===== ABBONAMENTI AUTOMATICI: crea gli ordini qualche giorno prima della consegna =====
create or replace function public.run_subscriptions(p_day date default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare today date := coalesce(p_day, (now() at time zone 'Europe/Rome')::date); s jsonb := public._settings();
  lead int := coalesce((s->>'anticipoAbbonamenti')::int, 2); v public.subscriptions; v_date date; made int := 0; problems int := 0;
begin
  if auth.uid() is not null and not public.is_manager() then raise exception 'Permesso negato'; end if;
  for v in select * from public.subscriptions where status = 'attivo' and next_date <= today + lead order by next_date for update skip locked loop
    begin
      v_date := public._zone_date(v.city, greatest(v.next_date, today + 1));
      if v_date is null then raise exception 'Nessun giorno di consegna disponibile per %', v.city; end if;
      perform set_config('app.actor_role', 'sistema', true);
      perform set_config('app.actor_name', 'Abbonamento ' || v.code, true);
      perform public._make_order(jsonb_build_object('customer_name', v.customer_name, 'phone', v.phone, 'email', v.email,
          'city', v.city, 'zip', v.zip, 'address', v.address, 'address_notes', v.address_notes, 'items', v.items,
          'payment', v.payment, 'card_brand', v.card_brand, 'card_last4', v.card_last4, 'pets', v.pets,
          'notes', 'Consegna automatica abbonamento ' || v.code),
        'abbonamento', v_date, v.id, coalesce((s->>'scontoAbbonamento')::numeric, 0));
      update public.subscriptions set next_date = public._zone_date(city, v_date + every_weeks * 7),
        orders_count = orders_count + 1, last_issue = null, updated_at = now() where id = v.id;
      made := made + 1;
    exception when others then
      update public.subscriptions set last_issue = left(sqlerrm, 300), updated_at = now() where id = v.id;
      problems := problems + 1;
    end;
  end loop;
  return jsonb_build_object('ordini_creati', made, 'problemi', problems);
end $$;

-- ===== FUNZIONI PER LO STAFF =====
-- Conferma tutti gli ordini nuovi di un giorno
create or replace function public.confirm_day(p_date date) returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  update public.orders set status = 'confermato' where delivery_date = p_date and status = 'nuovo';
  get diagnostics n = row_count; return n;
end $$;

-- Assegna all'autista tutte le consegne aperte di un giorno (anche quelle già assegnate ad altri)
create or replace function public.assign_day(p_date date, p_driver uuid) returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  if p_driver is not null and not exists (select 1 from public.profiles where id = p_driver and active and role in ('autista','tecnico','titolare')) then
    raise exception 'Autista non valido'; end if;
  update public.orders set driver_id = p_driver
  where delivery_date = p_date and status in ('nuovo','confermato') and driver_id is distinct from p_driver;
  get diagnostics n = row_count; return n;
end $$;

-- Lista di carico del furgone per un giorno
create or replace function public.load_list(p_date date) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r text := public.my_role();
begin
  if r is null then raise exception 'Permesso negato'; end if;
  return coalesce((select jsonb_agg(t order by t.species, t.category, t.name) from (
      select i.product_id, i.name, i.brand, i.size, sum(i.qty)::int qty, p.species, p.category
      from public.order_items i join public.orders o on o.id = i.order_id left join public.products p on p.id = i.product_id
      where o.delivery_date = p_date and o.status in ('nuovo','confermato','in_consegna')
        and (r <> 'autista' or o.driver_id = auth.uid())
      group by i.product_id, i.name, i.brand, i.size, p.species, p.category) t), '[]');
end $$;

-- Report del mese: incassi, imponibile, IVA, abbonati, comuni e prodotti più venduti
create or replace function public.month_report(p_month date) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare m0 timestamptz := (date_trunc('month', p_month)::timestamp at time zone 'Europe/Rome');
        m1 timestamptz := ((date_trunc('month', p_month) + interval '1 month')::timestamp at time zone 'Europe/Rome');
        res jsonb;
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  with done as (select * from public.orders where status in ('consegnato','rimborsato') and delivered_at >= m0 and delivered_at < m1),
       ok as (select * from done where status = 'consegnato'),
       refunds as (select * from public.orders where status = 'rimborsato' and closed_at >= m0 and closed_at < m1)
  select jsonb_build_object(
    'month', to_char(date_trunc('month', p_month), 'YYYY-MM-DD'),
    'consegnati', (select count(*) from ok),
    'totale', coalesce((select sum(total) from ok), 0),
    'imponibile', coalesce((select sum(taxable) from ok), 0),
    'iva', coalesce((select sum(vat_amount) from ok), 0),
    'carta', coalesce((select sum(total) from ok where payment = 'carta_online'), 0),
    'alla_consegna', coalesce((select sum(total) from ok where payment = 'alla_consegna'), 0),
    'sconti', coalesce((select sum(discount) from ok), 0),
    'costi_consegna', coalesce((select sum(delivery_fee) from ok), 0),
    'scontrino_medio', coalesce((select round(avg(total), 2) from ok), 0),
    'da_abbonamento', (select count(*) from ok where source = 'abbonamento'),
    'rimborsi', coalesce((select sum(total) from refunds), 0),
    'rimborsi_n', (select count(*) from refunds),
    'annullati', (select count(*) from public.orders where status = 'annullato' and closed_at >= m0 and closed_at < m1),
    'abbonati_attivi', (select count(*) from public.subscriptions where status = 'attivo'),
    'abbonati_in_pausa', (select count(*) from public.subscriptions where status = 'in_pausa'),
    'nuovi_abbonati', (select count(*) from public.subscriptions where created_at >= m0 and created_at < m1),
    'disdette', (select count(*) from public.subscriptions where status = 'annullato' and updated_at >= m0 and updated_at < m1),
    'per_comune', coalesce((select jsonb_agg(jsonb_build_object('comune', city, 'ordini', n, 'totale', t) order by t desc)
        from (select city, count(*) n, sum(total) t from ok group by city) c), '[]'),
    'top_prodotti', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'size', size, 'qty', q, 'totale', t) order by q desc)
        from (select i.name, i.size, sum(i.qty)::int q, sum(i.qty * i.unit_price) t
              from public.order_items i join ok on ok.id = i.order_id group by i.name, i.size order by q desc limit 10) x), '[]')
  ) into res;
  return res;
end $$;

-- ===== ACCOUNT STAFF (login con nome utente: l'email tecnica è <utente>@micioshop.app) =====
create or replace function public._create_staff(p_username text, p_password text, p_role text, p_name text, p_phone text)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid := gen_random_uuid(); v_email text := lower(p_username) || '@micioshop.app';
begin
  insert into auth.users(instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email, extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', jsonb_build_object('name', p_name), now(), now(), '', '', '', '');
  insert into auth.identities(user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (v_id, v_id::text, jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true), 'email', now(), now(), now());
  insert into public.profiles(id, username, role, name, phone) values (v_id, p_username, p_role, p_name, p_phone);
  return v_id;
end $$;

-- Tecnico: tutti gli account. Titolare: solo gli autisti.
create or replace function public.staff_save(p jsonb) returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare me public.profiles; tgt public.profiles; v_user text := trim(coalesce(p->>'username', '')); v_pw text := coalesce(p->>'password', '');
  v_role text := coalesce(p->>'role', 'autista'); v_active boolean := coalesce((p->>'active')::boolean, true); v_email text;
begin
  select * into me from public.profiles where id = auth.uid() and active;
  if not found or public.my_role() is null or me.role = 'autista' then raise exception 'Accesso non autorizzato'; end if;
  if nullif(p->>'id', '') is not null then
    select * into tgt from public.profiles where id = (p->>'id')::uuid;
    if not found then raise exception 'Account non trovato'; end if;
  end if;
  if v_role not in ('tecnico','titolare','autista') then raise exception 'Ruolo non valido'; end if;
  if me.role = 'titolare' and (v_role <> 'autista' or (tgt.id is not null and tgt.role <> 'autista')) then
    raise exception 'Il titolare può gestire solo gli account degli autisti'; end if;
  if tgt.id = me.id and (v_role <> me.role or not v_active) then raise exception 'Non puoi cambiare ruolo o disattivare il tuo account'; end if;
  if v_user !~ '^[A-Za-z0-9._-]{3,}$' then raise exception 'Nome utente non valido: almeno 3 caratteri tra lettere, numeri, punto e trattino'; end if;
  if exists (select 1 from public.profiles where lower(username) = lower(v_user) and id is distinct from tgt.id) then raise exception 'Questo nome utente è già usato'; end if;
  if (tgt.id is null or v_pw <> '') and length(v_pw) < 8 then raise exception 'La password deve avere almeno 8 caratteri'; end if;
  if coalesce(trim(p->>'name'), '') = '' then raise exception 'Inserisci nome e cognome'; end if;
  if tgt.id is null then
    return public._create_staff(v_user, v_pw, v_role, trim(p->>'name'), nullif(trim(coalesce(p->>'phone', '')), ''));
  end if;
  v_email := lower(v_user) || '@micioshop.app';
  update auth.users set email = v_email,
    encrypted_password = case when v_pw <> '' then extensions.crypt(v_pw, extensions.gen_salt('bf')) else encrypted_password end,
    banned_until = case when v_active then null else 'infinity'::timestamptz end, updated_at = now()
  where id = tgt.id;
  update auth.identities set identity_data = identity_data || jsonb_build_object('email', v_email) where user_id = tgt.id and provider = 'email';
  update public.profiles set username = v_user, role = v_role, name = trim(p->>'name'), phone = nullif(trim(coalesce(p->>'phone', '')), ''), active = v_active
  where id = tgt.id;
  if not v_active then
    update public.orders set driver_id = null where driver_id = tgt.id and status in ('nuovo','confermato');
  end if;
  return tgt.id;
end $$;

-- Un account con uno storico non si cancella: si disattiva, così il registro resta completo
create or replace function public.staff_delete(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare me public.profiles; tgt public.profiles;
begin
  select * into me from public.profiles where id = auth.uid() and active;
  select * into tgt from public.profiles where id = p_id;
  if me.id is null or tgt.id is null or public.my_role() is null then raise exception 'Permesso negato'; end if;
  if me.id = tgt.id then raise exception 'Non puoi eliminare il tuo account'; end if;
  if not (me.role = 'tecnico' or (me.role = 'titolare' and tgt.role = 'autista')) then raise exception 'Permesso negato'; end if;
  update public.orders set driver_id = null where driver_id = p_id and status in ('nuovo','confermato');
  if exists (select 1 from public.orders where driver_id = p_id) or exists (select 1 from public.order_events where actor_id = p_id) then
    update public.profiles set active = false where id = p_id;
    update auth.users set banned_until = 'infinity' where id = p_id;
  else
    delete from auth.users where id = p_id;
  end if;
end $$;

-- ===== SICUREZZA DELL'ACCOUNT: password robusta e Google Authenticator =====
create or replace function public.my_security() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'mfa', exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified'),
    'aal', coalesce(auth.jwt() ->> 'aal', 'aal1'),
    'password_changed_at', (select updated_at from auth.users where id = auth.uid()))
$$;

create or replace function public.change_my_password(p_current text, p_new text) returns void language plpgsql security definer set search_path = public, extensions as $$
declare h text; u text; classes int;
begin
  if auth.uid() is null or public.my_role() is null then raise exception 'Accesso non autorizzato: inserisci prima il codice di Google Authenticator'; end if;
  select encrypted_password into h from auth.users where id = auth.uid();
  if h is null or extensions.crypt(coalesce(p_current, ''), h) <> h then raise exception 'La password attuale non è corretta'; end if;
  select username into u from public.profiles where id = auth.uid();
  classes := (p_new ~ '[a-z]')::int + (p_new ~ '[A-Z]')::int + (p_new ~ '[0-9]')::int + (p_new ~ '[^A-Za-z0-9]')::int;
  if length(coalesce(p_new, '')) < 12 or classes < 3 then
    raise exception 'Password troppo debole: almeno 12 caratteri con maiuscole, minuscole, numeri o simboli'; end if;
  if p_new = p_current then raise exception 'La nuova password deve essere diversa da quella attuale'; end if;
  if position(lower(u) in lower(p_new)) > 0 then raise exception 'La password non deve contenere il nome utente'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_new, extensions.gen_salt('bf')), updated_at = now() where id = auth.uid();
end $$;

-- ===== PERMESSI SULLE FUNZIONI =====
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.my_role(), public.is_manager(), public.zone_of(text), public.earliest_date(), public.delivery_dates(text, int),
  public.place_order(jsonb), public.my_orders(uuid[]), public.my_subscriptions(uuid[]),
  public.customer_update(uuid, text, text), public.subscription_action(uuid, uuid, text, text) to anon, authenticated;
grant execute on function public.run_subscriptions(date), public.confirm_day(date), public.assign_day(date, uuid), public.load_list(date),
  public.month_report(date), public.staff_save(jsonb), public.staff_delete(uuid), public.my_security(), public.change_my_password(text, text)
  to authenticated;
