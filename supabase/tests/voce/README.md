# Prove dello studio vocale

Nessuna chiamata vera: ElevenLabs è finto, così le prove non consumano caratteri.

1. Database di prova: `supabase/tests/replay.sh` (ricrea lo schema da tutte le migrazioni) e PostgREST sulla porta 3001.
2. Servizi finti: `node supabase/tests/voce/mock_servizi.mjs` (porta 3003: database + archivio file in memoria; porta 3005: finto ElevenLabs con chiave `el-finta`).
3. `python3 supabase/tests/voce/voce_test.py`: avvia la funzione `voce` con Deno e controlla permessi, consenso (riconosciuto, non riconosciuto, nome sbagliato, trascrizione non disponibile), clonazione, testo→voce, voce→voce, eliminazioni. Devono passare tutte le righe.

`/__state` sulla porta 3003 permette di cambiare la trascrizione finta (`stt`, `sttStatus`) e di leggere le chiamate ricevute.
