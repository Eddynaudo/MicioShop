# Test dell'assistente IA (solo in locale)

Nessuna chiamata vera ad Anthropic: `mock_anthropic.mjs` finge il servizio (porta 3002) e fa da ponte `/rest/v1` → PostgREST locale (porta 3003 → 3001).

1. `sh supabase/tests/replay.sh` e `psql … -f supabase/tests/demo_seed.sql`, poi accendi l'assistente: `update settings set data = jsonb_set(data,'{regali,ai,attiva}','true')`.
2. Avvia PostgREST locale e `node mock_anthropic.mjs`.
3. `python3 ai_test.py` (avvia da solo la funzione `regali-ai` con Deno; richiede `bridge.py` per firmare i token di prova).

Controlla: solo offerte vere e prezzi invariati, valori ammessi per i gusti, blocco di pubblico e autisti sulle funzioni staff, nessun telefono/email/indirizzo inviato all'IA, limite orario, interruttore, registro consumi.
