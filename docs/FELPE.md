# MicioShop · Felpe con la tua immagine

Negozio di felpe con cappuccio stampate su richiesta: grafiche del negozio oppure foto del cliente. Stampa e spedizione in Italia con **Printful**; il cliente paga in anticipo con un link.

## Come funziona un ordine

1. Il cliente sceglie grafica (o carica la sua immagine), colore, taglia e quantità. Il prezzo lo calcola il database (`felpe_quote`): prezzo del modello + sovrapprezzo grafica (o personalizzazione) + spedizione, IVA inclusa e mostrata.
2. Invia l'ordine (`felpe_order_create`): stato **Ricevuto**, oppure **Immagine da controllare** se c'è una foto.
3. Nell'Admin (Ordini) lo staff controlla la foto (✓ Va bene / Non stampabile con motivo), incolla il link di pagamento e lo invia al cliente (email o WhatsApp precompilati).
4. Quando il pagamento risulta, **Segna pagato** con il riferimento → **Pronto per la stampa**.
5. **Crea bozza su Printful** (gratis) → controlla costi e margine → **Conferma e manda in stampa** (Printful addebita la carta del negozio).
6. Printful stampa e spedisce. Con gli avvisi attivi l'ordine passa da solo a **Spedito** con il tracciamento; altrimenti **Aggiorna stato**.

## Collegare Printful

1. Printful → Impostazioni → Fatturazione: aggiungi la carta.
2. developers.printful.com → Tokens: crea un token privato per il negozio (permessi ordini, catalogo, webhook).
3. Supabase → progetto MicioShop → Edge Functions → Secrets: `PRINTFUL_TOKEN` = token.
4. Admin → Impostazioni → «Verifica collegamento», poi «Attiva avvisi di spedizione».
5. Admin → Modelli felpa → Nuovo modello: numero prodotto **146** (Unisex Heavy Blend Hoodie, Gildan 18500) → «Carica colori e taglie da Printful» → spunta i colori → prezzo → In vendita.
6. Admin → Grafiche → carica i PNG (meglio 3600×4800 px, sfondo trasparente).

## Dati

| Tabella | Contenuto |
|---|---|
| `apparel_models` | Felpe vendute: modello Printful, prezzo, colori con varianti per taglia |
| `designs` | Grafiche del negozio (file nel bucket pubblico `felpe`) |
| `apparel_orders` / `apparel_order_items` | Ordini con importi bloccati, IVA, stato, dati Printful e tracciamento |
| `apparel_events` | Registro non modificabile |

Bucket `felpe-clienti` (privato): foto dei clienti, caricabili solo in `up/`, visibili solo allo staff e a Printful tramite link firmato (14 giorni).

## Cosa manca o va deciso

- Email automatiche: per ora i messaggi sono bozze in Admin → Messaggi.
- Pagamento automatico (Stripe con conferma automatica): oggi il link si incolla e il pagamento si segna a mano.
- Pulizia periodica delle foto caricate senza ordine e di quelle oltre 90 giorni dalla consegna (promessa nell'informativa): da fare a mano o con un'attività programmata.
- Condizioni di vendita e informativa privacy sono bozze da far verificare.

## Test

- `supabase/tests/felpe_test.sql`: 15 controlli sul database (prezzi dal server, varianti, permessi, foto, registro bloccato, Printful).
- `supabase/tests/felpe/printful_test.py`: 14 controlli sulla funzione Printful con un Printful finto.
