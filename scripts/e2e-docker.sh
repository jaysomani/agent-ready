#!/usr/bin/env bash
# End-to-end test of the Docker stack: web + worker + Postgres + S3 mock.
# Scans a fixture site through the public API and checks the report, files, badge and rate limit.
# E2E_BACKEND=appwrite runs the same checks against the Appwrite project in .env.appwrite.
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT=agentready-e2e
PORT=${E2E_PORT:-3100}
FX_PORT=${E2E_FIXTURE_PORT:-4499}
B="http://localhost:$PORT"
FX="http://host.docker.internal:$FX_PORT"
export WEB_PORT=$PORT PROVIDER=heuristic ATTEMPTS=1 ALLOW_PRIVATE_URLS=true BLOCK_PRIVATE_NETWORK=false ADMIN_TOKEN=e2e-token
export NUXT_FREE_SCANS_PER_DAY=3

fail() { echo "FAIL: $*"; exit 1; }
json() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);console.log(eval('j.'+process.argv[1]))})" "$1"; }

COMPOSE=(docker compose -p $PROJECT)
TEST_HOST="host.docker.internal:$FX_PORT"
if [[ ${E2E_BACKEND:-postgres} == appwrite ]]; then
  [[ -f .env.appwrite ]] || fail "create .env.appwrite with APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY"
  set -a; source .env.appwrite; set +a
  COMPOSE=(docker compose -p $PROJECT -f docker-compose.yml -f docker-compose.appwrite.yml)
  echo "== appwrite: schema and old test rows"
  npm run -s appwrite:setup > /dev/null
  npm run -s appwrite:setup -- --cleanup "$TEST_HOST" > /dev/null
fi

HOST=0.0.0.0 PORT=$FX_PORT node fixtures/serve.mjs > /dev/null 2>&1 &
FX_PID=$!
cleanup() {
  kill $FX_PID 2>/dev/null || true
  "${COMPOSE[@]}" down -v > /dev/null 2>&1 || true
  [[ ${E2E_BACKEND:-postgres} == appwrite ]] && npm run -s appwrite:setup -- --cleanup "$TEST_HOST" > /dev/null || true
}
trap cleanup EXIT

echo "== starting stack"
"${COMPOSE[@]}" up -d --build > /dev/null 2>&1
for _ in $(seq 1 60); do curl -sf -o /dev/null "$B/" && break; sleep 2; done
curl -sf -o /dev/null "$B/" || fail "web did not start"

echo "== scan a fixture site"
ID=$(curl -sf -X POST "$B/api/scans" -H 'content-type: application/json' -d "{\"url\":\"$FX/good/\"}" | json id)
STATUS=queued
for _ in $(seq 1 90); do
  STATUS=$(curl -sf "$B/api/scans/$ID" | json status)
  [[ $STATUS == done || $STATUS == failed ]] && break
  sleep 2
done
[[ $STATUS == done ]] || { "${COMPOSE[@]}" logs worker | tail -30; fail "scan ended as $STATUS"; }
SCORE=$(curl -sf "$B/api/scans/$ID" | json score)
(( SCORE >= 90 )) || fail "expected score >= 90, got $SCORE"
echo "   score $SCORE"

echo "== report page, preview image, badge, stored files"
curl -sf "$B/r/$ID" | grep -q "scores $SCORE" || fail "report page title"
[[ $(curl -s -o /dev/null -w '%{content_type}' "$B/og/$ID.png") == image/png ]] || fail "og image"
curl -sf "$B/badge/$TEST_HOST.svg" | grep -q "$SCORE/100" || fail "badge"
KEY=$(curl -sf "$B/api/scans/$ID" | json 'report.tasks[1].attempts[0].steps[0].screenshot')
[[ $(curl -s -o /dev/null -w '%{http_code}' "$B/files/$KEY") == 200 ]] || fail "screenshot from storage"

echo "== cache returns the same scan"
AGAIN=$(curl -sf -X POST "$B/api/scans" -H 'content-type: application/json' -d "{\"url\":\"$FX/good\"}" | json id)
[[ $AGAIN == "$ID" ]] || fail "cache miss: $AGAIN != $ID"

echo "== rate limit (3 a day in this test)"
curl -sf -o /dev/null -X POST "$B/api/scans" -H 'content-type: application/json' -d "{\"url\":\"$FX/shop/\"}" || fail "2nd scan"
curl -sf -o /dev/null -X POST "$B/api/scans" -H 'content-type: application/json' -d "{\"url\":\"$FX/captcha/\"}" || fail "3rd scan"
CODE=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$B/api/scans" -H 'content-type: application/json' -d "{\"url\":\"$FX/unlabeled/\"}")
[[ $CODE == 429 ]] || fail "expected 429, got $CODE"

echo "== admin stats need the token"
[[ $(curl -s -o /dev/null -w '%{http_code}' "$B/api/admin/stats") == 401 ]] || fail "stats without token"
curl -sf -H 'authorization: Bearer e2e-token' "$B/api/admin/stats" | grep -q scansByStatus || fail "stats with token"

echo "PASS"
