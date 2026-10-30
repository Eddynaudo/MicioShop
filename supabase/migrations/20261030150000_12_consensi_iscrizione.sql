-- MicioShop · 12 · Consensi separati all'iscrizione (informativa punti d ed e)
-- promo_ok      = punto d) materiale pubblicitario/promozionale (posta, email, sms, account, app)
-- profiling_ok  = punto e) offerte personalizzate in base alle abitudini di acquisto
-- Ogni cambio di consenso viene datato (prova del consenso, art. 7.1 GDPR).
alter table public.customers
  add column if not exists profiling_ok boolean not null default false,
  add column if not exists privacy_at timestamptz,
  add column if not exists promo_at timestamptz,
  add column if not exists profiling_at timestamptz;

update public.customers set promo_at = coalesce(promo_at, created_at) where promo_ok;

create or replace function public.customers_consent_stamp() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if new.promo_ok then new.promo_at := now(); end if;
    if new.profiling_ok then new.profiling_at := now(); end if;
  else
    if new.promo_ok is distinct from old.promo_ok then new.promo_at := now(); end if;
    if new.profiling_ok is distinct from old.profiling_ok then new.profiling_at := now(); end if;
  end if;
  return new;
end $$;
drop trigger if exists customers_consent_stamp on public.customers;
create trigger customers_consent_stamp before insert or update on public.customers for each row execute function public.customers_consent_stamp();

create or replace function public.on_auth_user_created() returns trigger language plpgsql security definer set search_path = public as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'); cid uuid;
  pr boolean := coalesce((m->>'promo_ok')::boolean, false); pf boolean := coalesce((m->>'profiling_ok')::boolean, false);
  pv timestamptz := case when coalesce((m->>'privacy')::boolean, false) then now() end;
begin
  if coalesce(m->>'tipo', '') <> 'cliente' then return new; end if;
  update public.customers set auth_id = new.id,
    name = coalesce(nullif(trim(m->>'name'), ''), name), phone = coalesce(nullif(trim(m->>'phone'), ''), phone),
    city = coalesce(nullif(m->>'city', ''), city), promo_ok = promo_ok or pr, profiling_ok = profiling_ok or pf,
    privacy_at = coalesce(pv, privacy_at),
    source = case when source = 'lista_attesa' then 'iscrizione' else source end
  where lower(email) = lower(new.email) and auth_id is null
  returning id into cid;
  if cid is null then
    insert into public.customers(auth_id, name, email, phone, city, promo_ok, profiling_ok, privacy_at, source, welcome_code)
    values (new.id, coalesce(nullif(left(trim(m->>'name'), 120), ''), split_part(new.email, '@', 1)), lower(new.email),
      nullif(left(trim(coalesce(m->>'phone', '')), 40), ''), nullif(m->>'city', ''), pr, pf, pv,
      'iscrizione', public._settings()->>'codiceBenvenuto')
    returning id into cid;
  end if;
  perform public._link_customer(cid);
  return new;
end $$;

create or replace function public.customer_save_me(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if auth.uid() is null then raise exception 'Accedi al tuo account'; end if;
  if coalesce(trim(p->>'name'), '') = '' then raise exception 'Scrivi nome e cognome'; end if;
  update public.customers set name = left(trim(p->>'name'), 120), phone = nullif(left(trim(coalesce(p->>'phone', '')), 40), ''),
    city = nullif(p->>'city', ''), address = nullif(left(trim(coalesce(p->>'address', '')), 300), ''),
    address_notes = nullif(left(trim(coalesce(p->>'address_notes', '')), 300), ''),
    promo_ok = coalesce((p->>'promo_ok')::boolean, false), profiling_ok = coalesce((p->>'profiling_ok')::boolean, false)
  where auth_id = auth.uid() returning id into cid;
  if cid is null then raise exception 'Scheda cliente non trovata'; end if;
  perform public._link_customer(cid);
  return public.my_customer();
end $$;

create or replace function public.join_waitlist(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare s jsonb := public._settings(); v public.customers;
  e text := lower(nullif(trim(coalesce(p->>'email', '')), '')); ph text := nullif(trim(coalesce(p->>'phone', '')), '');
  pr boolean := coalesce((p->>'promo_ok')::boolean, false); pf boolean := coalesce((p->>'profiling_ok')::boolean, false);
begin
  if coalesce(trim(p->>'name'), '') = '' then raise exception 'Scrivi il tuo nome'; end if;
  if e is null and ph is null then raise exception 'Lascia almeno un''email o un numero di telefono'; end if;
  if e is not null and e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email non valida'; end if;
  if ph is not null and length(regexp_replace(ph, '\D', '', 'g')) < 6 then raise exception 'Numero di telefono non valido'; end if;
  if not coalesce((p->>'privacy')::boolean, false) then raise exception 'Serve il consenso al trattamento dei dati'; end if;
  select * into v from public.customers
  where (e is not null and lower(email) = e) or (ph is not null and regexp_replace(coalesce(phone, ''), '\D', '', 'g') = regexp_replace(ph, '\D', '', 'g'))
  limit 1;
  if found then
    update public.customers set name = coalesce(nullif(left(trim(p->>'name'), 120), ''), name), phone = coalesce(phone, left(ph, 40)),
      email = coalesce(email, e), city = coalesce(nullif(p->>'city', ''), city),
      promo_ok = promo_ok or pr, profiling_ok = profiling_ok or pf, privacy_at = now(), welcome_code = coalesce(welcome_code, s->>'codiceBenvenuto')
    where id = v.id;
  else
    insert into public.customers(name, email, phone, city, promo_ok, profiling_ok, privacy_at, source, welcome_code)
    values (left(trim(p->>'name'), 120), e, left(ph, 40), nullif(p->>'city', ''), pr, pf, now(), 'lista_attesa', s->>'codiceBenvenuto')
    returning * into v;
  end if;
  perform public._link_customer(v.id);
  return jsonb_build_object('code', s->>'codiceBenvenuto', 'percent', (s->>'scontoBenvenuto')::numeric);
end $$;

-- Nuovo cliente dallo staff: registra anche il consenso del punto e)
create or replace function public.staff_customer_create(p jsonb) returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare s jsonb := public._settings(); cid uuid; uid uuid := gen_random_uuid();
  e text := lower(nullif(trim(coalesce(p->>'email', '')), '')); ph text := nullif(trim(coalesce(p->>'phone', '')), '');
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  if coalesce(trim(p->>'name'), '') = '' then raise exception 'Scrivi nome e cognome'; end if;
  if e is null and ph is null then raise exception 'Serve almeno il cellulare o l''email'; end if;
  if e is not null and e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email non valida'; end if;
  if ph is not null and length(regexp_replace(ph, '\D', '', 'g')) < 6 then raise exception 'Numero di telefono non valido'; end if;
  if e is not null and exists (select 1 from public.customers where lower(email) = e) then raise exception 'Esiste già un cliente con questa email'; end if;
  if ph is not null and exists (select 1 from public.customers where regexp_replace(coalesce(phone, ''), '\D', '', 'g') = regexp_replace(ph, '\D', '', 'g')) then
    raise exception 'Esiste già un cliente con questo numero di telefono'; end if;
  insert into public.customers(name, email, phone, city, address, address_notes, promo_ok, profiling_ok, source, welcome_code, staff_notes)
  values (left(trim(p->>'name'), 120), e, left(ph, 40), nullif(p->>'city', ''), nullif(left(trim(coalesce(p->>'address', '')), 300), ''),
    nullif(left(trim(coalesce(p->>'address_notes', '')), 300), ''), coalesce((p->>'promo_ok')::boolean, false), coalesce((p->>'profiling_ok')::boolean, false), 'staff',
    s->>'codiceBenvenuto', nullif(left(trim(coalesce(p->>'staff_notes', '')), 1000), ''))
  returning id into cid;
  perform public._link_customer(cid);
  if coalesce((p->>'create_login')::boolean, false) then
    if e is null then raise exception 'Per creare l''accesso serve l''email del cliente'; end if;
    if exists (select 1 from auth.users where lower(email) = e) then raise exception 'Esiste già un accesso con questa email'; end if;
    insert into auth.users(instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
    values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', e, extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('tipo', 'cliente', 'name', left(trim(p->>'name'), 120)), now(), now(), '', '', '', '');
    insert into auth.identities(user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (uid, uid::text, jsonb_build_object('sub', uid::text, 'email', e, 'email_verified', true), 'email', now(), now(), now());
  end if;
  return cid;
end $$;
revoke execute on function public.staff_customer_create(jsonb) from public, anon;
grant execute on function public.staff_customer_create(jsonb) to authenticated;
