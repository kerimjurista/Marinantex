#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
stage=$(mktemp -d)
trap 'find "$stage" -depth -delete' EXIT
mkdir -p "$stage/assets/v1"
for page in home clients cases calendar tasks editor; do
  cp "public/tour/$page.webp" "public/tour/$page@2x.webp" "$stage/assets/v1/"
done
cat >"$stage/assets/_headers" <<'HEADERS'
/v1/*
  Cache-Control: public, max-age=604800
  X-Content-Type-Options: nosniff
  X-Robots-Tag: noindex
HEADERS
cd "$stage"
printf '%s\n' '{"name":"lexlieu-tour","compatibility_date":"2026-06-01","workers_dev":true,"preview_urls":false,"assets":{"directory":"./assets"}}' >wrangler.jsonc
wrangler deploy
