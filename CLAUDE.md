# Regole fisse del progetto MicioShop

1. **Database unico.** Il sito usa il progetto Supabase "MicioShop" (`bttchebcnkbohqhiqyyf`); `SUPABASE_URL` e la chiave pubblica sono in `js/app.js`. Ogni modifica allo schema va in una nuova migrazione in `supabase/migrations/` e applicata al progetto.
2. **Il server decide.** Prezzi, sconti, costo di consegna, IVA, date di consegna e permessi si calcolano nel database (`place_order`, `_make_order`, `delivery_dates`, regole RLS). Il browser mostra solo un'anteprima.
3. **Registro non modificabile.** Non togliere i trigger su `orders`, `order_items`, `order_events`, `subscriptions`: niente cancellazioni, importi bloccati, motivazione obbligatoria per annullo e rimborso.
4. **Area Tecnico sempre disponibile.** Il ruolo `tecnico` (Eddy, account `Pietro88`) può fare tutto; password robusta e Google Authenticator (`my_role()` richiede `aal2` quando l'Authenticator è attivo). Ogni nuova schermata di accesso deve chiedere il codice dopo la password.
5. **IVA sempre visibile.** Carrello, cassa, ordine e area staff mostrano IVA e imponibile; ogni ordine salva `vat_rate`, `taxable`, `vat_amount`.
6. **Consegne per comune.** Le zone e i giorni stanno in `settings.data.zone`; i giorni di chiusura in `settings.data.chiusure`. Non scrivere date di consegna fisse nel codice.
7. **Pubblicazione.** Sito statico con GitHub Pages dal ramo `main` (file `CNAME` e `.nojekyll`), dominio www.micioshop.com su Register.it. Quando cambi CSS o JS aggiorna il numero `?v=` in `index.html` e la costante `V` in `sw.js`.
8. **Lingua.** Tutti i testi del sito e della documentazione in italiano.
9. **Privacy.** Titolare: MBL di Pietro M. Pallavicino, P.IVA 02194410995, sede Via XX Settembre 3/5, 16121 Genova (dati in `settings.data`: ragioneSociale, partitaIva, sede, emailPrivacy). Il sito usa solo strumenti tecnici: niente servizi di terze parti (caratteri in `fonts/`). Se aggiungi analisi, pixel o servizi esterni, aggiorna `pagePrivacy`, `pageCookie` e il banner con la richiesta di consenso.
10. **Negozio in avvio.** `settings.data.ordiniAperti` false = dal sito non si ordina (la cassa porta a `#/avvio`, lista d'attesa con `codiceBenvenuto`); il controllo vero è in `place_order`. Lo staff può sempre inserire ordini telefonici.
11. **Pagamenti.** Il cliente paga con link (`payment = 'link_pagamento'`, `payment_status = 'in_attesa'`): lo staff incolla il link nell'ordine e lo segna pagato. Il pagamento alla consegna dal sito vale solo se `pagamentoAllaConsegna` è attivo.
12. **Clienti e promozioni.** Account clienti con Supabase Auth (client `sbc`, separato da quello dello staff `sb`); scheda in `customers`. Le proposte di promozione nascono da `promo_refresh` (pg_cron) e si decidono con `promo_decide`: non approvare mai al posto di Eddy.
