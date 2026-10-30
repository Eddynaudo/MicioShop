-- MicioShop · 01 · Tabelle e sicurezza (RLS)
-- Stessa impostazione di Mangiare Demo: registro ordini non modificabile, staff con ruoli,
-- clienti senza account (ogni ordine e abbonamento ha un codice segreto salvato nel loro browser).
create extension if not exists pgcrypto with schema extensions;

-- ===== STAFF =====
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  role text not null check (role in ('tecnico','titolare','autista')),
  name text not null,
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index profiles_username_lower on public.profiles (lower(username));

-- Il ruolo vale solo se l'account è attivo e, con Google Authenticator attivo, solo dopo il codice (aal2)
create or replace function public.my_role() returns text language sql stable security definer set search_path = public as $$
  select p.role from public.profiles p
  where p.id = auth.uid() and p.active
    and (coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
         or not exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified'))
$$;
create or replace function public.is_manager() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(public.my_role() in ('tecnico','titolare'), false) $$;

-- ===== IMPOSTAZIONI (una sola riga) =====
create table public.settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

-- ===== CATALOGO =====
create table public.products (
  id text primary key default ('p' || substr(md5(random()::text), 1, 8)),
  species text not null check (species in ('gatto','cane')),
  category text not null check (category in ('umido','secco','dieta','lettiera','snack','accessori')),
  brand text,
  name text not null,
  description text,
  size text,
  price numeric(8,2) not null check (price >= 0),
  tags text[] not null default '{}',
  image_url text,
  stock int not null default 0,
  min_stock int not null default 0 check (min_stock >= 0),
  subscribable boolean not null default true,
  available boolean not null default true,
  featured boolean not null default false,
  sort int not null default 0,
  updated_at timestamptz not null default now()
);
create index products_species_idx on public.products (species, category, sort);

-- ===== CODICI PARTNER (veterinari, toelettatori, volontari) =====
create table public.coupons (
  code text primary key check (code ~ '^[A-Z0-9-]{3,20}$'),
  percent numeric(5,2) not null check (percent > 0 and percent <= 50),
  partner text,
  note text,
  first_order_only boolean not null default true,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ===== ABBONAMENTI =====
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  token uuid not null unique default gen_random_uuid(),
  customer_name text not null, phone text not null, email text,
  city text not null, zip text not null, address text not null, address_notes text,
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  every_weeks int not null check (every_weeks in (2,4,6)),
  next_date date not null,
  payment text not null check (payment in ('carta_online','alla_consegna')),
  card_brand text, card_last4 text,
  pets jsonb not null default '[]',
  status text not null default 'attivo' check (status in ('attivo','in_pausa','annullato')),
  status_reason text,
  orders_count int not null default 0,
  last_issue text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index subscriptions_next_idx on public.subscriptions (status, next_date);

-- ===== ORDINI =====
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  token uuid not null unique default gen_random_uuid(),
  source text not null default 'sito' check (source in ('sito','telefono','abbonamento')),
  customer_name text not null, phone text not null, email text,
  city text not null, zip text not null, address text not null, address_notes text,
  delivery_date date not null,
  subtotal numeric(10,2) not null,
  discount numeric(10,2) not null default 0,
  discount_label text,
  delivery_fee numeric(10,2) not null default 0,
  total numeric(10,2) not null,
  vat_rate numeric(5,2) not null,
  taxable numeric(10,2) not null,
  vat_amount numeric(10,2) not null,
  coupon_code text,
  payment text not null check (payment in ('carta_online','alla_consegna')),
  payment_status text not null check (payment_status in ('pagato','da_incassare','incassato','rimborsato')),
  card_brand text, card_last4 text,
  status text not null default 'nuovo' check (status in ('nuovo','confermato','in_consegna','consegnato','annullato','rimborsato')),
  status_reason text,
  history jsonb not null default '{}',
  driver_id uuid references public.profiles(id) on delete set null,
  subscription_id uuid references public.subscriptions(id),
  pets jsonb not null default '[]',
  notes text,
  delivery_note text,
  delivered_at timestamptz,
  closed_at timestamptz,
  customer_dispute text, customer_dispute_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_delivery_idx on public.orders (delivery_date, city);
create index orders_status_idx on public.orders (status, created_at desc);
create index orders_driver_idx on public.orders (driver_id) where driver_id is not null;
create index orders_sub_idx on public.orders (subscription_id) where subscription_id is not null;

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id),
  product_id text,
  name text not null, brand text, size text,
  unit_price numeric(8,2) not null,
  qty int not null check (qty > 0)
);
create index order_items_order_idx on public.order_items (order_id);

-- Registro eventi: solo aggiunte, mai modifiche o cancellazioni
create table public.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id),
  at timestamptz not null default now(),
  actor_id uuid, actor_role text not null, actor_name text,
  action text not null, from_status text, to_status text, reason text,
  details jsonb not null default '{}'
);
create index order_events_order_idx on public.order_events (order_id, at);

-- ===== SICUREZZA (RLS) =====
alter table public.profiles enable row level security;
alter table public.settings enable row level security;
alter table public.products enable row level security;
alter table public.coupons enable row level security;
alter table public.subscriptions enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_events enable row level security;

create policy "staff vede lo staff" on public.profiles for select to authenticated using (public.my_role() is not null);

create policy "impostazioni pubbliche" on public.settings for select using (true);
create policy "manager modifica impostazioni" on public.settings for update to authenticated using (public.is_manager()) with check (public.is_manager());

create policy "catalogo pubblico" on public.products for select using (true);
create policy "manager inserisce prodotti" on public.products for insert to authenticated with check (public.is_manager());
create policy "manager modifica prodotti" on public.products for update to authenticated using (public.is_manager()) with check (public.is_manager());
create policy "manager elimina prodotti" on public.products for delete to authenticated using (public.is_manager());

create policy "manager vede codici" on public.coupons for select to authenticated using (public.is_manager());
create policy "manager crea codici" on public.coupons for insert to authenticated with check (public.is_manager());
create policy "manager modifica codici" on public.coupons for update to authenticated using (public.is_manager()) with check (public.is_manager());

create policy "manager vede abbonamenti" on public.subscriptions for select to authenticated using (public.is_manager());

create policy "manager vede ordini" on public.orders for select to authenticated using (public.is_manager());
create policy "manager aggiorna ordini" on public.orders for update to authenticated using (public.is_manager()) with check (public.is_manager());
create policy "autista vede le sue consegne" on public.orders for select to authenticated using (public.my_role() = 'autista' and driver_id = auth.uid());
create policy "autista aggiorna le sue consegne" on public.orders for update to authenticated using (public.my_role() = 'autista' and driver_id = auth.uid()) with check (driver_id = auth.uid());

create policy "manager vede righe" on public.order_items for select to authenticated using (public.is_manager());
create policy "autista vede righe" on public.order_items for select to authenticated using (exists (select 1 from public.orders o where o.id = order_id and o.driver_id = auth.uid()));

create policy "manager vede registro" on public.order_events for select to authenticated using (public.is_manager());

-- Ordini, righe, registro e abbonamenti si creano solo dalle funzioni del server; niente cancellazioni
revoke delete on public.orders, public.order_items, public.order_events, public.subscriptions, public.coupons from anon, authenticated;
revoke update on public.order_items, public.order_events, public.subscriptions from anon, authenticated;
revoke insert on public.orders, public.order_items, public.order_events, public.subscriptions from anon, authenticated;
