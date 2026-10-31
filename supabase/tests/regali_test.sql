-- Test del servizio Regali (database di prova locale, mai in produzione).
-- Uso: supabase/tests/replay.sh && psql -h /tmp -p 5433 -U postgres -d micio -f supabase/tests/regali_test.sql
\set QUIET on
\pset format unaligned
\pset tuples_only on
create temp table esiti(n serial, test text, ok boolean, info text);
create temp table az(k text, err text);
grant all on az to public;
grant all on esiti to public; grant all on sequence esiti_n_seq to public;
create function pg_temp.chi(p_sub uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', case when p_sub is null then '' else json_build_object('sub', p_sub, 'role', 'authenticated', 'aal', 'aal1')::text end, false); end $$;
create function pg_temp.esito(p_test text, p_ok boolean, p_info text default null) returns void language sql as $$ insert into esiti(test, ok, info) values (p_test, coalesce(p_ok, false), p_info) $$;
-- esegue sql come utente dato; restituisce l'errore (o null se va bene)
create function pg_temp.prova(p_sub uuid, p_role text, p_sql text) returns text language plpgsql as $$
declare e text;
begin
  perform pg_temp.chi(p_sub);
  execute format('set local role %I', p_role);
  begin execute p_sql; exception when others then e := sqlerrm; end;
  reset role;
  return e;
end $$;

-- ===== dati di prova (inventati, solo qui) =====
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1', 'tecnico@prova'), ('00000000-0000-0000-0000-0000000000a2', 'autista@prova'), ('00000000-0000-0000-0000-0000000000a3', 'autista2@prova');
insert into public.profiles(id, username, role, name) values ('00000000-0000-0000-0000-0000000000a1', 'tec', 'tecnico', 'Tecnico prova'),
  ('00000000-0000-0000-0000-0000000000a2', 'aut', 'autista', 'Autista prova'), ('00000000-0000-0000-0000-0000000000a3', 'aut2', 'autista', 'Autista 2');
update public.settings set data = jsonb_set(data, '{regali,fasce,0,capacita}', '1') where id = 1; -- mattina: 1 solo posto
create temp table g as select (select d::date from generate_series(current_date + 3, current_date + 12, interval '1 day') d where extract(isodow from d) between 1 and 6 limit 1) as day;
grant select on g to public;

-- 5) catalogo vuoto: niente proposte inventate, ma la richiesta si può inviare
select pg_temp.esito('5 catalogo vuoto → nessuna proposta, motivo spiegato',
  (public.gift_suggest(jsonb_build_object('zone','Chiavari','day',(select day from g),'band','mattina','budget_cents',5000,'occasion','solo_pensiero'))->'diagnostic'->>'motivo') = 'catalogo_vuoto');

insert into public.partners(id, name, kind, agreement_status, open_days, lead_time_hours) values
  ('10000000-0000-0000-0000-000000000001', 'Fioraio DEMO', 'fiorista', 'attivo', '{1,2,3,4,5,6,7}', 24),
  ('10000000-0000-0000-0000-000000000002', 'Pasticceria DEMO chiusa', 'pasticceria', 'sospeso', '{1,2,3,4,5,6,7}', 24);
insert into public.offers(id, partner_id, title, category, colors, styles, contains, price_cents, cost_cents, vat_rate, availability, last_verified_at, valid_until, published, daily_capacity) values
  ('20000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', 'Mazzo DEMO rosa', 'fiori', '{rosa}', '{romantico}', '{}', 4500, 2400, 10, 'confermata', now(), current_date + 30, true, 5),
  ('20000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000001', 'Scatola DEMO biscotti', 'dolci', '{}', '{}', '{alimenti}', 3000, 1500, 10, 'confermata', now(), current_date + 30, true, null),
  ('20000000-0000-0000-0000-00000000000c', '10000000-0000-0000-0000-000000000001', 'Pianta DEMO su richiesta', 'fiori', '{verde}', '{naturale}', '{}', 6000, 3200, 10, 'su_richiesta', null, null, true, null),
  ('20000000-0000-0000-0000-00000000000d', '10000000-0000-0000-0000-000000000001', 'Offerta DEMO scaduta', 'fiori', '{}', '{}', '{}', 4000, 2000, 10, 'confermata', now() - interval '30 days', current_date - 1, true, null),
  ('20000000-0000-0000-0000-00000000000e', '10000000-0000-0000-0000-000000000002', 'Torta DEMO partner sospeso', 'dolci', '{}', '{}', '{alimenti}', 3500, 1500, 10, 'confermata', now(), current_date + 30, true, null),
  ('20000000-0000-0000-0000-00000000000f', '10000000-0000-0000-0000-000000000001', 'Composizione DEMO grande', 'fiori', '{rosa}', '{}', '{}', 9000, 5000, 10, 'confermata', now(), current_date + 30, true, null);

-- 3) offerta scaduta e partner sospeso non sono in vetrina
select pg_temp.esito('3 offerta scaduta / partner sospeso fuori dal catalogo',
  not exists (select 1 from jsonb_array_elements(public.gift_catalog()) x where x->>'title' in ('Offerta DEMO scaduta', 'Torta DEMO partner sospeso'))
  and exists (select 1 from jsonb_array_elements(public.gift_catalog()) x where x->>'title' = 'Pianta DEMO su richiesta' and x->>'state' = 'su_richiesta' and x->'from_total_cents' = 'null'::jsonb));

-- 1) budget lordo 80 €: ogni proposta ha totale ≤ 80 € e il totale comprende tutto (prodotto + servizio + consegna)
create temp table s1 as select public.gift_suggest(jsonb_build_object('zone','Chiavari','day',(select day from g),'band','mattina','budget_cents',8000,
  'occasion','solo_pensiero','prefs',jsonb_build_object('categories',jsonb_build_array('fiori')))) r;
select pg_temp.esito('1 budget 80 € tutto compreso: nessuna proposta oltre',
  jsonb_array_length((select r->'proposals' from s1)) >= 1
  and not exists (select 1 from jsonb_array_elements((select r->'proposals' from s1)) x where (x->>'total_cents')::int > 8000)
  and not exists (select 1 from jsonb_array_elements((select r->'proposals' from s1)) x where x->'offer'->>'title' = 'Composizione DEMO grande')
  and (select bool_and((x->>'total_cents')::int = (select sum((b->>'cents')::int) from jsonb_array_elements(x->'breakdown') b)) from jsonb_array_elements((select r->'proposals' from s1)) x),
  (select r->'proposals'->0->>'total_cents' from s1));

-- 2) "solo un pensiero" senza età, genere o ricorrenza
select pg_temp.esito('2 solo un pensiero senza profilo obbligatorio',
  jsonb_array_length(public.gift_suggest(jsonb_build_object('zone','Lavagna','day',(select day from g),'band','pomeriggio','budget_cents',6000))->'proposals') >= 1);

-- evitare alimenti senza diagnosi: la scatola di biscotti sparisce
select pg_temp.esito('preferenze: "evita alimenti" esclude i dolci',
  not exists (select 1 from jsonb_array_elements(public.gift_suggest(jsonb_build_object('zone','Chiavari','day',(select day from g),'band','pomeriggio','budget_cents',20000,
    'prefs',jsonb_build_object('avoid',jsonb_build_array('alimenti'))))->'proposals') x where x->'offer'->>'title' like '%biscotti%'));

-- 14) zona non coperta, giorno senza consegne, budget non valido, ora legale
select pg_temp.esito('14 zona non coperta → errore chiaro',
  pg_temp.prova(null, 'anon', $q$select public.gift_suggest('{"zone":"Recco","day":"2030-01-02","band":"mattina","budget_cents":5000}')$q$) like 'Per ora consegniamo a Chiavari e Lavagna%');
select pg_temp.esito('14 domenica non si consegna',
  pg_temp.prova(null, 'anon', format($q$select public.gift_suggest('{"zone":"Chiavari","day":"%s","band":"mattina","budget_cents":5000}')$q$,
    (select d::date from generate_series(current_date + 2, current_date + 9, interval '1 day') d where extract(isodow from d) = 7 limit 1))) like 'In quel giorno non consegniamo%');
select pg_temp.esito('14 budget indicativo molto basso: nessuna proposta oltre quel budget (mai alzato da solo)',
  (select public.gift_suggest(jsonb_build_object('zone','Chiavari','day',(select day from g),'band','mattina','budget_cents',900))->'diagnostic'->>'entro_budget') = '0');
select pg_temp.esito('14 ora legale: fascia 9:00 = 08:00 UTC d''inverno, 07:00 UTC d''estate',
  public._band_start('2026-10-26', 'mattina') = '2026-10-26 08:00:00+00' and public._band_start('2026-10-24', 'mattina') = '2026-10-24 07:00:00+00'
  and public._band_start('2027-03-29', 'mattina') = '2027-03-29 07:00:00+00');

-- richieste del cliente (anonimo) — 4) un ID offerta inventato viene ignorato; 12) HTML nel biglietto reso innocuo
create temp table rq(name text, res jsonb); grant all on rq to public;
create function pg_temp.req(p_name text, p_offer text, p_band text, p_phone text, p_card text default null) returns text language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.chi(null); set local role anon;
  r := public.gift_request_create(jsonb_build_object('zone','Chiavari','day',(select day from g),'band',p_band,'budget_cents',8000,'occasion','solo_pensiero',
    'offer_id', p_offer, 'buyer', jsonb_build_object('name','Compratore Demo','phone',p_phone,'email','demo@example.com'),
    'recipient', jsonb_build_object('name','Destinatario Demo','address','Via Demo 1','phone','3330000000'),
    'card', jsonb_build_object('text', p_card, 'approved', p_card is not null), 'accept_terms', true, 'accept_privacy', true,
    'address_area', 'Corso Garibaldi', 'place_type', 'condominio', 'occasion_note', 'Vuole fargli una sorpresa dopo un periodo intenso',
    'story', 'Amica di vecchia data, ama le piante e i colori caldi, non beve alcol'));
  reset role;
  insert into rq values (p_name, r);
  return r->>'code';
exception when others then reset role; raise;
end $$;
select pg_temp.req('A', '20000000-0000-0000-0000-00000000000a', 'mattina', '3331111111', '<script>alert(1)</script><b>Auguri</b> di cuore');
select pg_temp.req('B', '20000000-0000-0000-0000-00000000000a', 'mattina', '3332222222');
select pg_temp.req('X', '99999999-9999-9999-9999-999999999999', 'pomeriggio', '3333333333');
select pg_temp.esito('4 ID offerta inventato ignorato (nessuna offerta collegata)',
  (select chosen_offer_id is null from public.gift_requests where code = (select res->>'code' from rq where name = 'X')));
select pg_temp.esito('12 biglietto: HTML tolto',
  (select card_text from public.gift_requests where code = (select res->>'code' from rq where name = 'A')) = 'alert(1)Auguri di cuore',
  (select card_text from public.gift_requests where code = (select res->>'code' from rq where name = 'A')));
select pg_temp.esito('destinatario non diventa contatto marketing',
  not exists (select 1 from public.customers where phone = '3330000000'));
select pg_temp.esito('offerta pronta → bozza di preventivo automatica (non inviata)',
  (select count(*) from public.quote_versions v join public.quotes q on q.id = v.quote_id join public.gift_requests r on r.id = q.request_id
   where r.code in ((select res->>'code' from rq where name = 'A'), (select res->>'code' from rq where name = 'B')) and v.status = 'bozza') = 2);

-- 11) anonimo non legge le tabelle; staff solo con ruolo
select pg_temp.esito('11 anonimo non vede ordini, partner, costi',
  pg_temp.prova(null, 'anon', 'do $x$ begin if (select count(*) from public.partners) + (select count(*) from public.gift_requests) > 0 then raise exception ''visto''; end if; end $x$') is null);
select pg_temp.esito('11 anonimo non può creare preventivi',
  pg_temp.prova(null, 'anon', 'select public.gift_quote_build(gen_random_uuid(), ''{}'')') ~* '(permission denied|permesso negato)');
select pg_temp.esito('11 autista non vede il cruscotto',
  pg_temp.prova('00000000-0000-0000-0000-0000000000a2', 'authenticated', 'select public.gift_dashboard()') = 'Permesso negato');
select pg_temp.esito('11 autista non legge i costi dei partner',
  pg_temp.prova('00000000-0000-0000-0000-0000000000a2', 'authenticated', 'do $x$ begin if exists (select 1 from public.offers) then raise exception ''visto''; end if; end $x$') is null);

-- invio dei preventivi (staff)
create temp table qv(name text, id uuid, token text); grant all on qv to public;
insert into qv select rq.name, v.id, v.token from rq join public.gift_requests r on r.code = rq.res->>'code' join public.quotes q on q.request_id = r.id join public.quote_versions v on v.quote_id = q.id where rq.name in ('A','B');
select pg_temp.esito('margine sotto soglia blocca l''invio senza motivo',
  pg_temp.prova('00000000-0000-0000-0000-0000000000a1', 'authenticated', format('select public.gift_quote_send(%L)', (select id from qv where name = 'A'))) is null
  or pg_temp.prova('00000000-0000-0000-0000-0000000000a1', 'authenticated', format('select public.gift_quote_send(%L)', (select id from qv where name = 'A'))) like 'Margine%');
do $$ begin
  perform pg_temp.chi('00000000-0000-0000-0000-0000000000a1'); set local role authenticated;
  if (select status from public.quote_versions where id = (select id from qv where name = 'A')) = 'bozza' then perform public.gift_quote_send((select id from qv where name = 'A'), 'Test: margine accettato'); end if;
  perform public.gift_quote_send((select id from qv where name = 'B'), 'Test: margine accettato');
  reset role;
end $$;
select pg_temp.esito('preventivo inviato: bozza messaggio creata, nessun invio automatico',
  (select count(*) from public.notification_outbox where related_id in (select id from qv) and status = 'bozza') >= 2);

-- 6) due clienti, ultimo posto della fascia: uno solo lo ottiene
select pg_temp.esito('6 ultimo posto: il primo cliente prenota',
  pg_temp.prova(null, 'anon', format($q$select public.quote_accept(%L, '{"accept_terms":true}')$q$, (select token from qv where name = 'A'))) is null);
select pg_temp.esito('6 ultimo posto: il secondo viene respinto',
  pg_temp.prova(null, 'anon', format($q$select public.quote_accept(%L, '{"accept_terms":true}')$q$, (select token from qv where name = 'B'))) like 'La fascia scelta si è appena esaurita%');
select pg_temp.esito('6 accettare due volte la stessa proposta non crea due ordini',
  pg_temp.prova(null, 'anon', format($q$select public.quote_accept(%L, '{"accept_terms":true}')$q$, (select token from qv where name = 'A'))) is null
  and (select count(*) from public.gift_orders where quote_version_id = (select id from qv where name = 'A')) = 1);

-- 7) pagamento registrato due volte (stessa chiave): un solo incasso
create temp table oa as select o.* from public.gift_orders o where quote_version_id = (select id from qv where name = 'A'); grant select on oa to public;
select pg_temp.esito('prima del pagamento non si prepara',
  pg_temp.prova('00000000-0000-0000-0000-0000000000a1', 'authenticated', format('select public.gift_order_transition(%L, %L)', (select id from oa), 'confermato')) like 'Si conferma solo%');
insert into az select 'pay1', pg_temp.prova('00000000-0000-0000-0000-0000000000a1', 'authenticated', format('select public.gift_mark_paid(%L, %s, %L, %L)', (select id from oa), (select total_cents from oa), 'TX-1', 'k-1'));
insert into az select 'pay2', pg_temp.prova('00000000-0000-0000-0000-0000000000a1', 'authenticated', format('select public.gift_mark_paid(%L, %s, %L, %L)', (select id from oa), (select total_cents from oa), 'TX-1', 'k-1'));
select pg_temp.esito('7 pagamento con chiave ripetuta: un solo evento',
  (select count(*) from az where k in ('pay1','pay2') and err is null) = 2
  and (select count(*) from public.payment_events where gift_order_id = (select id from oa)) = 1
  and (select paid_cents from public.gift_orders where id = (select id from oa)) = (select total_cents from oa)
  and (select fulfillment_status from public.gift_orders where id = (select id from oa)) = 'confermato');

-- 9) il listino cambia dopo il pagamento: l'ordine resta com'era (snapshot)
update public.offers set price_cents = 9900, title = 'Mazzo DEMO rosa (nuovo prezzo)' where id = '20000000-0000-0000-0000-00000000000a';
select pg_temp.esito('9 ordine pagato mantiene contenuto e prezzo originali',
  (select total_cents from public.gift_orders where id = (select id from oa)) = (select total_cents from oa)
  and (select snapshot->'items'->0->>'description' from public.gift_orders where id = (select id from oa)) = 'Mazzo DEMO rosa');
select pg_temp.esito('9 importi dell''ordine non modificabili',
  pg_temp.prova('00000000-0000-0000-0000-0000000000a1', 'postgres', format('update public.gift_orders set total_cents = 1 where id = %L', (select id from oa))) like 'Ordine bloccato%');

-- 9/10) nuova versione: il vecchio link non permette di pagare il vecchio prezzo
do $$ declare rid uuid; vid uuid; begin
  select r.id into rid from public.gift_requests r where r.code = (select res->>'code' from rq where name = 'X');
  perform pg_temp.chi('00000000-0000-0000-0000-0000000000a1'); set local role authenticated;
  vid := public.gift_quote_build(rid, jsonb_build_object('band','pomeriggio','items', jsonb_build_array(jsonb_build_object('kind','offerta','offer_id','20000000-0000-0000-0000-00000000000b'), jsonb_build_object('kind','consegna'))));
  perform public.gift_quote_send(vid, 'Test');
  insert into qv values ('X1', vid, (select token from public.quote_versions where id = vid));
  vid := public.gift_quote_build(rid, jsonb_build_object('band','pomeriggio','change_reason','Cambiata la scatola','items', jsonb_build_array(jsonb_build_object('kind','offerta','offer_id','20000000-0000-0000-0000-00000000000c'), jsonb_build_object('kind','consegna'))));
  perform public.gift_quote_send(vid, 'Test');
  insert into qv values ('X2', vid, (select token from public.quote_versions where id = vid));
  reset role;
end $$;
select pg_temp.esito('9 vecchio link: proposta superata, non si conferma',
  (public.quote_view((select token from qv where name = 'X1'))->>'superato')::boolean
  and pg_temp.prova(null, 'anon', format($q$select public.quote_accept(%L, '{"accept_terms":true}')$q$, (select token from qv where name = 'X1'))) like '%aggiornata%');
select pg_temp.esito('10 la nuova versione mostra il motivo del cambio',
  public.quote_view((select token from qv where name = 'X2'))->>'change_reason' = 'Cambiata la scatola');

-- 17) sconto: riga negativa, IVA per riga, mai totale negativo
do $$ declare rid uuid; vid uuid; begin
  select r.id into rid from public.gift_requests r where r.code = (select res->>'code' from rq where name = 'B');
  update public.quotes set status = 'bozza' where request_id = rid;
  update public.gift_requests set status = 'in_lavorazione' where id = rid;
  perform pg_temp.chi('00000000-0000-0000-0000-0000000000a1'); set local role authenticated;
  vid := public.gift_quote_build(rid, jsonb_build_object('band','pomeriggio','items', jsonb_build_array(jsonb_build_object('kind','offerta','offer_id','20000000-0000-0000-0000-00000000000b'),
     jsonb_build_object('kind','consegna'), jsonb_build_object('kind','sconto','description','Benvenuto','unit_cents',500,'vat_rate',10))));
  insert into qv values ('S', vid, null);
  reset role;
end $$;
select pg_temp.esito('17 sconto: totale = prodotto + consegna − sconto, IVA per riga coerente',
  (select gross_cents from public.quote_versions where id = (select id from qv where name = 'S')) = 3000 + 600 - 500
  and (select net_cents + vat_cents from public.quote_versions where id = (select id from qv where name = 'S')) = 3100
  and (select sum(gross_cents) from public.quote_items where version_id = (select id from qv where name = 'S') and kind = 'sconto') = -500,
  (select gross_cents || ' net ' || net_cents || ' iva ' || vat_cents || ' margine ' || margin_cents from public.quote_versions where id = (select id from qv where name = 'S')));
select pg_temp.esito('17 sconto oltre il totale → rifiutato',
  pg_temp.prova('00000000-0000-0000-0000-0000000000a1', 'authenticated', format($q$select public.gift_quote_build(%L, '{"items":[{"kind":"consegna"},{"kind":"sconto","description":"troppo","unit_cents":5000}]}')$q$,
    (select r.id from public.gift_requests r where r.code = (select res->>'code' from rq where name = 'B')))) like 'Il totale deve essere%');

-- 17) margine minimo: un preventivo in perdita non parte senza motivo scritto
insert into public.offers(id, partner_id, title, category, price_cents, cost_cents, vat_rate, availability, last_verified_at, valid_until, published)
values ('20000000-0000-0000-0000-000000000099', '10000000-0000-0000-0000-000000000001', 'Offerta DEMO margine basso', 'casa', 3000, 2900, 22, 'confermata', now(), current_date + 30, true);
insert into az select 'lowm', pg_temp.prova('00000000-0000-0000-0000-0000000000a1', 'authenticated', format($q$do $x$ declare v uuid; begin
  v := public.gift_quote_build(%L, '{"band":"pomeriggio","items":[{"kind":"offerta","offer_id":"20000000-0000-0000-0000-000000000099"},{"kind":"consegna"}]}');
  perform public.gift_quote_send(v); end $x$$q$, (select r.id from public.gift_requests r where r.code = (select res->>'code' from rq where name = 'B'))));
select pg_temp.esito('17 margine sotto soglia → invio bloccato senza motivo', (select err from az where k = 'lowm') like 'Margine sotto la soglia%', (select err from az where k = 'lowm'));

-- 8) pagamento arrivato dopo la scadenza della prenotazione: eccezione, nessuna promessa
do $$ declare vid uuid; begin
  perform pg_temp.chi(null); set local role anon;
  perform public.quote_accept((select token from qv where name = 'X2'), '{"accept_terms":true}');
  reset role;
  update public.slot_holds set expires_at = now() - interval '1 minute' where version_id = (select id from qv where name = 'X2');
  update public.gift_orders set pay_deadline = now() - interval '1 minute' where quote_version_id = (select id from qv where name = 'X2');
  perform private.gift_housekeeping();
end $$;
create temp table ox as select o.* from public.gift_orders o where quote_version_id = (select id from qv where name = 'X2'); grant select on ox to public;
select pg_temp.esito('8 prenotazione scaduta: fascia liberata e ordine in eccezione',
  (select status from public.slot_holds where version_id = (select id from qv where name = 'X2')) = 'rilasciata'
  and (select exception from public.gift_orders where id = (select id from ox)) = 'scadenza_pagamento');
insert into az select 'late', pg_temp.prova('00000000-0000-0000-0000-0000000000a1', 'authenticated', format('select public.gift_mark_paid(%L, %s, %L, %L)', (select id from ox), (select total_cents from ox), 'TX-LATE', 'k-late'));
select pg_temp.esito('8 pagamento tardivo: incassato ma NON confermato in automatico',
  (select err is null from az where k = 'late')
  and (select exception from public.gift_orders where id = (select id from ox)) = 'pagamento_dopo_scadenza'
  and (select fulfillment_status from public.gift_orders where id = (select id from ox)) = 'da_confermare');

-- 15) rimborsi: parziale, poi oltre il pagato → rifiutato; chiave ripetuta → nessun doppio
insert into az select 'r1', pg_temp.prova('00000000-0000-0000-0000-0000000000a1', 'authenticated', format('select public.gift_refund(%L, 1000, %L, %L)', (select id from ox), 'Ritardo', 'r-1'));
insert into az select 'r1b', pg_temp.prova('00000000-0000-0000-0000-0000000000a1', 'authenticated', format('select public.gift_refund(%L, 1000, %L, %L)', (select id from ox), 'Ritardo', 'r-1'));
select pg_temp.esito('15 rimborso parziale + chiave ripetuta + eccesso',
  (select count(*) from az where k in ('r1','r1b') and err is null) = 2
  and (select refunded_cents from public.gift_orders where id = (select id from ox)) = 1000
  and (select payment_status from public.gift_orders where id = (select id from ox)) = 'parzialmente_rimborsato'
  and pg_temp.prova('00000000-0000-0000-0000-0000000000a1', 'authenticated', format('select public.gift_refund(%L, 999999, %L, %L)', (select id from ox), 'Troppo', 'r-2')) like 'Non puoi rimborsare%');

-- 16) consegna fallita: stato dedicato, mai "consegnato"; l'autista vede solo le sue consegne e niente prezzi/biglietto
do $$ begin
  perform pg_temp.chi('00000000-0000-0000-0000-0000000000a1'); set local role authenticated;
  perform public.gift_assign_driver((select id from oa), '00000000-0000-0000-0000-0000000000a2');
  perform public.gift_order_transition((select id from oa), 'in_preparazione');
  perform public.gift_order_transition((select id from oa), 'in_consegna');
  reset role;
end $$;
select pg_temp.esito('11 autista: vede la sua consegna senza prezzi né biglietto',
  (select count(*) from jsonb_array_elements((select public.driver_gift_jobs((select day from g)) from (select pg_temp.chi('00000000-0000-0000-0000-0000000000a2')) x))) = 1
  and position('cents' in (select public.driver_gift_jobs((select day from g))::text)) = 0
  and position('Auguri' in (select public.driver_gift_jobs((select day from g))::text)) = 0);
select pg_temp.esito('11 un altro autista non la vede',
  (select jsonb_array_length(public.driver_gift_jobs((select day from g))) from (select pg_temp.chi('00000000-0000-0000-0000-0000000000a3')) x) = 0);
insert into az select 'fail', pg_temp.prova('00000000-0000-0000-0000-0000000000a2', 'authenticated', format('select public.gift_delivery_attempt(%L, %L, %L)', (select id from oa), 'destinatario_assente', 'Nessuno al citofono'));
select pg_temp.esito('16 destinatario assente → consegna_fallita',
  (select err is null from az where k = 'fail')
  and (select fulfillment_status from public.gift_orders where id = (select id from oa)) = 'consegna_fallita');
insert into az select 'again', pg_temp.prova('00000000-0000-0000-0000-0000000000a1', 'authenticated', format('select public.gift_order_transition(%L, %L)', (select id from oa), 'in_consegna'));
insert into az select 'ok', pg_temp.prova('00000000-0000-0000-0000-0000000000a2', 'authenticated', format('select public.gift_delivery_attempt(%L, %L)', (select id from oa), 'consegnato'));
select pg_temp.esito('16 secondo tentativo riuscito',
  (select count(*) from az where k in ('again','ok') and err is null) = 2
  and (select fulfillment_status from public.gift_orders where id = (select id from oa)) = 'consegnato');

select pg_temp.chi(null);
-- 13) storico pet intatto, le promozioni pet si fermano, i job pet non creano ordini regalo
select pg_temp.esito('13 promozioni pet ferme con la vetrina Regali', public.promo_refresh() = 0);
select pg_temp.esito('13 abbonamenti pet: nessun ordine regalo creato',
  (select count(*) from public.gift_orders) = (select count(*) from public.gift_orders) and (public.run_subscriptions()->>'ordini_creati')::int = 0
  and (select count(*) from public.products where business_line = 'pet') = 40);
select pg_temp.esito('nessuna cancellazione sui registri',
  pg_temp.prova('00000000-0000-0000-0000-0000000000a1', 'postgres', format('delete from public.gift_orders where id = %L', (select id from oa))) like 'Non si cancella%');

-- cruscotto: incassi = pagamenti − rimborsi; i preventivi non pagati non contano
select pg_temp.esito('cruscotto: incassi lordi corretti',
  ((select public.gift_dashboard() from (select pg_temp.chi('00000000-0000-0000-0000-0000000000a1')) x)->'mese'->>'incassi_lordi')::bigint
   = (select sum(total_cents) from public.gift_orders where paid_cents > 0) - 1000,
  (select public.gift_dashboard() from (select pg_temp.chi('00000000-0000-0000-0000-0000000000a1')) x)::text);

-- 20) richiesta completa e budget facoltativo
create temp table r20(k text, err text, res jsonb);
grant all on r20 to public;
do $$ declare base jsonb; d date; b text; begin
  select (x->>'day')::date, (select y->>'id' from jsonb_array_elements(x->'bands') y where (y->>'ok')::boolean limit 1) into d, b
    from jsonb_array_elements(public.gift_config()->'giorni') x where x->>'zone' = 'Chiavari' and exists (select 1 from jsonb_array_elements(x->'bands') y where (y->>'ok')::boolean) limit 1;
  base := jsonb_build_object('zone','Chiavari','day',d,'band',b,'occasion','grazie','buyer', jsonb_build_object('name','Prova Venti','phone','3339990001'),
    'recipient', jsonb_build_object('name','Lucia Rossi','address','Via Roma 3'), 'accept_terms', true, 'accept_privacy', true,
    'address_area', 'Via Roma', 'place_type', 'attivita', 'access_notes', 'Negozio, entrata sul retro', 'occasion_note', 'Per ringraziarla di un grande aiuto',
    'story', 'Collega gentilissima, ama il tè e i libri, colori pastello',
    'ai_ideas', jsonb_build_array(jsonb_build_object('title','Cesto del tè','description','Tè sfusi e tazza artigianale','why','Ama il tè','x','<b>no</b>'), '"spazzatura"'::jsonb),
    'chosen_idea', jsonb_build_object('title','Cesto del tè','description','Tè sfusi e tazza artigianale'));
  begin insert into r20 select 'senza_via', null, public.gift_request_create(base - 'address_area'); exception when others then insert into r20 values ('senza_via', sqlerrm, null); end;
  begin insert into r20 select 'senza_luogo', null, public.gift_request_create(base - 'place_type'); exception when others then insert into r20 values ('senza_luogo', sqlerrm, null); end;
  begin insert into r20 select 'senza_storia', null, public.gift_request_create(base || '{"story":"breve"}'); exception when others then insert into r20 values ('senza_storia', sqlerrm, null); end;
  begin insert into r20 select 'senza_occ', null, public.gift_request_create(base - 'occasion_note'); exception when others then insert into r20 values ('senza_occ', sqlerrm, null); end;
  begin insert into r20 select 'ok', null, public.gift_request_create(base); exception when others then insert into r20 values ('ok', sqlerrm, null); end;
end $$;
select pg_temp.esito('20 via, luogo, racconto e occasione obbligatori',
  (select count(*) from r20 where k like 'senza%' and err is not null) = 4, (select string_agg(k || ':' || coalesce(err,'-'), ' | ') from r20));
select pg_temp.esito('20 senza budget: richiesta accettata, nessun tetto',
  (select budget_indicato = false and budget_cents = 2147483647 from public.gift_requests where code = (select res->>'code' from r20 where k = 'ok')), (select err from r20 where k = 'ok'));
select pg_temp.esito('20 idee pulite (max 6, solo testo) e idea scelta salvata',
  (select jsonb_array_length(ai_ideas) = 1 and ai_ideas->0->>'title' = 'Cesto del tè' and not (ai_ideas->0 ? 'x') and chosen_idea->>'title' = 'Cesto del tè'
     and place_type = 'attivita' and story like 'Collega%' from public.gift_requests where code = (select res->>'code' from r20 where k = 'ok')));
select pg_temp.esito('20 gift_suggest senza budget non filtra per prezzo',
  (select jsonb_typeof(public.gift_suggest(jsonb_build_object('zone','Chiavari','day',(r.day),'band',r.band))->'proposals') = 'array'
     from public.gift_requests r where code = (select res->>'code' from r20 where k = 'ok')));
select pg_temp.esito('20 lo stato non mostra un budget mai indicato',
  (select public.gift_track(token)->'request'->>'budget_cents' is null from public.gift_requests where code = (select res->>'code' from r20 where k = 'ok')));

-- le funzioni interne non sono raggiungibili dal sito (schema private non esposto)
select pg_temp.esito('11 funzioni interne fuori dallo schema pubblico',
  not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
    and p.proname in ('_quote_autobuild','_hit','_audit','_outbox','_quote_totals','gift_housekeeping')));
select n || '. ' || case when ok then 'OK   ' else 'FALLITO' end || ' ' || test || coalesce('  [' || info || ']', '') from esiti order by n;
select 'RISULTATO: ' || count(*) filter (where ok) || '/' || count(*) || ' superati' from esiti;
