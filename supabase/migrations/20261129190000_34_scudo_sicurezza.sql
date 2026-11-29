-- SunMex — scudo di sicurezza (29/11/2026).
-- 1) Le funzioni dei progetti precedenti (negozio, regali, felpe, studio vocale) restano nel database
--    con tabelle e trigger, ma non si possono più chiamare dal browser: il sito SunMex non le usa.
-- 2) Le funzioni di servizio mi_srv_* e la pulizia mi_purge() le chiama solo il server.
-- 3) Percorso di ricerca fisso sulle funzioni che non l'avevano.
do $$
declare r record; pol text;
begin
  select coalesce(string_agg(coalesce(qual, '') || ' ' || coalesce(with_check, ''), ' '), '') into pol from pg_policies;
  for r in
    select p.oid::regprocedure as f, p.proname
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype
       and (
         (p.proname not like 'mi\_%' and p.proname not in ('is_manager', 'my_role', 'myvikon_stats') and pol !~ ('\m' || p.proname || '\('))
         or p.proname like 'mi\_srv\_%' or p.proname = 'mi_purge')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.f);
    execute format('grant execute on function %s to service_role', r.f);
  end loop;

  for r in
    select p.oid::regprocedure as f from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
       and (p.proconfig is null or not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'))
  loop
    execute format('alter function %s set search_path = public, pg_temp', r.f);
  end loop;
end $$;
