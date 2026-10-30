-- MicioShop · 03 · Impostazioni, zone di consegna, catalogo iniziale, archivio foto
-- Prezzi IVA inclusa (22%). I prodotti sono segnaposto "Selezione …": vanno sostituiti con i listini del grossista.

insert into public.settings(id, data) values (1, jsonb_build_object(
  'negozio', 'MicioShop',
  'slogan', 'La pappa del tuo micio, portata fino in casa.',
  'telefono', '',
  'whatsapp', '',
  'email', 'info@micioshop.com',
  'ragioneSociale', '',
  'partitaIva', '',
  'ivaPercent', 22,
  'ordineMinimo', 15,
  'sogliaConsegnaGratis', 39,
  'costoConsegna', 3.90,
  'scontoAbbonamento', 5,
  'oraLimite', 12,
  'anticipoAbbonamenti', 2,
  'fasciaOraria', '9:00 – 13:00',
  'chiusure', '["2026-12-08","2026-12-25","2027-01-01","2027-01-06","2027-04-25","2027-05-01","2027-06-02","2027-08-15"]'::jsonb,
  'zone', '[
    {"comune":"Recco","cap":["16036"],"giorni":[1]},
    {"comune":"Santa Margherita Ligure","cap":["16038"],"giorni":[1]},
    {"comune":"Rapallo","cap":["16035"],"giorni":[2,5]},
    {"comune":"Chiavari","cap":["16043"],"giorni":[3,5]},
    {"comune":"Lavagna","cap":["16033"],"giorni":[4]},
    {"comune":"Sestri Levante","cap":["16039"],"giorni":[4]}
  ]'::jsonb
)) on conflict (id) do nothing;

insert into public.products(id, species, category, brand, name, description, size, price, tags, stock, min_stock, subscribable, featured, sort) values
-- ===== GATTO · UMIDO =====
('g-umido-01','gatto','umido','Selezione Classica','Bocconcini in salsa · pollo e tacchino','Bocconcini teneri in salsa, alimento completo per gatti adulti.','12 × 85 g',9.90,'{adulto}',30,6,true,true,10),
('g-umido-02','gatto','umido','Selezione Classica','Patè · salmone','Patè morbido e omogeneo, piace anche ai gatti più difficili.','12 × 85 g',10.90,'{adulto}',30,6,true,false,11),
('g-umido-03','gatto','umido','Selezione Natura','Filetti in gelatina · tonno','Filetti di tonno in gelatina, una sola proteina.','6 × 70 g',8.50,'{adulto,monoproteico}',24,6,true,false,12),
('g-umido-04','gatto','umido','Selezione Classica','Umido kitten · pollo','Per gattini fino a 12 mesi e gatte in allattamento.','12 × 85 g',11.50,'{kitten}',20,5,true,false,13),
('g-umido-05','gatto','umido','Selezione Classica','Umido sterilizzato · manzo','Meno grassi, per gatti sterilizzati e poco attivi.','12 × 85 g',10.50,'{sterilizzato}',30,6,true,true,14),
('g-umido-06','gatto','umido','Selezione Classica','Umido senior 11+ · pollo','Per gatti dagli 11 anni in su.','12 × 85 g',11.50,'{senior}',18,5,true,false,15),
('g-umido-07','gatto','umido','Selezione Natura','Patè grain free · anatra','Senza cereali, una sola proteina animale.','6 × 100 g',9.90,'{adulto,"grain free",monoproteico}',18,5,true,false,16),
('g-umido-08','gatto','umido','Selezione Classica','Mousse multipack · coniglio e pollo','Scorta da 24 vaschette: la scelta più conveniente.','24 × 85 g',19.90,'{adulto}',16,4,true,true,17),
-- ===== GATTO · SECCO =====
('g-secco-01','gatto','secco','Selezione Classica','Crocchette adulto · pollo','Crocchette complete per gatti adulti.','1,5 kg',14.90,'{adulto}',20,5,true,false,20),
('g-secco-02','gatto','secco','Selezione Classica','Crocchette adulto · pollo (formato scorta)','Il sacco grande, te lo portiamo fino in casa.','7 kg',49.90,'{adulto}',10,3,true,true,21),
('g-secco-03','gatto','secco','Selezione Classica','Crocchette sterilizzato · tacchino','Aiuta a mantenere il peso ideale.','1,5 kg',15.90,'{sterilizzato}',24,6,true,false,22),
('g-secco-04','gatto','secco','Selezione Classica','Crocchette sterilizzato · tacchino (formato scorta)','Il sacco grande per gatti sterilizzati.','7 kg',54.90,'{sterilizzato}',10,3,true,true,23),
('g-secco-05','gatto','secco','Selezione Classica','Crocchette kitten · pollo','Crocchette piccole per gattini fino a 12 mesi.','2 kg',19.90,'{kitten}',14,4,true,false,24),
('g-secco-06','gatto','secco','Selezione Classica','Crocchette senior · pollo e riso','Per gatti anziani, facili da masticare.','1,5 kg',16.90,'{senior}',12,4,true,false,25),
('g-secco-07','gatto','secco','Selezione Natura','Crocchette indoor · salmone','Per gatti che vivono in casa.','2 kg',21.90,'{adulto}',12,4,true,false,26),
('g-secco-08','gatto','secco','Selezione Natura','Crocchette grain free · pesce','Senza cereali, una sola proteina.','1,5 kg',19.90,'{adulto,"grain free",monoproteico}',12,4,true,false,27),
('g-secco-09','gatto','secco','Selezione Classica','Crocchette pelo lungo · pollo','Aiuta a ridurre i boli di pelo.','1,5 kg',17.50,'{adulto}',10,3,true,false,28),
-- ===== GATTO · DIETE VETERINARIE =====
('g-dieta-01','gatto','dieta','Selezione Veterinaria','Dieta urinaria · secco','Su indicazione del veterinario.','1,5 kg',24.90,'{veterinaria}',8,3,true,false,30),
('g-dieta-02','gatto','dieta','Selezione Veterinaria','Dieta renale · secco','Su indicazione del veterinario.','1,5 kg',26.90,'{veterinaria}',6,2,true,false,31),
('g-dieta-03','gatto','dieta','Selezione Veterinaria','Dieta gastrointestinale · umido','Su indicazione del veterinario.','12 × 85 g',18.90,'{veterinaria}',8,3,true,false,32),
('g-dieta-04','gatto','dieta','Selezione Veterinaria','Dieta controllo peso · secco','Su indicazione del veterinario.','1,5 kg',24.90,'{veterinaria,sterilizzato}',6,2,true,false,33),
-- ===== GATTO · LETTIERE =====
('g-lett-01','gatto','lettiera','Selezione Classica','Lettiera agglomerante bentonite','Forma palline compatte, facile da pulire.','10 L',9.90,'{}',30,8,true,false,40),
('g-lett-02','gatto','lettiera','Selezione Classica','Lettiera agglomerante bentonite (formato scorta)','Il formato grande: pesante da portare, leggero per te.','20 L',16.90,'{}',24,6,true,true,41),
('g-lett-03','gatto','lettiera','Selezione Natura','Lettiera in silicio','Assorbe gli odori a lungo.','5 L',11.90,'{}',16,4,true,false,42),
('g-lett-04','gatto','lettiera','Selezione Natura','Lettiera vegetale agglomerante','Di origine vegetale, smaltibile nell''organico.','10 L',13.90,'{ecologica}',16,4,true,false,43),
-- ===== GATTO · SNACK =====
('g-snack-01','gatto','snack','Selezione Classica','Snack cremoso da leccare · pollo','Premio cremoso in stick monodose.','10 × 15 g',4.90,'{}',30,6,true,false,50),
('g-snack-02','gatto','snack','Selezione Classica','Bocconcini croccanti dental','Snack croccante per l''igiene dei denti.','60 g',2.90,'{}',30,6,true,false,51),
('g-snack-03','gatto','snack','Selezione Classica','Snack anti boli di pelo','Bocconcini al malto.','60 g',3.20,'{}',24,6,true,false,52),
('g-snack-04','gatto','snack','Selezione Natura','Erba gatta in vaso','Pronta da brucare, aiuta la digestione.','vaso 9 cm',3.50,'{}',10,3,false,false,53),
-- ===== GATTO · ACCESSORI =====
('g-acc-01','gatto','accessori','Selezione Classica','Tiragraffi a colonna','Corda in sisal con base stabile.','40 cm',19.90,'{}',6,2,false,false,60),
('g-acc-02','gatto','accessori','Selezione Classica','Ciotola doppia in ceramica','Acqua e pappa, base antiscivolo.','2 × 200 ml',12.90,'{}',8,2,false,false,61),
('g-acc-03','gatto','accessori','Selezione Classica','Canna gioco con piume','Il gioco preferito per far muovere il micio.','',5.90,'{}',12,3,false,false,62),
('g-acc-04','gatto','accessori','Selezione Classica','Paletta per lettiera','Fori larghi, manico ergonomico.','',3.90,'{}',12,3,false,false,63),
-- ===== CANE (piccola sezione) =====
('c-secco-01','cane','secco','Selezione Classica','Crocchette adulto taglia piccola · pollo','Crocchette piccole per cani fino a 10 kg.','3 kg',22.90,'{adulto,"taglia piccola"}',10,3,true,false,110),
('c-secco-02','cane','secco','Selezione Classica','Crocchette adulto taglia media · pollo e riso','Il sacco grande, te lo portiamo in casa.','12 kg',49.90,'{adulto,"taglia media"}',10,3,true,true,111),
('c-secco-03','cane','secco','Selezione Classica','Crocchette adulto taglia grande · agnello','Per cani oltre 25 kg.','15 kg',59.90,'{adulto,"taglia grande"}',8,2,true,true,112),
('c-secco-04','cane','secco','Selezione Classica','Crocchette puppy · pollo','Per cuccioli fino a 12 mesi.','3 kg',24.90,'{cucciolo}',8,2,true,false,113),
('c-secco-05','cane','secco','Selezione Classica','Crocchette senior · pollo','Per cani dai 7 anni in su.','3 kg',24.90,'{senior}',6,2,true,false,114),
('c-secco-06','cane','secco','Selezione Natura','Crocchette grain free · salmone','Senza cereali, una sola proteina.','12 kg',69.90,'{adulto,"grain free",monoproteico}',6,2,true,false,115),
('c-umido-01','cane','umido','Selezione Classica','Bocconcini · manzo','Bocconcini in salsa, alimento completo.','6 × 400 g',13.90,'{adulto}',12,3,true,false,120),
('c-umido-02','cane','umido','Selezione Classica','Patè · pollo','Patè morbido, ideale anche da mescolare alle crocchette.','6 × 400 g',12.90,'{adulto}',12,3,true,false,121),
('c-dieta-01','cane','dieta','Selezione Veterinaria','Dieta gastrointestinale · secco','Su indicazione del veterinario.','2 kg',26.90,'{veterinaria}',4,2,true,false,130),
('c-snack-01','cane','snack','Selezione Classica','Snack masticabili dentali','Aiutano a ridurre placca e tartaro.','7 pezzi',4.50,'{}',20,5,true,false,140),
('c-snack-02','cane','snack','Selezione Classica','Ossi di pelle pressata','Per masticare a lungo.','3 pezzi',4.90,'{}',16,4,true,false,141),
('c-snack-03','cane','snack','Selezione Classica','Biscotti assortiti','Premi croccanti per l''addestramento.','500 g',3.90,'{}',16,4,true,false,142)
on conflict (id) do nothing;

-- Archivio foto dei prodotti (lettura pubblica, caricamento solo staff)
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy "staff carica foto" on storage.objects for insert to authenticated with check (bucket_id = 'media' and public.is_manager());
create policy "staff aggiorna foto" on storage.objects for update to authenticated using (bucket_id = 'media' and public.is_manager());
create policy "staff elimina foto" on storage.objects for delete to authenticated using (bucket_id = 'media' and public.is_manager());
