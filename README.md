# MicioShop

Negozio online di cibo, lettiera e snack per **gatti** (con una piccola sezione **cane**), con **consegna in casa fatta da noi col furgone** in sei comuni del Tigullio: Recco, Santa Margherita Ligure, Rapallo, Chiavari, Lavagna e Sestri Levante. Abbonamento che si rinnova da solo, giri fissi per comune, area staff per titolare e autisti.

- **Sito:** https://www.micioshop.com (dominio su Register.it, pubblicato su Render)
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

## Pubblicare su Render e collegare www.micioshop.com

1. Render → **New → Blueprint** → repository `MicioShop` (legge `render.yaml`). Oppure **Static Site**: build command vuoto, publish directory `.`
2. Render → servizio `micioshop` → **Settings → Custom Domains**: aggiungi `www.micioshop.com` e `micioshop.com`.
3. Register.it → gestione DNS di micioshop.com:
   - record **CNAME** `www` → `micioshop.onrender.com` (il nome esatto lo mostra Render)
   - record **A** `@` → `216.24.57.1`
4. Attendi la verifica su Render: il certificato HTTPS arriva da solo. Ogni push su `main` aggiorna il sito.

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
render.yaml                pubblicazione su Render
```

## Prima di andare in produzione

- **Catalogo:** i prodotti «Selezione Classica/Natura/Veterinaria» sono segnaposto con prezzi indicativi. Sostituiscili con i listini del grossista (Magazzino → Modifica, con foto).
- **Contatti:** inserisci telefono, WhatsApp, ragione sociale e partita IVA in Impostazioni.
- **Pagamenti con carta:** sono in modalità di prova. Per incassare davvero serve Stripe (anche per gli addebiti automatici degli abbonamenti), e deve essere il webhook di Stripe a segnare l'ordine come pagato.
- **Condizioni di vendita e privacy:** la pagina Informazioni ha un testo base; servono le condizioni complete e l'informativa privacy.
- **Adempimenti:** registrazione come operatore del settore mangimi presso l'ASL, codice ATECO per commercio online di alimenti per animali.
- **Supabase Auth:** attivare la protezione contro le password compromesse (Authentication → Policies).
