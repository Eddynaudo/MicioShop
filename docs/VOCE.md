# Timbro · studio vocale privato

Timbro sostituisce il negozio su www.micioshop.com. È un'app installabile (PWA) riservata: si entra solo con l'account dello staff.

## Come si usa
1. **Entra** con nome utente e password (e il codice di Google Authenticator, se attivo).
2. **Nuova voce**: scegli se è la tua voce o quella di un'altra persona presente, scrivi nome e cognome.
3. **Consenso** (solo per la voce di un'altra persona): la persona legge ad alta voce la frase sullo schermo. La registrazione resta in archivio e si può riascoltare dalla scheda della voce. Per la tua voce questo passaggio non c'è.
4. **Parla un po'**: prima si parla liberamente con qualche spunto (presentati, racconta una giornata tipo, un bel ricordo, di quello che vuoi), poi ci sono tre letture facoltative (racconto, domande e pause, numeri e nomi). Servono almeno 2 registrazioni e 45 secondi; il risultato migliore si ha con circa 2 minuti. L'app controlla che la registrazione sia pulita (distorsione e rumore) e regola il volume da sola: non serve parlare forte.
5. **Crea la voce**: l'app carica gli audio, controlla il consenso, clona la voce e fa sentire un primo ascolto.
6. **Studio → Scrivi**: testo fino a 5000 caratteri, stili Naturale / Espressiva / Narratore, regolazioni (stabilità, somiglianza, enfasi, velocità) e scelta del motore.
7. **Studio → Parla**: registri fino a 2 minuti e l'app restituisce la stessa frase, con le tue pause e la tua intonazione, nel timbro della voce scelta.
8. **Archivio**: tutti gli audio generati, da ascoltare, rinominare, scaricare (mp3) o eliminare.
9. **Altro**: stato del collegamento a ElevenLabs e caratteri consumati, Google Authenticator, uscita.

## Collegare ElevenLabs (una volta sola)
1. Account su elevenlabs.io con un piano che comprende la clonazione istantanea della voce (dallo Starter in su).
2. In ElevenLabs: Developers → API Keys → nuova chiave con i permessi Text to Speech, Speech to Speech (Voice Changer), Speech to Text, Voices, User.
3. In Supabase, progetto MicioShop → Edge Functions → Secrets: aggiungi `ELEVENLABS_API_KEY`.
4. In Timbro → Altro deve comparire «Collegato».

Se la chiave non ha il permesso Speech to Text, la voce si clona lo stesso ma il consenso resta «da riascoltare» invece di «verificato».

## Come è fatto
- `index.html`, `css/voce.css`, `js/voce.js`: l'app (nessuna libreria oltre `vendor/supabase.js`). Il microfono registra in WAV non compresso, senza filtri del telefono, per dare al motore la voce più pulita possibile.
- `supabase/migrations/…_23_studio_vocale.sql`: tabelle `voices`, `voice_clips`, `voice_events`, bucket privato `voci`, funzioni `voce_*`.
- `supabase/functions/voce/index.ts`: azioni `stato`, `clona`, `parla`, `trasforma`, `elimina_voce`, `elimina_clip`. Solo qui si usa la chiave ElevenLabs.
- Eliminare una voce la cancella da ElevenLabs e toglie registrazioni e consenso; gli audio già generati restano finché non si eliminano dall'archivio.

## Cose da sapere
- Ogni testo generato consuma caratteri del piano ElevenLabs; «Parla» consuma in base alla durata.
- Gli audio vengono elaborati dai server di ElevenLabs.
- Usare la voce di una persona per farle dire cose che non ha detto, ingannando altri, è illecito: l'app è pensata per uso privato e con il consenso di chi presta la voce.
