-- MicioShop · 11 · Lo staff crea un cliente (es. conosciuto per strada), con accesso facoltativo
-- Con "crea l'accesso" nasce anche l'utente di Supabase Auth con una password casuale:
-- il sito manda poi al cliente l'email per scegliere la sua password.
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
  insert into public.customers(name, email, phone, city, address, address_notes, promo_ok, source, welcome_code, staff_notes)
  values (left(trim(p->>'name'), 120), e, left(ph, 40), nullif(p->>'city', ''), nullif(left(trim(coalesce(p->>'address', '')), 300), ''),
    nullif(left(trim(coalesce(p->>'address_notes', '')), 300), ''), coalesce((p->>'promo_ok')::boolean, false), 'staff',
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
    -- il trigger on_auth_user_created collega l'accesso alla scheda appena creata (stessa email)
  end if;
  return cid;
end $$;
revoke execute on function public.staff_customer_create(jsonb) from public, anon;
grant execute on function public.staff_customer_create(jsonb) to authenticated;
