# Test della funzione Printful (solo in locale)

Nessuna chiamata vera a Printful: `mock_servizi.mjs` finge Printful (porta 3004), la firma dei link dello storage e fa da ponte `/rest/v1` → PostgREST locale (porta 3003 → 3001).

1. `sh supabase/tests/replay.sh` e `psql … -f supabase/tests/felpe_test.sql` (crea modelli, grafiche e ordini di prova).
2. Avvia PostgREST locale e `node mock_servizi.mjs`.
3. `python3 printful_test.py` (avvia la funzione con Deno; richiede `bridge.py` per firmare i token di prova).
