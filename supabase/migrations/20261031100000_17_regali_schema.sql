-- MicioShop · 17 · Servizio REGALI: modello dati (solo aggiunte, nessuna cancellazione)
-- Lo storico pet (prodotti, ordini, abbonamenti) resta intatto e consultabile.
-- Importi sempre in centesimi interi (EUR). Date e fasce in ora di Roma (Europe/Rome).

-- ===== discriminante della linea di business sullo storico =====
alter table public.orders        add column if not exists business_line text not null default 'pet';
alter table public.subscriptions add column if not exists business_line text not null default 'pet';
alter table public.products      add column if not exists business_line text not null default 'pet';
do $$ begin
  alter table public.orders        add constraint orders_business_line_check        check (business_line in ('pet','regali'));
  alter table public.subscriptions add constraint subscriptions_business_line_check check (business_line in ('pet','regali'));
  alter table public.products      add constraint products_business_line_check      check (business_line in ('pet','regali'));
exception when duplicate_object then null; end $$;

alter table public.customers drop constraint if exists customers_source_check;
alter table public.customers add constraint customers_source_check check (source in ('iscrizione','lista_attesa','ordine','staff','regalo'));

-- ===== configurazione (modificabile dall'Admin) + interruttore della vetrina =====
update public.settings set data = data
  || jsonb_build_object('businessLine', 'regali')
  || case when data ? 'regali' then '{}'::jsonb else jsonb_build_object('regali', jsonb_build_object(
       'zone', jsonb_build_array(
          jsonb_build_object('comune', 'Chiavari', 'giorni', jsonb_build_array(1,2,3,4,5,6), 'consegnaCent', 600, 'esclusioni', '[]'::jsonb),
          jsonb_build_object('comune', 'Lavagna',  'giorni', jsonb_build_array(1,2,3,4,5,6), 'consegnaCent', 600, 'esclusioni', '[]'::jsonb)),
       'fasce', jsonb_build_array(
          jsonb_build_object('id', 'mattina',    'label', '9:00 – 13:00',  'inizio', 9,  'capacita', 4),
          jsonb_build_object('id', 'pomeriggio', 'label', '15:00 – 19:00', 'inizio', 15, 'capacita', 4)),
       'servizioCent', 0, 'ivaServizi', 22, 'preavvisoOre', 24,
       'budgetMinCent', 2500, 'budgetMaxCent', 100000,
       'margineMinPct', 25, 'margineMinCent', 800,
       'validitaPreventivoOre', 48, 'verificaMaxGiorni', 14, 'giorniPrenotabili', 30,
       'maxPuntiRitiro', 2, 'configurazioneDaConfermare', true)) end
where id = 1;

-- ===== utilità =====
create or replace function public._cents_net(p_gross bigint, p_vat numeric) returns bigint language sql immutable as $$
  select round(p_gross * 100.0 / (100 + p_vat))::bigint  -- arrotondamento half-up deterministico
$$;
create or replace function public._clean_text(p text, p_max int) returns text language sql immutable as $$
  -- toglie tag HTML e caratteri di controllo, comprime gli spazi, taglia alla lunghezza massima
  select nullif(left(btrim(regexp_replace(regexp_replace(regexp_replace(coalesce(p, ''), '<[^>]*>', '', 'g'), '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]', '', 'g'), '[ \t]+', ' ', 'g')), p_max), '')
$$;
create or replace function public._token() returns text language sql volatile as $$
  select encode(extensions.gen_random_bytes(24), 'hex')
$$;
create or replace function public._gcode(p_prefix text) returns text language plpgsql volatile as $$
begin
  return p_prefix || '-' || upper(substr(encode(extensions.gen_random_bytes(5), 'hex'), 1, 6));
end $$;
create or replace function public._rcfg() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(public._settings()->'regali', '{}'::jsonb)
$$;

-- ===== partner (fornitori) =====
create table if not exists public.partners (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 120),
  kind text not null default 'altro' check (kind in ('fiorista','pasticceria','artigiano','negozio_casa','cartoleria','altro')),
  categories text[] not null default '{}',
  zones text[] not null default '{}',
  contact_name text, phone text, email text, address text, pickup_address text,
  agreement_status text not null default 'da_verificare' check (agreement_status in ('da_verificare','in_trattativa','attivo','sospeso','chiuso')),
  agreement_note text, agreement_valid_until date,
  open_days int[] not null default '{1,2,3,4,5,6}',
  hours text,
  lead_time_hours int not null default 24 check (lead_time_hours between 0 and 720),
  daily_capacity int check (daily_capacity is null or daily_capacity >= 0),
  closures date[] not null default '{}',
  source_url text, source_checked_at timestamptz,
  verified_at timestamptz, notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- ===== offerte (catalogo) =====
create table if not exists public.offers (
  id uuid primary key default gen_random_uuid(),
  code text unique not null default public._gcode('OF'),
  partner_id uuid not null references public.partners(id),
  title text not null check (length(btrim(title)) between 3 and 120),
  summary text, description text,
  contents text[] not null default '{}',
  category text not null check (category in ('fiori','casa','dolci','artigianato')),
  styles text[] not null default '{}',
  colors text[] not null default '{}',
  occasions text[] not null default '{}',
  contains text[] not null default '{}',
  allergens_note text,
  price_cents int not null check (price_cents > 0),
  cost_cents int not null check (cost_cents >= 0),
  vat_rate numeric(4,2) not null default 22 check (vat_rate in (0,4,5,10,22)),
  includes_wrap boolean not null default false,
  personalizable boolean not null default false,
  personalization_note text,
  lead_time_hours int not null default 24 check (lead_time_hours between 0 and 720),
  daily_capacity int check (daily_capacity is null or daily_capacity >= 0),
  availability text not null default 'non_attiva' check (availability in ('confermata','su_richiesta','esaurita','non_attiva')),
  last_verified_at timestamptz,
  valid_until date,
  image_path text,
  image_is_illustrative boolean not null default true,
  image_rights_note text,
  published boolean not null default false,
  alt_partner_id uuid references public.partners(id),
  sort int not null default 100,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists offers_pub_idx on public.offers (published, category);

create table if not exists public.offer_options (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid references public.offers(id),          -- null = valida per tutte le offerte (es. stili di confezione)
  kind text not null check (kind in ('confezione','aggiunta','incisione')),
  name text not null, description text,
  price_cents int not null default 0 check (price_cents >= 0),
  cost_cents int not null default 0 check (cost_cents >= 0),
  vat_rate numeric(4,2) not null default 22 check (vat_rate in (0,4,5,10,22)),
  active boolean not null default true, sort int not null default 100,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- ===== richieste (brief del configuratore) =====
create table if not exists public.gift_requests (
  id uuid primary key default gen_random_uuid(),
  code text unique not null default public._gcode('RQ'),
  token text unique not null default public._token(),
  status text not null default 'nuova' check (status in ('nuova','in_lavorazione','preventivo_inviato','accettata','chiusa','annullata')),
  zone text not null, address_area text, day date not null, band text not null,
  relation text, age_band text, occasion text not null, occasion_note text,
  budget_cents int not null check (budget_cents > 0),
  prefs jsonb not null default '{}',
  chosen_offer_id uuid references public.offers(id),
  chosen_option_ids uuid[] not null default '{}',
  card_text text, card_signature text, card_source text check (card_source in ('cliente','suggerito','nessuno')),
  card_approved boolean not null default false,
  surprise boolean not null default true, discreet_contact boolean not null default true,
  buyer_name text not null, buyer_email text, buyer_phone text not null,
  customer_id uuid references public.customers(id),
  recipient_name text not null, recipient_phone text, recipient_address text not null, recipient_notes text,
  delivery_instructions text, authorized_contact text,
  billing jsonb,
  consent_terms_at timestamptz not null, consent_privacy_at timestamptz not null, consent_marketing boolean not null default false,
  staff_notes text, assigned_to uuid references public.profiles(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists gift_requests_status_idx on public.gift_requests (status, created_at desc);

-- ===== preventivi versionati =====
create table if not exists public.quotes (
  id uuid primary key default gen_random_uuid(),
  code text unique not null default public._gcode('PV'),
  request_id uuid unique not null references public.gift_requests(id),
  status text not null default 'bozza' check (status in ('bozza','da_verificare','pronto','accettato','scaduto','annullato')),
  current_version int not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.quote_versions (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes(id),
  version int not null,
  token text unique not null default public._token(),
  status text not null default 'bozza' check (status in ('bozza','da_verificare','pronto','accettato','scaduto','annullato','superato')),
  zone text not null, day date not null, band text not null,
  valid_until timestamptz,
  gross_cents bigint not null default 0, net_cents bigint not null default 0, vat_cents bigint not null default 0,
  cost_cents bigint not null default 0, margin_cents bigint not null default 0, margin_pct numeric(6,2) not null default 0,
  over_budget boolean not null default false,
  pickups int not null default 0,
  change_reason text, override_reason text, note_for_client text,
  created_by uuid references public.profiles(id), created_at timestamptz not null default now(),
  sent_at timestamptz, sent_by uuid references public.profiles(id), accepted_at timestamptz,
  unique (quote_id, version)
);
create table if not exists public.quote_items (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.quote_versions(id),
  sort int not null default 0,
  kind text not null check (kind in ('offerta','opzione','confezione','servizio','consegna','urgenza','sconto','altro')),
  offer_id uuid references public.offers(id), option_id uuid references public.offer_options(id), partner_id uuid references public.partners(id),
  description text not null,
  qty int not null default 1 check (qty between 1 and 50),
  unit_cents bigint not null,
  vat_rate numeric(4,2) not null check (vat_rate in (0,4,5,10,22)),
  cost_cents bigint not null default 0 check (cost_cents >= 0),
  gross_cents bigint not null, net_cents bigint not null, vat_cents bigint not null,
  price_override_reason text,
  check ((kind = 'sconto' and unit_cents <= 0) or (kind <> 'sconto' and unit_cents >= 0))
);

-- ===== prenotazioni di fascia e capacità =====
create table if not exists public.slot_holds (
  id uuid primary key default gen_random_uuid(),
  version_id uuid unique not null references public.quote_versions(id),
  zone text not null, day date not null, band text not null,
  offer_ids uuid[] not null default '{}',
  status text not null default 'attiva' check (status in ('attiva','confermata','rilasciata')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists slot_holds_day_idx on public.slot_holds (zone, day, band) where status <> 'rilasciata';

-- ===== ordini regalo (snapshot immutabile della versione accettata) =====
create table if not exists public.gift_orders (
  id uuid primary key default gen_random_uuid(),
  code text unique not null default public._gcode('RG'),
  token text unique not null default public._token(),
  quote_version_id uuid unique not null references public.quote_versions(id),
  request_id uuid not null references public.gift_requests(id),
  customer_id uuid references public.customers(id),
  snapshot jsonb not null,
  total_cents bigint not null, net_cents bigint not null, vat_cents bigint not null,
  cost_est_cents bigint not null default 0, cost_actual_cents bigint,
  payment_status text not null default 'in_attesa' check (payment_status in ('non_pagato','in_attesa','pagato','fallito','parzialmente_rimborsato','rimborsato')),
  paid_cents bigint not null default 0, refunded_cents bigint not null default 0,
  pay_link text, paid_at timestamptz, pay_deadline timestamptz,
  fulfillment_status text not null default 'da_confermare' check (fulfillment_status in ('da_confermare','confermato','in_preparazione','pronto_ritiro','in_consegna','consegnato','consegna_fallita','annullato')),
  exception text,
  zone text not null, day date not null, band text not null,
  driver_id uuid references public.profiles(id),
  card_printed boolean not null default false,
  internal_notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (refunded_cents <= paid_cents and paid_cents >= 0)
);
create index if not exists gift_orders_day_idx on public.gift_orders (day, band);

create table if not exists public.partner_orders (
  id uuid primary key default gen_random_uuid(),
  gift_order_id uuid not null references public.gift_orders(id),
  partner_id uuid not null references public.partners(id),
  status text not null default 'richiesto' check (status in ('richiesto','accettato','rifiutato','pronto','ritirato','annullato')),
  items jsonb not null default '[]', cost_cents bigint not null default 0,
  pickup_at timestamptz, note text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.payment_events (
  id bigserial primary key,
  gift_order_id uuid not null references public.gift_orders(id),
  kind text not null check (kind in ('pagamento','rimborso','fallito')),
  amount_cents bigint not null check (amount_cents >= 0),
  reference text, reason text,
  idempotency_key text unique not null,
  actor jsonb not null default public.actor(), at timestamptz not null default now()
);
create table if not exists public.fulfillment_events (
  id bigserial primary key,
  gift_order_id uuid not null references public.gift_orders(id),
  kind text not null, from_status text, to_status text, reason text,
  actor jsonb not null default public.actor(), at timestamptz not null default now()
);
create table if not exists public.delivery_attempts (
  id bigserial primary key,
  gift_order_id uuid not null references public.gift_orders(id),
  outcome text not null check (outcome in ('consegnato','destinatario_assente','indirizzo_errato','rifiutato','altro')),
  note text, driver_id uuid references public.profiles(id), at timestamptz not null default now()
);
create table if not exists public.audit_events (
  id bigserial primary key,
  at timestamptz not null default now(), actor jsonb not null default public.actor(),
  entity text not null, entity_id uuid, action text not null, detail jsonb
);
create table if not exists public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text unique not null,
  channel text not null check (channel in ('whatsapp','email')),
  recipient_role text not null default 'acquirente' check (recipient_role in ('acquirente','destinatario','partner')),
  to_hint text, subject text, body text not null,
  status text not null default 'bozza' check (status in ('bozza','inviato_manualmente','annullato')),
  related_type text, related_id uuid,
  created_at timestamptz not null default now(), sent_at timestamptz, sent_by uuid references public.profiles(id)
);
create table if not exists public.rate_hits (
  key text not null, at timestamptz not null default now()
);
create index if not exists rate_hits_idx on public.rate_hits (key, at);

-- ===== protezioni: niente cancellazioni, snapshot e importi bloccati =====
create or replace function public.gift_no_delete() returns trigger language plpgsql as $$
begin raise exception 'Non si cancella: annulla con una motivazione'; end $$;
create or replace function public.gift_orders_guard() returns trigger language plpgsql as $$
begin
  if new.snapshot is distinct from old.snapshot or new.total_cents <> old.total_cents or new.net_cents <> old.net_cents
     or new.vat_cents <> old.vat_cents or new.quote_version_id <> old.quote_version_id or new.code <> old.code then
    raise exception 'Ordine bloccato: contenuto e importi non si modificano. Per cambiarli serve un nuovo preventivo';
  end if;
  new.updated_at := now();
  return new;
end $$;
create or replace function public.quote_items_guard() returns trigger language plpgsql as $$
begin
  if (select status from public.quote_versions where id = coalesce(new.version_id, old.version_id)) <> 'bozza' then
    raise exception 'Versione già inviata: crea una nuova versione';
  end if;
  return coalesce(new, old);
end $$;

do $$ declare t text; begin
  foreach t in array array['gift_orders','payment_events','fulfillment_events','delivery_attempts','audit_events','quote_versions','gift_requests','quotes'] loop
    execute format('drop trigger if exists %I_no_delete on public.%I', t, t);
    execute format('create trigger %I_no_delete before delete on public.%I for each row execute function public.gift_no_delete()', t, t);
  end loop;
  foreach t in array array['partners','offers','offer_options','gift_requests','quotes','slot_holds','partner_orders'] loop
    execute format('drop trigger if exists %I_touch on public.%I', t, t);
    execute format('create trigger %I_touch before update on public.%I for each row execute function public.touch_updated()', t, t);
  end loop;
end $$;
drop trigger if exists gift_orders_guard on public.gift_orders;
create trigger gift_orders_guard before update on public.gift_orders for each row execute function public.gift_orders_guard();
drop trigger if exists quote_items_guard on public.quote_items;
create trigger quote_items_guard before insert or update or delete on public.quote_items for each row execute function public.quote_items_guard();
create or replace function public.events_locked_g() returns trigger language plpgsql as $$
begin raise exception 'Registro non modificabile'; end $$;
do $$ declare t text; begin
  foreach t in array array['payment_events','fulfillment_events','delivery_attempts','audit_events'] loop
    execute format('drop trigger if exists %I_locked on public.%I', t, t);
    execute format('create trigger %I_locked before update on public.%I for each row execute function public.events_locked_g()', t, t);
  end loop;
end $$;

-- ===== RLS: tutto chiuso al pubblico; staff (tecnico/titolare) legge e scrive; nessun DELETE sui registri =====
do $$ declare t text; begin
  foreach t in array array['partners','offers','offer_options','gift_requests','quotes','quote_versions','quote_items','slot_holds','gift_orders',
                           'partner_orders','payment_events','fulfillment_events','delivery_attempts','audit_events','notification_outbox','rate_hits'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "staff legge" on public.%I', t);
    execute format('create policy "staff legge" on public.%I for select to authenticated using (public.is_manager())', t);
  end loop;
  foreach t in array array['partners','offers','offer_options'] loop
    execute format('drop policy if exists "staff scrive" on public.%I', t);
    execute format('create policy "staff scrive" on public.%I for insert to authenticated with check (public.is_manager())', t);
    execute format('drop policy if exists "staff modifica" on public.%I', t);
    execute format('create policy "staff modifica" on public.%I for update to authenticated using (public.is_manager()) with check (public.is_manager())', t);
  end loop;
end $$;
-- gift_requests: lo staff può aggiornare solo stato, note e assegnazione (le altre colonne via RPC)
drop policy if exists "staff modifica" on public.gift_requests;
create policy "staff modifica" on public.gift_requests for update to authenticated using (public.is_manager()) with check (public.is_manager());
revoke update on public.gift_requests from authenticated;
grant update (status, staff_notes, assigned_to) on public.gift_requests to authenticated;
revoke all on public.rate_hits from anon, authenticated;

-- ===== storico pet: le proposte di promozione pet si fermano quando la vetrina è Regali =====
create or replace function public.promo_refresh() returns integer language plpgsql security definer set search_path = public as $$
declare t record; n int := 0; today date := (now() at time zone 'Europe/Rome')::date;
begin
  if auth.uid() is not null and not public.is_manager() then raise exception 'Permesso negato'; end if;
  if coalesce(public._settings()->>'businessLine', 'pet') <> 'pet' then return 0; end if;
  for t in select * from public.promo_templates(extract(year from today)::int) union all select * from public.promo_templates(extract(year from today)::int + 1) loop
    if t.start_date between today and today + 35 and not exists (select 1 from public.promo_suggestions where key = t.key) then
      insert into public.promo_suggestions(key, title, reason, advice, target, event_date, start_date, end_date, percent, code, estimate)
      values (t.key, t.title, t.reason, t.advice, t.target, t.event_date, t.start_date, t.end_date, t.percent, t.code, public._promo_estimate(t.percent));
      n := n + 1;
    end if;
  end loop;
  update public.promo_suggestions set estimate = public._promo_estimate(percent) where status = 'proposta';
  return n;
end $$;
