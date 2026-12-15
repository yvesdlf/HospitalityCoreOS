#!/usr/bin/env bash
# Runs simphony-pull end to end on the local stack against the stand-in
# Oracle server (apps/web/tests/fixtures/mock-simphony.mjs):
#   - as the scheduler, twice: two days in, then nothing twice;
#   - as the demo administrator, signed in ("Run now"), through the MENU guard;
#   - signed out: refused;
#   - after the sign-in host is pointed elsewhere: the password is forgotten
#     and nothing is sent anywhere.
# The demo sign-in is the local seed's (supabase/seed.sql), as the browser
# tests use; it exists only on a local stack.
#
# Needs `supabase start` and `supabase functions serve` running. Uses the HCOS
# stack on 5532x only. Everything it creates is removed at the end.
set -euo pipefail
cd "$(dirname "$0")/.."
DB=postgresql://postgres:postgres@127.0.0.1:55322/postgres
FN=http://127.0.0.1:55321/functions/v1/simphony-pull
SK=$(supabase status -o json 2>/dev/null | python3 -c "import json,sys;print(json.load(sys.stdin)['SERVICE_ROLE_KEY'])")
CONN=c0000000-0000-4000-8000-0000000000ff

node apps/web/tests/fixtures/mock-simphony.mjs 55399 >/dev/null 2>&1 & MOCK=$!
cleanup() {
  kill $MOCK 2>/dev/null || true
  psql "$DB" -q -c "delete from sales_periods where integration_connection_id = '$CONN';
    delete from vault.secrets where name = 'integration:$CONN';
    delete from integration_connections where id = '$CONN';" >/dev/null
}
trap cleanup EXIT
sleep 1

psql "$DB" -q -c "insert into integration_connections (id, org_id, provider, name, settings)
  values ('$CONN', (select id from organizations where name = 'Demo Kitchen'), 'SIMPHONY', 'Proof till',
  '{\"auth_host\":\"http://host.docker.internal:55399\",\"host\":\"http://host.docker.internal:55399\",
    \"org\":\"demo\",\"client_id\":\"c\",\"username\":\"u\",\"loc_ref\":\"101\"}');
  update integration_connections set secret_id = vault.create_secret('mock-api-password', 'integration:$CONN')
   where id = '$CONN';" >/dev/null

run() { curl -s -m 90 -X POST "$FN" -H "authorization: Bearer $SK" -H "content-type: application/json" -d "{\"connectionId\":\"$CONN\"}"; }
lines() { psql "$DB" -Atc "select count(*) from sales_lines sl join sales_periods p on p.id = sl.period_id where p.integration_connection_id = '$CONN'"; }

ANON=$(supabase status -o json 2>/dev/null | python3 -c "import json,sys;print(json.load(sys.stdin)['ANON_KEY'])")
ADMIN=$(curl -s -X POST "http://127.0.0.1:55321/auth/v1/token?grant_type=password" -H "apikey: $ANON" \
  -H "content-type: application/json" -d '{"email":"demo@culinarycore.local","password":"demo-password-123"}' \
  | python3 -c "import json,sys;print(json.load(sys.stdin)['access_token'])")
run_as() { curl -s -m 90 -X POST "$FN" -H "authorization: Bearer $1" -H "content-type: application/json" -d "{\"connectionId\":\"$CONN\"}"; }

signed_out=$(run_as "$ANON"); echo "signed out: $signed_out"
echo "$signed_out" | grep -qE 'permission denied|no such active Simphony connection' || { echo "FAIL a signed-out caller was not refused"; exit 1; }
[ "$(lines)" = "0" ] || { echo "FAIL a signed-out caller wrote sales"; exit 1; }

# "Run now": the administrator's own token, so the sales go through the MENU
# guard on sales_periods as them.
first=$(run_as "$ADMIN"); echo "admin:      $first"
[ "$(lines)" = "3" ] || { echo "FAIL expected 3 sales lines after the administrator's run, got $(lines)"; exit 1; }
[ "$(psql "$DB" -Atc "select started_by from integration_runs where connection_id = '$CONN' order by started_at desc limit 1")" = "demo@culinarycore.local" ] \
  || { echo "FAIL the administrator's run was not recorded as theirs"; exit 1; }

second=$(run); echo "scheduler:  $second"
echo "$second" | grep -q '"applied":0,"skipped":2' || { echo "FAIL the scheduler brought something in again"; exit 1; }
[ "$(lines)" = "3" ] || { echo "FAIL the second run changed the sales lines"; exit 1; }

psql "$DB" -q -c "update integration_connections set settings = settings || '{\"auth_host\":\"https://elsewhere.example.test\"}' where id = '$CONN'"
moved=$(run); echo "host moved: $moved"
echo "$moved" | grep -q 'no password is set' || { echo "FAIL the password survived the sign-in host being changed"; exit 1; }

echo "PASS simphony-pull: two days in, nothing twice; Run now as an administrator; refused signed out; password forgotten when the host moves"
