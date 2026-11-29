-- 33 · SunMex: l'attività paga un abbonamento invece della una tantum
-- · in Europa 20 € + IVA al mese oppure 200 € + IVA all'anno (2 mesi in omaggio); nel resto del mondo 20 $ al mese o 200 $ all'anno
-- · ogni pagamento (il primo e ogni rinnovo) è una riga di mi_payments, con la sua fattura su Fatture in Cloud
-- · l'accesso dura fino a paid_until (fine del periodo pagato) + 3 giorni di margine; i rinnovi li controlla ogni giorno la funzione server (azione «rinnovi»)
-- · chi aveva pagato la vecchia una tantum (paid_at senza abbonamento) resta attivo
-- · disdetta e cambio carta dal portale clienti di Stripe (settings.data.miccia.portalLink)

alter table public.mi_users add column if not exists sub_id text;
alter table public.mi_users add column if not exists customer_id text;
alter table public.mi_users add column if not exists plan text;
alter table public.mi_users add column if not exists paid_until timestamptz;
alter table public.mi_users add column if not exists sub_status text;
alter table public.mi_users add column if not exists sub_checked_at timestamptz;

create table if not exists public.mi_payments (
  id bigserial primary key,
  user_id uuid not null references public.mi_users(id) on delete cascade,
  ref text not null unique,                 -- fattura Stripe (in_…) o Checkout Session (cs_…)
  amount int not null,                      -- in centesimi, IVA compresa
  currency text not null,
  plan text,                                -- 'mese' | 'anno' | null (vecchia una tantum)
  period_start timestamptz,
  period_end timestamptz,
  invoice_id text, invoice_number text, invoice_err text,
  created_at timestamptz not null default now()
);
create index if not exists mi_payments_user_idx on public.mi_payments (user_id, created_at desc);
alter table public.mi_payments enable row level security;

-- prezzi e link (in centesimi, IVA esclusa)
update public.settings set data = jsonb_set(data, '{miccia}', coalesce(data->'miccia', '{}') || jsonb_build_object(
  'priceEur', 2000, 'priceEurY', 20000, 'priceUsd', 2000, 'priceUsdY', 20000, 'vatRate', 22,
  'payLink', 'https://buy.stripe.com/00wfZh9XfcfQ7lWfyv2ZO0l', 'payLinkId', 'plink_1Uh6kREXI55iByNL50pXFGLs',
  'payLinkY', 'https://buy.stripe.com/00w14nc5nbbMfSsgCz2ZO0m', 'payLinkYId', 'plink_1Uh6ljEXI55iByNLIvYqiuw6',
  'payLinkUsd', 'https://buy.stripe.com/4gMdR99Xfgw6fSs3PN2ZO0n', 'payLinkUsdId', 'plink_1Uh6n6EXI55iByNLb9E4xQe7',
  'payLinkUsdY', 'https://buy.stripe.com/eVqaEXb1jgw6eOo0DB2ZO0o', 'payLinkUsdYId', 'plink_1Uh6oGEXI55iByNLUIwrPQ7t',
  'portalLink', 'https://billing.stripe.com/p/login/dRm3cvfhz0x8dKk71Z2ZO00') - 'grossEur') where id = 1;

create or replace function public.mi_prices() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'net_eur', coalesce((s->>'priceEur')::int, 2000), 'net_eur_y', coalesce((s->>'priceEurY')::int, 20000),
    'vat_rate', coalesce((s->>'vatRate')::numeric, 22),
    'gross_eur', round(coalesce((s->>'priceEur')::int, 2000) * (1 + coalesce((s->>'vatRate')::numeric, 22) / 100))::int,
    'gross_eur_y', round(coalesce((s->>'priceEurY')::int, 20000) * (1 + coalesce((s->>'vatRate')::numeric, 22) / 100))::int,
    'usd', coalesce((s->>'priceUsd')::int, 2000), 'usd_y', coalesce((s->>'priceUsdY')::int, 20000),
    'link_eur', nullif(s->>'payLink', ''), 'link_eur_y', nullif(s->>'payLinkY', ''), 'link_usd', nullif(s->>'payLinkUsd', ''), 'link_usd_y', nullif(s->>'payLinkUsdY', ''),
    'plink_eur', nullif(s->>'payLinkId', ''), 'plink_eur_y', nullif(s->>'payLinkYId', ''), 'plink_usd', nullif(s->>'payLinkUsdId', ''), 'plink_usd_y', nullif(s->>'payLinkUsdYId', ''),
    'portal', nullif(s->>'portalLink', ''))
  from (select coalesce((select data->'miccia' from public.settings where id = 1), '{}') as s) x
$$;

-- accesso: clienti, gratuiti, staff; attività con abbonamento pagato (con 3 giorni di margine sul rinnovo) o con la vecchia una tantum
create or replace function public.mi_access(p_id uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.mi_users u where u.id = p_id and not u.blocked and (u.kind = 'cliente' or u.free or u.is_help
    or (u.paid_until is not null and u.paid_until > now() - interval '3 days')
    or (u.paid_at is not null and u.sub_id is null and u.paid_until is null)
    or exists (select 1 from public.profiles p where p.id = u.id and p.role in ('tecnico','titolare'))))
$$;

-- un pagamento dell'abbonamento (il primo o un rinnovo): solo la funzione server
create or replace function public.mi_srv_sub(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := (p->>'user')::uuid; v_ref text := p->>'ref'; pid bigint; until timestamptz := (p->>'until')::timestamptz;
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then raise exception 'Permesso negato'; end if;
  if coalesce(v_ref, '') = '' then raise exception 'Riferimento del pagamento mancante'; end if;
  if exists (select 1 from public.mi_payments x where x.ref = v_ref and user_id <> uid) then raise exception 'Questo pagamento è già stato usato per un altro account'; end if;
  if exists (select 1 from public.mi_users where sub_id = p->>'sub' and id <> uid) then raise exception 'Questo abbonamento appartiene a un altro account'; end if;
  insert into public.mi_payments(user_id, ref, amount, currency, plan, period_start, period_end)
  values (uid, v_ref, (p->>'amount')::int, lower(p->>'currency'), p->>'plan', (p->>'from')::timestamptz, until)
  on conflict (ref) do nothing returning id into pid;
  update public.mi_users set paid_at = coalesce(paid_at, now()), paid_ref = coalesce(paid_ref, v_ref), paid_amount = coalesce(paid_amount, (p->>'amount')::int),
    paid_currency = coalesce(paid_currency, lower(p->>'currency')), sub_id = coalesce(p->>'sub', sub_id), customer_id = coalesce(p->>'customer', customer_id),
    plan = coalesce(p->>'plan', plan), paid_until = greatest(coalesce(paid_until, until), until), sub_status = coalesce(p->>'status', sub_status), sub_checked_at = now()
  where id = uid;
  if not found then raise exception 'Account non trovato'; end if;
  if pid is not null then insert into public.mi_admin_log(kind, detail) values ('pagamento', p - 'user' || jsonb_build_object('id', uid)); end if;
  return jsonb_build_object('nuovo', pid is not null, 'payment', pid);
end $$;

-- stato dell'abbonamento senza un nuovo pagamento (scaduto, disdetto, in ritardo…)
create or replace function public.mi_srv_sub_status(p_user uuid, p_status text, p_until timestamptz) returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then raise exception 'Permesso negato'; end if;
  update public.mi_users set sub_status = p_status, sub_checked_at = now(), paid_until = case when p_until is not null and p_until < coalesce(paid_until, p_until) then paid_until else coalesce(p_until, paid_until) end where id = p_user;
end $$;

-- abbonamenti da ricontrollare su Stripe: in scadenza entro un giorno (o scaduti da poco), al massimo ogni 6 ore
create or replace function public.mi_srv_due() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then raise exception 'Permesso negato'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'sub', sub_id)) from (select id, sub_id from public.mi_users
    where sub_id is not null and paid_until < now() + interval '1 day' and paid_until > now() - interval '40 days'
      and coalesce(sub_checked_at, '-infinity') < now() - interval '6 hours' and coalesce(sub_status, '') not in ('canceled', 'incomplete_expired')
    order by paid_until limit 50) x), '[]');
end $$;

-- fattura di un pagamento
create or replace function public.mi_srv_pay_invoice(p_id bigint, p_inv text, p_number text, p_err text) returns void language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then raise exception 'Permesso negato'; end if;
  update public.mi_payments set invoice_id = coalesce(p_inv, invoice_id), invoice_number = coalesce(p_number, invoice_number), invoice_err = case when p_inv is not null then p_err else coalesce(p_err, invoice_err) end where id = p_id returning user_id into u;
  -- la prima fattura resta anche sull'account (andamento e area Tecnico)
  update public.mi_users set invoice_id = coalesce(invoice_id, p_inv), invoice_number = coalesce(invoice_number, p_number), invoice_err = case when p_inv is not null then null else p_err end
  where id = u and (invoice_id is null);
end $$;

-- dati per la fattura: l'iscritto e i suoi pagamenti senza fattura
create or replace function public.mi_srv_user(p_user uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then raise exception 'Permesso negato'; end if;
  return (select jsonb_build_object('id', u.id, 'name', u.name, 'email', u.email, 'region', u.region, 'billing', u.billing, 'paid_at', u.paid_at, 'paid_ref', u.paid_ref,
    'paid_amount', u.paid_amount, 'paid_currency', u.paid_currency, 'invoice_id', u.invoice_id, 'biz', u.biz, 'plan', u.plan,
    'pending', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'ref', p.ref, 'amount', p.amount, 'currency', p.currency, 'plan', p.plan, 'from', p.period_start, 'until', p.period_end) order by p.created_at)
      from public.mi_payments p where p.user_id = u.id and p.invoice_id is null), '[]'),
    'payments', (select count(*) from public.mi_payments p where p.user_id = u.id)) from public.mi_users u where u.id = p_user);
end $$;

-- il Tecnico salva i link di pagamento e del portale
create or replace function public.mi_admin_config(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare l text; k text; m jsonb := '{"pay_link":"payLink","pay_link_y":"payLinkY","pay_link_usd":"payLinkUsd","pay_link_usd_y":"payLinkUsdY","portal":"portalLink"}';
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  for k in select jsonb_object_keys(m) loop
    if p ? k then
      l := btrim(coalesce(p->>k, ''));
      if k = 'portal' and l <> '' and l !~ '^https://billing\.stripe\.com/p/login/[A-Za-z0-9_-]+$' then raise exception 'Il portale deve essere un link di Stripe (https://billing.stripe.com/p/login/...)'; end if;
      if k <> 'portal' and l <> '' and l !~ '^https://(buy|donate|book)\.stripe\.com/[A-Za-z0-9_/-]+$' then raise exception 'Il link deve essere un Payment Link di Stripe (https://buy.stripe.com/...)'; end if;
      update public.settings set data = jsonb_set(data, array['miccia', m->>k], to_jsonb(l)) where id = 1;
    end if;
  end loop;
  insert into public.mi_admin_log(kind, detail) values ('link_pagamento', p);
end $$;

-- mi_me: link mensile e annuale, piano, scadenza, portale
do $$
declare src text;
begin
  select pg_get_functiondef('public.mi_me(text)'::regprocedure) into src;
  if position('''pay_link_y''' in src) = 0 then
    src := replace(src, '''pay_link'', case when me.kind', '''pay_link_y'', case when me.kind = ''attivita'' and not public.mi_biz_ready(me) then null when me.region = ''world'' then pr->>''link_usd_y'' else pr->>''link_eur_y'' end,
    ''plan'', me.plan, ''paid_until'', me.paid_until, ''sub_status'', me.sub_status, ''subscribed'', me.sub_id is not null, ''portal'', pr->>''portal'',
    ''net_eur_y'', pr->''net_eur_y'', ''gross_eur_y'', pr->''gross_eur_y'', ''usd_y'', pr->''usd_y'',
    ''pay_link'', case when me.kind');
    execute src;
  end if;
end $$;

-- mi_admin_users: link annuali e portale, abbonati, incassi da tutti i pagamenti, piano e scadenza per iscritto
do $$
declare src text;
begin
  select pg_get_functiondef('public.mi_admin_users()'::regprocedure) into src;
  if position('''abbonati''' in src) = 0 then
    src := replace(src, '''config'', jsonb_build_object(''pay_link'', coalesce(pr->>''link_eur'', ''''),', '''config'', jsonb_build_object(''pay_link'', coalesce(pr->>''link_eur'', ''''), ''pay_link_y'', coalesce(pr->>''link_eur_y'', ''''), ''pay_link_usd_y'', coalesce(pr->>''link_usd_y'', ''''), ''portal'', coalesce(pr->>''portal'', ''''), ''net_eur_y'', pr->''net_eur_y'', ''gross_eur_y'', pr->''gross_eur_y'', ''usd_y'', pr->''usd_y'',');
    src := replace(src, '''incasso_eur'', (select coalesce(sum(paid_amount), 0) from public.mi_users where paid_currency = ''eur''), ''incasso_usd'', (select coalesce(sum(paid_amount), 0) from public.mi_users where paid_currency = ''usd''),',
      '''incasso_eur'', (select coalesce(sum(amount), 0) from public.mi_payments where currency = ''eur'') + (select coalesce(sum(paid_amount), 0) from public.mi_users x where paid_currency = ''eur'' and not exists (select 1 from public.mi_payments p where p.user_id = x.id)),
      ''incasso_usd'', (select coalesce(sum(amount), 0) from public.mi_payments where currency = ''usd'') + (select coalesce(sum(paid_amount), 0) from public.mi_users x where paid_currency = ''usd'' and not exists (select 1 from public.mi_payments p where p.user_id = x.id)),
      ''abbonati'', (select count(*) from public.mi_users where paid_until > now()), ''incasso_30g'', (select coalesce(sum(amount), 0) from public.mi_payments where currency = ''eur'' and created_at > now() - interval ''30 days''),');
    src := replace(src, '''kind'', u.kind, ''verified'', u.verified,', '''kind'', u.kind, ''plan'', u.plan, ''paid_until'', u.paid_until, ''sub_status'', u.sub_status, ''verified'', u.verified,');
    execute src;
  end if;
end $$;

-- totali per Myvikon.it: incassi da tutti i pagamenti (primi e rinnovi)
create or replace function public.myvikon_stats(p_key text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare h text := (select value from public.mi_private where key = 'myvikon_stats_sha256'); mesi text[] := array['gen','feb','mar','apr','mag','giu','lug','ago','set','ott','nov','dic'];
begin
  if h is null or coalesce(p_key, '') = '' or encode(sha256(convert_to(p_key, 'UTF8')), 'hex') <> h then raise exception 'Permesso negato' using errcode = '42501'; end if;
  return (with u as (select x.* from public.mi_users x where not x.is_help and not exists (select 1 from public.profiles p where p.id = x.id and p.role in ('tecnico','titolare'))),
    pay as (select p.amount, p.currency, p.created_at from public.mi_payments p join u on u.id = p.user_id
      union all select x.paid_amount, x.paid_currency, x.paid_at from u x where x.paid_at is not null and not exists (select 1 from public.mi_payments p where p.user_id = x.id))
    select jsonb_build_object('currency', 'EUR',
      'kpis', jsonb_build_array(
        jsonb_build_object('label', 'Iscritti', 'value', (select count(*) from u)),
        jsonb_build_object('label', 'Abbonati attivi', 'value', (select count(*) from u where paid_until > now())),
        jsonb_build_object('label', 'Incasso in €', 'money', true, 'value', (select round(coalesce(sum(amount), 0) / 100.0, 2) from pay where currency = 'eur')),
        jsonb_build_object('label', 'Incasso in $', 'value', (select round(coalesce(sum(amount), 0) / 100.0, 2) from pay where currency = 'usd'))),
      'extra', jsonb_build_object('gratuiti', (select count(*) from u where free and paid_at is null), 'da_pagare', (select count(*) from u where kind = 'attivita' and not free and not public.mi_access(id) and not blocked),
        'nuovi_7g', (select count(*) from u where created_at > now() - interval '7 days'), 'fatture_da_fare', (select count(*) from public.mi_payments p join u on u.id = p.user_id where p.invoice_id is null)),
      'labels', jsonb_build_object('volume', 'Incasso €', 'clienti', 'Nuovi iscritti'),
      'months', (select jsonb_agg(jsonb_build_object('m', mesi[extract(month from d)::int],
          'volume', (select round(coalesce(sum(amount), 0) / 100.0, 2) from pay where currency = 'eur' and date_trunc('month', created_at) = d),
          'clienti', (select count(*) from u where date_trunc('month', created_at) = d)) order by d)
        from generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') d)));
end $$;

-- ogni giorno alle 6:17 la funzione server ricontrolla su Stripe gli abbonamenti in scadenza (la chiave qui sotto è quella pubblica del sito)
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.schedule('sunmex-rinnovi', '17 */6 * * *', $c$select net.http_post(url := 'https://bttchebcnkbohqhiqyyf.supabase.co/functions/v1/miccia', headers := '{"Content-Type":"application/json","Authorization":"Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ0dGNoZWJjbmtib2hxaGlxeXlmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMzNTM4NjcsImV4cCI6MjEwODkyOTg2N30.tylUqCS15Gxnlmpn8n1xG65tk4zGRJ2YqKQHg6cBOBM"}'::jsonb, body := '{"action":"rinnovi"}'::jsonb)$c$);
  end if;
end $$;

revoke all on function public.mi_srv_sub(jsonb), public.mi_srv_sub_status(uuid, text, timestamptz), public.mi_srv_due(), public.mi_srv_pay_invoice(bigint, text, text, text) from public, anon, authenticated;
