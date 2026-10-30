-- MicioShop · 10 · Sede del titolare
update public.settings set data = data || jsonb_build_object('sede', 'Via XX Settembre 3/5, 16121 Genova (GE)') where id = 1;
