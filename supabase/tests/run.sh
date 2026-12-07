#!/usr/bin/env bash
# Runs every supabase/tests/*.sql against a database URL. Each file runs in a
# transaction that is rolled back, and fails loudly on the first broken assertion.
set -euo pipefail
DB_URL="${1:-postgresql://postgres:postgres@127.0.0.1:55322/postgres}"
cd "$(dirname "$0")"
failed=0
for f in [0-9]*.sql; do
  if { echo 'begin;'; cat "$f"; echo 'rollback;'; } \
       | psql "$DB_URL" -v ON_ERROR_STOP=1 -q -X >/dev/null 2>err.log; then
    echo "ok   $f"
  else
    echo "FAIL $f"; cat err.log; failed=1
  fi
done
rm -f err.log
exit $failed
