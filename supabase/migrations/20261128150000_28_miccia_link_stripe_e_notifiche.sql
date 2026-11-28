-- 28 · Miccia: link di pagamento Stripe riconosciuti per codice, notifiche sul telefono (web push senza contenuto)
-- · il pagamento vale anche se Stripe lo incassa in un'altra valuta (Adaptive Pricing): conta che arrivi da uno dei due link del negozio
-- · notifiche: il telefono riceve solo un avviso «hai un nuovo messaggio», mai il contenuto. Le chiavi (VAPID) le genera e le conserva il server.

create or replace function public.mi_prices() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('net_eur', coalesce((s->>'priceEur')::int, 1200), 'vat_rate', coalesce((s->>'vatRate')::numeric, 22),
    'gross_eur', round(coalesce((s->>'priceEur')::int, 1200) * (1 + coalesce((s->>'vatRate')::numeric, 22) / 100))::int, 'usd', coalesce((s->>'priceUsd')::int, 1800),
    'link_eur', nullif(s->>'payLink', ''), 'link_usd', nullif(s->>'payLinkUsd', ''), 'plink_eur', nullif(s->>'payLinkId', ''), 'plink_usd', nullif(s->>'payLinkUsdId', ''))
  from (select coalesce((select data->'miccia' from public.settings where id = 1), '{}') as s) x
$$;

create table if not exists public.mi_push_subs (endpoint text primary key, user_id uuid not null references public.mi_users(id) on delete cascade, active boolean not null default true, created_at timestamptz not null default now());
create index if not exists mi_push_subs_user_idx on public.mi_push_subs (user_id);
create table if not exists public.mi_push_queue (user_id uuid primary key references public.mi_users(id) on delete cascade, at timestamptz not null default now(), sent_at timestamptz);
create table if not exists public.mi_vapid (id int primary key default 1 check (id = 1), pub text not null, priv jsonb not null, created_at timestamptz not null default now());
alter table public.mi_push_subs enable row level security;
alter table public.mi_push_queue enable row level security;
alter table public.mi_vapid enable row level security;

-- il telefono si iscrive agli avvisi: si accettano solo gli indirizzi dei servizi di notifica di Google, Apple, Mozilla e Microsoft
create or replace function public.mi_push_ok(p text) returns boolean language sql immutable as $$
  select p ~ '^https://([a-z0-9-]+\.)*(googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)/[A-Za-z0-9_:=%./?&+-]+$' and length(p) < 1000
$$;
create or replace function public.mi_push_save(p_endpoint text) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.mi_uid();
begin
  if not public.mi_push_ok(p_endpoint) then raise exception 'Questo dispositivo non può ricevere le notifiche'; end if;
  insert into public.mi_push_subs(endpoint, user_id) values (p_endpoint, me) on conflict (endpoint) do update set user_id = me, active = true, created_at = now();
  update public.mi_push_subs set active = false where user_id = me and active and endpoint not in (select endpoint from public.mi_push_subs where user_id = me and active order by created_at desc limit 5);   -- al massimo 5 dispositivi
end $$;
create or replace function public.mi_push_off(p_endpoint text) returns void language plpgsql security definer set search_path = public as $$
begin
  update public.mi_push_subs set active = false where endpoint = p_endpoint and user_id = auth.uid();
end $$;

-- a ogni nuovo messaggio: segnale in tempo reale e, se il destinatario non ha l'app aperta, avviso sul telefono
create or replace function public.mi_messages_signal() returns trigger language plpgsql security definer set search_path = public as $$
declare r public.mi_messages := coalesce(new, old);
begin
  update public.mi_signals set n = n + 1, at = now() where user_id in (r.sender, r.recipient);
  if tg_op = 'DELETE' and old.media_path is not null then insert into public.mi_trash(path) values (old.media_path) on conflict do nothing; end if;
  if tg_op = 'INSERT' and exists (select 1 from public.mi_push_subs where user_id = new.recipient and active)
     and not exists (select 1 from public.mi_users where id = new.recipient and last_seen > now() - interval '20 seconds') then
    insert into public.mi_push_queue(user_id) values (new.recipient) on conflict (user_id) do update set at = now(), sent_at = null;
    if exists (select 1 from pg_extension where extname = 'pg_net') then   -- sveglia la funzione server (la chiave qui sotto è quella pubblica del sito)
      execute $q$select net.http_post(url := 'https://bttchebcnkbohqhiqyyf.supabase.co/functions/v1/miccia', headers := '{"Content-Type":"application/json","Authorization":"Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ0dGNoZWJjbmtib2hxaGlxeXlmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMzNTM4NjcsImV4cCI6MjEwODkyOTg2N30.tylUqCS15Gxnlmpn8n1xG65tk4zGRJ2YqKQHg6cBOBM"}'::jsonb, body := '{"action":"spingi"}'::jsonb)$q$;
    end if;
  end if;
  return null;
end $$;

-- ===== solo per la funzione server =====
create or replace function public.mi_srv_vapid(p_pub text default null, p_priv jsonb default null) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then raise exception 'Permesso negato'; end if;
  if p_pub is not null and p_priv is not null then insert into public.mi_vapid(id, pub, priv) values (1, p_pub, p_priv) on conflict (id) do nothing; end if;
  return (select jsonb_build_object('pub', pub, 'priv', priv) from public.mi_vapid where id = 1);
end $$;
create or replace function public.mi_srv_push_take() returns text[] language plpgsql security definer set search_path = public as $$
declare v text[];
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then raise exception 'Permesso negato'; end if;
  with q as (update public.mi_push_queue set sent_at = now() where sent_at is null returning user_id)
  select coalesce(array_agg(s.endpoint), '{}') into v from public.mi_push_subs s where s.active and s.user_id in (select user_id from q);
  return v;
end $$;
create or replace function public.mi_srv_push_gone(p_endpoints text[]) returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then raise exception 'Permesso negato'; end if;
  update public.mi_push_subs set active = false where endpoint = any(p_endpoints);
end $$;
