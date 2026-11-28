-- 32 · SunMex: dati obbligatori dell'attività e PEC confermata con codice
-- · prima di pagare l'attività deve indicare: nome e cognome del titolare, cellulare, partita IVA valida, PEC (e facoltativo il codice SDI)
-- · la PEC va confermata con un codice di 6 cifre spedito a quella casella: così chi la scrive deve poterla leggere
-- · il codice lo genera il server (solo hash nel database), lo spedisce la funzione `miccia` (azione `pec_codice`); max 5 tentativi, scade in 30 minuti
-- · il link di pagamento esce da mi_me solo quando i dati sono completi e la PEC è confermata; il Tecnico può confermare la PEC a mano
-- · finché l'invio dei codici non è attivo (settings.data.miccia.pecMail) la PEC la conferma il Tecnico: lui riceve un avviso, l'attività aspetta e riceve un avviso quando è confermata

alter table public.mi_users add column if not exists pec_ok_at timestamptz;

create table if not exists public.mi_pec_codes (
  user_id uuid primary key references public.mi_users(id) on delete cascade,
  pec text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  tries int not null default 0,
  sent_at timestamptz not null default now(),
  sent_day date not null default current_date,
  sent_count int not null default 1
);
alter table public.mi_pec_codes enable row level security;

-- partita IVA: italiana (11 cifre con cifra di controllo, anche con «IT» davanti) oppure di un altro Paese UE con il prefisso (es. FR…, DE…)
create or replace function public.mi_piva_ok(p text) returns boolean language plpgsql immutable set search_path = public as $$
declare v text := upper(regexp_replace(coalesce(p, ''), '[\s.\-]', '', 'g')); s int := 0; d int;
begin
  if v ~ '^IT\d{11}$' then v := substr(v, 3); end if;
  if v ~ '^\d{11}$' then
    if v = '00000000000' then return false; end if;
    for i in 1..11 loop
      d := substr(v, i, 1)::int;
      if i % 2 = 0 then d := d * 2; if d > 9 then d := d - 9; end if; end if;
      s := s + d;
    end loop;
    return s % 10 = 0;
  end if;
  return v ~ '^(AT|BE|BG|CY|CZ|DE|DK|EE|EL|ES|FI|FR|HR|HU|IE|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK|XI|CH|GB|NO|SM)[0-9A-Z]{8,12}$';
end $$;

-- i dati dell'attività sono completi?
create or replace function public.mi_biz_ready(u public.mi_users) returns boolean language sql stable set search_path = public as $$
  select u.kind = 'attivita' and coalesce(u.biz->>'titolare', '') <> '' and coalesce(u.biz->>'cell', '') <> '' and coalesce(u.biz->>'piva', '') <> ''
    and coalesce(u.biz->>'pec', '') <> '' and u.pec_ok_at is not null
$$;

-- avviso sul telefono a un iscritto (senza contenuto): solo il Tecnico verso un'attività, o un'attività verso lo staff
create or replace function public.mi_push_user(p_user uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_manager() or exists (select 1 from public.mi_users where id = p_user and is_help) or exists (select 1 from public.profiles where id = p_user and role in ('tecnico','titolare'))) then raise exception 'Permesso negato'; end if;
  if not exists (select 1 from public.mi_push_subs where user_id = p_user and active) then return; end if;
  insert into public.mi_push_queue(user_id) values (p_user) on conflict (user_id) do update set at = now(), sent_at = null;
  if exists (select 1 from pg_extension where extname = 'pg_net') then   -- sveglia la funzione server (la chiave qui sotto è quella pubblica del sito)
    execute $q$select net.http_post(url := 'https://bttchebcnkbohqhiqyyf.supabase.co/functions/v1/miccia', headers := '{"Content-Type":"application/json","Authorization":"Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ0dGNoZWJjbmtib2hxaGlxeXlmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMzNTM4NjcsImV4cCI6MjEwODkyOTg2N30.tylUqCS15Gxnlmpn8n1xG65tk4zGRJ2YqKQHg6cBOBM"}'::jsonb, body := '{"action":"spingi"}'::jsonb)$q$;
  end if;
end $$;

-- le notifiche si possono attivare anche prima del pagamento (l'attività in attesa riceve l'avviso quando la PEC è confermata)
create or replace function public.mi_push_save(p_endpoint text) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := case when public.mi_access(auth.uid()) then public.mi_uid() else auth.uid() end;
begin
  if me is null or not exists (select 1 from public.mi_users where id = me and not blocked) then raise exception 'Accedi per continuare'; end if;
  if not public.mi_push_ok(p_endpoint) then raise exception 'Questo dispositivo non può ricevere le notifiche'; end if;
  insert into public.mi_push_subs(endpoint, user_id) values (p_endpoint, me) on conflict (endpoint) do update set user_id = me, active = true, created_at = now();
  update public.mi_push_subs set active = false where user_id = me and active and endpoint not in (select endpoint from public.mi_push_subs where user_id = me and active order by created_at desc limit 5);
end $$;

-- salvataggio dei dati dell'attività, con i controlli fatti dal server
create or replace function public.mi_biz_save(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); u public.mi_users; v jsonb;   -- si usa anche prima del pagamento
  tit text := public._clean_text(p->>'titolare', 80);
  cell text := regexp_replace(coalesce(p->>'cell', ''), '[\s.\-/()]', '', 'g');
  piva text := upper(regexp_replace(coalesce(p->>'piva', ''), '[\s.\-]', '', 'g'));
  sdi text := upper(regexp_replace(coalesce(p->>'sdi', ''), '\s', '', 'g'));
  pec text := lower(btrim(coalesce(p->>'pec', '')));
begin
  select * into u from public.mi_users where id = me;
  if me is null then raise exception 'Accedi per continuare'; end if;
  if not found or u.kind <> 'attivita' then raise exception 'Solo per le attività'; end if;
  if u.blocked then raise exception 'Account sospeso'; end if;
  if tit is null or (select count(*) from regexp_split_to_table(btrim(tit), '\s+') w where w ~ '[[:alpha:]]{2,}') < 2 then raise exception 'Scrivi nome e cognome del titolare'; end if;
  if cell ~ '^00' then cell := '+' || substr(cell, 3); end if;
  if cell ~ '^3\d{8,9}$' then cell := '+39' || cell; end if;
  if cell !~ '^\+\d{8,15}$' then raise exception 'Numero di cellulare non valido'; end if;
  if cell ~ '^\+39' and cell !~ '^\+393\d{8,9}$' then raise exception 'Scrivi un numero di cellulare (in Italia comincia con 3)'; end if;
  if u.region = 'world' then
    if piva !~ '^[0-9A-Z]{5,20}$' then raise exception 'Partita IVA o numero fiscale dell''attività non valido'; end if;
  elsif not public.mi_piva_ok(piva) then raise exception 'Partita IVA non valida: controlla le cifre'; end if;
  if piva ~ '^IT\d{11}$' then piva := substr(piva, 3); end if;
  if sdi <> '' and sdi !~ '^[A-Z0-9]{7}$' then raise exception 'Il codice SDI ha 7 caratteri'; end if;
  if pec !~ '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' then raise exception 'Indirizzo PEC non valido'; end if;
  v := jsonb_strip_nulls(jsonb_build_object('titolare', tit, 'cell', cell, 'piva', piva, 'sdi', nullif(sdi, ''), 'pec', pec,
    'categoria', public._clean_text(p->>'categoria', 60), 'citta', public._clean_text(p->>'citta', 60)));
  update public.mi_users set biz = v,
    verified = case when coalesce(u.biz->>'piva', '') = piva then verified else false end,
    pec_ok_at = case when coalesce(u.biz->>'pec', '') = pec then pec_ok_at else null end
  where id = me;
  if coalesce(u.biz->>'pec', '') <> pec then
    delete from public.mi_pec_codes where user_id = me;
    if not coalesce((select (data->'miccia'->>'pecMail')::boolean from public.settings where id = 1), false) then   -- la conferma la fa il Tecnico: gli arriva un avviso
      perform public.mi_push_user(h.id) from public.mi_users h where h.is_help and not h.blocked;
    end if;
  end if;
end $$;

-- il server crea il codice da spedire (solo la funzione `miccia`, con la chiave di servizio)
create or replace function public.mi_srv_pec_code(p_user uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare u public.mi_users; c public.mi_pec_codes; code text := lpad((floor(random() * 1000000))::int::text, 6, '0');
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then raise exception 'Permesso negato'; end if;
  select * into u from public.mi_users where id = p_user;
  if not found or u.kind <> 'attivita' then raise exception 'Solo per le attività'; end if;
  if coalesce(u.biz->>'pec', '') = '' then raise exception 'Prima salva i dati dell''attività con la PEC'; end if;
  if u.pec_ok_at is not null then raise exception 'La PEC è già confermata'; end if;
  select * into c from public.mi_pec_codes where user_id = p_user;
  if found and c.sent_at > now() - interval '60 seconds' then raise exception 'Aspetta un minuto prima di chiedere un altro codice'; end if;
  if found and c.sent_day = current_date and c.sent_count >= 5 then raise exception 'Hai chiesto troppi codici oggi: riprova domani o scrivi all''assistenza'; end if;
  insert into public.mi_pec_codes as x (user_id, pec, code_hash, expires_at, tries, sent_at, sent_day, sent_count)
  values (p_user, u.biz->>'pec', encode(sha256(convert_to(p_user::text || ':' || code, 'UTF8')), 'hex'), now() + interval '30 minutes', 0, now(), current_date, 1)
  on conflict (user_id) do update set pec = excluded.pec, code_hash = excluded.code_hash, expires_at = excluded.expires_at, tries = 0, sent_at = now(),
    sent_count = case when x.sent_day = current_date then x.sent_count + 1 else 1 end, sent_day = current_date;
  return jsonb_build_object('pec', u.biz->>'pec', 'code', code, 'name', u.name, 'titolare', u.biz->>'titolare');
end $$;

-- l'attività scrive il codice ricevuto sulla PEC
create or replace function public.mi_pec_confirm(p_code text) returns boolean language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c public.mi_pec_codes; u public.mi_users;   -- si usa anche prima del pagamento
begin
  if me is null then raise exception 'Accedi per continuare'; end if;
  select * into u from public.mi_users where id = me;
  select * into c from public.mi_pec_codes where user_id = me;
  if not found then raise exception 'Chiedi prima il codice'; end if;
  if c.pec <> coalesce(u.biz->>'pec', '') then raise exception 'La PEC è cambiata: chiedi un nuovo codice'; end if;
  if c.expires_at < now() then raise exception 'Il codice è scaduto: chiedine uno nuovo'; end if;
  if c.tries >= 5 then raise exception 'Troppi tentativi: chiedi un nuovo codice'; end if;
  if c.code_hash <> encode(sha256(convert_to(me::text || ':' || regexp_replace(coalesce(p_code, ''), '\D', '', 'g'), 'UTF8')), 'hex') then
    update public.mi_pec_codes set tries = tries + 1 where user_id = me;
    raise exception 'Codice non valido';
  end if;
  update public.mi_users set pec_ok_at = now() where id = me;
  delete from public.mi_pec_codes where user_id = me;
  return true;
end $$;

-- il Tecnico può confermare (o togliere) la PEC a mano, dopo averla controllata
create or replace function public.mi_admin_pec(p_id uuid, p_ok boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  update public.mi_users set pec_ok_at = case when p_ok then now() end where id = p_id and kind = 'attivita' and coalesce(biz->>'pec', '') <> '';
  if not found then raise exception 'Questa attività non ha ancora una PEC'; end if;
  insert into public.mi_admin_log(kind, detail) values ('pec_confermata', jsonb_build_object('id', p_id, 'ok', p_ok));
  if p_ok then perform public.mi_push_user(p_id); end if;   -- avviso all'attività: può andare avanti
end $$;

-- mi_me: dati dell'attività, PEC confermata e link di pagamento solo a dati completi
do $$
declare src text;
begin
  select pg_get_functiondef('public.mi_me(text)'::regprocedure) into src;
  if position('''pec_ok''' in src) = 0 then
    src := replace(src, '''kind'', me.kind,', '''kind'', me.kind, ''pec_ok'', me.pec_ok_at is not null, ''biz_ready'', public.mi_biz_ready(me), ''pec_mail'', coalesce((select (data->''miccia''->>''pecMail'')::boolean from public.settings where id = 1), false),');
    src := replace(src, '''pay_link'', case when me.region', '''pay_link'', case when me.kind = ''attivita'' and not public.mi_biz_ready(me) then null when me.region');
    -- titolare e cellulare scritti all'iscrizione: si portano nei dati dell'attività (poi li ricontrolla mi_biz_save)
    src := replace(src, 'privacy_at, region, kind)', 'privacy_at, region, kind, biz)');
    src := replace(src, '''cliente'' then ''cliente'' else ''attivita'' end)', '''cliente'' then ''cliente'' else ''attivita'' end,
      case when coalesce(u.raw_user_meta_data->>''kind'', '''') <> ''cliente'' then nullif(jsonb_strip_nulls(jsonb_build_object(''titolare'', public._clean_text(u.raw_user_meta_data->>''titolare'', 80), ''cell'', public._clean_text(u.raw_user_meta_data->>''cell'', 20))), ''{}''::jsonb) end)');
    execute src;
  end if;
end $$;

-- mi_admin_users: il Tecnico vede se la PEC è confermata
do $$
declare src text;
begin
  select pg_get_functiondef('public.mi_admin_users()'::regprocedure) into src;
  if position('''pec_ok''' in src) = 0 then
    src := replace(src, '''kind'', u.kind, ''verified'', u.verified,', '''kind'', u.kind, ''verified'', u.verified, ''pec_ok'', u.pec_ok_at is not null,');
    execute src;
  end if;
end $$;

-- la fattura elettronica usa codice SDI e PEC dell'attività
create or replace function public.mi_srv_user(p_user uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then raise exception 'Permesso negato'; end if;
  return (select jsonb_build_object('id', u.id, 'name', u.name, 'email', u.email, 'region', u.region, 'billing', u.billing, 'paid_at', u.paid_at, 'paid_ref', u.paid_ref,
    'paid_amount', u.paid_amount, 'paid_currency', u.paid_currency, 'invoice_id', u.invoice_id, 'biz', u.biz) from public.mi_users u where u.id = p_user);
end $$;

grant execute on function public.mi_pec_confirm(text), public.mi_admin_pec(uuid, boolean) to authenticated;
revoke all on function public.mi_srv_pec_code(uuid) from public, anon, authenticated;
