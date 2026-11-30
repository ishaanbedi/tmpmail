#!/usr/bin/env bash
# Sends the sample emails in samples/ to a running local dev server
# (npm run dev) through Wrangler's local email handler.
#
#   ./scripts/send-sample.sh                       # to demo@<DOMAIN>
#   ./scripts/send-sample.sh you@example.com       # to a specific address
#   ./scripts/send-sample.sh you@example.com samples/3-login-code.eml
set -euo pipefail

cd "$(dirname "$0")/.."
CONFIG=${CONFIG:-wrangler.jsonc}; [ "$CONFIG" = wrangler.jsonc ] && [ -f wrangler.local.jsonc ] && CONFIG=wrangler.local.jsonc
DOMAIN=$(sed -n 's/.*"DOMAINS": *"\([^",]*\).*/\1/p' "$CONFIG" | head -1)
TO=${1:-demo@${DOMAIN:-example.com}}
URL=${DEV_URL:-http://localhost:5173}
shift || true
if [ $# -gt 0 ]; then FILES=("$@"); else FILES=(samples/*.eml); fi

for file in "${FILES[@]}"; do
  from=$(sed -n 's/^From:.*<\(.*\)>.*/\1/p' "$file" | head -1)
  id="$(date +%s)$RANDOM"
  sed -e "s/{{TO}}/$TO/" -e "s/{{ID}}/$id/" -e "s/{{DATE}}/$(LC_ALL=C date -u '+%a, %d %b %Y %H:%M:%S +0000')/" "$file" |
    curl -sS -X POST "$URL/cdn-cgi/handler/email?from=$from&to=$TO" --data-binary @- -o /dev/null -w "$(basename "$file") -> $TO (%{http_code})\n"
  sleep 1
done
