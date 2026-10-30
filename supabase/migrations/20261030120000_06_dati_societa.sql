-- MicioShop · 06 · Dati della società che gestisce il negozio (titolare del trattamento)
update public.settings set data = data || jsonb_build_object(
  'ragioneSociale', 'Myvikon S.r.l.',
  'partitaIva', '02530810999',
  'sede', 'Via XX Settembre 3/5, 16121 Genova (GE)',
  'emailPrivacy', 'infomyvikon@gmail.com',
  'email', 'infomyvikon@gmail.com'
) where id = 1;
