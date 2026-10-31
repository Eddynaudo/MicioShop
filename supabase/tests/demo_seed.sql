-- SOLO AMBIENTE DI PROVA LOCALE: dati dimostrativi inventati (partner e offerte "DEMO").
-- Non va mai applicato al progetto Supabase vero.
do $$ begin create role authenticator login noinherit; exception when duplicate_object then null; end $$;
grant anon, authenticated to authenticator;
update public.settings set data = data || '{"demo": true}' where id = 1;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1', 'pietro88@micioshop.app'), ('00000000-0000-0000-0000-0000000000a2', 'autista@micioshop.app') on conflict do nothing;
insert into public.profiles(id, username, role, name) values ('00000000-0000-0000-0000-0000000000a1', 'Pietro88', 'tecnico', 'Eddy (Tecnico)'),
  ('00000000-0000-0000-0000-0000000000a2', 'autista', 'autista', 'Autista') on conflict do nothing;
insert into public.partners(id, name, kind, agreement_status, open_days, lead_time_hours, phone, address, categories, verified_at) values
  ('10000000-0000-0000-0000-000000000001', 'Fioraio DEMO', 'fiorista', 'attivo', '{1,2,3,4,5,6}', 24, '0185 000000', 'Via Demo 1, Chiavari', '{fiori}', now()),
  ('10000000-0000-0000-0000-000000000002', 'Pasticceria DEMO', 'pasticceria', 'attivo', '{1,2,3,4,5,6}', 24, '0185 000001', 'Via Demo 2, Lavagna', '{dolci}', now()),
  ('10000000-0000-0000-0000-000000000003', 'Bottega artigiana DEMO', 'artigiano', 'in_trattativa', '{2,3,4,5,6}', 72, null, 'Via Demo 3, Chiavari', '{artigianato}', null) on conflict do nothing;
insert into public.offers(partner_id, title, summary, description, contents, category, styles, colors, occasions, contains, allergens_note, price_cents, cost_cents, vat_rate, includes_wrap, availability, last_verified_at, valid_until, published, sort) values
  ('10000000-0000-0000-0000-000000000001', 'Mazzo di stagione DEMO', 'Fiori freschi del giorno, legati a mano', 'Composizione di fiori di stagione scelti il giorno della consegna.', '{fiori di stagione,carta kraft,nastro}', 'fiori', '{naturale,romantico}', '{rosa,bianco}', '{}', '{}', null, 3900, 2000, 10, true, 'confermata', now(), current_date + 30, true, 1),
  ('10000000-0000-0000-0000-000000000001', 'Pianta da interno DEMO', 'Una pianta verde facile da curare', 'Pianta in vaso con coprivaso in ceramica.', '{pianta in vaso,coprivaso}', 'fiori', '{naturale,minimal}', '{verde}', '{nuova_casa,grazie,solo_pensiero}', '{}', null, 4900, 2600, 10, false, 'confermata', now(), current_date + 30, true, 2),
  ('10000000-0000-0000-0000-000000000002', 'Scatola di biscotti DEMO', 'Biscotti artigianali in latta', 'Biscotti al burro in latta regalo.', '{biscotti 300 g,latta}', 'dolci', '{classico}', '{}', '{}', '{alimenti,glutine,lattosio}', 'Farina di frumento, burro, zucchero, uova. Può contenere frutta a guscio.', 2800, 1300, 10, true, 'confermata', now(), current_date + 30, true, 3),
  ('10000000-0000-0000-0000-000000000003', 'Candela artigianale DEMO', 'Cera di soia, colata a mano', null, '{candela 200 g}', 'casa', '{minimal,elegante}', '{neutri}', '{}', '{profumazioni}', null, 3200, 1500, 22, false, 'su_richiesta', null, null, true, 4);
insert into public.offer_options(offer_id, kind, name, description, price_cents, cost_cents, vat_rate) values
  (null, 'confezione', 'Scatola regalo con nastro', 'Scatola rigida color avorio', 400, 150, 22),
  (null, 'confezione', 'Carta e nastro di raso', null, 250, 80, 22);
