-- 31 · SunMex per attività e professionisti
-- · due tipi di account: «attivita» (si iscrive e paga, ha un codice invito e i dati dell'attività) e «cliente» (entra gratis con l'invito)
-- · si scrive solo tra un'attività e i suoi clienti (mi_links), più l'Assistenza; niente elenco pubblico di persone
-- · ricevuta senza contenuto (mi_log): chi ha mandato che tipo di messaggio, quando, quando è stato aperto e cancellato. Mai testo né allegati
-- · segnalazioni (mi_reports) per il Tecnico; spunta «attività verificata» decisa dal Tecnico

alter table public.mi_users add column if not exists kind text not null default 'attivita';
alter table public.mi_users add column if not exists biz jsonb;
alter table public.mi_users add column if not exists verified boolean not null default false;
alter table public.mi_users add column if not exists code text;
create unique index if not exists mi_users_code_idx on public.mi_users (code) where code is not null;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'mi_users_kind_check') then
    alter table public.mi_users add constraint mi_users_kind_check check (kind in ('attivita', 'cliente'));
  end if;
end $$;

create table if not exists public.mi_links (
  business uuid not null references public.mi_users(id) on delete cascade,
  client uuid not null references public.mi_users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (business, client), check (business <> client)
);
create index if not exists mi_links_client_idx on public.mi_links (client);
create table if not exists public.mi_log (
  id bigserial primary key,
  msg_id uuid not null unique,
  chat_id uuid not null references public.mi_chats(id) on delete cascade,
  sender uuid not null references public.mi_users(id) on delete cascade,
  recipient uuid not null references public.mi_users(id) on delete cascade,
  kind text not null,
  created_at timestamptz not null default now(),
  opened_at timestamptz,
  gone_at timestamptz
);
create index if not exists mi_log_chat_idx on public.mi_log (chat_id, created_at desc);
create table if not exists public.mi_reports (
  id bigserial primary key,
  reporter uuid references public.mi_users(id) on delete set null,
  reported uuid references public.mi_users(id) on delete cascade,
  reason text,
  done boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.mi_links enable row level security;
alter table public.mi_log enable row level security;
alter table public.mi_reports enable row level security;

-- codice invito dell'attività: 8 lettere/numeri facili da leggere
create or replace function public.mi_new_code() returns text language plpgsql volatile set search_path = public as $$
declare a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c text;
begin
  loop
    c := ''; for i in 1..8 loop c := c || substr(a, 1 + floor(random() * length(a))::int, 1); end loop;
    exit when not exists (select 1 from public.mi_users where code = c);
  end loop;
  return c;
end $$;

-- ricevuta: si annota l'involucro del messaggio, mai il contenuto
create or replace function public.mi_log_track() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.mi_log(msg_id, chat_id, sender, recipient, kind, created_at) values (new.id, new.chat_id, new.sender, new.recipient, new.kind, new.created_at) on conflict (msg_id) do nothing;
  elsif tg_op = 'UPDATE' and new.opened_at is not null and old.opened_at is null then
    update public.mi_log set opened_at = new.opened_at where msg_id = new.id;
  elsif tg_op = 'DELETE' then
    update public.mi_log set gone_at = now() where msg_id = old.id;
  end if;
  return null;
end $$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'mi_messages_log') then
    create trigger mi_messages_log after insert or update or delete on public.mi_messages for each row execute function public.mi_log_track();
  end if;
end $$;

-- chi ha accesso: i clienti entrano gratis, le attività dopo il pagamento (o se il Tecnico le rende gratuite)
create or replace function public.mi_access(p_id uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.mi_users u where u.id = p_id and not u.blocked and (u.kind = 'cliente' or u.free or u.paid_at is not null or u.is_help
    or exists (select 1 from public.profiles p where p.id = u.id and p.role in ('tecnico','titolare'))))
$$;
-- c'è un legame attività-cliente tra i due (in un senso o nell'altro)?
create or replace function public.mi_linked(a uuid, b uuid) returns boolean language sql stable security definer set search_path = public as $$
  select (a = auth.uid() or b = auth.uid()) and exists (select 1 from public.mi_links where (business = a and client = b) or (business = b and client = a))
$$;
-- posso scrivere a p_to? sì con l'Assistenza (in entrambi i sensi) e tra un'attività e i suoi clienti; mai se c'è un blocco
create or replace function public.mi_can_write(me uuid, p_to uuid) returns boolean language sql stable security definer set search_path = public as $$
  select me = auth.uid() and not public.mi_blocked_pair(me, p_to) and exists (select 1 from public.mi_users u where u.id = p_to and not u.blocked and (u.is_help
    or exists (select 1 from public.mi_users x where x.id = me and x.is_help)
    or public.mi_linked(me, p_to)))
$$;

-- elenco: per un'attività i suoi clienti, per un cliente le sue attività. Più l'Assistenza. Mai email
create or replace function public.mi_directory(p_q text default '') returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := public.mi_uid(); q text := lower(coalesce(trim(p_q), ''));
begin
  return coalesce((select jsonb_agg(x) from (
    select u.id, u.name, u.hue, u.avatar, u.is_help, u.kind, u.verified, case when u.kind = 'attivita' then u.biz->>'categoria' end as categoria,
      coalesce(u.last_seen > now() - interval '75 seconds', false) as online,
      exists (select 1 from public.mi_links l where l.business = me and l.client = u.id) as my_client
    from public.mi_users u where u.id <> me and not u.blocked and (q = '' or position(q in lower(u.name)) > 0)
      and (u.is_help or exists (select 1 from public.mi_links l where (l.business = me and l.client = u.id) or (l.business = u.id and l.client = me)))
      and not public.mi_blocked_pair(me, u.id)
    order by u.is_help desc, lower(u.name) limit 300) x), '[]');
end $$;

create or replace function public.mi_chats_list() returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := public.mi_uid();
begin
  perform public.mi_purge();
  update public.mi_users set last_seen = now() where id = me;
  return jsonb_build_object('now', now(), 'chats', coalesce((select jsonb_agg(x order by x.last_at desc) from (
    select c.id, c.last_at, u.id as other, u.name, u.hue, u.avatar, u.is_help, u.kind, u.verified, coalesce(u.last_seen > now() - interval '75 seconds', false) as online,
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
    'other', jsonb_build_object('id', o.id, 'name', o.name, 'hue', o.hue, 'avatar', o.avatar, 'is_help', o.is_help, 'kind', o.kind, 'verified', o.verified,
      'categoria', case when o.kind = 'attivita' then o.biz->>'categoria' end, 'online', coalesce(o.last_seen > now() - interval '75 seconds', false),
      'can_write', public.mi_can_write(me, o.id), 'my_client', exists (select 1 from public.mi_links l where l.business = me and l.client = o.id)),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'mine', m.sender = me, 'kind', m.kind, 'at', m.created_at, 'opened_at', m.opened_at, 'expires_at', m.expires_at,
        'meta', jsonb_build_object('secs', m.meta->'secs', 'size', m.meta->'size')) order by m.created_at)
      from public.mi_messages m where m.chat_id = cid), '[]'),
    -- ricevute dei messaggi già cancellati (ultimi 40): solo tipo e orari
    'log', coalesce((select jsonb_agg(jsonb_build_object('mine', g.sender = me, 'kind', g.kind, 'at', g.created_at, 'opened_at', g.opened_at, 'gone_at', g.gone_at) order by g.created_at)
      from (select * from public.mi_log where chat_id = cid and gone_at is not null order by created_at desc limit 40) g), '[]'));
end $$;

-- entrare come cliente di un'attività con il suo codice
create or replace function public.mi_join(p_code text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := public.mi_uid(); b public.mi_users;
begin
  select * into b from public.mi_users where code = upper(btrim(coalesce(p_code, ''))) and kind = 'attivita' and not blocked and public.mi_access(id);
  if not found then raise exception 'Codice attività non valido'; end if;
  if b.id = me then raise exception 'Questo è il codice della tua attività'; end if;
  if public.mi_blocked_pair(me, b.id) then raise exception 'Non puoi collegarti a questa attività'; end if;
  insert into public.mi_links(business, client) values (b.id, me) on conflict do nothing;
  return jsonb_build_object('id', b.id, 'name', b.name, 'verified', b.verified);
end $$;
-- togliere il collegamento (lo può fare l'attività o il cliente)
create or replace function public.mi_unlink(p_other uuid) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.mi_uid();
begin
  perform public.mi_unlink_rows(me, p_other);
end $$;
create or replace function public.mi_unlink_rows(a uuid, b uuid) returns void language sql security definer set search_path = public as $$
  delete from public.mi_links where a = auth.uid() and ((business = a and client = b) or (business = b and client = a))
$$;
-- vetrina pubblica dell'invito: chi apre il link vede solo nome, categoria, città e spunta dell'attività
create or replace function public.mi_biz_public(p_code text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', u.name, 'categoria', u.biz->>'categoria', 'citta', u.biz->>'citta', 'verified', u.verified, 'avatar', u.avatar, 'id', u.id)
  from public.mi_users u where u.code = upper(btrim(coalesce(p_code, ''))) and u.kind = 'attivita' and not u.blocked and public.mi_access(u.id)
$$;
-- dati dell'attività (P.IVA, categoria, città): cambiandoli si perde la spunta finché il Tecnico non li ricontrolla
create or replace function public.mi_biz_save(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.mi_uid(); v jsonb; old jsonb;
begin
  if not exists (select 1 from public.mi_users where id = me and kind = 'attivita') then raise exception 'Solo per le attività'; end if;
  v := jsonb_strip_nulls(jsonb_build_object('piva', public._clean_text(p->>'piva', 20), 'categoria', public._clean_text(p->>'categoria', 60), 'citta', public._clean_text(p->>'citta', 60)));
  select biz into old from public.mi_users where id = me;
  update public.mi_users set biz = v, verified = case when coalesce(old->>'piva', '') = coalesce(v->>'piva', '') then verified else false end where id = me;
end $$;
-- segnalare un abuso
create or replace function public.mi_report(p_other uuid, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.mi_uid();
begin
  if p_other = me or not exists (select 1 from public.mi_users where id = p_other) then raise exception 'Persona non trovata'; end if;
  if (select count(*) from public.mi_reports where reporter = me and created_at > now() - interval '1 hour') >= 10 then raise exception 'Troppe segnalazioni: riprova più tardi'; end if;
  insert into public.mi_reports(reporter, reported, reason) values (me, p_other, public._clean_text(p_reason, 500));
end $$;
create or replace function public.mi_admin_report_done(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  update public.mi_reports set done = true where id = p_id;
end $$;

create or replace function public.mi_admin_save(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare nm text := public._clean_text(p->>'name', 40);
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  if p ? 'name' and (nm is null or length(nm) < 2) then raise exception 'Il nome deve avere almeno 2 lettere'; end if;
  if coalesce((p->>'blocked')::boolean, false) and exists (select 1 from public.profiles where id = p_id and role in ('tecnico','titolare')) then raise exception 'Non puoi bloccare un account dello staff'; end if;
  update public.mi_users set name = coalesce(nm, name), blocked = case when p ? 'blocked' then (p->>'blocked')::boolean else blocked end,
    free = case when p ? 'free' then (p->>'free')::boolean else free end,
    verified = case when p ? 'verified' then (p->>'verified')::boolean else verified end,
    kind = case when p->>'kind' in ('attivita', 'cliente') then p->>'kind' else kind end where id = p_id;
  if not found then raise exception 'Iscritto non trovato'; end if;
  update public.mi_users set code = public.mi_new_code() where id = p_id and kind = 'attivita' and code is null;
  if coalesce((p->>'blocked')::boolean, false) then
    update public.mi_messages set opened_at = coalesce(opened_at, now()), expires_at = now() - interval '1 second' where sender = p_id and opened_at is null;
    perform public.mi_purge();
  end if;
  insert into public.mi_admin_log(kind, detail) values ('iscritto_modificato', jsonb_build_object('id', p_id) || (p - 'email'));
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
      'fatture', (select count(*) from public.mi_users where invoice_id is not null), 'fatture_errore', (select count(*) from public.mi_users where paid_at is not null and invoice_id is null),
      'attivita', (select count(*) from public.mi_users where kind = 'attivita' and not is_help), 'clienti', (select count(*) from public.mi_users where kind = 'cliente'),
      'verificate', (select count(*) from public.mi_users where kind = 'attivita' and verified), 'segnalazioni', (select count(*) from public.mi_reports where not done)),
    'reports', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'at', r.created_at, 'reason', r.reason, 'from', (select name from public.mi_users where id = r.reporter),
        'who', (select name from public.mi_users where id = r.reported), 'who_id', r.reported, 'who_email', (select email from public.mi_users where id = r.reported)) order by r.created_at desc)
      from public.mi_reports r where not r.done), '[]'),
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
        'kind', u.kind, 'verified', u.verified, 'biz', u.biz, 'avatar', u.avatar, 'clients', (select count(*) from public.mi_links l where l.business = u.id),
        'chats', (select count(*) from public.mi_chats c where c.a = u.id or c.b = u.id),
        'pending', (select count(*) from public.mi_messages m where m.sender = u.id)) order by u.created_at desc) from public.mi_users u), '[]'));
end $$;

create or replace function public.mi_me(p_name text default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare u auth.users; me public.mi_users; r text := public.my_role(); nm text; pr jsonb := public.mi_prices(); inv text; b uuid;
begin
  if auth.uid() is null then raise exception 'Accedi per continuare'; end if;
  select * into u from auth.users where id = auth.uid();
  select * into me from public.mi_users where id = auth.uid();
  if not found then
    nm := coalesce(public._clean_text(p_name, 40), public._clean_text(u.raw_user_meta_data->>'name', 40), initcap(split_part(u.email, '@', 1)));
    if r = 'tecnico' then nm := 'Assistenza'; end if;
    insert into public.mi_users(id, name, email, hue, is_help, privacy_at, region, kind)
    values (u.id, nm, lower(u.email), 10 + floor(random() * 40)::int, coalesce(r = 'tecnico', false), case when coalesce((u.raw_user_meta_data->>'privacy')::boolean, false) then now() end,
      case when u.raw_user_meta_data->>'region' = 'world' then 'world' else 'eu' end,
      case when u.raw_user_meta_data->>'kind' = 'cliente' then 'cliente' else 'attivita' end)
    on conflict (id) do nothing;   -- due richieste insieme al primo accesso: vince la prima
    select * into me from public.mi_users where id = u.id;
    insert into public.mi_signals(user_id) values (u.id) on conflict do nothing;
    -- invito ricevuto all'iscrizione: si entra subito tra i clienti di quell'attività
    inv := upper(btrim(coalesce(u.raw_user_meta_data->>'invite', '')));
    if inv <> '' then
      select id into b from public.mi_users where code = inv and kind = 'attivita' and not blocked and id <> me.id;
      if b is not null then insert into public.mi_links(business, client) values (b, me.id) on conflict do nothing; end if;
    end if;
  end if;
  if me.kind = 'attivita' and me.code is null and not me.is_help then update public.mi_users set code = public.mi_new_code() where id = me.id returning * into me; end if;
  update public.mi_users set last_seen = now() where id = me.id;
  return jsonb_build_object('id', me.id, 'name', me.name, 'email', me.email, 'hue', me.hue, 'avatar', me.avatar, 'blocked', me.blocked, 'is_help', me.is_help,
    'kind', me.kind, 'code', case when me.kind = 'attivita' then me.code end, 'biz', me.biz, 'verified', me.verified,
    'links', (select count(*) from public.mi_links l where l.business = me.id or l.client = me.id),
    'is_admin', public.is_manager(), 'help_id', (select id from public.mi_users where is_help and not blocked order by created_at limit 1), 'now', now(),
    'access', public.mi_access(me.id), 'free', me.free, 'paid_at', me.paid_at, 'region', me.region, 'billing', me.billing,
    'pay_link', case when me.region = 'world' then pr->>'link_usd' else pr->>'link_eur' end,
    'net_eur', pr->'net_eur', 'vat_rate', pr->'vat_rate', 'gross_eur', pr->'gross_eur', 'usd', pr->'usd');
end $$;

-- le ricevute restano 12 mesi, poi si cancellano anche loro
create or replace function public.mi_purge() returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from public.mi_messages where (expires_at is not null and expires_at <= now()) or (opened_at is null and created_at < now() - interval '7 days');
  get diagnostics n = row_count;
  delete from public.mi_log where created_at < now() - interval '12 months';
  return n;
end $$;

-- chi c'era già prima di questa versione resta un'attività
update public.mi_users set code = public.mi_new_code() where kind = 'attivita' and code is null and not is_help;

grant execute on function public.mi_join(text), public.mi_unlink(uuid), public.mi_biz_save(jsonb), public.mi_report(uuid, text), public.mi_admin_report_done(bigint) to authenticated;
grant execute on function public.mi_biz_public(text) to anon, authenticated;
revoke all on function public.mi_linked(uuid, uuid) from public, anon, authenticated;
revoke all on function public.mi_unlink_rows(uuid, uuid) from public, anon, authenticated;
revoke all on function public.mi_new_code() from public, anon, authenticated;
