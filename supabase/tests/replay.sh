#!/bin/sh
# Ricrea il database di prova locale e riapplica tutte le migrazioni in ordine (solo test).
P="psql -h /tmp -p 5433 -U postgres -v ON_ERROR_STOP=1 -q"
cd "$(dirname "$0")/../.."
$P -c "drop database if exists micio with (force)" -c "create database micio" >/dev/null 2>&1
$P -d micio -f supabase/tests/00_supabase_stub.sql >/dev/null || exit 1
for f in supabase/migrations/*.sql; do
  sed -E '/create extension if not exists (pg_cron|pg_net)/Id' "$f" | $P -d micio >/dev/null 2>/tmp/replay_err || { echo "ERRORE in $f"; head -8 /tmp/replay_err; exit 1; }
done
echo "migrazioni ok"
psql -h /tmp -p 5433 -U postgres -d micio -qc "notify pgrst, 'reload schema'" 2>/dev/null || true
