#!/usr/bin/env bash
# Scans every site in launch-sites.txt (3 in parallel) into launch-results/<site>/.
set -u
cd "$(dirname "$0")/.."
OUT=launch-results
mkdir -p "$OUT"
scan() {
  site="$1"
  [ -f "$OUT/$site/report.json" ] && { echo "skip $site"; return; }
  node packages/cli/dist/bin.js scan "https://$site" --provider "${PROVIDER:-claude-cli}" --attempts "${ATTEMPTS:-3}" --max-steps 30 --out "$OUT/$site" > "$OUT/$site.log" 2>&1
  echo "$site exit=$? $(grep -m1 'Agent-Ready Score' "$OUT/$site.log")"
}
export -f scan
export OUT
grep -v '^\s*$' scripts/launch-sites.txt | xargs -P "${PARALLEL:-3}" -I{} bash -c 'scan {}'
