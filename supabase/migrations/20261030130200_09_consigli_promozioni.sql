-- MicioShop · 09 · Consigli sulle promozioni: calendario dell'anno, proposta automatica con stima, approvazione, risultati

create table public.promo_suggestions (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  title text not null,
  reason text not null,
  advice text,
  target text,
  event_date date,
  start_date date not null,
  end_date date not null,
  percent numeric(5,2) not null check (percent > 0 and percent <= 50),
  code text not null,
  status text not null default 'proposta' check (status in ('proposta','approvata','rifiutata')),
  estimate jsonb not null default '{}',
  decided_at timestamptz, decided_by text,
  created_at timestamptz not null default now()
);
alter table public.promo_suggestions enable row level security;
create policy "manager vede consigli" on public.promo_suggestions for select to authenticated using (public.is_manager());

-- Calendario dei momenti buoni per uno sconto (gatto e cane, Tigullio). Margine lordo stimato del 30%.
create or replace function public.promo_templates(y int) returns table(key text, title text, reason text, advice text, target text,
  event_date date, start_date date, end_date date, percent numeric, code text)
language sql immutable set search_path = public as $$
  with bf as (select (make_date(y, 11, 1) + ((4 - extract(dow from make_date(y, 11, 1))::int + 7) % 7) + 21 + 1) d)
  select * from (values
    (y || '-saldi-gennaio', 'Scorte di gennaio', 'Dopo le feste le famiglie rifanno le scorte e cercano risparmio.',
      'Spingi i formati grandi: con uno scontrino alto lo sconto pesa meno sul guadagno.', 'Crocchette e lettiere in formato scorta',
      make_date(y, 1, 7), make_date(y, 1, 7), make_date(y, 1, 20), 10::numeric, 'SCORTE10'),
    (y || '-festa-gatto', 'Festa del gatto', 'Il 17 febbraio in Italia si festeggia il gatto: grande attenzione sui social.',
      'Abbinala a un post con le foto dei gatti dei clienti: costa poco e porta passaparola.', 'Tutto per il gatto',
      make_date(y, 2, 17), make_date(y, 2, 13), make_date(y, 2, 17), 15::numeric, 'GATTO17'),
    (y || '-stagione-kitten', 'Stagione dei gattini', 'In primavera nascono molti gattini e aumentano le adozioni.',
      'Coinvolgi veterinari e volontari delle colonie: i nuovi padroni cercano subito la pappa giusta.', 'Umido e crocchette kitten, accessori',
      make_date(y, 4, 1), make_date(y, 4, 1), make_date(y, 4, 30), 10::numeric, 'KITTEN10'),
    (y || '-scorte-vacanze', 'Scorte prima delle vacanze', 'Prima delle ferie si fa scorta, e chi parte affida il gatto a qualcuno.',
      'Ricorda agli abbonati che possono mettere in pausa invece di annullare.', 'Lettiere e formati scorta',
      make_date(y, 7, 20), make_date(y, 7, 15), make_date(y, 7, 31), 10::numeric, 'VACANZE10'),
    (y || '-giornata-gatto', 'Giornata internazionale del gatto', 'L''8 agosto è la Giornata internazionale del gatto.',
      'Agosto è un mese debole: sconto piccolo, solo per far parlare del negozio.', 'Snack e giochi',
      make_date(y, 8, 8), make_date(y, 8, 5), make_date(y, 8, 8), 8::numeric, 'MICIO8'),
    (y || '-rientro', 'Bentornati', 'Al rientro dalle ferie si riprendono le abitudini: momento giusto per l''abbonamento.',
      'Puntala sui nuovi abbonamenti: lo sconto vale sul primo ordine, poi resta il -5% fisso.', 'Nuovi abbonamenti',
      make_date(y, 9, 1), make_date(y, 9, 1), make_date(y, 9, 15), 10::numeric, 'RIENTRO10'),
    (y || '-san-francesco', 'San Francesco e Giornata degli animali', 'Il 4 ottobre è San Francesco, Giornata mondiale degli animali.',
      'Annuncia una piccola donazione alle colonie feline locali per ogni ordine: ottimo per l''immagine.', 'Tutto',
      make_date(y, 10, 4), make_date(y, 9, 29), make_date(y, 10, 4), 10::numeric, 'FRANCESCO10'),
    (y || '-black-friday', 'Black Friday', 'La settimana dell''anno con più acquisti online.',
      'Non andare oltre il 15%: con circa il 30% di margine, il 20% si mangerebbe due terzi del guadagno.', 'Tutto',
      (select d from bf), (select d from bf) - 3, (select d from bf) + 3, 15::numeric, 'BLACKMICIO'),
    (y || '-natale', 'Natale', 'Regali anche per gli animali di casa e scorte prima delle feste.',
      'Chiudi la promozione prima del giro dell''ultima settimana, per consegnare tutto prima del 24.', 'Snack, giochi e accessori da regalo',
      make_date(y, 12, 8), make_date(y, 12, 1), make_date(y, 12, 20), 10::numeric, 'NATALE10')
  ) t(key, title, reason, advice, target, event_date, start_date, end_date, percent, code)
$$;

-- Stima: chi raggiungiamo (clienti che accettano promozioni, abbonati, lista d'attesa), quanti ordini e quanto resta di guadagno
create or replace function public._promo_estimate(p_percent numeric) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare reach int; subs int; waiting int; avg_o numeric; n int; margin numeric := 0.30;
begin
  select count(*) into reach from public.customers where promo_ok;
  select count(*) into waiting from public.customers where source = 'lista_attesa';
  select count(*) into subs from public.subscriptions where status = 'attivo';
  select round(avg(total), 2) into avg_o from public.orders where status = 'consegnato' and delivered_at > now() - interval '120 days';
  avg_o := coalesce(avg_o, 40);
  n := ceil(reach * 0.12 + subs * 0.05 + waiting * 0.08);
  return jsonb_build_object(
    'raggiunti', reach, 'abbonati', subs, 'lista_attesa', waiting, 'scontrino_medio', avg_o,
    'ordini_stimati', n,
    'incasso_stimato', round(n * avg_o * (1 - p_percent / 100), 2),
    'costo_sconto', round(n * avg_o * p_percent / 100, 2),
    'guadagno_stimato', round(n * avg_o * (margin - p_percent / 100), 2),
    'guadagno_per_ordine_prima', round(avg_o * margin, 2),
    'guadagno_per_ordine_dopo', round(avg_o * (margin - p_percent / 100), 2),
    'margine_ipotizzato', margin);
end $$;

-- Ogni giorno: i momenti che iniziano entro 35 giorni diventano proposte da approvare
create or replace function public.promo_refresh() returns int language plpgsql security definer set search_path = public as $$
declare t record; n int := 0; today date := (now() at time zone 'Europe/Rome')::date;
begin
  if auth.uid() is not null and not public.is_manager() then raise exception 'Permesso negato'; end if;
  for t in select * from public.promo_templates(extract(year from today)::int) union all select * from public.promo_templates(extract(year from today)::int + 1) loop
    if t.start_date between today and today + 35 and not exists (select 1 from public.promo_suggestions where key = t.key) then
      insert into public.promo_suggestions(key, title, reason, advice, target, event_date, start_date, end_date, percent, code, estimate)
      values (t.key, t.title, t.reason, t.advice, t.target, t.event_date, t.start_date, t.end_date, t.percent, t.code, public._promo_estimate(t.percent));
      n := n + 1;
    end if;
  end loop;
  -- le proposte ancora aperte aggiornano la stima con i numeri di oggi
  update public.promo_suggestions set estimate = public._promo_estimate(percent) where status = 'proposta';
  return n;
end $$;

-- Approva (crea o riattiva il codice sconto per quel periodo) o rifiuta
create or replace function public.promo_decide(p_id uuid, p_approve boolean, p_percent numeric default null, p_start date default null, p_end date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.promo_suggestions; who text := (select name from public.profiles where id = auth.uid());
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  select * into s from public.promo_suggestions where id = p_id for update;
  if not found then raise exception 'Proposta non trovata'; end if;
  if s.status <> 'proposta' then raise exception 'Questa proposta è già stata decisa'; end if;
  if p_approve then
    s.percent := coalesce(p_percent, s.percent); s.start_date := coalesce(p_start, s.start_date); s.end_date := coalesce(p_end, s.end_date);
    if s.percent <= 0 or s.percent > 50 then raise exception 'Sconto tra 1 e 50%%'; end if;
    if s.end_date < s.start_date then raise exception 'La fine viene prima dell''inizio'; end if;
    insert into public.coupons(code, percent, note, first_order_only, valid_from, valid_to, kind, title, active)
    values (s.code, s.percent, s.reason, false, s.start_date, s.end_date, 'promo', s.title, true)
    on conflict (code) do update set percent = excluded.percent, note = excluded.note, first_order_only = false,
      valid_from = excluded.valid_from, valid_to = excluded.valid_to, kind = 'promo', title = excluded.title, active = true;
    update public.promo_suggestions set status = 'approvata', percent = s.percent, start_date = s.start_date, end_date = s.end_date,
      estimate = public._promo_estimate(s.percent), decided_at = now(), decided_by = who where id = p_id;
  else
    update public.promo_suggestions set status = 'rifiutata', decided_at = now(), decided_by = who where id = p_id;
  end if;
  return (select to_jsonb(x) from public.promo_suggestions x where id = p_id);
end $$;

-- Elenco con i risultati reali di ogni promozione approvata (ordini con quel codice nel periodo)
create or replace function public.promo_list() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(p) || jsonb_build_object('results', r.res)
                     order by case p.status when 'proposta' then 0 when 'approvata' then 1 else 2 end, p.start_date)
    from public.promo_suggestions p
    cross join lateral (
      select jsonb_build_object(
        'ordini', count(*),
        'incasso', coalesce(sum(o.total), 0),
        'sconti', coalesce(sum(o.discount), 0),
        'nuovi_clienti', count(*) filter (where not exists (
          select 1 from public.orders o2 where o2.phone = o.phone and o2.created_at < o.created_at and o2.status <> 'annullato'))) as res
      from public.orders o
      where o.coupon_code = p.code and o.status <> 'annullato' and o.created_at::date between p.start_date and p.end_date + 1
    ) r), '[]');
end $$;

revoke execute on function public.promo_templates(int), public._promo_estimate(numeric), public.promo_refresh(), public.promo_decide(uuid, boolean, numeric, date, date), public.promo_list() from public, anon, authenticated;
grant execute on function public.promo_refresh(), public.promo_decide(uuid, boolean, numeric, date, date), public.promo_list() to authenticated;
grant execute on function public.promo_templates(int) to authenticated;

select cron.schedule('promozioni-proposte', '0 5 * * *', $$select public.promo_refresh()$$);
select public.promo_refresh();
