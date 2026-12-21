#!/bin/sh
# Local application only. A successful answer consumes one guest request.
set -eu
cd "$(dirname "$0")/../.."
NODE_OPTIONS=--require=./scripts/noblerai/block-google.cjs node_modules/.bin/next start -H 127.0.0.1 -p 3197 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
sleep 2
kill -0 "$server"
node scripts/noblerai/outage-pages.cjs
node scripts/noblerai/outage-workspace.cjs
