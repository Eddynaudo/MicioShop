-- 26 · Miccia: accesso a pagamento una tantum (12 € / 15 $) con Stripe, account gratuiti creati dal Tecnico
-- · chi si iscrive da solo entra solo dopo il pagamento, verificato dalla funzione server su Stripe (mai dal browser)
-- · il Tecnico può creare account gratuiti o rendere gratuito un iscritto
-- · il link di pagamento Stripe sta in settings.data.miccia.payLink e lo imposta il Tecnico

alter table public.mi_users add column if not exists free boolean not null default false;
alter table public.mi_users add column if not exists paid_at timestamptz;
alter table public.mi_users add column if not exists paid_ref text;
alter table public.mi_users add column if not exists paid_amount int;
alter table public.mi_users add column if not exists paid_currency text;
create unique index if not exists mi_users_paid_ref_idx on public.mi_users (paid_ref) where paid_ref is not null;
update public.mi_users set free = true where paid_at is null;   -- chi c'era già resta dentro
update public.settings set data = jsonb_set(data, '{miccia}', coalesce(data->'miccia', '{}') || '{"priceEur":1200,"priceUsd":1500}'::jsonb) where id = 1;

create or replace function public.mi_access(p_id uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.mi_users u where u.id = p_id and not u.blocked and (u.free or u.paid_at is not null or u.is_help
    or exists (select 1 from public.profiles p where p.id = u.id and p.role in ('tecnico','titolare'))))
$$;

create or replace function public.mi_uid() returns uuid language plpgsql stable security definer set search_path = public as $$
declare v uuid := auth.uid();
begin
  if v is null then raise exception 'Accedi per continuare'; end if;
  if exists (select 1 from auth.mfa_factors f where f.user_id = v and f.status = 'verified') and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then raise exception 'Serve il codice di Google Authenticator'; end if;
  if not exists (select 1 from public.mi_users u where u.id = v and not u.blocked) then raise exception 'Account non attivo'; end if;
  if not public.mi_access(v) then raise exception 'Accesso non ancora attivo: completa il pagamento'; end if;
  return v;
end $$;

create or replace function public.mi_me(p_name text default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare u auth.users; me public.mi_users; r text := public.my_role(); nm text; s jsonb := coalesce((select data->'miccia' from public.settings where id = 1), '{}');
begin
  if auth.uid() is null then raise exception 'Accedi per continuare'; end if;
  select * into u from auth.users where id = auth.uid();
  select * into me from public.mi_users where id = auth.uid();
  if not found then
    nm := coalesce(public._clean_text(p_name, 40), public._clean_text(u.raw_user_meta_data->>'name', 40), initcap(split_part(u.email, '@', 1)));
    if r = 'tecnico' then nm := 'Assistenza'; end if;
    insert into public.mi_users(id, name, email, hue, is_help, privacy_at)
    values (u.id, nm, lower(u.email), 10 + floor(random() * 40)::int, coalesce(r = 'tecnico', false), case when coalesce((u.raw_user_meta_data->>'privacy')::boolean, false) then now() end)
    on conflict (id) do nothing;   -- due richieste insieme al primo accesso: vince la prima
    select * into me from public.mi_users where id = u.id;
    insert into public.mi_signals(user_id) values (u.id) on conflict do nothing;
  end if;
  update public.mi_users set last_seen = now() where id = me.id;
  return jsonb_build_object('id', me.id, 'name', me.name, 'email', me.email, 'hue', me.hue, 'blocked', me.blocked, 'is_help', me.is_help,
    'is_admin', public.is_manager(), 'help_id', (select id from public.mi_users where is_help and not blocked order by created_at limit 1), 'now', now(),
    'access', public.mi_access(me.id), 'free', me.free, 'paid_at', me.paid_at,
    'pay_link', nullif(s->>'payLink', ''), 'price_eur', coalesce((s->>'priceEur')::int, 1200), 'price_usd', coalesce((s->>'priceUsd')::int, 1500));
end $$;

-- nell'elenco compare solo chi ha l'accesso attivo
create or replace function public.mi_directory(p_q text default '') returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := public.mi_uid(); q text := lower(coalesce(trim(p_q), ''));
begin
  return coalesce((select jsonb_agg(x) from (
    select u.id, u.name, u.hue, u.is_help, coalesce(u.last_seen > now() - interval '75 seconds', false) as online
    from public.mi_users u where u.id <> me and public.mi_access(u.id) and (q = '' or position(q in lower(u.name)) > 0)
    order by u.is_help desc, lower(u.name) limit 200) x), '[]');
end $$;

-- ===== solo per la funzione server (ruolo service_role) =====
create or replace function public.mi_srv_paid(p_user uuid, p_ref text, p_amount int, p_currency text) returns boolean language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then raise exception 'Permesso negato'; end if;
  if coalesce(p_ref, '') = '' then raise exception 'Riferimento del pagamento mancante'; end if;
  if exists (select 1 from public.mi_users where paid_ref = p_ref and id <> p_user) then raise exception 'Questo pagamento è già stato usato per un altro account'; end if;
  update public.mi_users set paid_at = coalesce(paid_at, now()), paid_ref = coalesce(paid_ref, p_ref), paid_amount = coalesce(paid_amount, p_amount), paid_currency = coalesce(paid_currency, lower(p_currency)) where id = p_user;
  if not found then raise exception 'Account non trovato'; end if;
  insert into public.mi_admin_log(kind, detail) values ('pagamento', jsonb_build_object('id', p_user, 'ref', p_ref, 'amount', p_amount, 'currency', lower(p_currency)));
  return true;
end $$;

create or replace function public.mi_srv_free(p_user uuid, p_name text, p_by uuid) returns void language plpgsql security definer set search_path = public as $$
declare u auth.users;
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then raise exception 'Permesso negato'; end if;
  select * into u from auth.users where id = p_user; if not found then raise exception 'Account non trovato'; end if;
  insert into public.mi_users(id, name, email, hue, free, privacy_at) values (u.id, coalesce(public._clean_text(p_name, 40), initcap(split_part(u.email, '@', 1))), lower(u.email), 10 + floor(random() * 40)::int, true, null)
  on conflict (id) do update set free = true;
  insert into public.mi_signals(user_id) values (u.id) on conflict do nothing;
  insert into public.mi_admin_log(kind, detail, actor) values ('account_gratuito', jsonb_build_object('id', p_user, 'email', lower(u.email)), jsonb_build_object('id', p_by, 'role', 'tecnico'));
end $$;

-- ===== area Tecnico =====
create or replace function public.mi_admin_users() returns jsonb language plpgsql security definer set search_path = public as $$
declare s jsonb := coalesce((select data->'miccia' from public.settings where id = 1), '{}');
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  perform public.mi_purge();
  return jsonb_build_object(
    'config', jsonb_build_object('pay_link', coalesce(s->>'payLink', ''), 'price_eur', coalesce((s->>'priceEur')::int, 1200), 'price_usd', coalesce((s->>'priceUsd')::int, 1500)),
    'stats', jsonb_build_object('iscritti', (select count(*) from public.mi_users), 'online', (select count(*) from public.mi_users where last_seen > now() - interval '75 seconds'),
      'nuovi_7g', (select count(*) from public.mi_users where created_at > now() - interval '7 days'), 'bloccati', (select count(*) from public.mi_users where blocked),
      'in_attesa', (select count(*) from public.mi_messages where opened_at is null), 'in_fiamme', (select count(*) from public.mi_messages where opened_at is not null),
      'conversazioni', (select count(*) from public.mi_chats),
      'paganti', (select count(*) from public.mi_users where paid_at is not null), 'gratuiti', (select count(*) from public.mi_users where free and paid_at is null and not is_help),
      'da_pagare', (select count(*) from public.mi_users u where not public.mi_access(u.id) and not u.blocked),
      'incasso_eur', (select coalesce(sum(paid_amount), 0) from public.mi_users where paid_currency = 'eur'), 'incasso_usd', (select coalesce(sum(paid_amount), 0) from public.mi_users where paid_currency = 'usd')),
    'users', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'email', u.email, 'hue', u.hue, 'blocked', u.blocked, 'is_help', u.is_help,
        'created_at', u.created_at, 'last_seen', u.last_seen, 'online', coalesce(u.last_seen > now() - interval '75 seconds', false),
        'confirmed', (select a.email_confirmed_at is not null from auth.users a where a.id = u.id),
        'staff', exists (select 1 from public.profiles p where p.id = u.id and p.role in ('tecnico','titolare')),
        'free', u.free, 'paid_at', u.paid_at, 'paid_amount', u.paid_amount, 'paid_currency', u.paid_currency, 'access', public.mi_access(u.id),
        'chats', (select count(*) from public.mi_chats c where c.a = u.id or c.b = u.id),
        'pending', (select count(*) from public.mi_messages m where m.sender = u.id)) order by u.created_at desc) from public.mi_users u), '[]'));
end $$;

create or replace function public.mi_admin_save(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare nm text := public._clean_text(p->>'name', 40);
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  if p ? 'name' and (nm is null or length(nm) < 2) then raise exception 'Il nome deve avere almeno 2 lettere'; end if;
  if coalesce((p->>'blocked')::boolean, false) and exists (select 1 from public.profiles where id = p_id and role in ('tecnico','titolare')) then raise exception 'Non puoi bloccare un account dello staff'; end if;
  update public.mi_users set name = coalesce(nm, name), blocked = case when p ? 'blocked' then (p->>'blocked')::boolean else blocked end,
    free = case when p ? 'free' then (p->>'free')::boolean else free end where id = p_id;
  if not found then raise exception 'Iscritto non trovato'; end if;
  if coalesce((p->>'blocked')::boolean, false) then delete from public.mi_messages where sender = p_id and opened_at is null; end if;
  insert into public.mi_admin_log(kind, detail) values ('iscritto_modificato', jsonb_build_object('id', p_id) || (p - 'email'));
end $$;

-- il link di pagamento Stripe (Payment Link) incollato dal Tecnico
create or replace function public.mi_admin_config(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare l text := btrim(coalesce(p->>'pay_link', ''));
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  if l <> '' and l !~ '^https://(buy|donate|book)\.stripe\.com/[A-Za-z0-9_/-]+$' then raise exception 'Il link deve essere un Payment Link di Stripe (https://buy.stripe.com/...)'; end if;
  update public.settings set data = jsonb_set(data, '{miccia,payLink}', to_jsonb(l)) where id = 1;
  insert into public.mi_admin_log(kind, detail) values ('link_pagamento', jsonb_build_object('pay_link', l));
end $$;
