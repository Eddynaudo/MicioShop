-- 19 · Linea Regali: assistente IA (biglietto, consigli tra le offerte vere, aiuto allo staff)
-- La chiave Anthropic sta solo nei Secrets della funzione server "regali-ai" (mai nel browser né nel database).
-- Qui: interruttore e limiti in settings.data.regali.ai, registro dei consumi senza contenuti, controlli usati dalla funzione.

update public.settings set data = jsonb_set(data, '{regali,ai}',
  coalesce(data->'regali'->'ai', '{}'::jsonb) || jsonb_build_object(
    'attiva', coalesce((data->'regali'->'ai'->>'attiva')::boolean, false),
    'modello', coalesce(data->'regali'->'ai'->>'modello', 'claude-haiku-5-5'),
    'maxMese', coalesce((data->'regali'->'ai'->>'maxMese')::int, 1500),
    'maxOraCliente', coalesce((data->'regali'->'ai'->>'maxOraCliente')::int, 12),
    'staff', coalesce((data->'regali'->'ai'->>'staff')::boolean, true)), true)
where data ? 'regali';

-- registro: solo tipo, esito e token (nessun testo del cliente)
create table if not exists public.ai_events (
  id bigserial primary key,
  at timestamptz not null default now(),
  kind text not null check (kind in ('biglietto','consiglia','gusti','brief','messaggio')),
  actor text not null check (actor in ('cliente','staff')),
  model text, input_tokens int not null default 0, output_tokens int not null default 0,
  ok boolean not null default true, error text
);
create index if not exists ai_events_at_idx on public.ai_events (at);
alter table public.ai_events enable row level security;
create policy "staff legge" on public.ai_events for select to authenticated using (public.is_manager());
create trigger ai_events_locked before update on public.ai_events for each row execute function public.events_locked_g();
create trigger ai_events_no_delete before delete on public.ai_events for each row execute function public.gift_no_delete();

-- solo la funzione server (ruolo service_role) può usare questi due controlli
create or replace function public.ai_gate(p_kind text, p_key text, p_staff boolean default false) returns jsonb language plpgsql security definer set search_path = public as $$
declare a jsonb := coalesce(public._rcfg()->'ai', '{}'); n int;
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then raise exception 'Permesso negato'; end if;
  if not coalesce((a->>'attiva')::boolean, false) then raise exception 'Assistente non attivo'; end if;
  if p_staff and not coalesce((a->>'staff')::boolean, true) then raise exception 'Assistente staff non attivo'; end if;
  select count(*) into n from public.ai_events where at >= date_trunc('month', now());
  if n >= coalesce((a->>'maxMese')::int, 1500) then raise exception 'Limite mensile dell''assistente raggiunto'; end if;
  if not p_staff then
    perform private._hit('ai:' || left(coalesce(p_key, 'x'), 80), coalesce((a->>'maxOraCliente')::int, 12), interval '1 hour');
    perform private._hit('ai:all', 120, interval '10 minutes');
  end if;
  return jsonb_build_object('model', coalesce(a->>'modello', 'claude-haiku-5-5'));
end $$;

create or replace function public.ai_log(p_kind text, p_actor text, p_model text, p_in int, p_out int, p_ok boolean, p_error text default null) returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then raise exception 'Permesso negato'; end if;
  insert into public.ai_events(kind, actor, model, input_tokens, output_tokens, ok, error)
  values (p_kind, p_actor, p_model, greatest(coalesce(p_in, 0), 0), greatest(coalesce(p_out, 0), 0), coalesce(p_ok, false), left(p_error, 300));
end $$;

-- dati per l'aiuto allo staff (la funzione server li chiede con il token dello staff: is_manager() vale)
create or replace function public.ai_staff_context(p_request uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.gift_requests;
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  select * into r from public.gift_requests where id = p_request;
  if not found then raise exception 'Richiesta non trovata'; end if;
  -- niente telefoni, email, indirizzi: all'IA servono solo il brief e il catalogo
  return jsonb_build_object(
    'request', jsonb_build_object('code', r.code, 'occasion', r.occasion, 'relation', r.relation, 'age_band', r.age_band, 'budget_cents', r.budget_cents,
       'zone', r.zone, 'day', r.day, 'band', r.band, 'prefs', r.prefs, 'buyer_first_name', split_part(r.buyer_name, ' ', 1),
       'recipient_first_name', split_part(r.recipient_name, ' ', 1), 'occasion_note', r.occasion_note, 'staff_notes', r.staff_notes, 'card_text', r.card_text, 'status', r.status),
    'catalog', public.gift_catalog());
end $$;

-- consumi per l'Admin
create or replace function public.ai_usage() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  return jsonb_build_object(
    'mese', (select count(*) from public.ai_events where at >= date_trunc('month', now())),
    'errori', (select count(*) from public.ai_events where at >= date_trunc('month', now()) and not ok),
    'input_tokens', (select coalesce(sum(input_tokens), 0) from public.ai_events where at >= date_trunc('month', now())),
    'output_tokens', (select coalesce(sum(output_tokens), 0) from public.ai_events where at >= date_trunc('month', now())),
    'per_tipo', (select coalesce(jsonb_object_agg(kind, n), '{}') from (select kind, count(*) n from public.ai_events where at >= date_trunc('month', now()) group by kind) t),
    'ultimo_errore', (select error from public.ai_events where not ok order by at desc limit 1));
end $$;
