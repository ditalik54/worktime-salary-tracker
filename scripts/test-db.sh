#!/usr/bin/env bash
# Runs the SQL migrations + RLS/trigger tests against a throwaway local
# PostgreSQL cluster (no Supabase account needed).
# Requirements: PostgreSQL 15+ server binaries (initdb, pg_ctl) on PATH or in
# /usr/lib/postgresql/<ver>/bin, plus the btree_gist extension.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
export PATH="$PGBIN:$PATH"
TMP="$(mktemp -d)"
PORT="${PGPORT_TEST:-54339}"
RUNAS=()
if [ "$(id -u)" = "0" ]; then RUNAS=(runuser -u postgres --); chown postgres "$TMP"; fi
cleanup() { "${RUNAS[@]}" pg_ctl -D "$TMP/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$TMP"; }
trap cleanup EXIT
"${RUNAS[@]}" initdb -D "$TMP/data" -U postgres -A trust >/dev/null
"${RUNAS[@]}" pg_ctl -D "$TMP/data" -o "-p $PORT -k $TMP -c listen_addresses=''" -l "$TMP/log" -w start >/dev/null
PSQL=(psql -h "$TMP" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q)
"${PSQL[@]}" -f "$ROOT/supabase/rls-tests/00_supabase_shim.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "Applying $(basename "$f")"
  "${PSQL[@]}" -f "$f"
done
for f in "$ROOT"/supabase/rls-tests/[1-9]*.sql; do
  echo "Running $(basename "$f")"
  "${PSQL[@]}" -o /dev/null -f "$f" 2>&1 | sed -E 's/^psql:[^ ]+ NOTICE:  /  /'
  [ "${PIPESTATUS[0]}" = "0" ] || { echo "Database tests FAILED"; exit 1; }
done
echo "All database tests passed."
