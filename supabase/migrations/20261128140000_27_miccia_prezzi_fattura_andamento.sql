-- 27 · Miccia: prezzi con IVA, Europa / resto del mondo, dati di fatturazione, fattura automatica, andamento delle iscrizioni
-- · Europa: 12 € + IVA 22% = 14,64 €; fuori dall'Europa: 18 $ senza IVA. Due link di pagamento Stripe (uno per valuta).
-- · prima di pagare l'iscritto lascia i dati per la fattura; dopo il pagamento la funzione server la crea su Fatture in Cloud e la manda per email
-- · il Tecnico vede in tempo reale a che punto è ogni iscrizione: registrato → email confermata → entrato → pagato → fattura

alter table public.mi_users add column if not exists region text not null default 'eu' check (region in ('eu','world'));
alter table public.mi_users add column if not exists billing jsonb;
alter table public.mi_users add column if not exists invoice_id text;
alter table public.mi_users add column if not exists invoice_number text;
alter table public.mi_users add column if not exists invoice_at timestamptz;
alter table public.mi_users add column if not exists invoice_err text;
update public.settings set data = jsonb_set(data, '{miccia}', coalesce(data->'miccia', '{}') || '{"priceEur":1200,"vatRate":22,"priceUsd":1800}'::jsonb) where id = 1;

create or replace function public.mi_prices() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('net_eur', coalesce((s->>'priceEur')::int, 1200), 'vat_rate', coalesce((s->>'vatRate')::numeric, 22),
    'gross_eur', round(coalesce((s->>'priceEur')::int, 1200) * (1 + coalesce((s->>'vatRate')::numeric, 22) / 100))::int, 'usd', coalesce((s->>'priceUsd')::int, 1800),
    'link_eur', nullif(s->>'payLink', ''), 'link_usd', nullif(s->>'payLinkUsd', ''))
  from (select coalesce((select data->'miccia' from public.settings where id = 1), '{}') as s) x
$$;

create or replace function public.mi_me(p_name text default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare u auth.users; me public.mi_users; r text := public.my_role(); nm text; pr jsonb := public.mi_prices();
begin
  if auth.uid() is null then raise exception 'Accedi per continuare'; end if;
  select * into u from auth.users where id = auth.uid();
  select * into me from public.mi_users where id = auth.uid();
  if not found then
    nm := coalesce(public._clean_text(p_name, 40), public._clean_text(u.raw_user_meta_data->>'name', 40), initcap(split_part(u.email, '@', 1)));
    if r = 'tecnico' then nm := 'Assistenza'; end if;
    insert into public.mi_users(id, name, email, hue, is_help, privacy_at, region)
    values (u.id, nm, lower(u.email), 10 + floor(random() * 40)::int, coalesce(r = 'tecnico', false), case when coalesce((u.raw_user_meta_data->>'privacy')::boolean, false) then now() end,
      case when u.raw_user_meta_data->>'region' = 'world' then 'world' else 'eu' end)
    on conflict (id) do nothing;   -- due richieste insieme al primo accesso: vince la prima
    select * into me from public.mi_users where id = u.id;
    insert into public.mi_signals(user_id) values (u.id) on conflict do nothing;
  end if;
  update public.mi_users set last_seen = now() where id = me.id;
  return jsonb_build_object('id', me.id, 'name', me.name, 'email', me.email, 'hue', me.hue, 'blocked', me.blocked, 'is_help', me.is_help,
    'is_admin', public.is_manager(), 'help_id', (select id from public.mi_users where is_help and not blocked order by created_at limit 1), 'now', now(),
    'access', public.mi_access(me.id), 'free', me.free, 'paid_at', me.paid_at, 'region', me.region, 'billing', me.billing,
    'pay_link', case when me.region = 'world' then pr->>'link_usd' else pr->>'link_eur' end,
    'net_eur', pr->'net_eur', 'vat_rate', pr->'vat_rate', 'gross_eur', pr->'gross_eur', 'usd', pr->'usd');
end $$;

-- Europa o resto del mondo: lo sceglie l'iscritto finché non ha pagato
create or replace function public.mi_region(p_region text) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Accedi per continuare'; end if;
  if p_region not in ('eu','world') then raise exception 'Scelta non valida'; end if;
  update public.mi_users set region = p_region where id = auth.uid() and paid_at is null;
end $$;

-- dati per la fattura, lasciati prima di pagare
create or replace function public.mi_billing(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare b jsonb;
begin
  if auth.uid() is null then raise exception 'Accedi per continuare'; end if;
  b := jsonb_strip_nulls(jsonb_build_object('name', public._clean_text(p->>'name', 120), 'street', public._clean_text(p->>'street', 160), 'postal_code', public._clean_text(p->>'postal_code', 16),
    'city', public._clean_text(p->>'city', 80), 'province', upper(public._clean_text(p->>'province', 4)), 'country', public._clean_text(p->>'country', 60),
    'country_iso', case when upper(coalesce(p->>'country_iso', '')) ~ '^[A-Z]{2}$' then upper(p->>'country_iso') end,
    'tax_code', upper(regexp_replace(coalesce(p->>'tax_code', ''), '\s', '', 'g')), 'vat_number', upper(regexp_replace(coalesce(p->>'vat_number', ''), '\s', '', 'g'))));
  if coalesce(length(b->>'name'), 0) < 3 then raise exception 'Scrivi nome e cognome (o ragione sociale) per la fattura'; end if;
  if b->>'street' is null or b->>'city' is null or b->>'postal_code' is null or b->>'country' is null then raise exception 'Completa indirizzo, CAP, città e paese per la fattura'; end if;
  if b->>'tax_code' = '' then b := b - 'tax_code'; end if; if b->>'vat_number' = '' then b := b - 'vat_number'; end if;
  if length(coalesce(b->>'tax_code', '')) > 20 or length(coalesce(b->>'vat_number', '')) > 20 then raise exception 'Codice fiscale o partita IVA non validi'; end if;
  update public.mi_users set billing = b where id = auth.uid();
  if not found then raise exception 'Account non trovato'; end if;
end $$;

-- ===== solo per la funzione server =====
create or replace function public.mi_srv_user(p_user uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then raise exception 'Permesso negato'; end if;
  return (select jsonb_build_object('id', u.id, 'name', u.name, 'email', u.email, 'region', u.region, 'billing', u.billing, 'paid_at', u.paid_at, 'paid_ref', u.paid_ref,
    'paid_amount', u.paid_amount, 'paid_currency', u.paid_currency, 'invoice_id', u.invoice_id) from public.mi_users u where u.id = p_user);
end $$;
create or replace function public.mi_srv_invoice(p_user uuid, p_id text, p_number text, p_err text) returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then raise exception 'Permesso negato'; end if;
  update public.mi_users set invoice_id = coalesce(p_id, invoice_id), invoice_number = coalesce(p_number, invoice_number), invoice_at = case when p_id is not null then now() else invoice_at end, invoice_err = left(p_err, 300) where id = p_user;
  insert into public.mi_admin_log(kind, detail) values (case when p_err is null then 'fattura' else 'fattura_errore' end, jsonb_strip_nulls(jsonb_build_object('id', p_user, 'invoice', p_id, 'number', p_number, 'err', left(p_err, 300))));
end $$;

-- ===== area Tecnico =====
create or replace function public.mi_admin_config(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare l text; k text;
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  foreach k in array array['pay_link','pay_link_usd'] loop
    if p ? k then
      l := btrim(coalesce(p->>k, ''));
      if l <> '' and l !~ '^https://(buy|donate|book)\.stripe\.com/[A-Za-z0-9_/-]+$' then raise exception 'Il link deve essere un Payment Link di Stripe (https://buy.stripe.com/...)'; end if;
      update public.settings set data = jsonb_set(data, array['miccia', case when k = 'pay_link' then 'payLink' else 'payLinkUsd' end], to_jsonb(l)) where id = 1;
    end if;
  end loop;
  insert into public.mi_admin_log(kind, detail) values ('link_pagamento', p);
end $$;

create or replace function public.mi_admin_users() returns jsonb language plpgsql security definer set search_path = public as $$
declare pr jsonb := public.mi_prices();
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  perform public.mi_purge();
  return jsonb_build_object('now', now(),
    'config', jsonb_build_object('pay_link', coalesce(pr->>'link_eur', ''), 'pay_link_usd', coalesce(pr->>'link_usd', ''), 'net_eur', pr->'net_eur', 'vat_rate', pr->'vat_rate', 'gross_eur', pr->'gross_eur', 'usd', pr->'usd'),
    'stats', jsonb_build_object('iscritti', (select count(*) from public.mi_users), 'online', (select count(*) from public.mi_users where last_seen > now() - interval '75 seconds'),
      'nuovi_7g', (select count(*) from public.mi_users where created_at > now() - interval '7 days'), 'bloccati', (select count(*) from public.mi_users where blocked),
      'in_attesa', (select count(*) from public.mi_messages where opened_at is null), 'in_fiamme', (select count(*) from public.mi_messages where opened_at is not null),
      'conversazioni', (select count(*) from public.mi_chats),
      'paganti', (select count(*) from public.mi_users where paid_at is not null), 'gratuiti', (select count(*) from public.mi_users where free and paid_at is null and not is_help),
      'da_pagare', (select count(*) from public.mi_users u where not public.mi_access(u.id) and not u.blocked),
      'incasso_eur', (select coalesce(sum(paid_amount), 0) from public.mi_users where paid_currency = 'eur'), 'incasso_usd', (select coalesce(sum(paid_amount), 0) from public.mi_users where paid_currency = 'usd'),
      'fatture', (select count(*) from public.mi_users where invoice_id is not null), 'fatture_errore', (select count(*) from public.mi_users where paid_at is not null and invoice_id is null)),
    -- andamento: tutte le iscrizioni degli ultimi 30 giorni, anche chi non ha ancora confermato l'email o non è mai entrato
    'funnel', coalesce((select jsonb_agg(x order by x.created_at desc) from (
      select a.id, lower(a.email) as email, coalesce(u.name, a.raw_user_meta_data->>'name') as name, a.created_at, a.email_confirmed_at is not null as confirmed, a.email_confirmed_at as confirmed_at,
        u.id is not null as entered, u.created_at as entered_at, coalesce(u.region, case when a.raw_user_meta_data->>'region' = 'world' then 'world' else 'eu' end) as region,
        u.paid_at, coalesce(u.free, false) as free, u.billing is not null as billing, u.invoice_id is not null as invoiced, u.invoice_err
      from auth.users a left join public.mi_users u on u.id = a.id
      where a.created_at > now() - interval '30 days' and not exists (select 1 from public.profiles p where p.id = a.id)
      order by a.created_at desc limit 100) x), '[]'),
    'users', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'email', u.email, 'hue', u.hue, 'blocked', u.blocked, 'is_help', u.is_help,
        'created_at', u.created_at, 'last_seen', u.last_seen, 'online', coalesce(u.last_seen > now() - interval '75 seconds', false),
        'confirmed', (select a.email_confirmed_at is not null from auth.users a where a.id = u.id),
        'staff', exists (select 1 from public.profiles p where p.id = u.id and p.role in ('tecnico','titolare')),
        'free', u.free, 'paid_at', u.paid_at, 'paid_amount', u.paid_amount, 'paid_currency', u.paid_currency, 'access', public.mi_access(u.id), 'region', u.region,
        'invoice_number', u.invoice_number, 'invoiced', u.invoice_id is not null, 'invoice_err', u.invoice_err,
        'chats', (select count(*) from public.mi_chats c where c.a = u.id or c.b = u.id),
        'pending', (select count(*) from public.mi_messages m where m.sender = u.id)) order by u.created_at desc) from public.mi_users u), '[]'));
end $$;
