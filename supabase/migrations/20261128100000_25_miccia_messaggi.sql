-- 25 · «Miccia»: messaggi privati che esplodono un minuto dopo l'apertura
-- · iscrizione libera con email, nome e password; ci si trova per nome (non per numero di telefono)
-- · il contenuto di un messaggio esce dal database solo con mi_open(), al destinatario, e da quel momento ha 60 secondi di vita
-- · nessuna tabella è leggibile direttamente: tutto passa dalle funzioni mi_* (l'unica eccezione è mi_signals, per l'avviso in tempo reale)
-- · il Tecnico è l'«Assistenza» (area Help) e gestisce gli iscritti; non può leggere i messaggi degli altri
-- · lo studio vocale (Timbro) è stato tolto dal sito (ramo git «studio-vocale»); le tabelle storiche restano

insert into storage.buckets(id, name, public, file_size_limit) values ('miccia', 'miccia', false, 26214400) on conflict (id) do nothing;

create table if not exists public.mi_users (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  email text not null,
  hue int not null default 24,
  is_help boolean not null default false,
  blocked boolean not null default false,
  privacy_at timestamptz,
  created_at timestamptz not null default now(),
  last_seen timestamptz
);
create table if not exists public.mi_chats (
  id uuid primary key default gen_random_uuid(),
  a uuid not null references public.mi_users(id) on delete cascade,
  b uuid not null references public.mi_users(id) on delete cascade,
  created_at timestamptz not null default now(), last_at timestamptz not null default now(),
  check (a < b), unique (a, b)
);
create table if not exists public.mi_messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.mi_chats(id) on delete cascade,
  sender uuid not null references public.mi_users(id) on delete cascade,
  recipient uuid not null references public.mi_users(id) on delete cascade,
  kind text not null check (kind in ('text','photo','audio','video','file')),
  body text,
  media_path text,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now(),
  opened_at timestamptz,
  expires_at timestamptz
);
create index if not exists mi_messages_chat_idx on public.mi_messages (chat_id, created_at);
create index if not exists mi_messages_rcpt_idx on public.mi_messages (recipient) where opened_at is null;
create index if not exists mi_messages_exp_idx on public.mi_messages (expires_at) where expires_at is not null;
create table if not exists public.mi_trash (path text primary key, at timestamptz not null default now());   -- file da togliere dall'archivio
create table if not exists public.mi_signals (user_id uuid primary key references public.mi_users(id) on delete cascade, n bigint not null default 0, at timestamptz not null default now());
create table if not exists public.mi_admin_log (id bigserial primary key, kind text not null, detail jsonb, actor jsonb not null default public.actor(), at timestamptz not null default now());

alter table public.mi_users enable row level security;
alter table public.mi_chats enable row level security;
alter table public.mi_messages enable row level security;
alter table public.mi_trash enable row level security;
alter table public.mi_signals enable row level security;
alter table public.mi_admin_log enable row level security;
create policy "il mio segnale" on public.mi_signals for select to authenticated using (user_id = auth.uid());
create policy "staff legge il registro" on public.mi_admin_log for select to authenticated using (public.is_manager());

-- file: si carica solo nella propria cartella; si scarica solo l'allegato di un messaggio aperto e non ancora esploso
create policy "miccia carica" on storage.objects for insert to authenticated with check (
  bucket_id = 'miccia' and name like 'm/' || auth.uid()::text || '/%'
  and exists (select 1 from public.mi_users u where u.id = auth.uid() and not u.blocked));
create policy "miccia apre" on storage.objects for select to authenticated using (
  bucket_id = 'miccia' and exists (select 1 from public.mi_messages m where m.media_path = name and m.recipient = auth.uid() and m.opened_at is not null and m.expires_at > now()));

-- avvisi: ogni cambiamento tocca il segnale di mittente e destinatario
create or replace function public.mi_messages_signal() returns trigger language plpgsql security definer set search_path = public as $$
declare r public.mi_messages := coalesce(new, old);
begin
  update public.mi_signals set n = n + 1, at = now() where user_id in (r.sender, r.recipient);
  if tg_op = 'DELETE' and old.media_path is not null then insert into public.mi_trash(path) values (old.media_path) on conflict do nothing; end if;
  return null;
end $$;
create trigger mi_messages_signal after insert or update or delete on public.mi_messages for each row execute function public.mi_messages_signal();

-- ===== funzioni =====
create or replace function public.mi_uid() returns uuid language plpgsql stable security definer set search_path = public as $$
declare v uuid := auth.uid();
begin
  if v is null then raise exception 'Accedi per continuare'; end if;
  if exists (select 1 from auth.mfa_factors f where f.user_id = v and f.status = 'verified') and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then raise exception 'Serve il codice di Google Authenticator'; end if;
  if not exists (select 1 from public.mi_users u where u.id = v and not u.blocked) then raise exception 'Account non attivo'; end if;
  return v;
end $$;

-- esplosioni: messaggi aperti da più di un minuto, e messaggi mai aperti dopo 7 giorni
create or replace function public.mi_purge() returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from public.mi_messages where (expires_at is not null and expires_at <= now()) or (opened_at is null and created_at < now() - interval '7 days');
  get diagnostics n = row_count; return n;
end $$;

create or replace function public.mi_me(p_name text default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare u auth.users; me public.mi_users; r text := public.my_role(); nm text;
begin
  if auth.uid() is null then raise exception 'Accedi per continuare'; end if;
  select * into u from auth.users where id = auth.uid();
  select * into me from public.mi_users where id = auth.uid();
  if not found then
    nm := coalesce(public._clean_text(p_name, 40), public._clean_text(u.raw_user_meta_data->>'name', 40), initcap(split_part(u.email, '@', 1)));
    if r = 'tecnico' then nm := 'Assistenza'; end if;
    insert into public.mi_users(id, name, email, hue, is_help, privacy_at)
    values (u.id, nm, lower(u.email), 10 + floor(random() * 40)::int, coalesce(r = 'tecnico', false), case when coalesce((u.raw_user_meta_data->>'privacy')::boolean, false) then now() end)
    returning * into me;
    insert into public.mi_signals(user_id) values (u.id) on conflict do nothing;
  end if;
  update public.mi_users set last_seen = now() where id = me.id;
  return jsonb_build_object('id', me.id, 'name', me.name, 'email', me.email, 'hue', me.hue, 'blocked', me.blocked, 'is_help', me.is_help,
    'is_admin', public.is_manager(), 'help_id', (select id from public.mi_users where is_help and not blocked order by created_at limit 1), 'now', now());
end $$;

create or replace function public.mi_profile(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.mi_uid(); nm text := public._clean_text(p->>'name', 40);
begin
  if p ? 'name' and (nm is null or length(nm) < 2) then raise exception 'Il nome deve avere almeno 2 lettere'; end if;
  update public.mi_users set name = coalesce(nm, name), hue = case when p ? 'hue' then least(360, greatest(0, (p->>'hue')::int)) else hue end where id = me;
end $$;

-- elenco iscritti: solo nome e colore, mai l'email
create or replace function public.mi_directory(p_q text default '') returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := public.mi_uid(); q text := lower(coalesce(trim(p_q), ''));
begin
  return coalesce((select jsonb_agg(x) from (
    select u.id, u.name, u.hue, u.is_help, coalesce(u.last_seen > now() - interval '75 seconds', false) as online
    from public.mi_users u where u.id <> me and not u.blocked and (q = '' or position(q in lower(u.name)) > 0)
    order by u.is_help desc, lower(u.name) limit 200) x), '[]');
end $$;

create or replace function public.mi_chats_list() returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := public.mi_uid();
begin
  perform public.mi_purge();
  update public.mi_users set last_seen = now() where id = me;
  return jsonb_build_object('now', now(), 'chats', coalesce((select jsonb_agg(x order by x.last_at desc) from (
    select c.id, c.last_at, u.id as other, u.name, u.hue, u.is_help, coalesce(u.last_seen > now() - interval '75 seconds', false) as online,
      (select count(*) from public.mi_messages m where m.chat_id = c.id and m.recipient = me and m.opened_at is null) as unread,
      (select count(*) from public.mi_messages m where m.chat_id = c.id and m.recipient = me and m.opened_at is not null) as burning,
      (select count(*) from public.mi_messages m where m.chat_id = c.id and m.sender = me) as sent
    from public.mi_chats c join public.mi_users u on u.id = case when c.a = me then c.b else c.a end
    where (c.a = me or c.b = me) and not u.blocked) x), '[]'));
end $$;

-- i messaggi di una conversazione: solo l'involucro (tipo, orari), mai il contenuto
create or replace function public.mi_thread(p_other uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := public.mi_uid(); o public.mi_users; cid uuid;
begin
  perform public.mi_purge();
  select * into o from public.mi_users where id = p_other and not blocked;
  if not found or p_other = me then raise exception 'Persona non trovata'; end if;
  select id into cid from public.mi_chats where a = least(me, p_other) and b = greatest(me, p_other);
  update public.mi_users set last_seen = now() where id = me;
  return jsonb_build_object('now', now(),
    'other', jsonb_build_object('id', o.id, 'name', o.name, 'hue', o.hue, 'is_help', o.is_help, 'online', coalesce(o.last_seen > now() - interval '75 seconds', false)),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'mine', m.sender = me, 'kind', m.kind, 'at', m.created_at, 'opened_at', m.opened_at, 'expires_at', m.expires_at,
        'meta', jsonb_build_object('secs', m.meta->'secs', 'size', m.meta->'size')) order by m.created_at)
      from public.mi_messages m where m.chat_id = cid), '[]'));
end $$;

create or replace function public.mi_send(p_to uuid, p_kind text, p_body text default null, p_path text default null, p_meta jsonb default '{}') returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := public.mi_uid(); cid uuid; v_id uuid; v_body text := nullif(left(coalesce(p_body, ''), 4000), '');
begin
  if p_to = me or not exists (select 1 from public.mi_users where id = p_to and not blocked) then raise exception 'Persona non trovata'; end if;
  if p_kind not in ('text','photo','audio','video','file') then raise exception 'Tipo di messaggio non valido'; end if;
  if p_kind = 'text' then
    if v_body is null or btrim(v_body) = '' then raise exception 'Scrivi un messaggio'; end if; p_path := null;
  else
    if p_path is null or position('m/' || me::text || '/' in p_path) <> 1 or p_path !~ '^[A-Za-z0-9_./-]+$' then raise exception 'Allegato non valido'; end if;
    if not exists (select 1 from storage.objects where bucket_id = 'miccia' and name = p_path) then raise exception 'L''allegato non è stato caricato: riprova'; end if;
    if exists (select 1 from public.mi_messages where media_path = p_path) then raise exception 'Allegato già usato'; end if;
  end if;
  if (select count(*) from public.mi_messages where sender = me and created_at > now() - interval '1 minute') >= 40 then raise exception 'Troppi messaggi in un minuto: aspetta un attimo'; end if;
  insert into public.mi_chats(a, b) values (least(me, p_to), greatest(me, p_to)) on conflict (a, b) do update set last_at = now() returning id into cid;
  insert into public.mi_messages(chat_id, sender, recipient, kind, body, media_path, meta)
  values (cid, me, p_to, p_kind, v_body, p_path, jsonb_strip_nulls(jsonb_build_object('secs', (p_meta->>'secs')::numeric, 'size', (p_meta->>'size')::bigint, 'name', left(p_meta->>'name', 120), 'mime', left(p_meta->>'mime', 80))))
  returning id into v_id;
  return v_id;
end $$;

-- apertura: da qui parte il minuto. Solo il destinatario riceve il contenuto.
create or replace function public.mi_open(p_msg uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := public.mi_uid(); m public.mi_messages;
begin
  select * into m from public.mi_messages where id = p_msg and recipient = me for update;
  if not found then raise exception 'Messaggio esploso'; end if;
  if m.expires_at is not null and m.expires_at <= now() then raise exception 'Messaggio esploso'; end if;   -- la riga la toglie mi_purge (ogni minuto e a ogni lettura)
  if m.opened_at is null then
    update public.mi_messages set opened_at = now(), expires_at = now() + interval '60 seconds' where id = m.id returning * into m;
  end if;
  return jsonb_build_object('id', m.id, 'kind', m.kind, 'body', m.body, 'path', m.media_path, 'meta', m.meta, 'opened_at', m.opened_at, 'expires_at', m.expires_at, 'now', now());
end $$;

-- il destinatario può farlo esplodere prima; il mittente può ritirarlo finché non è stato aperto
create or replace function public.mi_burn(p_msg uuid) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.mi_uid();
begin
  delete from public.mi_messages where id = p_msg and ((recipient = me and opened_at is not null) or (sender = me and opened_at is null));
end $$;

-- ===== area Tecnico =====
create or replace function public.mi_is_admin() returns boolean language sql stable security definer set search_path = public as $$ select public.is_manager() $$;

create or replace function public.mi_admin_users() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  perform public.mi_purge();
  return jsonb_build_object(
    'stats', jsonb_build_object('iscritti', (select count(*) from public.mi_users), 'online', (select count(*) from public.mi_users where last_seen > now() - interval '75 seconds'),
      'nuovi_7g', (select count(*) from public.mi_users where created_at > now() - interval '7 days'), 'bloccati', (select count(*) from public.mi_users where blocked),
      'in_attesa', (select count(*) from public.mi_messages where opened_at is null), 'in_fiamme', (select count(*) from public.mi_messages where opened_at is not null),
      'conversazioni', (select count(*) from public.mi_chats)),
    'users', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'email', u.email, 'hue', u.hue, 'blocked', u.blocked, 'is_help', u.is_help,
        'created_at', u.created_at, 'last_seen', u.last_seen, 'online', coalesce(u.last_seen > now() - interval '75 seconds', false),
        'confirmed', (select a.email_confirmed_at is not null from auth.users a where a.id = u.id),
        'staff', exists (select 1 from public.profiles p where p.id = u.id and p.role in ('tecnico','titolare')),
        'chats', (select count(*) from public.mi_chats c where c.a = u.id or c.b = u.id),
        'pending', (select count(*) from public.mi_messages m where m.sender = u.id)) order by u.created_at desc) from public.mi_users u), '[]'));
end $$;

create or replace function public.mi_admin_save(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare nm text := public._clean_text(p->>'name', 40);
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  if p ? 'name' and (nm is null or length(nm) < 2) then raise exception 'Il nome deve avere almeno 2 lettere'; end if;
  if coalesce((p->>'blocked')::boolean, false) and exists (select 1 from public.profiles where id = p_id and role in ('tecnico','titolare')) then raise exception 'Non puoi bloccare un account dello staff'; end if;
  update public.mi_users set name = coalesce(nm, name), blocked = case when p ? 'blocked' then (p->>'blocked')::boolean else blocked end where id = p_id;
  if not found then raise exception 'Iscritto non trovato'; end if;
  if coalesce((p->>'blocked')::boolean, false) then delete from public.mi_messages where sender = p_id and opened_at is null; end if;
  insert into public.mi_admin_log(kind, detail) values ('iscritto_modificato', jsonb_build_object('id', p_id) || (p - 'email'));
end $$;

-- usata dalla funzione server prima di cancellare un account: chi può cancellare chi
create or replace function public.mi_can_delete(p_id uuid) returns boolean language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.profiles where id = p_id and role in ('tecnico','titolare')) then raise exception 'Gli account dello staff non si eliminano da qui'; end if;
  if p_id = auth.uid() then return true; end if;
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  insert into public.mi_admin_log(kind, detail) values ('iscritto_eliminato', jsonb_build_object('id', p_id, 'name', (select name from public.mi_users where id = p_id)));
  return true;
end $$;

-- solo per la funzione server (ruolo service_role): file da togliere dall'archivio
create or replace function public.mi_srv_trash(p_done text[] default '{}') returns text[] language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then raise exception 'Permesso negato'; end if;
  delete from public.mi_trash where path = any(p_done);
  perform public.mi_purge();
  return coalesce((select array_agg(path) from (select path from public.mi_trash order by at limit 200) t), '{}');
end $$;

-- l'Assistenza esiste da subito
insert into public.mi_users(id, name, email, is_help)
select p.id, 'Assistenza', lower(a.email), true from public.profiles p join auth.users a on a.id = p.id where p.role = 'tecnico' and p.active on conflict (id) do nothing;
insert into public.mi_signals(user_id) select id from public.mi_users on conflict do nothing;

update public.settings set data = data || '{"businessLine":"miccia"}'::jsonb where id = 1;

-- tempo reale e orologio delle esplosioni (solo dove gli strumenti esistono: non nel database di prova)
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'mi_signals') then
    execute 'alter publication supabase_realtime add table public.mi_signals';
  end if;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('miccia-esplosioni', '* * * * *', 'select public.mi_purge()');
  end if;
  -- ogni 10 minuti la funzione server toglie dall'archivio i file dei messaggi esplosi (la chiave qui sotto è quella pubblica del sito)
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.schedule('miccia-pulizia', '*/10 * * * *', $c$select net.http_post(url := 'https://bttchebcnkbohqhiqyyf.supabase.co/functions/v1/miccia', headers := '{"Content-Type":"application/json","Authorization":"Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ0dGNoZWJjbmtib2hxaGlxeXlmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMzNTM4NjcsImV4cCI6MjEwODkyOTg2N30.tylUqCS15Gxnlmpn8n1xG65tk4zGRJ2YqKQHg6cBOBM"}'::jsonb, body := '{"action":"pulisci"}'::jsonb)$c$);
  end if;
end $$;
