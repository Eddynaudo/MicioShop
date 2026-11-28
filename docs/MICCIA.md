# SunMex · messaggi che esplodono

App di messaggi installabile (PWA) su www.sunmex.site (finché i DNS non sono cambiati: www.micioshop.com), in italiano e in inglese (`js/en.js`). Nero e arancione fosforescente.

## Come si usa
1. **Iscrizione**: nome, email, password e accettazione dell'informativa. Se nel progetto Supabase è attiva la conferma dell'email, l'account si attiva dal link ricevuto per posta.
2. **Persone**: l'elenco mostra i nomi di tutti gli iscritti (mai le email). In cima c'è sempre l'**Assistenza**.
3. **Scrivere**: testo, foto, video, vocali e file fino a 25 MB. Appena inviato, il messaggio è **sigillato**: nemmeno chi l'ha scritto lo rivede. Finché non viene aperto si può **ritirare**.
4. **Aprire**: toccando un messaggio sigillato si entra nella stanza blindata e parte la miccia: **60 secondi**. Il contenuto si vede solo **tenendo premuto**. Allo scadere esplode ed è cancellato per sempre dal database e dall'archivio. Si può anche farlo esplodere prima.
5. **Profilo**: nome, colore, uscita, eliminazione del proprio account.
6. **Tecnico** (solo Eddy): numeri del servizio ed elenco iscritti con email; per ciascuno Scrivi, Rinomina, Mail nuova password, Sospendi/Riattiva, Elimina. I messaggi degli altri non sono leggibili nemmeno da qui.

## Pagamento, fattura e account gratuiti
- Prezzo una tantum: in Europa 12 € + IVA 22% (14,64 €), nel resto del mondo 18 $ senza IVA. Chi si iscrive sceglie «Europa» o «Resto del mondo».
- Dopo l'accesso compare «Attiva SunMex»: si inseriscono i dati per la fattura e si paga con carta su Stripe. Al ritorno l'app chiede al server di controllare il pagamento su Stripe e apre l'accesso. Se il ritorno non avviene c'è «Ho già pagato».
- Subito dopo il server crea la fattura su Fatture in Cloud e la manda per email all'iscritto. Se la fattura non riesce l'accesso resta attivo e in Tecnico compare «fattura da fare» con il pulsante per rifarla.
- Servono, a cura di Eddy, nei Secrets di Supabase: `STRIPE_SECRET_KEY` (chiave limitata: sola lettura delle Checkout Sessions), `FIC_ACCESS_TOKEN` e `FIC_COMPANY_ID` (Fatture in Cloud). Facoltativi: `FIC_VAT_ID_EU`, `FIC_VAT_ID_EXTRA`, `FIC_PAYMENT_ACCOUNT_ID` per fissare aliquote e conto invece di farli trovare da soli.
- I due Payment Link di Stripe (14,64 € e 18 $) vanno in Tecnico → Pagamenti; dopo il pagamento devono reindirizzare a `https://www.micioshop.com/?pagato={CHECKOUT_SESSION_ID}`.
- In Tecnico → «Nuovo account gratuito» si crea un account che entra senza pagare. Su ogni iscritto c'è anche «Rendi gratuito».
- In Tecnico → «Iscrizioni in tempo reale» si vede a che punto è ogni iscrizione: registrato → email confermata → entrato → pagato → fattura.

## Home, domande frequenti e guida
Chi non ha fatto l'accesso vede la home che presenta l'app, con le domande frequenti e i link a privacy (GDPR), cookie policy e condizioni d'uso e di vendita. Dentro l'app, in cima alle chat, c'è la «Guida SunMex»: un piccolo bot che risponde alle stesse domande.

## Protezione dalle catture: cosa fa e cosa non può fare
Un sito web non può impedire uno screenshot né una foto fatta con un altro telefono (ci riesce solo un'app nativa Android; su iPhone nemmeno quella). SunMex rende la cattura difficile e poco utile:
- il contenuto compare solo mentre si tiene premuto il dito;
- viene mostrato a strisce che si alternano molto velocemente: l'occhio lo legge intero, un singolo fotogramma ne contiene circa metà;
- nome, email e ora di chi sta guardando compaiono in filigrana: una cattura porta la firma di chi l'ha fatta;
- quando si esce dall'app o si cambia finestra lo schermo si oscura e la stanza si chiude;
- sul computer, il tasto Stamp e le scorciatoie di cattura fanno esplodere subito il messaggio.

## Come è fatto
- `index.html`, `css/miccia.css`, `js/miccia.js`: l'app (nessuna libreria oltre `vendor/supabase.js`).
- `supabase/migrations/…_25_miccia_messaggi.sql`: tabelle `mi_users`, `mi_chats`, `mi_messages`, `mi_signals`, `mi_trash`, `mi_admin_log`, bucket privato `miccia`, funzioni `mi_*`, pulizia ogni minuto.
- `supabase/functions/miccia/index.ts`: toglie i file dei messaggi esplosi ed elimina gli account (il proprio, o qualunque iscritto se lo chiede il Tecnico).
- Aggiornamento in tempo reale: Supabase Realtime sulla tabella `mi_signals`, più un controllo ogni 3,5 secondi.

## Da sapere
- **Email**: conferma dell'iscrizione e cambio password partono da Supabase. Il servizio email incluso manda pochissimi messaggi all'ora ed è pensato per le prove: per iscrizioni vere va collegato un SMTP proprio in Supabase → Authentication → Emails.
- **Sul telefono**: dopo il primo accesso l'app propone tre passi (anche in Profilo → «Su questo dispositivo»): installarla nella schermata Home, bloccarla con Face ID o impronta, attivare le notifiche. Le notifiche arrivano anche ad app chiusa e non contengono mai il testo del messaggio; su iPhone funzionano solo con l'app installata. Il blocco vale per quel dispositivo e non sostituisce la password.
- **File**: un file scaricato dal destinatario resta sul suo dispositivo; esplode solo la copia sui server.

## Prove
`supabase/tests/replay.sh`, poi `demo_seed.sql`, poi `miccia_test.sql`: 73 controlli sulle regole del database, senza toccare il progetto vero.
