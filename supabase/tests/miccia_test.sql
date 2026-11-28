-- Prove di Miccia (database di prova, dopo replay.sh + demo_seed.sql). Tutto dentro una transazione annullata alla fine.
\set ON_ERROR_STOP 1
begin;
insert into auth.users(id, email, email_confirmed_at, raw_user_meta_data, created_at) values
 ('00000000-0000-0000-0000-0000000000b1', 'anna@prova.it', now(), '{"name":"Anna Verdi","privacy":true}', now()),
 ('00000000-0000-0000-0000-0000000000b2', 'luca@prova.it', now(), '{"name":"Luca Neri"}', now()),
 ('00000000-0000-0000-0000-0000000000b3', 'spia@prova.it', now(), '{"name":"Spia"}', now());
create function pg_temp.come(p text) returns void language sql as $$ select set_config('request.jwt.claims', case when p = '' then '' else json_build_object('sub', p, 'role', 'authenticated')::text end, true) $$;
create function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FALLITO: %', t; end if; raise notice 'OK   %', t; end $$;
create function pg_temp.errore(q text, t text) returns void language plpgsql as $$ begin begin execute q; exception when others then raise notice 'OK   % (%)', t, sqlerrm; return; end; raise exception 'FALLITO (doveva dare errore): %', t; end $$;
do $$
#variable_conflict use_variable
declare A uuid := '00000000-0000-0000-0000-0000000000b1'; L uuid := '00000000-0000-0000-0000-0000000000b2'; X uuid := '00000000-0000-0000-0000-0000000000b3'; T uuid := '00000000-0000-0000-0000-0000000000a1';
  j jsonb; m1 uuid; m2 uuid; m3 uuid;
begin
  perform pg_temp.come('');
  perform pg_temp.errore('select public.mi_me()', 'senza accesso niente profilo');
  perform pg_temp.errore('select public.mi_directory()', 'senza accesso niente elenco');
  perform pg_temp.come(T::text); perform public.mi_me();   -- il Tecnico entra una volta: nasce l'Assistenza
  perform pg_temp.come(A::text); j := public.mi_me();
  perform pg_temp.ok(j->>'name' = 'Anna Verdi' and (j->>'is_admin')::boolean is false and j->>'help_id' = T::text, 'iscrizione: nome dal modulo, non admin, Assistenza presente');
  perform pg_temp.ok((select privacy_at is not null from mi_users where id = A), 'consenso privacy registrato');
  perform pg_temp.come(L::text); perform public.mi_me(); perform pg_temp.come(X::text); perform public.mi_me();
  perform pg_temp.come(A::text); j := public.mi_directory('');
  perform pg_temp.ok(jsonb_array_length(j) = 3 and j->0->>'name' = 'Assistenza' and j::text not like '%@%', 'elenco: Assistenza in cima, nessuna email');
  perform pg_temp.ok(jsonb_array_length(public.mi_directory('luc')) = 1, 'ricerca per nome');
  perform pg_temp.errore(format('select public.mi_send(%L, ''text'', '''')', L), 'messaggio vuoto rifiutato');
  perform pg_temp.errore(format('select public.mi_send(%L, ''text'', ''ciao'')', A), 'non ci si scrive da soli');
  perform pg_temp.errore(format('select public.mi_send(%L, ''photo'', null, ''m/%s/x.jpg'')', L, L), 'allegato fuori dalla propria cartella rifiutato');
  perform pg_temp.errore(format('select public.mi_send(%L, ''photo'', null, ''m/%s/x.jpg'')', L, A), 'allegato non caricato rifiutato');
  m1 := public.mi_send(L, 'text', 'Il codice è 4471');
  insert into storage.objects(bucket_id, name) values ('miccia', 'm/' || A || '/foto.jpg');
  m2 := public.mi_send(L, 'photo', null, 'm/' || A || '/foto.jpg', '{"size":1234,"name":"segreto.jpg"}');
  j := public.mi_thread(L);
  perform pg_temp.ok(jsonb_array_length(j->'messages') = 2 and j::text not like '%4471%' and j::text not like '%foto.jpg%' and j::text not like '%segreto%', 'mittente: vede solo gli involucri, mai il contenuto');
  perform pg_temp.errore(format('select public.mi_open(%L)', m1), 'il mittente non può aprire il proprio messaggio');
  perform pg_temp.come(X::text);
  perform pg_temp.errore(format('select public.mi_open(%L)', m1), 'un estraneo non può aprire');
  perform pg_temp.ok(jsonb_array_length(public.mi_thread(L)->'messages') = 0 and jsonb_array_length(public.mi_chats_list()->'chats') = 0, 'un estraneo non vede la conversazione');
  perform pg_temp.ok(not exists (select 1 from storage.objects o where o.bucket_id = 'miccia' and exists (select 1 from mi_messages m where m.media_path = o.name and m.recipient = X and m.opened_at is not null and m.expires_at > now())), 'un estraneo non scarica l''allegato');
  perform pg_temp.come(L::text); j := public.mi_chats_list();
  perform pg_temp.ok((j->'chats'->0->>'unread')::int = 2 and j->'chats'->0->>'name' = 'Anna Verdi', 'destinatario: 2 da aprire');
  perform pg_temp.ok(public.mi_thread(A)::text not like '%4471%', 'destinatario: prima di aprire non riceve il contenuto');
  j := public.mi_open(m1);
  perform pg_temp.ok(j->>'body' = 'Il codice è 4471' and (j->>'expires_at')::timestamptz - (j->>'opened_at')::timestamptz = interval '60 seconds', 'apertura: contenuto consegnato, 60 secondi di vita');
  perform pg_temp.ok((public.mi_open(m1)->>'expires_at') = (j->>'expires_at'), 'riaprire non allunga il tempo');
  update mi_messages set expires_at = now() - interval '1 second' where id = m1;
  perform pg_temp.errore(format('select public.mi_open(%L)', m1), 'dopo un minuto: esploso');
  perform public.mi_chats_list();
  perform pg_temp.ok(not exists (select 1 from mi_messages where id = m1), 'esploso = cancellato per sempre dal database');
  j := public.mi_open(m2);
  perform pg_temp.ok(j->>'path' like 'm/%/foto.jpg' and j->'meta'->>'name' = 'segreto.jpg', 'foto: percorso consegnato solo all''apertura');
  perform public.mi_burn(m2);
  perform pg_temp.ok(not exists (select 1 from mi_messages where id = m2) and exists (select 1 from mi_trash where path like '%foto.jpg'), 'esplosione anticipata: riga cancellata, file in coda di eliminazione');
  perform pg_temp.come(A::text); m3 := public.mi_send(L, 'text', 'da ritirare');
  perform pg_temp.come(L::text); perform public.mi_burn(m3);
  perform pg_temp.ok(exists (select 1 from mi_messages where id = m3), 'il destinatario non può distruggere un messaggio non aperto');
  perform pg_temp.come(A::text); perform public.mi_burn(m3);
  perform pg_temp.ok(not exists (select 1 from mi_messages where id = m3), 'il mittente ritira un messaggio non ancora aperto');
  m3 := public.mi_send(L, 'text', 'vecchio'); update mi_messages set created_at = now() - interval '8 days' where id = m3; perform public.mi_purge();
  perform pg_temp.ok(not exists (select 1 from mi_messages where id = m3), 'mai aperto dopo 7 giorni: cancellato');
  perform pg_temp.ok((select n from mi_signals where user_id = L) > 0, 'segnale in tempo reale aggiornato');
  -- area Tecnico
  perform pg_temp.errore('select public.mi_admin_users()', 'un iscritto non entra nell''area Tecnico');
  perform pg_temp.errore(format('select public.mi_admin_save(%L, ''{"blocked":true}'')', L), 'un iscritto non blocca nessuno');
  perform pg_temp.errore(format('select public.mi_can_delete(%L)', L), 'un iscritto non elimina gli altri');
  perform pg_temp.ok(public.mi_can_delete(A), 'un iscritto può eliminare il proprio account');
  perform pg_temp.errore('select public.mi_srv_trash()', 'la coda dei file è solo del server');
  perform pg_temp.come(T::text); j := public.mi_me();
  perform pg_temp.ok(j->>'name' = 'Assistenza' and (j->>'is_admin')::boolean and (j->>'is_help')::boolean, 'il Tecnico è l''Assistenza');
  j := public.mi_admin_users();
  perform pg_temp.ok(jsonb_array_length(j->'users') = 4 and (j->'stats'->>'iscritti')::int = 4 and j::text like '%anna@prova.it%', 'Tecnico: elenco iscritti con email e numeri');
  perform pg_temp.ok(j::text not like '%4471%' and j::text not like '%vecchio%', 'Tecnico: non legge i messaggi degli altri');
  perform pg_temp.errore(format('select public.mi_open(%L)', m1), 'Tecnico: non apre i messaggi degli altri');
  perform public.mi_admin_save(X, '{"name":"Spia Rinominata","blocked":true}');
  perform pg_temp.errore(format('select public.mi_admin_save(%L, ''{"blocked":true}'')', T), 'lo staff non si blocca');
  perform pg_temp.errore(format('select public.mi_can_delete(%L)', T), 'lo staff non si elimina');
  perform pg_temp.ok(public.mi_can_delete(X), 'il Tecnico può eliminare un iscritto');
  perform pg_temp.come(X::text);
  perform pg_temp.ok((public.mi_me()->>'blocked')::boolean, 'bloccato: lo vede');
  perform pg_temp.errore(format('select public.mi_send(%L, ''text'', ''ciao'')', A), 'bloccato: non scrive');
  perform pg_temp.come(A::text);
  perform pg_temp.ok(jsonb_array_length(public.mi_directory('spia')) = 0, 'bloccato: sparisce dall''elenco');
  perform pg_temp.errore(format('select public.mi_send(%L, ''text'', ''ciao'')', X), 'non si scrive a un bloccato');
  m1 := public.mi_send(T, 'text', 'Aiuto, non riesco a cambiare nome');
  perform pg_temp.come(T::text);
  perform pg_temp.ok(public.mi_open(m1)->>'body' like 'Aiuto%', 'Help: l''iscritto scrive all''Assistenza e il Tecnico apre');
  delete from auth.users where id = A;
  perform pg_temp.ok(not exists (select 1 from mi_users where id = A) and not exists (select 1 from mi_messages where sender = A or recipient = A) and not exists (select 1 from mi_chats c where c.a = A or c.b = A), 'account eliminato: spariscono profilo, conversazioni e messaggi');
  perform pg_temp.come(''); set local role anon;
  perform pg_temp.ok((select count(*) from mi_users) = 0 and (select count(*) from mi_messages) = 0, 'il pubblico non legge le tabelle');
  reset role;
end $$;
rollback;
