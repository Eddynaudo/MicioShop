-- 30 · SunMex: visibilità, blocchi, foto del profilo, notifiche più affidabili
-- · ognuno sceglie se comparire in «Persone» (visible). Chi è nascosto riceve messaggi solo da chi ha già una conversazione con lui
--   (anche iniziata da lui stesso) e dall'Assistenza
-- · ognuno può bloccare chi vuole: il bloccato non può più scrivergli, i due non si vedono più e i messaggi non aperti tra loro esplodono
-- · foto del profilo nel bucket pubblico "sunmex-foto" (a/<id>.jpg, solo l'interessato la carica); in mi_users.avatar solo la versione
-- · notifiche: l'avviso parte se il destinatario non ha usato l'app negli ultimi 10 secondi (prima 20) o l'ha appena chiusa (mi_away)

alter table public.mi_users add column if not exists visible boolean not null default true;
alter table public.mi_users add column if not exists avatar text;
alter table public.mi_push_subs add column if not exists last_status int;
alter table public.mi_push_subs add column if not exists last_at timestamptz;

create table if not exists public.mi_blocks (
  blocker uuid not null references public.mi_users(id) on delete cascade,
  blocked uuid not null references public.mi_users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked), check (blocker <> blocked)
);
alter table public.mi_blocks enable row level security;   -- nessuna regola: si legge e si scrive solo con le funzioni qui sotto

-- tra me e l'altro c'è un blocco (in un senso o nell'altro)?
create or replace function public.mi_blocked_pair(a uuid, b uuid) returns boolean language sql stable security definer set search_path = public as $$
  select (a = auth.uid() or b = auth.uid()) and exists (select 1 from public.mi_blocks where (blocker = a and blocked = b) or (blocker = b and blocked = a))   -- risponde solo su di sé
$$;
-- (oltre al revoke, le due funzioni controllano che si chieda di sé: nel progetto i revoke non sempre si applicano)
-- posso scrivere a p_to? sì se è visibile, se è l'Assistenza, se c'è già una conversazione o se scrivo dall'area Tecnico; mai se c'è un blocco
create or replace function public.mi_can_write(me uuid, p_to uuid) returns boolean language sql stable security definer set search_path = public as $$
  select me = auth.uid() and not public.mi_blocked_pair(me, p_to) and exists (select 1 from public.mi_users u where u.id = p_to and not u.blocked and (u.visible or u.is_help
    or exists (select 1 from public.mi_users x where x.id = me and x.is_help)
    or exists (select 1 from public.mi_chats c where c.a = least(me, p_to) and c.b = greatest(me, p_to))))
$$;
revoke all on function public.mi_blocked_pair(uuid, uuid) from public, anon, authenticated;
revoke all on function public.mi_can_write(uuid, uuid) from public, anon, authenticated;

create or replace function public.mi_avatar_ok(v text) returns text language sql immutable as $$ select case when v ~ '^[0-9]{1,20}$' then v end $$;

create or replace function public.mi_profile(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.mi_uid(); nm text := public._clean_text(p->>'name', 40);
begin
  if p ? 'name' and (nm is null or length(nm) < 2) then raise exception 'Il nome deve avere almeno 2 lettere'; end if;
  if p ? 'avatar' and p->>'avatar' is not null and public.mi_avatar_ok(p->>'avatar') is null then raise exception 'Foto non valida'; end if;
  update public.mi_users set name = coalesce(nm, name),
    hue = case when p ? 'hue' then least(360, greatest(0, (p->>'hue')::int)) else hue end,
    visible = case when p ? 'visible' then coalesce((p->>'visible')::boolean, true) else visible end,
    avatar = case when p ? 'avatar' then public.mi_avatar_ok(p->>'avatar') else avatar end
  where id = me;
end $$;

-- elenco iscritti: solo nome, colore e foto, mai l'email. Compare chi è visibile, oppure chi ha già una conversazione con me; mai chi è bloccato
create or replace function public.mi_directory(p_q text default '') returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := public.mi_uid(); q text := lower(coalesce(trim(p_q), ''));
begin
  return coalesce((select jsonb_agg(x) from (
    select u.id, u.name, u.hue, u.avatar, u.is_help, coalesce(u.last_seen > now() - interval '75 seconds', false) as online
    from public.mi_users u where u.id <> me and public.mi_access(u.id) and (q = '' or position(q in lower(u.name)) > 0)
      and (u.visible or u.is_help or exists (select 1 from public.mi_chats c where c.a = least(me, u.id) and c.b = greatest(me, u.id)))
      and not public.mi_blocked_pair(me, u.id)
    order by u.is_help desc, lower(u.name) limit 200) x), '[]');
end $$;

create or replace function public.mi_chats_list() returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := public.mi_uid();
begin
  perform public.mi_purge();
  update public.mi_users set last_seen = now() where id = me;
  return jsonb_build_object('now', now(), 'chats', coalesce((select jsonb_agg(x order by x.last_at desc) from (
    select c.id, c.last_at, u.id as other, u.name, u.hue, u.avatar, u.is_help, coalesce(u.last_seen > now() - interval '75 seconds', false) as online,
      (select count(*) from public.mi_messages m where m.chat_id = c.id and m.recipient = me and m.opened_at is null) as unread,
      (select count(*) from public.mi_messages m where m.chat_id = c.id and m.recipient = me and m.opened_at is not null) as burning,
      (select count(*) from public.mi_messages m where m.chat_id = c.id and m.sender = me) as sent
    from public.mi_chats c join public.mi_users u on u.id = case when c.a = me then c.b else c.a end
    where (c.a = me or c.b = me) and not u.blocked and not public.mi_blocked_pair(me, u.id)) x), '[]'));
end $$;

create or replace function public.mi_thread(p_other uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := public.mi_uid(); o public.mi_users; cid uuid;
begin
  perform public.mi_purge();
  select * into o from public.mi_users where id = p_other and not blocked;
  if not found or p_other = me or public.mi_blocked_pair(me, p_other) then raise exception 'Persona non trovata'; end if;
  select id into cid from public.mi_chats where a = least(me, p_other) and b = greatest(me, p_other);
  update public.mi_users set last_seen = now() where id = me;
  return jsonb_build_object('now', now(),
    'other', jsonb_build_object('id', o.id, 'name', o.name, 'hue', o.hue, 'avatar', o.avatar, 'is_help', o.is_help, 'online', coalesce(o.last_seen > now() - interval '75 seconds', false),
      'can_write', public.mi_can_write(me, o.id)),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'mine', m.sender = me, 'kind', m.kind, 'at', m.created_at, 'opened_at', m.opened_at, 'expires_at', m.expires_at,
        'meta', jsonb_build_object('secs', m.meta->'secs', 'size', m.meta->'size')) order by m.created_at)
      from public.mi_messages m where m.chat_id = cid), '[]'));
end $$;

create or replace function public.mi_send(p_to uuid, p_kind text, p_body text default null, p_path text default null, p_meta jsonb default '{}') returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := public.mi_uid(); cid uuid; v_id uuid; v_body text := nullif(left(coalesce(p_body, ''), 4000), '');
begin
  if p_to = me or not exists (select 1 from public.mi_users where id = p_to and not blocked) then raise exception 'Persona non trovata'; end if;
  if not public.mi_can_write(me, p_to) then raise exception 'Non puoi scrivere a questa persona'; end if;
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

-- blocca o sblocca una persona. Bloccando, i messaggi non ancora esplosi tra i due scadono subito (li cancella mi_purge)
create or replace function public.mi_block(p_other uuid, p_on boolean default true) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.mi_uid();
begin
  if p_other = me or not exists (select 1 from public.mi_users where id = p_other) then raise exception 'Persona non trovata'; end if;
  if p_on then
    if exists (select 1 from public.mi_users where id = p_other and is_help) then raise exception 'L''assistenza non si può bloccare'; end if;
    insert into public.mi_blocks(blocker, blocked) values (me, p_other) on conflict do nothing;
    update public.mi_messages set opened_at = coalesce(opened_at, now()), expires_at = now() - interval '1 second'
      where (sender = me and recipient = p_other) or (sender = p_other and recipient = me);
    perform public.mi_purge();
  else
    perform public.mi_unblock_row(me, p_other);
  end if;
end $$;
create or replace function public.mi_unblock_row(a uuid, b uuid) returns void language sql security definer set search_path = public as $$
  delete from public.mi_blocks where blocker = a and blocked = b and a = auth.uid()   -- si sblocca solo chi hai bloccato tu
$$;
revoke all on function public.mi_unblock_row(uuid, uuid) from public, anon, authenticated;

create or replace function public.mi_blocked_list() returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := public.mi_uid();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'hue', u.hue, 'avatar', u.avatar) order by lower(u.name))
    from public.mi_blocks b join public.mi_users u on u.id = b.blocked where b.blocker = me), '[]');
end $$;

-- l'app è stata chiusa o messa in secondo piano: da adesso i nuovi messaggi fanno partire l'avviso sul telefono
create or replace function public.mi_away() returns void language plpgsql security definer set search_path = public as $$
begin
  update public.mi_users set last_seen = now() - interval '1 minute' where id = auth.uid() and last_seen > now() - interval '1 minute';
end $$;

-- i miei dispositivi con le notifiche attive (per l'avviso di prova)
create or replace function public.mi_push_mine() returns text[] language plpgsql security definer set search_path = public as $$
declare me uuid := public.mi_uid();
begin
  return coalesce((select array_agg(endpoint) from public.mi_push_subs where user_id = me and active), '{}');
end $$;
create or replace function public.mi_srv_push_status(p_endpoint text, p_status int) returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then raise exception 'Permesso negato'; end if;
  update public.mi_push_subs set last_status = p_status, last_at = now() where endpoint = p_endpoint;
end $$;

create or replace function public.mi_messages_signal() returns trigger language plpgsql security definer set search_path = public as $$
declare r public.mi_messages := coalesce(new, old);
begin
  update public.mi_signals set n = n + 1, at = now() where user_id in (r.sender, r.recipient);
  if tg_op = 'DELETE' and old.media_path is not null then insert into public.mi_trash(path) values (old.media_path) on conflict do nothing; end if;
  if tg_op = 'INSERT' and exists (select 1 from public.mi_push_subs where user_id = new.recipient and active)
     and not exists (select 1 from public.mi_users where id = new.recipient and last_seen > now() - interval '10 seconds') then
    insert into public.mi_push_queue(user_id) values (new.recipient) on conflict (user_id) do update set at = now(), sent_at = null;
    if exists (select 1 from pg_extension where extname = 'pg_net') then   -- sveglia la funzione server (la chiave qui sotto è quella pubblica del sito)
      execute $q$select net.http_post(url := 'https://bttchebcnkbohqhiqyyf.supabase.co/functions/v1/miccia', headers := '{"Content-Type":"application/json","Authorization":"Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ0dGNoZWJjbmtib2hxaGlxeXlmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMzNTM4NjcsImV4cCI6MjEwODkyOTg2N30.tylUqCS15Gxnlmpn8n1xG65tk4zGRJ2YqKQHg6cBOBM"}'::jsonb, body := '{"action":"spingi"}'::jsonb)$q$;
    end if;
  end if;
  return null;
end $$;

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
  return jsonb_build_object('id', me.id, 'name', me.name, 'email', me.email, 'hue', me.hue, 'avatar', me.avatar, 'visible', me.visible, 'blocked', me.blocked, 'is_help', me.is_help,
    'is_admin', public.is_manager(), 'help_id', (select id from public.mi_users where is_help and not blocked order by created_at limit 1), 'now', now(),
    'access', public.mi_access(me.id), 'free', me.free, 'paid_at', me.paid_at, 'region', me.region, 'billing', me.billing,
    'pay_link', case when me.region = 'world' then pr->>'link_usd' else pr->>'link_eur' end,
    'net_eur', pr->'net_eur', 'vat_rate', pr->'vat_rate', 'gross_eur', pr->'gross_eur', 'usd', pr->'usd');
end $$;

-- foto del profilo: bucket pubblico (le foto le vedono gli altri iscritti), ognuno carica solo la propria, al massimo 512 KB, solo JPEG
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types) values ('sunmex-foto', 'sunmex-foto', true, 524288, '{image/jpeg}') on conflict (id) do nothing;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'sunmex foto carica') then
    create policy "sunmex foto carica" on storage.objects for insert to authenticated with check (bucket_id = 'sunmex-foto' and name = 'a/' || auth.uid()::text || '.jpg');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'sunmex foto aggiorna') then
    create policy "sunmex foto aggiorna" on storage.objects for update to authenticated using (bucket_id = 'sunmex-foto' and name = 'a/' || auth.uid()::text || '.jpg') with check (bucket_id = 'sunmex-foto' and name = 'a/' || auth.uid()::text || '.jpg');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'sunmex foto vede') then
    create policy "sunmex foto vede" on storage.objects for select to authenticated using (bucket_id = 'sunmex-foto' and name = 'a/' || auth.uid()::text || '.jpg');
  end if;
end $$;

grant execute on function public.mi_block(uuid, boolean), public.mi_blocked_list(), public.mi_away(), public.mi_push_mine() to authenticated;
revoke all on function public.mi_srv_push_status(text, int) from public, anon, authenticated;

-- prezzo in Europa: 13 € IVA inclusa (lo ha chiesto Eddy il 28/11/2026). grossEur è il prezzo finale; l'imponibile si ricava (10,66 €)
create or replace function public.mi_prices() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'net_eur', coalesce(round((s->>'grossEur')::numeric / (1 + coalesce((s->>'vatRate')::numeric, 22) / 100))::int, (s->>'priceEur')::int, 1066),
    'vat_rate', coalesce((s->>'vatRate')::numeric, 22),
    'gross_eur', coalesce((s->>'grossEur')::int, round(coalesce((s->>'priceEur')::int, 1066) * (1 + coalesce((s->>'vatRate')::numeric, 22) / 100))::int),
    'usd', coalesce((s->>'priceUsd')::int, 1800),
    'link_eur', nullif(s->>'payLink', ''), 'link_usd', nullif(s->>'payLinkUsd', ''), 'plink_eur', nullif(s->>'payLinkId', ''), 'plink_usd', nullif(s->>'payLinkUsdId', ''))
  from (select coalesce((select data->'miccia' from public.settings where id = 1), '{}') as s) x
$$;
update public.settings set data = jsonb_set(data, '{miccia}', coalesce(data->'miccia', '{}') || '{"grossEur":1300,"priceEur":1066,"vatRate":22}'::jsonb) where id = 1;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'sunmex foto toglie') then
    create policy "sunmex foto toglie" on storage.objects for delete to authenticated using (bucket_id = 'sunmex-foto' and name = 'a/' || auth.uid()::text || '.jpg');
  end if;
end $$;
