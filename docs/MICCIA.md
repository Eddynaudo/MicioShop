# Miccia · messaggi che esplodono

App di messaggi installabile (PWA) su www.micioshop.com. Nero e arancione fosforescente.

## Come si usa
1. **Iscrizione**: nome, email, password e accettazione dell'informativa. Se nel progetto Supabase è attiva la conferma dell'email, l'account si attiva dal link ricevuto per posta.
2. **Persone**: l'elenco mostra i nomi di tutti gli iscritti (mai le email). In cima c'è sempre l'**Assistenza**.
3. **Scrivere**: testo, foto, video, vocali e file fino a 25 MB. Appena inviato, il messaggio è **sigillato**: nemmeno chi l'ha scritto lo rivede. Finché non viene aperto si può **ritirare**.
4. **Aprire**: toccando un messaggio sigillato si entra nella stanza blindata e parte la miccia: **60 secondi**. Il contenuto si vede solo **tenendo premuto**. Allo scadere esplode ed è cancellato per sempre dal database e dall'archivio. Si può anche farlo esplodere prima.
5. **Profilo**: nome, colore, uscita, eliminazione del proprio account.
6. **Tecnico** (solo Eddy): numeri del servizio ed elenco iscritti con email; per ciascuno Scrivi, Rinomina, Mail nuova password, Sospendi/Riattiva, Elimina. I messaggi degli altri non sono leggibili nemmeno da qui.

## Protezione dalle catture: cosa fa e cosa non può fare
Un sito web non può impedire uno screenshot né una foto fatta con un altro telefono (ci riesce solo un'app nativa Android; su iPhone nemmeno quella). Miccia rende la cattura difficile e poco utile:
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
- **Notifiche**: l'app avvisa (suono, vibrazione, numero sull'icona) solo mentre è aperta. Le notifiche push ad app chiusa non ci sono.
- **File**: un file scaricato dal destinatario resta sul suo dispositivo; esplode solo la copia sui server.

## Prove
`supabase/tests/replay.sh`, poi `demo_seed.sql`, poi `miccia_test.sql`: 46 controlli sulle regole del database, senza toccare il progetto vero.
