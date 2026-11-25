-- Test della linea Felpe (database di prova locale, mai in produzione).
-- Uso: supabase/tests/replay.sh && psql -h /tmp -p 5433 -U postgres -d micio -f supabase/tests/felpe_test.sql
\set QUIET on
\pset format unaligned
\pset tuples_only on
create temp table esiti(n serial, test text, ok boolean, info text);
create temp table r(k text, err text, res jsonb);
grant all on esiti, r to public; grant all on sequence esiti_n_seq to public;
create function pg_temp.esito(p_test text, p_ok boolean, p_info text default null) returns void language sql as $$ insert into esiti(test, ok, info) values (p_test, coalesce(p_ok, false), p_info) $$;
create function pg_temp.come(p_claims jsonb) returns void language sql as $$ select set_config('request.jwt.claims', coalesce(p_claims::text, ''), false) $$;
-- esegue p_sql come ruolo dato e salva risultato o errore sotto la chiave k
create function pg_temp.fai(p_k text, p_role text, p_claims jsonb, p_sql text) returns void language plpgsql as $$
declare v jsonb; e text;
begin
  perform pg_temp.come(p_claims);
  execute format('set local role %I', p_role);
  begin execute p_sql into v; exception when others then e := sqlerrm; end;
  reset role;
  insert into r values (p_k, e, v);
end $$;

insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000f1', 'tecnico@prova'), ('00000000-0000-0000-0000-0000000000f2', 'autista@prova');
insert into public.profiles(id, username, role, name) values ('00000000-0000-0000-0000-0000000000f1', 'tecf', 'tecnico', 'Tecnico'), ('00000000-0000-0000-0000-0000000000f2', 'autf', 'autista', 'Autista');
insert into public.apparel_models(id, name, printful_product_id, price_cents, cost_cents, sizes, colors, active) values
  ('30000000-0000-0000-0000-000000000001', 'Felpa con cappuccio PROVA', 146, 4490, 2800, array['S','M','L','XL'],
   '[{"name":"Nero","hex":"#111111","variants":{"S":5530,"M":5531,"L":5532}},{"name":"Bianco","hex":"#ffffff","variants":{"M":5541}},{"name":"Senza varianti","hex":"#999999","variants":{}}]', true),
  ('30000000-0000-0000-0000-000000000002', 'Modello spento', 146, 3000, 0, array['M'], '[{"name":"Nero","hex":"#111","variants":{"M":1}}]', false);
insert into public.designs(id, title, image_path, extra_cents) values ('40000000-0000-0000-0000-000000000001', 'Gatto PROVA', 'grafiche/gatto.png', 300),
  ('40000000-0000-0000-0000-000000000002', 'Grafica spenta', 'grafiche/x.png', 0);
update public.designs set active = false where id = '40000000-0000-0000-0000-000000000002';
insert into storage.objects(bucket_id, name) values ('felpe-clienti', 'up/AbCdEf123456.png');

-- catalogo pubblico: solo modelli attivi, colori con varianti, niente costi
select pg_temp.fai('cat', 'anon', null, 'select public.felpe_catalog()');
select pg_temp.esito('1 catalogo pubblico senza costi né modelli spenti',
  (select jsonb_array_length(res->'models') = 1 and jsonb_array_length(res->'models'->0->'colors') = 2 and not (res->'models'->0 ? 'cost_cents')
     and jsonb_array_length(res->'designs') = 1 and res->'models'->0->'colors'->0->'sizes' = '["S","M","L"]' from r where k = 'cat'), (select err from r where k = 'cat'));

-- anteprima: prezzi decisi dal server (il prezzo inviato dal browser è ignorato)
select pg_temp.fai('q', 'anon', null, $$select public.felpe_quote('[{"model_id":"30000000-0000-0000-0000-000000000001","design_id":"40000000-0000-0000-0000-000000000001","color":"Nero","size":"M","qty":2,"unit_cents":1},
  {"model_id":"30000000-0000-0000-0000-000000000001","color":"Bianco","size":"M","qty":1}]')$$);
select pg_temp.esito('2 totale dal server: (4490+300)×2 + (4490+500) + spedizione 690, IVA 22% scorporata',
  (select (res->>'subtotal_cents')::int = 14570 and (res->>'shipping_cents')::int = 690 and (res->>'total_cents')::int = 15260
     and (res->>'vat_cents')::int = 15260 - public._cents_net(15260, 22) from r where k = 'q'), (select coalesce(err, res::text) from r where k = 'q'));
select pg_temp.fai('q_taglia', 'anon', null, $$select public.felpe_quote('[{"model_id":"30000000-0000-0000-0000-000000000001","design_id":"40000000-0000-0000-0000-000000000001","color":"Bianco","size":"S","qty":1}]')$$);
select pg_temp.fai('q_spento', 'anon', null, $$select public.felpe_quote('[{"model_id":"30000000-0000-0000-0000-000000000002","design_id":"40000000-0000-0000-0000-000000000001","color":"Nero","size":"M","qty":1}]')$$);
select pg_temp.fai('q_grafica', 'anon', null, $$select public.felpe_quote('[{"model_id":"30000000-0000-0000-0000-000000000001","design_id":"40000000-0000-0000-0000-000000000002","color":"Nero","size":"M","qty":1}]')$$);
select pg_temp.fai('q_troppe', 'anon', null, $$select public.felpe_quote('[{"model_id":"30000000-0000-0000-0000-000000000001","design_id":"40000000-0000-0000-0000-000000000001","color":"Nero","size":"M","qty":10},{"model_id":"30000000-0000-0000-0000-000000000001","design_id":"40000000-0000-0000-0000-000000000001","color":"Nero","size":"L","qty":1}]')$$);
select pg_temp.esito('3 taglia senza variante, modello spento, grafica spenta, troppi pezzi → errori chiari',
  (select count(*) = 4 from r where k in ('q_taglia','q_spento','q_grafica','q_troppe') and err is not null), (select string_agg(k || ':' || coalesce(err, '-'), ' | ') from r where k like 'q\_%'));

-- ordine
create temp table base as select jsonb_build_object('name','Mario Prova','email','mario@example.com','phone','333 1112233','address1','Via Roma 1','city','Chiavari','zip','16043','province','ge',
  'accept_terms', true, 'accept_privacy', true,
  'items', '[{"model_id":"30000000-0000-0000-0000-000000000001","design_id":"40000000-0000-0000-0000-000000000001","color":"Nero","size":"M","qty":1}]'::jsonb) p;
grant select on base to public;
select pg_temp.fai('o_cap', 'anon', null, format('select public.felpe_order_create(%L)', (select p || '{"zip":"160"}' from base)));
select pg_temp.fai('o_mail', 'anon', null, format('select public.felpe_order_create(%L)', (select p - 'email' from base)));
select pg_temp.fai('o_consensi', 'anon', null, format('select public.felpe_order_create(%L)', (select p - 'accept_privacy' from base)));
select pg_temp.esito('4 CAP, email e consensi obbligatori', (select count(*) = 3 from r where k in ('o_cap','o_mail','o_consensi') and err is not null),
  (select string_agg(k || ':' || coalesce(err, '-'), ' | ') from r where k like 'o\_%'));
select pg_temp.fai('o1', 'anon', null, format('select public.felpe_order_create(%L)', (select p from base)));
select pg_temp.esito('5 ordine con grafica creato: provincia in maiuscolo, stato ricevuto, in attesa di pagamento',
  (select status = 'ricevuto' and payment_status = 'in_attesa' and province = 'GE' and total_cents = 4790 + 690 and items->0->>'variant_id' = '5531'
     from public.apparel_orders where code = (select res->>'code' from r where k = 'o1')), (select err from r where k = 'o1'));

-- foto del cliente
create temp table bfoto as select p || jsonb_build_object('items', '[{"model_id":"30000000-0000-0000-0000-000000000001","upload_path":"up/AbCdEf123456.png","color":"Nero","size":"L","qty":1}]'::jsonb, 'email', 'foto@example.com', 'phone', '3334445566') p from base;
grant select on bfoto to public;
select pg_temp.fai('f_diritti', 'anon', null, format('select public.felpe_order_create(%L)', (select p from bfoto)));
select pg_temp.fai('f_inesistente', 'anon', null, format('select public.felpe_order_create(%L)', (select jsonb_set(p, '{items,0,upload_path}', '"up/NonEsiste1234.png"') || '{"declare_rights":true}' from bfoto)));
select pg_temp.fai('f_percorso', 'anon', null, format('select public.felpe_order_create(%L)', (select jsonb_set(p, '{items,0,upload_path}', '"../segreti.png"') || '{"declare_rights":true}' from bfoto)));
select pg_temp.esito('6 foto: dichiarazione dei diritti obbligatoria, file deve esistere, percorso controllato',
  (select count(*) = 3 from r where k in ('f_diritti','f_inesistente','f_percorso') and err is not null), (select string_agg(k || ':' || coalesce(err, '-'), ' | ') from r where k like 'f\_%'));
select pg_temp.fai('f1', 'anon', null, format('select public.felpe_order_create(%L)', (select p || '{"declare_rights":true}' from bfoto)));
select pg_temp.esito('7 ordine con foto: da approvare, prezzo con personalizzazione',
  (select status = 'da_approvare' and total_cents = 4490 + 500 + 690 and rights_declared_at is not null from public.apparel_orders where code = (select res->>'code' from r where k = 'f1')), (select err from r where k = 'f1'));

-- permessi
select pg_temp.fai('p_anon', 'anon', null, 'select count(*)::text::jsonb from public.apparel_orders');
select pg_temp.fai('p_aut', 'authenticated', '{"sub":"00000000-0000-0000-0000-0000000000f2","role":"authenticated","aal":"aal1"}', format('select to_jsonb(public.felpe_mark_paid(%L, %L))', (select id from public.apparel_orders where code = (select res->>'code' from r where k = 'o1')), 'X'));
select pg_temp.fai('p_payload', 'authenticated', '{"sub":"00000000-0000-0000-0000-0000000000f1","role":"authenticated","aal":"aal1"}', format('select public.felpe_printful_payload(%L)', (select id from public.apparel_orders where code = (select res->>'code' from r where k = 'o1'))));
select pg_temp.esito('8 il pubblico non vede gli ordini, l''autista non segna pagato, i dati per Printful solo al server',
  (select (res::text = '0' or err is not null) from r where k = 'p_anon') and (select err is not null from r where k = 'p_aut') and (select err is not null from r where k = 'p_payload'),
  (select string_agg(k || ':' || coalesce(err, res::text), ' | ') from r where k like 'p\_%'));

-- flusso staff
create temp table tec as select '{"sub":"00000000-0000-0000-0000-0000000000f1","role":"authenticated","aal":"aal1"}'::jsonb c;
grant select on tec to public;
create temp table ids as select (select id from public.apparel_orders where code = (select res->>'code' from r where k = 'o1')) o1, (select id from public.apparel_orders where code = (select res->>'code' from r where k = 'f1')) f1;
grant select on ids to public;
select pg_temp.fai('s_link', 'authenticated', (select c from tec), format('select to_jsonb(public.felpe_set_paylink(%L, %L))', (select o1 from ids), 'https://pay.example.com/abc'));
select pg_temp.fai('s_paga', 'authenticated', (select c from tec), format('select public.felpe_mark_paid(%L, %L)', (select o1 from ids), 'TX-1'));
select pg_temp.fai('s_paga2', 'authenticated', (select c from tec), format('select public.felpe_mark_paid(%L, %L)', (select o1 from ids), 'TX-1'));
select pg_temp.esito('9 link, pagato → pronto per la stampa; seconda registrazione ignorata',
  (select status = 'pronto_stampa' and payment_status = 'pagato' from public.apparel_orders where id = (select o1 from ids)) and (select res->>'gia_registrato' = 'true' from r where k = 's_paga2'),
  (select string_agg(k || ':' || coalesce(err, res::text, '-'), ' | ') from r where k like 's\_%'));
select pg_temp.fai('s_rifiuta_nomotivo', 'authenticated', (select c from tec), format('select public.felpe_review_upload(%L, false, null)', (select id from public.apparel_order_items where order_id = (select f1 from ids))));
select pg_temp.fai('s_approva', 'authenticated', (select c from tec), format('select public.felpe_review_upload(%L, true)', (select id from public.apparel_order_items where order_id = (select f1 from ids))));
select pg_temp.esito('10 foto: rifiuto solo con motivo; approvata → torna «ricevuto» finché non paga',
  (select err is not null from r where k = 's_rifiuta_nomotivo') and (select status = 'ricevuto' from public.apparel_orders where id = (select f1 from ids)),
  (select string_agg(k || ':' || coalesce(err, res::text, '-'), ' | ') from r where k like 's\_%'));

-- registro bloccato
do $$ begin update public.apparel_orders set total_cents = 1 where id = (select o1 from ids); insert into esiti(test, ok) values ('11 importi bloccati', false);
exception when others then insert into esiti(test, ok) values ('11 importi bloccati', true); end $$;
do $$ begin delete from public.apparel_orders where id = (select o1 from ids); insert into esiti(test, ok) values ('12 ordini non cancellabili', false);
exception when others then insert into esiti(test, ok) values ('12 ordini non cancellabili', true); end $$;
select pg_temp.fai('s_annulla', 'authenticated', (select c from tec), format('select to_jsonb(public.felpe_cancel(%L, null))', (select f1 from ids)));
select pg_temp.esito('13 annullo solo con motivazione', (select err is not null from r where k = 's_annulla'));

-- Printful (ruolo del server)
select pg_temp.fai('pf_payload', 'service_role', '{"role":"service_role"}', format('select public.felpe_printful_payload(%L)', (select o1 from ids)));
select pg_temp.fai('pf_set', 'service_role', '{"role":"service_role"}', format('select public.felpe_printful_set(%L, %L)', (select o1 from ids),
  '{"status":"spedito","printful_order_id":987,"carrier":"GLS","tracking_url":"https://track.example.com/1","tracking_number":"1","event":"package_shipped"}'));
select pg_temp.esito('14 dati per Printful e aggiornamento spedizione con messaggio di tracciamento in bozza',
  (select res->'order'->'recipient'->>'state_code' = 'GE' and res->'items'->0->>'variant_id' = '5531' and res->'items'->0->>'design_path' = 'grafiche/gatto.png' from r where k = 'pf_payload')
   and (select status = 'spedito' and printful_order_id = 987 and shipped_at is not null from public.apparel_orders where id = (select o1 from ids))
   and exists (select 1 from public.notification_outbox where dedupe_key = 'felpe-spedito-' || (select o1 from ids)),
  (select string_agg(k || ':' || coalesce(err, '-'), ' | ') from r where k like 'pf\_%'));
select pg_temp.fai('track', 'anon', null, format('select public.felpe_track(%L)', (select token from public.apparel_orders where id = (select o1 from ids))));
select pg_temp.esito('15 pagina di stato pubblica con tracciamento, senza indirizzo completo né email',
  (select res->>'tracking_url' = 'https://track.example.com/1' and not (res::text like '%Via Roma%') and not (res::text like '%mario@%') from r where k = 'track'), (select err from r where k = 'track'));

select n || '. ' || case when ok then 'OK   ' else 'FALLITO' end || ' ' || test || coalesce('  [' || info || ']', '') from esiti order by n;
select 'RISULTATO: ' || count(*) filter (where ok) || '/' || count(*) || ' superati' from esiti;
