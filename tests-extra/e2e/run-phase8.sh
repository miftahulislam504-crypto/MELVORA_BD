#!/bin/bash
# Phase 8: PostgREST + Supabase-style proxy + the built app (with a HEALTH_TOKEN), then the Phase 8 checks and the launch check; then stop everything.
su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /tmp/pgdata status" >/dev/null 2>&1 || { rm -f /tmp/pgdata/postmaster.pid; su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /tmp/pgdata -o '-p 5433 -k /tmp' -l /tmp/pg.log start" >/dev/null 2>&1; sleep 3; }
cd /tmp/e2e
ANON=$(node -e "console.log(require('/tmp/e2e/keys.json').anon)")
SERVICE=$(node -e "console.log(require('/tmp/e2e/keys.json').service)")
psql -h /tmp -p 5433 -U postgres -d shop -q -v ON_ERROR_STOP=1 -f /tmp/e2e/seed.sql >/dev/null 2>&1 || echo "WARNING: seed.sql failed"
/tmp/postgrest /tmp/e2e/pgrst.conf > /tmp/e2e/pgrst.log 2>&1 & PG_PID=$!
node /tmp/e2e/proxy.mjs > /tmp/e2e/proxy.log 2>&1 & PX_PID=$!
cd /home/claude/mix-shop-bd
NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SITE_URL=http://localhost:3100 NEXT_PUBLIC_SUPABASE_ANON_KEY=$ANON SUPABASE_SERVICE_ROLE_KEY=$SERVICE HEALTH_TOKEN=e2e-health-token-12345 \
  npx next start -p 3100 > /tmp/e2e/next.log 2>&1 & NX_PID=$!
for i in $(seq 1 40); do curl -s -o /dev/null --max-time 2 http://127.0.0.1:3100/api/health && break; sleep 1; done
node /tmp/e2e/e2e-phase8.mjs; CODE=$?
echo "--- launch check (local copy, hidden from search engines)"
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 npx tsx automation/launch/check.ts http://127.0.0.1:3100 --local; LCODE=$?
echo "launch check exit: $LCODE"
echo "--- next.log (tail)"; tail -6 /tmp/e2e/next.log
kill $NX_PID $PX_PID $PG_PID 2>/dev/null; pkill -f next-server; pkill -x workerd; pkill -x postgrest
exit $CODE
