# MicioShop · Regali personalizzati e sorprese a domicilio

Guida tecnica e operativa del nuovo servizio, che prende il posto della vetrina del negozio pet senza cancellarne nulla.

## 1. Che cosa è stato riusato e che cosa è nuovo

| Parte | Stato |
|---|---|
| Sito statico su GitHub Pages, router `#/…`, PWA, service worker | Riusati. Nuovi file `js/regali.js` (vetrina) e `js/staff-regali.js` (Admin). Versione 12. |
| Supabase "MicioShop", accesso staff, ruoli `tecnico` / `titolare` / `autista`, Google Authenticator, `my_role()` con `aal2` | Riusati senza modifiche. |
| Account clienti (`sbc`, tabella `customers`) | Riusati: chi compra viene collegato a `customers` (fonte `regalo`); chi riceve **non** diventa mai cliente o contatto marketing. |
| Pagamento con link incollato dallo staff | Riusato, con regole più rigide: «pagato» solo dopo verifica nel pannello del provider, con riferimento e chiave di idempotenza. |
| Impostazioni aziendali, informativa, cookie, footer | Riusati, con aggiunte per i regali (testi indicati come bozza da validare). |
| Prodotti, ordini, abbonamenti, promozioni pet | **Intatti**. Nuova colonna `business_line` (`pet`) su `orders`, `subscriptions`, `products`. Consultabili in Admin → «Archivio pet». |
| Job pianificati | `run_subscriptions` resta (0 abbonamenti attivi al 31/10/2026, nessuno convertito). `promo_refresh` non crea più proposte pet quando la vetrina è Regali. Nuovo job `regali-pulizia` ogni 10 minuti. |

## 2. Modello dati (migrazioni 17 e 18, solo aggiunte)

`partners` · `offers` · `offer_options` · `gift_requests` (brief del configuratore) · `quotes` + `quote_versions` + `quote_items` (proposte versionate, con token per versione) · `slot_holds` (prenotazione atomica di fascia e capacità) · `gift_orders` (fotografia immutabile della versione accettata) · `partner_orders` · `payment_events` (idempotenti) · `fulfillment_events` · `delivery_attempts` · `audit_events` · `notification_outbox` (bozze di messaggi, invio manuale) · `rate_hits` (limite di richieste).

- Importi in centesimi interi, IVA per riga (`vat_rate` per offerta e opzione), netto con arrotondamento deterministico.
- Configurazione in `settings.data.regali` (comuni, giorni, esclusioni, fasce e capacità, consegna, servizio, preavviso, budget, margini, validità) e interruttore `settings.data.businessLine` (`regali` | `pet`).
- RLS attiva su tutte le tabelle nuove: il pubblico non legge nulla direttamente, usa solo funzioni che non espongono costi, contatti dei partner o dati di altri clienti.
- Niente cancellazioni su richieste, preventivi, ordini e registri; importi e fotografia dell'ordine bloccati da trigger.

## 3. Stati

- Proposta: bozza → (da_verificare) → pronto (inviata) → accettato | scaduto | annullato | superato.
- Pagamento: in_attesa → pagato → parzialmente_rimborsato / rimborsato (anche fallito, non_pagato).
- Evasione: da_confermare → confermato → in_preparazione → pronto_ritiro → in_consegna → consegnato | consegna_fallita; annullato con motivazione.
- Ordine partner: richiesto → accettato | rifiutato → pronto → ritirato; annullato.
- Eccezioni: pagamento dopo la scadenza della prenotazione, scadenza senza pagamento, rifiuto del partner dopo il pagamento, pagamento dopo l'annullo.

## 4. Guida Admin: dal primo partner alla prima consegna

1. **Regole regali**: controlla consegna per comune, fasce e capacità, preavviso, budget minimo, margine minimo, validità della proposta. Togli la spunta «regole da confermare».
2. **Partner → Nuovo partner**: dati, accordo (`attivo` solo con accordo vero), zone, giorni, preavviso, capacità. Spunta «verificato oggi».
3. **Catalogo → Nuova offerta**: partner, titolo, contenuto, prezzo di vendita IVA inclusa, costo, aliquota IVA, disponibilità e **data di validità del listino**, preavviso, foto con diritti (o lascia l'illustrazione). «Confermata» compare al cliente come prezzo confermato solo se verificata negli ultimi giorni impostati.
4. Il cliente usa **Crea il regalo**. Se sceglie un'offerta confermata, il sistema prepara da solo una **bozza** di proposta; altrimenti arriva una richiesta su misura.
5. **Richieste e proposte → Apri**: controlla brief e biglietto, prepara o modifica le righe (offerta, opzioni, confezione, consegna, urgenza, sconto, voce libera), salva la bozza e guarda **totale, IVA e margine**. Poi «Invia al cliente»: il messaggio si apre su WhatsApp o email, il sito non invia da solo.
6. Il cliente apre il link, rilegge e **conferma**: la fascia viene prenotata fino alla scadenza del pagamento.
7. **Ordini regalo → Apri**: incolla il link di pagamento e mandalo; quando il provider conferma, scrivi il riferimento e premi «Pagamento verificato».
8. Segna i partner (richiesto, accettato, pronto, ritirato), stampa la **scheda regalo senza prezzi** e la scheda operativa, assegna l'autista.
9. **Consegne**: «Parto per la consegna», poi «Consegnato» oppure «Non riuscita» (con nota).

## 5. Che cosa è reale, che cosa è prova, che cosa manca

| Funzione | Stato |
|---|---|
| Configuratore, suggerimenti a regole, budget tutto compreso, date e fasce con ora legale | Reale (funzioni del database), collaudato. |
| Proposte versionate, accettazione, prenotazione atomica dell'ultimo posto, scadenze | Reale, collaudato (42 test SQL). |
| Pagamento | **Manuale**: link creato dallo staff nel proprio provider e verifica a mano. Nessun webhook: serve un provider (es. Stripe) e una Edge Function con segreto per l'automatico. |
| Email e WhatsApp | **Bozze** da inviare a mano (outbox). Per l'invio automatico servono SMTP o API WhatsApp Business configurati. |
| Assistente IA | **Pronto, spento finché non si inserisce la chiave.** Funzione server `regali-ai` (Supabase Edge Function) con modello Anthropic `claude-haiku-5-5`: racconto → preferenze, ordine e motivo delle proposte (solo tra quelle restituite da `gift_suggest`, prezzi invariati), tre testi per il biglietto; per lo staff riassunto della richiesta, offerte del catalogo e bozze di messaggi. Interruttore, tetto mensile e limite orario in Admin → Regole regali; consumi in `ai_events` (solo numeri, nessun testo). Chiave solo nei Secrets come `ANTHROPIC_API_KEY`. Test: `supabase/tests/ai/`. |
| Ricerca di nuovi partner sul web | Non integrata: inserimento manuale con fonte e data di verifica. |
| Partner, offerte, foto | Il catalogo di produzione è **vuoto**: nessun partner o accordo è stato inventato. I dati DEMO esistono solo nel database di prova locale. |
| Termini e informativa | Aggiornati, ma **bozza da validare** con un consulente. |
| Ruolo «operatore» | Non creato: per ora tecnico e titolare sono Admin, l'autista vede solo le sue consegne. |
| Gift card, abbonamenti regalo, promemoria ricorrenze | Esclusi dal lancio. |

## 6. Test

- `supabase/tests/replay.sh` ricrea un Postgres locale con tutte le migrazioni (con `00_supabase_stub.sql` che imita le parti di Supabase).
- `supabase/tests/regali_test.sql`: 42 controlli su budget, catalogo scaduto, preferenze, zone, ora legale, ID inventati, HTML nel biglietto, permessi di anonimo e autista, margine minimo, concorrenza sull'ultimo posto, doppio pagamento, versioni, snapshot, sconti, pagamento tardivo, rimborsi, consegna fallita, storico pet, cruscotto.
- Prove nel browser (telefono e computer) con PostgREST sul database locale: percorso completo cliente → staff → pagamento → consegna, e percorso con catalogo vuoto.

## 7. Rilascio, backup e ritorno indietro

1. **Backup**: in Supabase → Database → Backups verifica che esista il backup giornaliero di oggi (o scarica un dump da SQL Editor). Al 31/10/2026 i dati da proteggere sono: 0 ordini, 0 abbonamenti, 1 cliente, 40 prodotti pet, 2 account staff.
2. **Migrazioni**: applica in ordine `20261031100000_17_regali_schema.sql` e `20261031100100_18_regali_funzioni.sql` (solo aggiunte, nessun DROP di tabelle o dati). La 17 imposta `businessLine = regali`.
3. **Sito**: push su `main` → GitHub Pages pubblica la versione 12. Il service worker cambia cache (`micioshop-v12`); conferme e pagamenti richiedono sempre la rete.
4. **Verifica**: home, Crea il regalo fino all'invio, Admin → Richieste, Messaggi.
5. **Ritorno indietro**: Admin → Regole regali → vetrina «Negozio pet» (oppure `update settings set data = jsonb_set(data, '{businessLine}', '"pet"') where id = 1;`). Le tabelle Regali restano, con i loro dati.
