-- MicioShop · 13 · Il negozio torna intestato alla società Myvikon S.r.l. (titolare e venditore)
update public.settings set data = data || jsonb_build_object(
  'ragioneSociale', 'Myvikon S.r.l.',
  'partitaIva', '02530810999',
  'sede', 'Via XX Settembre 3/5, 16121 Genova (GE)',
  'emailPrivacy', 'infomyvikon@gmail.com',
  'email', 'infomyvikon@gmail.com'
) where id = 1;
