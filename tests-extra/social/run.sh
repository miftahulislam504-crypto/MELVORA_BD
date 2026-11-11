#!/bin/bash
# Phase 6 end-to-end: real PostgreSQL (migrations 0001-0007 applied, database "mix" on port 5433) + PostgREST behind a
# Supabase-style proxy, with stand-ins for Telegram and the Meta Graph API started by the test itself.
# Needs: PostgreSQL 16 in /usr/lib/postgresql/16, a PostgREST binary at /tmp/pgrest-dl/postgrest, a built node_modules.
set -u
cd "$(dirname "$0")/../.."
HERE=tests-extra/social
SERVICE=$(node $HERE/keys.mjs | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).service))")
/tmp/pgrest-dl/postgrest $HERE/pgrst.conf > /tmp/pgrst.log 2>&1 & PG=$!
node $HERE/proxy.mjs > /tmp/proxy.log 2>&1 & PX=$!
for i in $(seq 1 30); do curl -s -o /dev/null --max-time 2 http://127.0.0.1:54321/rest/v1/ && break; sleep 1; done
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SERVICE_ROLE_KEY=$SERVICE NODE_OPTIONS=--conditions=react-server npx tsx --test $HERE/e2e.test.ts
CODE=$?
kill $PG $PX 2>/dev/null
exit $CODE
