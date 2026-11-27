# Timbro (ex MicioShop)

> **Dal 27/11/2026 www.micioshop.com è «Timbro», lo studio vocale privato di Eddy**: voce clonata da una registrazione guidata con consenso a voce, poi testo → voce e parlato → voce (motore ElevenLabs, chiave solo sul server). Guida: [docs/VOCE.md](docs/VOCE.md). Il negozio di felpe è nel ramo `negozio-felpe`, il negozio di cibo per gatti nel ramo `modello-pet-shop`: il resto di questa pagina descrive quel vecchio negozio e resta solo come memoria.

Negozio online di cibo, lettiera e snack per **gatti** (con una piccola sezione **cane**), con **consegna in casa fatta da noi col furgone** in sei comuni del Tigullio: Recco, Santa Margherita Ligure, Rapallo, Chiavari, Lavagna e Sestri Levante. Abbonamento che si rinnova da solo, giri fissi per comune, area staff per titolare e autisti.

- **Sito:** https://www.micioshop.com (dominio su Register.it, pubblicato con GitHub Pages)
- **Titolare:** MBL di Pietro M. Pallavicino · P.IVA 02194410995 · Via XX Settembre 3/5, 16121 Genova · mblwebapp@gmail.com
- **Database:** Supabase, progetto **MicioShop** (ref `bttchebcnkbohqhiqyyf`)
- **Codice:** questo repository, sito statico senza passaggio di build

Stessa impostazione di Mangiare Demo: pagina statica + Supabase, regole di sicurezza nel database, registro ordini non modificabile, area staff con Google Authenticator.

## Cosa c'è

**Per il cliente** (PWA: si aggiunge alla schermata Home del telefono)
- Catalogo gatto (umido, crocchette, diete veterinarie, lettiere, snack, accessori) e cane, con ricerca e filtri.
- Carrello con barra «ti mancano X € per la consegna gratis», codice partner, e spunta **abbonamento** (ogni 2, 4 o 6 settimane, con sconto).
- Cassa: comune → giorni di consegna del giro di quel comune → indirizzo con scala, piano e citofono → nomi degli animali (facoltativo) → pagamento alla consegna o con carta (in prova).
- «I miei ordini»: stato della consegna, annullo fino al giorno prima, segnalazione di un problema entro 7 giorni; abbonamenti con salta, cambia giorno, prodotti e frequenza, pausa, annulla.
- Pagine Abbonamento, Dove consegniamo, Informazioni e privacy; pulsante WhatsApp.

**Area staff** (`#/staff`, nome utente e password, poi codice di Google Authenticator se attivo)

| Ruolo | Cosa può fare |
|---|---|
| Tecnico | Tutto, compresi tutti gli account |
| Titolare | Tutto il negozio; account solo degli autisti |
| Autista | Il suo giro: parte, consegna, segnala la consegna non riuscita; lista di carico |

Sezioni: **Giro del giorno** (consegne raggruppate per comune, lista di carico del furgone, conferma tutti, assegna il giro all'autista, link a Mappe, chiamata e messaggio WhatsApp precompilato, stampa) · **Ordini** · **Abbonamenti** · **Magazzino** (prezzo e scorta modificabili al volo, foto, «da riordinare») · **Codici partner** (veterinari, toelettatori: sconto e ordini portati) · **Incassi** (mese: totale, imponibile, IVA, carta/contanti, abbonati, comuni, prodotti più venduti, esportazione CSV per il commercialista) · **Impostazioni** (contatti, prezzi di consegna, IVA, sconto abbonamento, comuni e giorni, giorni di chiusura) · **Account** · **Sicurezza**.

Pulsante **Ordine telefonico**: lo staff inserisce un ordine per chi chiama (anziani), con le stesse regole del sito.

## Negozio in avvio, pagamenti, clienti e promozioni

- **Ordini chiusi** (Impostazioni → Apertura e pagamenti): i clienti vedono catalogo e carrello, ma al posto della cassa trovano «Apriamo a breve», lasciano un recapito e ricevono il codice di benvenuto (BENVENUTO10, −10% sul primo ordine). Quando sei pronto, spunta «Ordini aperti».
- **Pagamento con link**: ordini e abbonamenti nascono «in attesa di pagamento». Nell'ordine (Dettagli) incolli il link (Stripe, SumUp, PayPal), lo mandi su WhatsApp o email e, ricevuto il pagamento, premi «Segna come pagato». Il cliente vede il pulsante «Paga ora» nei suoi ordini.
- **Account clienti**: iscrizione e accesso da «Accedi», profilo, ordini e abbonamenti su ogni dispositivo, consenso alle promozioni. Area staff → **Clienti**: schede, ordini, note, email per nuova password, CSV dei contatti che accettano promozioni, pulsante **+ Nuovo cliente** per inserire chi conosci di persona (con accesso al sito facoltativo: gli arriva l’email per scegliere la password). I clienti compaiono anche in **Account**, sotto lo staff. Iscrizione: spunta obbligatoria per l’Informativa e due consensi facoltativi separati, non pre-spuntati: punto d) materiale promozionale (`promo_ok`) e punto e) offerte personalizzate in base agli acquisti (`profiling_ok`), ciascuno con la data (`promo_at`, `profiling_at`, `privacy_at`).
- **Promozioni e codici**: calendario dei momenti buoni dell'anno (Festa del gatto, stagione dei gattini, Black Friday, Natale…). Circa 5 settimane prima nasce una proposta con stima di ordini, incasso e guadagno: la approvi (anche cambiando sconto e date) e il codice si attiva da solo nel periodo, oppure la rifiuti. Dopo vedi i risultati reali. Ogni mattina alle 8:37 ricevi una notifica se c'è una proposta nuova.

**Da configurare in Supabase (Authentication)** perché iscrizioni e «password dimenticata» funzionino con i clienti:
1. **URL Configuration**: Site URL `https://www.micioshop.com`, e tra i Redirect URLs `https://www.micioshop.com/**`.
2. **SMTP**: il servizio email predefinito di Supabase manda messaggi solo agli indirizzi del team; per i clienti serve un SMTP (per esempio Brevo o Resend) in Authentication → Emails → SMTP Settings.
3. **Email Templates**: traduci in italiano i testi di «Confirm signup» e «Reset password».

## Come funzionano le consegne

- Ogni comune ha i suoi giorni (impostabili): Recco e Santa Margherita lunedì, Rapallo martedì e venerdì, Chiavari mercoledì e venerdì, Lavagna e Sestri Levante giovedì. Fascia 9:00 – 13:00.
- Ordini entro le 12:00 → consegna dal giorno dopo (se è un giorno del comune); dopo le 12 → da dopodomani.
- I giorni di chiusura (festività, ferie) vengono saltati da ordini e abbonamenti.
- Consegna 3,90 €, gratis da 39 €; ordine minimo 15 €; prezzi IVA 22% inclusa.

## Abbonamenti

- Nascono dal carrello. Il primo ordine ha già lo sconto (default 5%).
- Ogni mattina alle 04:30 UTC (pg_cron, `run_subscriptions`) gli abbonamenti che si consegnano entro 2 giorni diventano ordini veri, con data nel giro del comune. La prossima data si sposta di 2, 4 o 6 settimane.
- I prodotti non più in vendita vengono saltati; se l'ordine non si può creare, il problema compare nell'abbonamento (cliente e staff) e si riprova il giorno dopo.
- Accessori ed erba gatta non vanno in abbonamento (campo «Si può mettere in abbonamento» nel prodotto).

## Regole del registro (applicate dal database)

- Il server ricalcola prezzi, sconti, consegna e IVA: il totale non dipende dal browser.
- Ogni ordine registra aliquota, imponibile e IVA al momento dell'ordine.
- Gli ordini non si cancellano: si annullano (prima della consegna) o si rimborsano (dopo), sempre con motivazione.
- Importi, codice e dati del cliente non si modificano; gli stati seguono un percorso fisso (nuovo → confermato → in consegna → consegnato).
- Ogni passaggio finisce in `order_events`, che non accetta modifiche né cancellazioni.
- La scorta scende a ogni ordine e risale se l'ordine viene annullato.
- L'autista vede e modifica solo le consegne assegnate a lui, e solo lo stato.

## Account

Gli account staff hanno un'email tecnica `<utente>@micioshop.app` su Supabase Auth. Le password iniziali non sono in questo repository: cambiale al primo accesso da **Sicurezza** e attiva Google Authenticator.

## Pubblicare con GitHub Pages e collegare www.micioshop.com

1. GitHub → repository **MicioShop** → **Settings → Pages** → Source: *Deploy from a branch*, ramo `main`, cartella `/ (root)` → Save.
   (Con un account GitHub gratuito Pages funziona solo se il repository è pubblico; con GitHub Pro anche da privato.)
2. Sempre in **Settings → Pages**, Custom domain: `www.micioshop.com` (è già scritto nel file `CNAME`).
3. Register.it → DNS di micioshop.com:
   - record **CNAME** `www` → `eddynaudo.github.io`
   - quattro record **A** `@` → `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
4. Quando GitHub ha verificato il dominio, spunta **Enforce HTTPS**. Ogni push su `main` aggiorna il sito in un paio di minuti.

Il file `.nojekyll` dice a GitHub di pubblicare i file così come sono.

## Struttura

```
index.html                 pagina unica (negozio + area staff)
css/app.css                stile
js/app.js                  negozio, carrello, cassa, abbonamenti, i miei ordini
js/staff.js                area staff
vendor/supabase.js         libreria Supabase (v2.45)
img/                       logo, icone dell'app, immagine principale
manifest.webmanifest, sw.js  app installabile (PWA)
supabase/migrations/       schema, regole, funzioni, dati iniziali
fonts/                     caratteri Fredoka e Nunito (SIL OFL 1.1), ospitati sul sito
CNAME, .nojekyll           pubblicazione con GitHub Pages su www.micioshop.com
```

## Prima di andare in produzione

- **Catalogo:** i prodotti «Selezione Classica/Natura/Veterinaria» sono segnaposto con prezzi indicativi. Sostituiscili con i listini del grossista (Magazzino → Modifica, con foto).
- **Contatti:** inserisci telefono, WhatsApp, ragione sociale e partita IVA in Impostazioni.
- **Pagamenti con carta:** sono in modalità di prova. Per incassare davvero serve Stripe (anche per gli addebiti automatici degli abbonamenti), e deve essere il webhook di Stripe a segnare l'ordine come pagato.
- **Privacy e cookie:** informativa privacy (GDPR), cookie policy e pulsante 🍪 sono pubblicati con i dati di Myvikon S.r.l. Il sito usa solo strumenti tecnici, nessun servizio di terze parti. Falli rileggere da un consulente prima del lancio, insieme alle condizioni di vendita.
- **Adempimenti:** registrazione come operatore del settore mangimi presso l'ASL, codice ATECO per commercio online di alimenti per animali.
- **Supabase Auth:** attivare la protezione contro le password compromesse (Authentication → Policies).

## Modello «negozio pet» da riusare

La versione completa del negozio cibo per gatti (prima della linea Regali) è conservata nel ramo
`modello-pet-shop` (commit 72e10b8). Per un nuovo cliente: crea un nuovo repository da quel ramo,
un nuovo progetto Supabase, applica le migrazioni 01–16 e cambia logo, dati della società,
zone e catalogo. Il ramo non si modifica: è il modello di partenza.
