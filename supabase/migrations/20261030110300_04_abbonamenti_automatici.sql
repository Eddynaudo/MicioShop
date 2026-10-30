-- MicioShop · 04 · Ogni mattina (04:30 UTC, cioè 5:30 o 6:30 in Italia) gli abbonamenti in scadenza diventano ordini
create extension if not exists pg_cron;
select cron.schedule('abbonamenti-ordini-del-giorno', '30 4 * * *', $$select public.run_subscriptions()$$);
