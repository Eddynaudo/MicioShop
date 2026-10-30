-- MicioShop · 08 · Clienti (lista d'attesa e account), ordini collegati al cliente, negozio aperto/chiuso, pagamento con link

-- Un ordine senza cliente può essere collegato dopo (iscrizione con lo stesso telefono); un collegamento esistente non cambia più
do $$ declare d text; begin
  d := pg_get_functiondef('public.orders_guard()'::regprocedure);
  d := replace(d, 'or new.customer_id is distinct from old.customer_id then', 'or (old.customer_id is not null and new.customer_id is distinct from old.customer_id) then');
  execute d;
end $$;

create or replace function public._link_customer(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare ph text := (select regexp_replace(coalesce(phone, ''), '\D', '', 'g') from public.customers where id = p_id);
begin
  if length(coalesce(ph, '')) < 6 then return; end if;
  update public.orders set customer_id = p_id where customer_id is null and regexp_replace(phone, '\D', '', 'g') = ph;
  update public.subscriptions set customer_id = p_id where customer_id is null and regexp_replace(phone, '\D', '', 'g') = ph;
end $$;

-- Iscrizione dal sito: Supabase Auth crea l'utente; qui nasce (o si collega) la scheda cliente
create or replace function public.on_auth_user_created() returns trigger language plpgsql security definer set search_path = public as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'); cid uuid;
begin
  if coalesce(m->>'tipo', '') <> 'cliente' then return new; end if;
  update public.customers set auth_id = new.id,
    name = coalesce(nullif(trim(m->>'name'), ''), name), phone = coalesce(nullif(trim(m->>'phone'), ''), phone),
    city = coalesce(nullif(m->>'city', ''), city), promo_ok = promo_ok or coalesce((m->>'promo_ok')::boolean, false),
    source = case when source = 'lista_attesa' then 'iscrizione' else source end
  where lower(email) = lower(new.email) and auth_id is null
  returning id into cid;
  if cid is null then
    insert into public.customers(auth_id, name, email, phone, city, promo_ok, source, welcome_code)
    values (new.id, coalesce(nullif(left(trim(m->>'name'), 120), ''), split_part(new.email, '@', 1)), lower(new.email),
      nullif(left(trim(coalesce(m->>'phone', '')), 40), ''), nullif(m->>'city', ''), coalesce((m->>'promo_ok')::boolean, false),
      'iscrizione', public._settings()->>'codiceBenvenuto')
    returning id into cid;
  end if;
  perform public._link_customer(cid);
  return new;
end $$;
create trigger on_auth_user_created_cliente after insert on auth.users for each row execute function public.on_auth_user_created();

-- Lista d'attesa: chi passa dal carrello lascia un recapito e riceve il codice di benvenuto
create or replace function public.join_waitlist(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare s jsonb := public._settings(); v public.customers;
  e text := lower(nullif(trim(coalesce(p->>'email', '')), '')); ph text := nullif(trim(coalesce(p->>'phone', '')), '');
begin
  if coalesce(trim(p->>'name'), '') = '' then raise exception 'Scrivi il tuo nome'; end if;
  if e is null and ph is null then raise exception 'Lascia almeno un''email o un numero di telefono'; end if;
  if e is not null and e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email non valida'; end if;
  if ph is not null and length(regexp_replace(ph, '\D', '', 'g')) < 6 then raise exception 'Numero di telefono non valido'; end if;
  if not coalesce((p->>'privacy')::boolean, false) then raise exception 'Serve il consenso al trattamento dei dati'; end if;
  select * into v from public.customers
  where (e is not null and lower(email) = e) or (ph is not null and regexp_replace(coalesce(phone, ''), '\D', '', 'g') = regexp_replace(ph, '\D', '', 'g'))
  limit 1;
  if found then
    update public.customers set name = coalesce(nullif(left(trim(p->>'name'), 120), ''), name), phone = coalesce(phone, left(ph, 40)),
      email = coalesce(email, e), city = coalesce(nullif(p->>'city', ''), city),
      promo_ok = promo_ok or coalesce((p->>'promo_ok')::boolean, false), welcome_code = coalesce(welcome_code, s->>'codiceBenvenuto')
    where id = v.id;
  else
    insert into public.customers(name, email, phone, city, promo_ok, source, welcome_code)
    values (left(trim(p->>'name'), 120), e, left(ph, 40), nullif(p->>'city', ''), coalesce((p->>'promo_ok')::boolean, false), 'lista_attesa', s->>'codiceBenvenuto')
    returning * into v;
  end if;
  perform public._link_customer(v.id);
  return jsonb_build_object('code', s->>'codiceBenvenuto', 'percent', (s->>'scontoBenvenuto')::numeric);
end $$;

-- Area cliente: la propria scheda con ordini e abbonamenti
create or replace function public.my_customer() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c public.customers;
begin
  if auth.uid() is null then return null; end if;
  select * into c from public.customers where auth_id = auth.uid();
  if not found then return null; end if;
  return (to_jsonb(c) - 'staff_notes') || jsonb_build_object(
    'orders', coalesce((select jsonb_agg(public.order_json(o.id) order by o.created_at desc) from public.orders o where o.customer_id = c.id), '[]'),
    'subscriptions', coalesce((select jsonb_agg(public.subscription_json(s.id) order by s.created_at desc) from public.subscriptions s where s.customer_id = c.id), '[]'));
end $$;

create or replace function public.customer_save_me(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if auth.uid() is null then raise exception 'Accedi al tuo account'; end if;
  if coalesce(trim(p->>'name'), '') = '' then raise exception 'Scrivi nome e cognome'; end if;
  update public.customers set name = left(trim(p->>'name'), 120), phone = nullif(left(trim(coalesce(p->>'phone', '')), 40), ''),
    city = nullif(p->>'city', ''), address = nullif(left(trim(coalesce(p->>'address', '')), 300), ''),
    address_notes = nullif(left(trim(coalesce(p->>'address_notes', '')), 300), ''), promo_ok = coalesce((p->>'promo_ok')::boolean, false)
  where auth_id = auth.uid() returning id into cid;
  if cid is null then raise exception 'Scheda cliente non trovata'; end if;
  perform public._link_customer(cid);
  return public.my_customer();
end $$;

-- Codice sconto: anche periodo di validità
create or replace function public.coupon_info(p_code text, p_phone text default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c public.coupons;
begin
  select * into c from public.coupons where code = upper(trim(coalesce(p_code, '')));
  if not found or not public._coupon_ok(c) then raise exception 'Codice sconto non valido o scaduto'; end if;
  if c.first_order_only and nullif(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), '') is not null
     and exists (select 1 from public.orders o where regexp_replace(o.phone, '\D', '', 'g') = regexp_replace(p_phone, '\D', '', 'g') and o.status <> 'annullato') then
    raise exception 'Il codice % vale solo per il primo ordine', c.code;
  end if;
  return jsonb_build_object('code', c.code, 'percent', c.percent, 'first_order_only', c.first_order_only, 'valid_to', c.valid_to);
end $$;

-- Creazione ordine: pagamento con link, cliente collegato, codice con validità
create or replace function public._make_order(p jsonb, p_source text, p_date date, p_sub uuid, p_sub_pct numeric)
returns uuid language plpgsql security definer set search_path = public as $$
declare s jsonb := public._settings(); z jsonb := public.zone_of(p->>'city');
  it jsonb; pr public.products; v_qty int; v_sub numeric := 0; lines jsonb := '[]';
  v_pct numeric := coalesce(p_sub_pct, 0); v_label text; v_coupon public.coupons; v_coupon_code text;
  v_disc numeric; v_fee numeric := 0; v_total numeric; v_rate numeric; v_taxable numeric;
  v_pay text := coalesce(p->>'payment', 'link_pagamento'); v_id uuid; v_code text; v_cust uuid;
begin
  if z is null then raise exception 'Il comune scelto non è tra quelli serviti'; end if;
  if coalesce(trim(p->>'customer_name'), '') = '' or coalesce(trim(p->>'phone'), '') = '' then raise exception 'Nome e telefono sono obbligatori'; end if;
  if length(regexp_replace(p->>'phone', '\D', '', 'g')) < 6 then raise exception 'Numero di telefono non valido'; end if;
  if coalesce(trim(p->>'address'), '') = '' then raise exception 'L''indirizzo di consegna è obbligatorio'; end if;
  if v_pay not in ('carta_online','alla_consegna','link_pagamento') then raise exception 'Metodo di pagamento non valido'; end if;
  if v_pay = 'alla_consegna' and p_source = 'sito' and not coalesce((s->>'pagamentoAllaConsegna')::boolean, false) then
    raise exception 'Il pagamento alla consegna non è disponibile: paghi con il link che ti mandiamo'; end if;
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

  -- cliente: abbonamento → il suo cliente; dal sito con accesso → l'account; altrimenti per numero di telefono
  if p_source = 'abbonamento' then v_cust := (select customer_id from public.subscriptions where id = p_sub);
  elsif p_source = 'sito' and auth.uid() is not null then v_cust := (select id from public.customers where auth_id = auth.uid()); end if;
  if v_cust is null then
    v_cust := (select id from public.customers where regexp_replace(coalesce(phone, ''), '\D', '', 'g') = regexp_replace(p->>'phone', '\D', '', 'g') order by auth_id nulls last limit 1);
  end if;

  if v_pct > 0 then v_label := 'Abbonamento -' || to_char(v_pct, 'FM990.##') || '%'; end if;
  if p_source <> 'abbonamento' and nullif(trim(p->>'coupon'), '') is not null then
    select * into v_coupon from public.coupons where code = upper(trim(p->>'coupon'));
    if not found or not public._coupon_ok(v_coupon) then raise exception 'Codice sconto non valido o scaduto'; end if;
    if v_coupon.first_order_only and exists (select 1 from public.orders o
         where o.status <> 'annullato' and (regexp_replace(o.phone, '\D', '', 'g') = regexp_replace(p->>'phone', '\D', '', 'g') or (v_cust is not null and o.customer_id = v_cust))) then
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
    payment, payment_status, card_brand, card_last4, subscription_id, pets, notes, created_by, customer_id)
  values (v_code, p_source, left(trim(p->>'customer_name'), 120), left(trim(p->>'phone'), 40), nullif(left(trim(coalesce(p->>'email', '')), 200), ''),
    z->>'comune', coalesce(nullif(trim(p->>'zip'), ''), z->'cap'->>0), left(trim(p->>'address'), 300), nullif(left(trim(coalesce(p->>'address_notes', '')), 300), ''),
    p_date, v_sub, v_disc, v_label, v_fee, v_total, v_rate, v_taxable, v_total - v_taxable, v_coupon_code,
    v_pay, case v_pay when 'carta_online' then 'pagato' when 'alla_consegna' then 'da_incassare' else 'in_attesa' end,
    case when v_pay = 'carta_online' then left(p->>'card_brand', 20) end,
    case when v_pay = 'carta_online' then right(coalesce(p->>'card_last4', ''), 4) end,
    p_sub, public._clean_pets(p->'pets'), nullif(left(trim(coalesce(p->>'notes', '')), 500), ''), auth.uid(), v_cust)
  returning id into v_id;

  insert into public.order_items(order_id, product_id, name, brand, size, unit_price, qty)
  select v_id, pr2.id, pr2.name, pr2.brand, pr2.size, pr2.price, (l->>'qty')::int
  from jsonb_array_elements(lines) l join public.products pr2 on pr2.id = l->>'id';

  update public.products p set stock = p.stock - t.qty
  from (select l->>'id' id, sum((l->>'qty')::int)::int qty from jsonb_array_elements(lines) l group by l->>'id') t
  where p.id = t.id;

  return v_id;
end $$;

-- Ordine dal sito: rifiutato finché il negozio non apre (lo staff può sempre inserire ordini telefonici)
create or replace function public.place_order(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare s jsonb := public._settings(); v_source text := 'sito'; v_date date := nullif(p->>'delivery_date', '')::date; v_weeks int := nullif(p->>'every_weeks', '')::int;
  v_pct numeric := 0; v_sub_id uuid; v_items jsonb; v_id uuid; z jsonb := public.zone_of(p->>'city'); v_cust uuid;
begin
  if p->>'source' = 'telefono' then
    if not public.is_manager() then raise exception 'Permesso negato'; end if;
    v_source := 'telefono';
  elsif not coalesce((s->>'ordiniAperti')::boolean, true) then
    raise exception 'Il negozio apre a breve: lascia il tuo contatto e ricevi lo sconto di benvenuto';
  end if;
  if z is null then raise exception 'Il comune scelto non è tra quelli serviti'; end if;
  if v_date is null or not (public.delivery_dates(p->>'city', 12) ? to_char(v_date, 'YYYY-MM-DD')) then
    raise exception 'Scegli una data di consegna valida per il tuo comune';
  end if;
  if v_source = 'sito' then
    perform set_config('app.actor_role', 'cliente', true);
    perform set_config('app.actor_name', left(trim(coalesce(p->>'customer_name', '')), 120), true);
    if auth.uid() is not null then v_cust := (select id from public.customers where auth_id = auth.uid()); end if;
  end if;
  if v_weeks is not null then
    if v_weeks not in (2,4,6) then raise exception 'Frequenza non valida: ogni 2, 4 o 6 settimane'; end if;
    select coalesce(jsonb_agg(jsonb_build_object('id', pr.id, 'qty', greatest(1, least(20, coalesce((x->>'qty')::int, 1))))), '[]')
      into v_items
    from jsonb_array_elements(p->'items') x join public.products pr on pr.id = x->>'id' and pr.available and pr.subscribable;
    if jsonb_array_length(v_items) = 0 then raise exception 'Nessun prodotto del carrello si può mettere in abbonamento'; end if;
    v_pct := coalesce((s->>'scontoAbbonamento')::numeric, 0);
    if v_cust is null then
      v_cust := (select id from public.customers where regexp_replace(coalesce(phone, ''), '\D', '', 'g') = regexp_replace(p->>'phone', '\D', '', 'g') order by auth_id nulls last limit 1);
    end if;
    insert into public.subscriptions(code, customer_name, phone, email, city, zip, address, address_notes, items, every_weeks, next_date,
      payment, card_brand, card_last4, pets, orders_count, customer_id)
    values (public._new_code('AB'), left(trim(p->>'customer_name'), 120), left(trim(p->>'phone'), 40), nullif(left(trim(coalesce(p->>'email', '')), 200), ''),
      z->>'comune', coalesce(nullif(trim(p->>'zip'), ''), z->'cap'->>0), left(trim(coalesce(p->>'address', '')), 300), nullif(left(trim(coalesce(p->>'address_notes', '')), 300), ''),
      v_items, v_weeks, public._zone_date(z->>'comune', v_date + v_weeks * 7),
      coalesce(p->>'payment', 'link_pagamento'),
      case when p->>'payment' = 'carta_online' then left(p->>'card_brand', 20) end,
      case when p->>'payment' = 'carta_online' then right(coalesce(p->>'card_last4', ''), 4) end,
      public._clean_pets(p->'pets'), 1, v_cust)
    returning id into v_sub_id;
  end if;
  v_id := public._make_order(p, v_source, v_date, v_sub_id, v_pct);
  return public.order_json(v_id) || jsonb_build_object('subscription',
    (select jsonb_build_object('code', code, 'token', token, 'next_date', next_date, 'every_weeks', every_weeks) from public.subscriptions where id = v_sub_id));
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.my_role(), public.is_manager(), public.zone_of(text), public.earliest_date(), public.delivery_dates(text, int),
  public.place_order(jsonb), public.my_orders(uuid[]), public.my_subscriptions(uuid[]), public.coupon_info(text, text),
  public.customer_update(uuid, text, text), public.subscription_action(uuid, uuid, text, text),
  public.join_waitlist(jsonb), public.my_customer(), public.customer_save_me(jsonb) to anon, authenticated;
grant execute on function public.run_subscriptions(date), public.confirm_day(date), public.assign_day(date, uuid), public.load_list(date),
  public.month_report(date), public.staff_save(jsonb), public.staff_delete(uuid), public.my_security(), public.change_my_password(text, text)
  to authenticated;
