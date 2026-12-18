#!/bin/bash
# Deploy both workers. Prerequisite: `npx wrangler login` completed (or CLOUDFLARE_API_TOKEN set).
set -euo pipefail
cd "$(dirname "$0")"

echo "== Creating KV namespace (skip if exists) =="
KV_ID=$(npx wrangler kv namespace create APPS_KV 2>/dev/null | grep -oE '"id": *"[a-f0-9]+"' | grep -oE '[a-f0-9]{32}' || true)
if [ -z "${KV_ID:-}" ]; then
  KV_ID=$(npx wrangler kv namespace list | python3 -c "import json,sys; print(next(n['id'] for n in json.load(sys.stdin) if n['title'].endswith('APPS_KV')))")
fi
echo "KV namespace id: $KV_ID"
sed -i "s/REPLACE_WITH_KV_NAMESPACE_ID/$KV_ID/" wrangler.upload.toml wrangler.apps.toml

echo "== Deploying apps worker =="
npx wrangler deploy -c wrangler.apps.toml

echo "== Setting upload password secret =="
echo "Enter the upload password when prompted (stored as Worker secret, never in code):"
npx wrangler secret put UPLOAD_PASSWORD -c wrangler.upload.toml

echo "== Deploying upload worker =="
echo "NOTE: set APPS_ORIGIN in wrangler.upload.toml to the apps worker URL first."
npx wrangler deploy -c wrangler.upload.toml

echo "Done. Probe page: <apps-origin>/probe"
