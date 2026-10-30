-- MicioShop · 07 · Titolare MBL, negozio in avvio (ordini chiusi), pagamento con link, codici con validità, tabella clienti

-- 0. Clienti: iscritti con account, lista d'attesa, clienti degli ordini
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  auth_id uuid unique references auth.users(id) on delete set null,
  name text not null,
  email text, phone text, city text, address text, address_notes text,
  promo_ok boolean not null default false,
  source text not null default 'iscrizione' check (source in ('iscrizione','lista_attesa','ordine','staff')),
  welcome_code text,
  staff_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index customers_email_u on public.customers (lower(email)) where email is not null;
create index customers_phone_idx on public.customers (regexp_replace(coalesce(phone, ''), '\D', '', 'g'));
alter table public.orders add column customer_id uuid references public.customers(id);
alter table public.subscriptions add column customer_id uuid references public.customers(id);
create index orders_customer_idx on public.orders (customer_id) where customer_id is not null;
alter table public.customers enable row level security;
create policy "manager vede clienti" on public.customers for select to authenticated using (public.is_manager());
create policy "manager modifica clienti" on public.customers for update to authenticated using (public.is_manager()) with check (public.is_manager());
create policy "cliente vede se stesso" on public.customers for select to authenticated using (auth_id = auth.uid());
revoke insert, delete on public.customers from anon, authenticated;
revoke update on public.customers from anon;
create trigger customers_touch before update on public.customers for each row execute function public.touch_updated();

-- 1. Titolare del sito e impostazioni di avvio
update public.settings set data = data || jsonb_build_object(
  'ragioneSociale', 'MBL di Pietro M. Pallavicino',
  'partitaIva', '02194410995',
  'sede', 'Italia',
  'emailPrivacy', 'mblwebapp@gmail.com',
  'email', 'mblwebapp@gmail.com',
  'telefono', '+39 379 146 2447',
  'whatsapp', '39 379 146 2447',
  'ordiniAperti', false,
  'pagamentoAllaConsegna', false,
  'scontoBenvenuto', 10,
  'codiceBenvenuto', 'BENVENUTO10'
) where id = 1;

-- 2. Pagamento con link (carta, Apple Pay, Google Pay): l'ordine resta "in attesa" finché lo staff non lo segna pagato
alter table public.orders drop constraint orders_payment_check;
alter table public.orders add constraint orders_payment_check check (payment in ('carta_online','alla_consegna','link_pagamento'));
alter table public.orders drop constraint orders_payment_status_check;
alter table public.orders add constraint orders_payment_status_check check (payment_status in ('pagato','da_incassare','incassato','rimborsato','in_attesa'));
alter table public.orders add column pay_link text, add column paid_at timestamptz;
alter table public.subscriptions drop constraint subscriptions_payment_check;
alter table public.subscriptions add constraint subscriptions_payment_check check (payment in ('carta_online','alla_consegna','link_pagamento'));

-- 3. Codici sconto con periodo di validità e tipo
alter table public.coupons add column valid_from date, add column valid_to date,
  add column kind text not null default 'partner' check (kind in ('partner','benvenuto','promo')), add column title text;
insert into public.coupons(code, percent, partner, note, first_order_only, kind, title)
values ('BENVENUTO10', 10, null, 'Sconto nuovo cliente per chi si iscrive prima dell''apertura', true, 'benvenuto', 'Benvenuto')
on conflict (code) do nothing;
create or replace function public._coupon_ok(c public.coupons) returns boolean language sql stable set search_path = public as $$
  select c.active and (c.valid_from is null or (now() at time zone 'Europe/Rome')::date >= c.valid_from)
                  and (c.valid_to is null or (now() at time zone 'Europe/Rome')::date <= c.valid_to)
$$;

-- 4. Guardia sugli ordini: in più lo staff può segnare "pagato/incassato" un ordine in attesa e inserire il link di pagamento
create or replace function public.orders_guard() returns trigger language plpgsql set search_path = public as $$
declare ok boolean; r text := public.my_role(); cust boolean := coalesce(current_setting('app.customer_action', true), '') = '1';
begin
  if new.id <> old.id or new.code <> old.code or new.token <> old.token or new.source <> old.source
     or new.subtotal <> old.subtotal or new.discount <> old.discount or new.delivery_fee <> old.delivery_fee or new.total <> old.total
     or new.vat_rate <> old.vat_rate or new.taxable <> old.taxable or new.vat_amount <> old.vat_amount
     or new.coupon_code is distinct from old.coupon_code or new.payment <> old.payment
     or new.customer_name <> old.customer_name or new.phone <> old.phone or new.city <> old.city or new.zip <> old.zip
     or new.subscription_id is distinct from old.subscription_id or new.created_at <> old.created_at or new.created_by is distinct from old.created_by
     or new.customer_id is distinct from old.customer_id then
    raise exception 'I dati economici e identificativi di un ordine non si possono modificare';
  end if;
  if r = 'autista' and (new.delivery_date <> old.delivery_date or new.driver_id is distinct from old.driver_id
     or new.address <> old.address or new.address_notes is distinct from old.address_notes or new.notes is distinct from old.notes
     or new.pay_link is distinct from old.pay_link) then
    raise exception 'L''autista può solo aggiornare lo stato della consegna';
  end if;
  if new.delivery_date <> old.delivery_date then
    if old.status not in ('nuovo','confermato') then raise exception 'La data si può cambiare solo prima della partenza'; end if;
    if new.delivery_date < (now() at time zone 'Europe/Rome')::date then raise exception 'La data di consegna è nel passato'; end if;
  end if;
  new.updated_at := now();
  new.history := old.history;
  new.delivered_at := old.delivered_at;
  new.closed_at := old.closed_at;
  new.paid_at := old.paid_at;
  if not cust then
    new.customer_dispute := old.customer_dispute; new.customer_dispute_at := old.customer_dispute_at;
  end if;
  if new.status <> old.status then
    ok := case old.status
      when 'nuovo' then new.status in ('confermato','annullato')
      when 'confermato' then new.status in ('in_consegna','consegnato','annullato')
      when 'in_consegna' then new.status in ('consegnato','confermato','annullato')
      when 'consegnato' then new.status = 'rimborsato'
      else false end;
    if not ok then raise exception 'Passaggio di stato non consentito: % -> %', old.status, new.status; end if;
    if r = 'autista' and not ((old.status = 'confermato' and new.status = 'in_consegna')
                             or (old.status = 'in_consegna' and new.status in ('consegnato','confermato'))) then
      raise exception 'L''autista può solo partire, consegnare o segnalare una consegna non riuscita';
    end if;
    if old.status = 'in_consegna' and new.status = 'confermato'
       and (length(trim(coalesce(new.delivery_note, ''))) < 3 or new.delivery_note is not distinct from old.delivery_note) then
      raise exception 'Scrivi perché la consegna non è riuscita';
    end if;
    if new.status in ('annullato','rimborsato') then
      if length(trim(coalesce(new.status_reason, ''))) < 5 then raise exception 'Serve una motivazione di almeno 5 caratteri'; end if;
      new.closed_at := now();
      new.payment_status := case when old.payment_status in ('pagato','incassato') then 'rimborsato' else old.payment_status end;
    else
      new.status_reason := old.status_reason;
      new.payment_status := old.payment_status;
    end if;
    if new.status = 'consegnato' then
      new.delivered_at := now(); new.closed_at := now();
      if old.payment_status = 'da_incassare' then new.payment_status := 'incassato'; new.paid_at := now(); end if;
    end if;
    new.history := old.history || jsonb_build_object(new.status, now());
  else
    new.status_reason := old.status_reason;
    if new.payment_status <> old.payment_status then
      if not public.is_manager() or old.payment_status not in ('in_attesa','da_incassare') or new.payment_status not in ('pagato','incassato') then
        raise exception 'Il pagamento si può solo segnare come ricevuto, e solo dallo staff';
      end if;
      new.paid_at := now();
    end if;
  end if;
  return new;
end $$;

-- Registro: anche pagamento ricevuto e link di pagamento inviato
create or replace function public.orders_log() returns trigger language plpgsql security definer set search_path = public as $$
declare a jsonb := public.actor(); aid uuid := (a->>'id')::uuid; arole text := a->>'role'; aname text := a->>'name';
begin
  if tg_op = 'INSERT' then
    insert into public.order_events(order_id, actor_id, actor_role, actor_name, action, to_status, details)
    values (new.id, aid, arole, coalesce(aname, new.customer_name), 'ordine creato', 'nuovo',
      jsonb_build_object('codice', new.code, 'origine', new.source, 'totale', new.total, 'imponibile', new.taxable, 'iva', new.vat_amount,
        'pagamento', new.payment, 'stato_pagamento', new.payment_status, 'consegna', new.delivery_date, 'comune', new.city));
    return new;
  end if;
  if new.status <> old.status then
    insert into public.order_events(order_id, actor_id, actor_role, actor_name, action, from_status, to_status, reason, details)
    values (new.id, aid, arole, aname,
      case when old.status = 'in_consegna' and new.status = 'confermato' then 'consegna non riuscita' else 'cambio stato' end,
      old.status, new.status,
      case when new.status in ('annullato','rimborsato') then new.status_reason
           when old.status = 'in_consegna' and new.status = 'confermato' then new.delivery_note end,
      jsonb_build_object('stato_pagamento', new.payment_status));
    if new.status = 'annullato' then
      update public.products p set stock = p.stock + i.qty
      from (select product_id, sum(qty)::int qty from public.order_items where order_id = new.id group by product_id) i
      where p.id = i.product_id;
    end if;
  elsif new.payment_status <> old.payment_status then
    insert into public.order_events(order_id, actor_id, actor_role, actor_name, action, details)
    values (new.id, aid, arole, aname, 'pagamento ricevuto', jsonb_build_object('da', old.payment_status, 'a', new.payment_status, 'importo', new.total));
  end if;
  if new.pay_link is distinct from old.pay_link and new.pay_link is not null then
    insert into public.order_events(order_id, actor_id, actor_role, actor_name, action) values (new.id, aid, arole, aname, 'link di pagamento inserito');
  end if;
  if new.driver_id is distinct from old.driver_id then
    insert into public.order_events(order_id, actor_id, actor_role, actor_name, action, details)
    values (new.id, aid, arole, aname, case when new.driver_id is null then 'consegna tolta all''autista' else 'consegna assegnata' end,
      jsonb_build_object('autista', (select name from public.profiles where id = new.driver_id)));
  end if;
  if new.delivery_date <> old.delivery_date then
    insert into public.order_events(order_id, actor_id, actor_role, actor_name, action, details)
    values (new.id, aid, arole, aname, 'data di consegna cambiata', jsonb_build_object('da', old.delivery_date, 'a', new.delivery_date));
  end if;
  if new.customer_dispute is not null and old.customer_dispute is null then
    insert into public.order_events(order_id, actor_id, actor_role, actor_name, action, reason)
    values (new.id, aid, arole, aname, 'problema segnalato dal cliente', new.customer_dispute);
  end if;
  return new;
end $$;

-- 5. Il report mensile conta i pagamenti con link insieme alla carta
do $$ declare d text; begin
  d := pg_get_functiondef('public.month_report(date)'::regprocedure);
  d := replace(d, $r$where payment = 'carta_online'$r$, $r$where payment in ('carta_online','link_pagamento')$r$);
  execute d;
end $$;
