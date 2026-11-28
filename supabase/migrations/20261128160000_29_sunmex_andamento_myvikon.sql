-- 29 · SunMex: andamento per l'area admin di Myvikon.it (Lavori → «Andamento delle mie webapp»)
-- · public.myvikon_stats(p_key) restituisce solo totali (iscritti, paganti, incassi, ultimi 6 mesi): nessun nome, email o messaggio
-- · la chiave la conosce solo il server di Myvikon; qui resta soltanto la sua impronta (sha256), in una tabella non leggibile dal browser

create table if not exists public.mi_private (key text primary key, value text not null, updated_at timestamptz not null default now());
alter table public.mi_private enable row level security;   -- nessuna regola: la leggono solo le funzioni del server

create or replace function public.myvikon_stats(p_key text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare h text := (select value from public.mi_private where key = 'myvikon_stats_sha256'); mesi text[] := array['gen','feb','mar','apr','mag','giu','lug','ago','set','ott','nov','dic'];
begin
  if h is null or coalesce(p_key, '') = '' or encode(sha256(convert_to(p_key, 'UTF8')), 'hex') <> h then raise exception 'Permesso negato' using errcode = '42501'; end if;
  return (with u as (select x.* from public.mi_users x where not x.is_help and not exists (select 1 from public.profiles p where p.id = x.id and p.role in ('tecnico','titolare')))
    select jsonb_build_object('currency', 'EUR',
      'kpis', jsonb_build_array(
        jsonb_build_object('label', 'Iscritti', 'value', (select count(*) from u)),
        jsonb_build_object('label', 'Hanno pagato', 'value', (select count(*) from u where paid_at is not null)),
        jsonb_build_object('label', 'Incasso in €', 'money', true, 'value', (select round(coalesce(sum(paid_amount), 0) / 100.0, 2) from u where paid_currency = 'eur')),
        jsonb_build_object('label', 'Incasso in $', 'value', (select round(coalesce(sum(paid_amount), 0) / 100.0, 2) from u where paid_currency = 'usd'))),
      'extra', jsonb_build_object('gratuiti', (select count(*) from u where free and paid_at is null), 'da_pagare', (select count(*) from u where not free and paid_at is null and not blocked),
        'nuovi_7g', (select count(*) from u where created_at > now() - interval '7 days'), 'fatture_da_fare', (select count(*) from u where paid_at is not null and invoice_id is null)),
      'labels', jsonb_build_object('volume', 'Incasso €', 'clienti', 'Nuovi iscritti'),
      'months', (select jsonb_agg(jsonb_build_object('m', mesi[extract(month from d)::int],
          'volume', (select round(coalesce(sum(paid_amount), 0) / 100.0, 2) from u where paid_currency = 'eur' and date_trunc('month', paid_at) = d),
          'clienti', (select count(*) from u where date_trunc('month', created_at) = d)) order by d)
        from generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') d)));
end $$;
grant execute on function public.myvikon_stats(text) to anon, authenticated;
