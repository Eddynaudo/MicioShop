-- 21 · Linea Felpe: felpe con grafiche del negozio o con la foto del cliente, stampate e spedite da Printful
-- · il cliente ordina e paga con link (in anticipo); lo staff controlla le foto caricate, poi invia l'ordine a Printful
-- · Printful stampa, spedisce al cliente e addebita il costo sulla carta del negozio solo quando l'ordine viene confermato
-- · prezzi, IVA, spedizione e varianti li decide il database; importi in centesimi
-- · i 40 prodotti per gatti sono stati eliminati su richiesta del titolare (25/11/2026), senza ordini collegati

-- ===== impostazioni =====
update public.settings set data = data || jsonb_build_object('felpe', coalesce(data->'felpe', '{}'::jsonb) || jsonb_build_object(
    'ivaRate', coalesce((data->'felpe'->>'ivaRate')::numeric, 22),
    'spedizioneCent', coalesce((data->'felpe'->>'spedizioneCent')::int, 690),
    'gratisDaCent', coalesce((data->'felpe'->>'gratisDaCent')::int, 0),
    'personalizzazioneCent', coalesce((data->'felpe'->>'personalizzazioneCent')::int, 500),
    'maxPezzi', coalesce((data->'felpe'->>'maxPezzi')::int, 10),
    'tempi', coalesce(data->'felpe'->>'tempi', '7–12 giorni lavorativi'),
    'minPx', coalesce(data->'felpe'->'minPx', '{"w":1800,"h":2400}'::jsonb),
    'aperto', coalesce((data->'felpe'->>'aperto')::boolean, true)))
where id = 1;

alter table public.customers add column if not exists address text;

-- ===== spazi per le immagini =====
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('felpe', 'felpe', true, 26214400, array['image/png','image/jpeg']),
       ('felpe-clienti', 'felpe-clienti', false, 26214400, array['image/png','image/jpeg'])
on conflict (id) do nothing;
create policy "staff carica grafiche" on storage.objects for insert to authenticated with check (bucket_id = 'felpe' and public.is_manager());
create policy "staff aggiorna grafiche" on storage.objects for update to authenticated using (bucket_id = 'felpe' and public.is_manager());
create policy "clienti caricano foto felpa" on storage.objects for insert to anon, authenticated with check (bucket_id = 'felpe-clienti' and name like 'up/%');
create policy "staff vede foto clienti" on storage.objects for select to authenticated using (bucket_id = 'felpe-clienti' and public.is_manager());

-- ===== catalogo =====
create table if not exists public.apparel_models (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  printful_product_id int,
  placement text not null default 'front',
  price_cents int not null check (price_cents > 0),
  cost_cents int not null default 0 check (cost_cents >= 0),
  sizes text[] not null default array['S','M','L','XL','2XL'],
  colors jsonb not null default '[]',          -- [{"name":"Nero","hex":"#111111","variants":{"S":1234,"M":1235}}]
  active boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.designs (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  image_path text not null,                    -- bucket "felpe" (pubblico): il file di stampa
  extra_cents int not null default 0 check (extra_cents >= 0),
  colors text[] not null default '{}',         -- colori di felpa consigliati (vuoto = tutti)
  tags text[] not null default '{}',
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- ===== ordini =====
create table if not exists public.apparel_orders (
  id uuid primary key default gen_random_uuid(),
  code text unique not null default public._gcode('FE'),
  token text unique not null default public._token(),
  customer_id uuid references public.customers(id),
  buyer_name text not null, buyer_email text not null, buyer_phone text,
  ship_name text not null, address1 text not null, address2 text, city text not null, zip text not null, province text not null, country text not null default 'IT',
  notes text,
  items jsonb not null,
  subtotal_cents int not null, shipping_cents int not null, total_cents int not null,
  vat_rate numeric not null, net_cents int not null, vat_cents int not null,
  payment_status text not null default 'in_attesa' check (payment_status in ('in_attesa','pagato','parzialmente_rimborsato','rimborsato')),
  pay_link text, paid_at timestamptz, paid_ref text, refunded_cents int not null default 0,
  status text not null default 'ricevuto' check (status in ('ricevuto','da_approvare','pronto_stampa','bozza_printful','in_produzione','spedito','consegnato','annullato','problema')),
  printful_order_id bigint, printful_status text, printful_costs jsonb,
  carrier text, tracking_number text, tracking_url text, shipped_at timestamptz,
  staff_notes text, cancel_reason text,
  consent_terms_at timestamptz not null, consent_privacy_at timestamptz not null, rights_declared_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (refunded_cents >= 0 and refunded_cents <= total_cents)
);
create index if not exists apparel_orders_created_idx on public.apparel_orders (created_at desc);
create table if not exists public.apparel_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.apparel_orders(id),
  sort int not null,
  model_id uuid not null references public.apparel_models(id),
  design_id uuid references public.designs(id),
  upload_path text,                            -- bucket "felpe-clienti" (privato): foto del cliente
  upload_ok boolean,                           -- null = da controllare, true = approvata, false = rifiutata
  upload_note text,
  title text not null, color text not null, size text not null, variant_id int,
  qty int not null check (qty between 1 and 10),
  unit_cents int not null, gross_cents int not null, net_cents int not null, vat_cents int not null,
  check ((design_id is not null) <> (upload_path is not null))
);
create table if not exists public.apparel_events (
  id bigserial primary key,
  order_id uuid not null references public.apparel_orders(id),
  kind text not null, detail jsonb,
  actor jsonb not null default public.actor(), at timestamptz not null default now()
);

-- ===== protezioni: niente cancellazioni, importi e contenuto bloccati =====
create or replace function public.apparel_orders_guard() returns trigger language plpgsql as $$
begin
  if new.items is distinct from old.items or new.total_cents <> old.total_cents or new.subtotal_cents <> old.subtotal_cents
     or new.shipping_cents <> old.shipping_cents or new.vat_cents <> old.vat_cents or new.net_cents <> old.net_cents
     or new.vat_rate <> old.vat_rate or new.code <> old.code then
    raise exception 'Ordine bloccato: contenuto e importi non si modificano';
  end if;
  if new.status = 'annullato' and old.status <> 'annullato' and coalesce(btrim(new.cancel_reason), '') = '' then
    raise exception 'La motivazione dell''annullamento è obbligatoria';
  end if;
  new.updated_at := now();
  return new;
end $$;
create or replace function public.apparel_items_guard() returns trigger language plpgsql as $$
begin
  if new.order_id <> old.order_id or new.model_id <> old.model_id or new.design_id is distinct from old.design_id or new.upload_path is distinct from old.upload_path
     or new.qty <> old.qty or new.unit_cents <> old.unit_cents or new.gross_cents <> old.gross_cents or new.color <> old.color or new.size <> old.size then
    raise exception 'Riga d''ordine bloccata';
  end if;
  return new;
end $$;
create trigger apparel_orders_guard before update on public.apparel_orders for each row execute function public.apparel_orders_guard();
create trigger apparel_items_guard before update on public.apparel_order_items for each row execute function public.apparel_items_guard();
create trigger apparel_orders_no_delete before delete on public.apparel_orders for each row execute function public.gift_no_delete();
create trigger apparel_items_no_delete before delete on public.apparel_order_items for each row execute function public.gift_no_delete();
create trigger apparel_events_no_delete before delete on public.apparel_events for each row execute function public.gift_no_delete();
create trigger apparel_events_locked before update on public.apparel_events for each row execute function public.events_locked_g();
create trigger apparel_models_touch before update on public.apparel_models for each row execute function public.touch_updated();
create trigger designs_touch before update on public.designs for each row execute function public.touch_updated();

-- ===== RLS =====
alter table public.apparel_models enable row level security;
alter table public.designs enable row level security;
alter table public.apparel_orders enable row level security;
alter table public.apparel_order_items enable row level security;
alter table public.apparel_events enable row level security;
create policy "staff legge" on public.apparel_models for select to authenticated using (public.is_manager());
create policy "staff scrive" on public.apparel_models for insert to authenticated with check (public.is_manager());
create policy "staff modifica" on public.apparel_models for update to authenticated using (public.is_manager()) with check (public.is_manager());
create policy "staff legge" on public.designs for select to authenticated using (public.is_manager());
create policy "staff scrive" on public.designs for insert to authenticated with check (public.is_manager());
create policy "staff modifica" on public.designs for update to authenticated using (public.is_manager()) with check (public.is_manager());
create policy "staff legge" on public.apparel_orders for select to authenticated using (public.is_manager());
create policy "staff legge" on public.apparel_order_items for select to authenticated using (public.is_manager());
create policy "staff legge" on public.apparel_events for select to authenticated using (public.is_manager());

-- ===== funzioni pubbliche =====
create or replace function public._fcfg() returns jsonb language sql stable as $$ select coalesce(public._settings()->'felpe', '{}') $$;

create or replace function public.felpe_catalog() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'config', (select jsonb_build_object('ivaRate', c->'ivaRate', 'spedizioneCent', c->'spedizioneCent', 'gratisDaCent', c->'gratisDaCent',
                 'personalizzazioneCent', c->'personalizzazioneCent', 'maxPezzi', c->'maxPezzi', 'tempi', c->'tempi', 'minPx', c->'minPx', 'aperto', c->'aperto')
               from (select public._fcfg() c) x),
    'models', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'description', m.description, 'price_cents', m.price_cents, 'sizes', m.sizes,
                 'colors', (select coalesce(jsonb_agg(jsonb_build_object('name', c->>'name', 'hex', c->>'hex', 'sizes',
                              (select coalesce(jsonb_agg(s order by array_position(m.sizes, s)), '[]') from jsonb_object_keys(coalesce(c->'variants', '{}')) s where s = any(m.sizes))))
                            , '[]') from jsonb_array_elements(m.colors) c where jsonb_typeof(c->'variants') = 'object' and c->'variants' <> '{}'))
               order by m.sort, m.name), '[]') from public.apparel_models m where m.active),
    'designs', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'title', d.title, 'description', d.description, 'image_path', d.image_path,
                 'extra_cents', d.extra_cents, 'colors', d.colors, 'tags', d.tags) order by d.sort, d.created_at desc), '[]') from public.designs d where d.active))
$$;

-- riga d'ordine: prezzo e variante decisi qui
create or replace function private._felpe_line(it jsonb, c jsonb, p_check boolean default true) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare m public.apparel_models; d public.designs; col jsonb; v_size text := btrim(coalesce(it->>'size', '')); q int; unit int; up text; v int;
begin
  select * into m from public.apparel_models where id = nullif(it->>'model_id', '')::uuid and active;
  if not found then raise exception 'Modello di felpa non disponibile'; end if;
  select x into col from jsonb_array_elements(m.colors) x where x->>'name' = it->>'color' limit 1;
  if col is null then raise exception 'Colore non disponibile per %', m.name; end if;
  if not (v_size = any(m.sizes)) or (col->'variants'->>v_size) is null then raise exception 'Taglia % non disponibile in %', v_size, col->>'name'; end if;
  v := (col->'variants'->>v_size)::int;
  begin q := (it->>'qty')::int; exception when others then q := null; end;
  if q is null or q < 1 or q > 10 then raise exception 'Quantità non valida'; end if;
  if nullif(it->>'design_id', '') is not null then
    select * into d from public.designs where id = (it->>'design_id')::uuid and active;
    if not found then raise exception 'Grafica non più disponibile'; end if;
    unit := m.price_cents + d.extra_cents;
    return jsonb_build_object('model_id', m.id, 'design_id', d.id, 'title', m.name || ' · ' || d.title, 'color', col->>'name', 'size', v_size, 'variant_id', v, 'qty', q, 'unit_cents', unit);
  end if;
  up := btrim(coalesce(it->>'upload_path', ''));
  if not p_check then up := coalesce(nullif(up, ''), 'up/anteprima.png'); end if;
  if p_check and up !~ '^up/[A-Za-z0-9_-]{8,64}\.(png|jpe?g)$' then raise exception 'Carica di nuovo la tua immagine'; end if;
  if p_check and not exists (select 1 from storage.objects where bucket_id = 'felpe-clienti' and name = up) then raise exception 'L''immagine caricata non è stata trovata: caricala di nuovo'; end if;
  unit := m.price_cents + coalesce((c->>'personalizzazioneCent')::int, 0);
  return jsonb_build_object('model_id', m.id, 'upload_path', up, 'title', m.name || ' · con la tua immagine', 'color', col->>'name', 'size', v_size, 'variant_id', v, 'qty', q, 'unit_cents', unit);
end $$;

-- anteprima del totale (stessi calcoli dell'ordine)
create or replace function public.felpe_quote(p_items jsonb) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c jsonb := public._fcfg(); it jsonb; ln jsonb; sub int := 0; n int := 0; ship int; rate numeric := coalesce((c->>'ivaRate')::numeric, 22); tot int; lines jsonb := '[]';
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Il carrello è vuoto'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    -- per l'anteprima la foto può non essere ancora caricata: si calcola il prezzo senza cercarla
    ln := private._felpe_line(it, c, false);
    n := n + (ln->>'qty')::int; sub := sub + (ln->>'unit_cents')::int * (ln->>'qty')::int;
    lines := lines || jsonb_build_array(ln || jsonb_build_object('gross_cents', (ln->>'unit_cents')::int * (ln->>'qty')::int));
  end loop;
  if n > coalesce((c->>'maxPezzi')::int, 10) then raise exception 'Massimo % felpe per ordine: per quantità maggiori scrivici', coalesce((c->>'maxPezzi')::int, 10); end if;
  ship := case when coalesce((c->>'gratisDaCent')::int, 0) > 0 and sub >= (c->>'gratisDaCent')::int then 0 else coalesce((c->>'spedizioneCent')::int, 0) end;
  tot := sub + ship;
  return jsonb_build_object('lines', lines, 'subtotal_cents', sub, 'shipping_cents', ship, 'total_cents', tot, 'vat_rate', rate,
    'net_cents', public._cents_net(tot, rate), 'vat_cents', tot - public._cents_net(tot, rate), 'pieces', n);
end $$;

-- ordine del cliente
create or replace function public.felpe_order_create(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare c jsonb := public._fcfg(); q jsonb; it jsonb; ln jsonb; o public.apparel_orders; i int := 0; cust uuid; has_up boolean := false;
  v_email text := lower(public._clean_text(p->>'email', 160)); v_phone text := public._clean_text(p->>'phone', 40);
  v_zip text := btrim(coalesce(p->>'zip', '')); v_prov text := upper(btrim(coalesce(p->>'province', ''))); lines jsonb := '[]';
begin
  if coalesce(p->>'website', '') <> '' then raise exception 'Richiesta non valida'; end if;
  if not coalesce((c->>'aperto')::boolean, true) then raise exception 'Gli ordini online sono momentaneamente chiusi: scrivici'; end if;
  if not coalesce((p->>'accept_terms')::boolean, false) or not coalesce((p->>'accept_privacy')::boolean, false) then raise exception 'Accetta condizioni di vendita e informativa privacy'; end if;
  if public._clean_text(p->>'name', 120) is null then raise exception 'Scrivi nome e cognome'; end if;
  if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Scrivi un''email valida: ti mandiamo il link per pagare e il tracciamento'; end if;
  if public._clean_text(p->>'address1', 200) is null or public._clean_text(p->>'city', 80) is null then raise exception 'Scrivi indirizzo e città di consegna'; end if;
  if v_zip !~ '^\d{5}$' then raise exception 'Il CAP deve avere 5 cifre'; end if;
  if v_prov !~ '^[A-Z]{2}$' then raise exception 'Scrivi la sigla della provincia (per esempio GE)'; end if;
  if v_phone is null or length(regexp_replace(v_phone, '\D', '', 'g')) < 6 then raise exception 'Scrivi un numero di telefono: serve al corriere'; end if;
  q := public.felpe_quote(p->'items');
  for it in select * from jsonb_array_elements(p->'items') loop
    if nullif(it->>'design_id', '') is null then has_up := true; end if;
  end loop;
  if has_up and not coalesce((p->>'declare_rights')::boolean, false) then raise exception 'Per stampare la tua immagine conferma di averne i diritti'; end if;
  perform private._hit('felpe:' || regexp_replace(v_phone, '\D', '', 'g'), 5, interval '1 hour');
  perform private._hit('felpe:all', 60, interval '10 minutes');
  for it in select * from jsonb_array_elements(p->'items') loop lines := lines || jsonb_build_array(private._felpe_line(it, c, true)); end loop;

  if auth.uid() is not null then select id into cust from public.customers where auth_id = auth.uid(); end if;
  if cust is null then select id into cust from public.customers where lower(email) = v_email order by auth_id nulls last limit 1; end if;
  if cust is null then
    insert into public.customers(name, email, phone, city, address, promo_ok, source, privacy_at)
    values (public._clean_text(p->>'name', 120), v_email, v_phone, public._clean_text(p->>'city', 80), public._clean_text(p->>'address1', 200), coalesce((p->>'accept_marketing')::boolean, false), 'ordine', now())
    returning id into cust;
  elsif coalesce((p->>'accept_marketing')::boolean, false) then update public.customers set promo_ok = true where id = cust;
  end if;

  insert into public.apparel_orders(customer_id, buyer_name, buyer_email, buyer_phone, ship_name, address1, address2, city, zip, province, notes, items,
    subtotal_cents, shipping_cents, total_cents, vat_rate, net_cents, vat_cents, status, consent_terms_at, consent_privacy_at, rights_declared_at)
  values (cust, public._clean_text(p->>'name', 120), v_email, v_phone, coalesce(public._clean_text(p->>'ship_name', 120), public._clean_text(p->>'name', 120)),
    public._clean_text(p->>'address1', 200), public._clean_text(p->>'address2', 120), public._clean_text(p->>'city', 80), v_zip, v_prov, public._clean_text(p->>'notes', 300),
    lines, (q->>'subtotal_cents')::int, (q->>'shipping_cents')::int, (q->>'total_cents')::int, (q->>'vat_rate')::numeric, (q->>'net_cents')::int, (q->>'vat_cents')::int,
    case when has_up then 'da_approvare' else 'ricevuto' end, now(), now(), case when has_up then now() end)
  returning * into o;
  for ln in select * from jsonb_array_elements(lines) loop
    i := i + 1;
    insert into public.apparel_order_items(order_id, sort, model_id, design_id, upload_path, title, color, size, variant_id, qty, unit_cents, gross_cents, net_cents, vat_cents)
    values (o.id, i, (ln->>'model_id')::uuid, nullif(ln->>'design_id', '')::uuid, nullif(ln->>'upload_path', ''), ln->>'title', ln->>'color', ln->>'size', (ln->>'variant_id')::int,
      (ln->>'qty')::int, (ln->>'unit_cents')::int, (ln->>'unit_cents')::int * (ln->>'qty')::int,
      public._cents_net((ln->>'unit_cents')::int * (ln->>'qty')::int, o.vat_rate), (ln->>'unit_cents')::int * (ln->>'qty')::int - public._cents_net((ln->>'unit_cents')::int * (ln->>'qty')::int, o.vat_rate));
  end loop;
  insert into public.apparel_events(order_id, kind, detail) values (o.id, 'creato', jsonb_build_object('totale', o.total_cents, 'foto', has_up));
  perform private._outbox('felpe-ricevuto-' || o.id, 'email', 'acquirente', 'Ordine ' || o.code,
    'Ciao ' || split_part(o.buyer_name, ' ', 1) || ', abbiamo ricevuto il tuo ordine ' || o.code || ' (' || public._eur(o.total_cents) || ', IVA inclusa). '
    || case when has_up then 'Controlliamo che la tua immagine sia stampabile e ' else '' end
    || 'ti mandiamo il link per pagare. Stampiamo e spediamo solo dopo il pagamento. Segui l''ordine qui: {LINK} — MicioShop', 'apparel_order', o.id);
  return jsonb_build_object('code', o.code, 'token', o.token);
end $$;

create or replace function public.felpe_track(p_token text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare o public.apparel_orders;
begin
  select * into o from public.apparel_orders where token = p_token;
  if not found then raise exception 'Link non valido'; end if;
  return jsonb_build_object('code', o.code, 'status', o.status, 'payment_status', o.payment_status, 'created_at', o.created_at,
    'pay_link', case when o.payment_status = 'in_attesa' and o.status not in ('annullato','da_approvare') then o.pay_link end,
    'subtotal_cents', o.subtotal_cents, 'shipping_cents', o.shipping_cents, 'total_cents', o.total_cents, 'vat_rate', o.vat_rate, 'vat_cents', o.vat_cents, 'net_cents', o.net_cents,
    'ship', jsonb_build_object('name', o.ship_name, 'city', o.city, 'zip', o.zip, 'province', o.province),
    'carrier', o.carrier, 'tracking_url', o.tracking_url, 'tracking_number', o.tracking_number, 'shipped_at', o.shipped_at, 'cancel_reason', o.cancel_reason,
    'items', (select coalesce(jsonb_agg(jsonb_build_object('title', i.title, 'color', i.color, 'size', i.size, 'qty', i.qty, 'gross_cents', i.gross_cents,
                'design_path', (select image_path from public.designs where id = i.design_id), 'custom', i.upload_path is not null, 'upload_ok', i.upload_ok, 'upload_note', i.upload_note) order by i.sort), '[]')
              from public.apparel_order_items i where i.order_id = o.id),
    'tempi', public._fcfg()->>'tempi');
end $$;

-- ===== staff =====
create or replace function public.felpe_set_paylink(p_order uuid, p_link text) returns void language plpgsql security definer set search_path = public as $$
declare l text := btrim(coalesce(p_link, ''));
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  if l !~ '^https://[^\s<>"]+$' then raise exception 'Incolla un link https valido'; end if;
  update public.apparel_orders set pay_link = l where id = p_order and payment_status = 'in_attesa' and status <> 'annullato';
  if not found then raise exception 'Ordine non trovato, annullato o già pagato'; end if;
  insert into public.apparel_events(order_id, kind) values (p_order, 'link_pagamento');
  perform private._outbox('felpe-paga-' || p_order || '-' || md5(l), 'email', 'acquirente', 'Link per pagare',
    (select 'Ciao ' || split_part(buyer_name, ' ', 1) || ', ecco il link per pagare l''ordine ' || code || ' (' || public._eur(total_cents) || '): ' || l || ' . Appena risulta pagato lo mandiamo in stampa. — MicioShop' from public.apparel_orders where id = p_order),
    'apparel_order', p_order);
end $$;

create or replace function public.felpe_mark_paid(p_order uuid, p_reference text) returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.apparel_orders; ref text := public._clean_text(p_reference, 120);
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  if ref is null then raise exception 'Scrivi il riferimento del pagamento (ID transazione)'; end if;
  select * into o from public.apparel_orders where id = p_order for update;
  if not found then raise exception 'Ordine non trovato'; end if;
  if o.payment_status = 'pagato' then return jsonb_build_object('gia_registrato', true); end if;
  if o.payment_status <> 'in_attesa' then raise exception 'Pagamento già registrato o rimborsato'; end if;
  if exists (select 1 from public.apparel_orders where paid_ref = ref) then raise exception 'Questo riferimento è già usato per un altro ordine'; end if;
  update public.apparel_orders set payment_status = 'pagato', paid_at = now(), paid_ref = ref,
    status = case when status = 'ricevuto' then 'pronto_stampa' else status end where id = o.id returning * into o;
  insert into public.apparel_events(order_id, kind, detail) values (o.id, 'pagato', jsonb_build_object('ref', ref, 'importo', o.total_cents));
  return jsonb_build_object('status', o.status, 'payment_status', o.payment_status);
end $$;

create or replace function public.felpe_review_upload(p_item uuid, p_ok boolean, p_note text default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare it public.apparel_order_items; o public.apparel_orders; pending int; bad int;
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  select * into it from public.apparel_order_items where id = p_item for update;
  if not found or it.upload_path is null then raise exception 'Riga senza immagine del cliente'; end if;
  if not p_ok and public._clean_text(p_note, 300) is null then raise exception 'Scrivi perché l''immagine non va bene: lo diremo al cliente'; end if;
  update public.apparel_order_items set upload_ok = p_ok, upload_note = public._clean_text(p_note, 300) where id = it.id;
  select * into o from public.apparel_orders where id = it.order_id for update;
  select count(*) filter (where upload_path is not null and upload_ok is null), count(*) filter (where upload_ok = false) into pending, bad from public.apparel_order_items where order_id = o.id;
  if o.status = 'da_approvare' and pending = 0 and bad = 0 then
    update public.apparel_orders set status = case when payment_status = 'pagato' then 'pronto_stampa' else 'ricevuto' end where id = o.id returning * into o;
  elsif bad > 0 and o.status not in ('annullato') then
    update public.apparel_orders set status = 'da_approvare' where id = o.id returning * into o;
  end if;
  insert into public.apparel_events(order_id, kind, detail) values (o.id, case when p_ok then 'foto_approvata' else 'foto_rifiutata' end, jsonb_build_object('riga', it.sort, 'nota', p_note));
  return jsonb_build_object('status', o.status, 'da_controllare', pending, 'rifiutate', bad);
end $$;

create or replace function public.felpe_cancel(p_order uuid, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare o public.apparel_orders; why text := public._clean_text(p_reason, 300);
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  if why is null then raise exception 'La motivazione dell''annullamento è obbligatoria'; end if;
  select * into o from public.apparel_orders where id = p_order for update;
  if o.status in ('in_produzione','spedito','consegnato') then raise exception 'L''ordine è già da Printful: annullalo prima su Printful (se ancora possibile), poi qui'; end if;
  update public.apparel_orders set status = 'annullato', cancel_reason = why where id = p_order;
  insert into public.apparel_events(order_id, kind, detail) values (p_order, 'annullato', jsonb_build_object('motivo', why));
end $$;

create or replace function public.felpe_refund(p_order uuid, p_amount int, p_reason text) returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.apparel_orders; why text := public._clean_text(p_reason, 300);
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  if why is null then raise exception 'La motivazione del rimborso è obbligatoria'; end if;
  select * into o from public.apparel_orders where id = p_order for update;
  if o.payment_status not in ('pagato','parzialmente_rimborsato') then raise exception 'L''ordine non risulta pagato'; end if;
  if p_amount is null or p_amount <= 0 or o.refunded_cents + p_amount > o.total_cents then raise exception 'Importo non valido (massimo %)', public._eur(o.total_cents - o.refunded_cents); end if;
  update public.apparel_orders set refunded_cents = refunded_cents + p_amount,
    payment_status = case when refunded_cents + p_amount = total_cents then 'rimborsato' else 'parzialmente_rimborsato' end where id = o.id returning * into o;
  insert into public.apparel_events(order_id, kind, detail) values (o.id, 'rimborso', jsonb_build_object('importo', p_amount, 'motivo', why));
  return jsonb_build_object('payment_status', o.payment_status, 'refunded_cents', o.refunded_cents);
end $$;

create or replace function public.felpe_note(p_order uuid, p_note text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  update public.apparel_orders set staff_notes = public._clean_text(p_note, 1000) where id = p_order;
end $$;

create or replace function public.felpe_mark_delivered(p_order uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  update public.apparel_orders set status = 'consegnato' where id = p_order and status = 'spedito';
  if not found then raise exception 'Si segna consegnato solo un ordine spedito'; end if;
  insert into public.apparel_events(order_id, kind) values (p_order, 'consegnato');
end $$;

create or replace function public.felpe_dashboard(p_month date default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare m0 timestamptz := date_trunc('month', coalesce(p_month, current_date)); m1 timestamptz := m0 + interval '1 month';
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  return jsonb_build_object(
    'da_approvare', (select count(*) from public.apparel_orders where status = 'da_approvare'),
    'senza_link', (select count(*) from public.apparel_orders where payment_status = 'in_attesa' and pay_link is null and status not in ('annullato','da_approvare')),
    'in_attesa_pagamento', (select count(*) from public.apparel_orders where payment_status = 'in_attesa' and status <> 'annullato'),
    'pronti_stampa', (select count(*) from public.apparel_orders where status = 'pronto_stampa'),
    'bozze_printful', (select count(*) from public.apparel_orders where status = 'bozza_printful'),
    'in_produzione', (select count(*) from public.apparel_orders where status = 'in_produzione'),
    'problemi', (select count(*) from public.apparel_orders where status = 'problema'),
    'mese', jsonb_build_object('da', m0,
      'ordini_pagati', (select count(*) from public.apparel_orders where paid_at >= m0 and paid_at < m1),
      'incassato', (select coalesce(sum(total_cents - refunded_cents), 0) from public.apparel_orders where paid_at >= m0 and paid_at < m1),
      'imponibile', (select coalesce(sum(round(net_cents * (total_cents - refunded_cents)::numeric / nullif(total_cents, 0))), 0) from public.apparel_orders where paid_at >= m0 and paid_at < m1),
      'costo_printful', (select coalesce(sum(round(((printful_costs->>'total')::numeric) * 100)), 0) from public.apparel_orders where paid_at >= m0 and paid_at < m1 and printful_costs ? 'total')));
end $$;

-- ===== Printful (solo la funzione server "printful", con ruolo service_role) =====
create or replace function public.felpe_staff_ok() returns boolean language sql stable security definer set search_path = public as $$ select public.is_manager() $$;

create or replace function public.felpe_printful_payload(p_order uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare o public.apparel_orders;
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then raise exception 'Permesso negato'; end if;
  select * into o from public.apparel_orders where id = p_order;
  if not found then raise exception 'Ordine non trovato'; end if;
  return jsonb_build_object('order', jsonb_build_object('id', o.id, 'code', o.code, 'status', o.status, 'payment_status', o.payment_status, 'printful_order_id', o.printful_order_id,
      'recipient', jsonb_build_object('name', o.ship_name, 'address1', o.address1, 'address2', o.address2, 'city', o.city, 'zip', o.zip, 'state_code', o.province,
        'country_code', o.country, 'phone', o.buyer_phone, 'email', o.buyer_email)),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'variant_id', i.variant_id, 'qty', i.qty, 'unit_cents', i.unit_cents, 'title', i.title,
        'placement', m.placement, 'design_path', d.image_path, 'upload_path', i.upload_path, 'upload_ok', i.upload_ok) order by i.sort), '[]')
      from public.apparel_order_items i join public.apparel_models m on m.id = i.model_id left join public.designs d on d.id = i.design_id where i.order_id = o.id));
end $$;

create or replace function public.felpe_printful_set(p_order uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.apparel_orders; v_status text := p->>'status';
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then raise exception 'Permesso negato'; end if;
  select * into o from public.apparel_orders where id = p_order for update;
  if not found then raise exception 'Ordine non trovato'; end if;
  if v_status is not null and v_status not in ('bozza_printful','in_produzione','spedito','problema','pronto_stampa') then raise exception 'Stato non valido'; end if;
  update public.apparel_orders set
    printful_order_id = coalesce((p->>'printful_order_id')::bigint, printful_order_id),
    printful_status = coalesce(p->>'printful_status', printful_status),
    printful_costs = coalesce(p->'costs', printful_costs),
    status = case when v_status is not null and status <> 'annullato' then v_status else status end,
    carrier = coalesce(p->>'carrier', carrier), tracking_number = coalesce(p->>'tracking_number', tracking_number), tracking_url = coalesce(p->>'tracking_url', tracking_url),
    shipped_at = case when v_status = 'spedito' then coalesce(shipped_at, now()) else shipped_at end
  where id = o.id returning * into o;
  insert into public.apparel_events(order_id, kind, detail) values (o.id, coalesce(p->>'event', 'printful'), p - 'costs');
  if v_status = 'spedito' and o.tracking_url is not null then
    perform private._outbox('felpe-spedito-' || o.id, 'email', 'acquirente', 'Ordine ' || o.code || ' spedito',
      'Ciao ' || split_part(o.buyer_name, ' ', 1) || ', il tuo ordine ' || o.code || ' è stato spedito con ' || coalesce(o.carrier, 'corriere') || '. Puoi seguirlo qui: ' || o.tracking_url || ' — MicioShop', 'apparel_order', o.id);
  end if;
  return jsonb_build_object('status', o.status);
end $$;

-- ordine trovato dal codice (per i messaggi che Printful manda con external_id)
create or replace function public.felpe_order_by_code(p_code text) returns uuid language sql stable security definer set search_path = public as $$
  select id from public.apparel_orders where code = p_code and coalesce(auth.jwt()->>'role', '') = 'service_role'
$$;
