#!/usr/bin/env sh
# Runs wrangler against $CONFIG if set, else wrangler.local.jsonc when it
# exists, else wrangler.jsonc.
set -e
cd "$(dirname "$0")/.."
config=wrangler.jsonc
[ -f wrangler.local.jsonc ] && config=wrangler.local.jsonc
[ -n "${CONFIG:-}" ] && config=$CONFIG
exec npx wrangler "$@" --config "$config"
