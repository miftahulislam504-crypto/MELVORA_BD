#!/bin/bash
# PostgREST + Supabase-style proxy + fake Telegram + the built app, then the admin end-to-end tests, then stop everything.
cd /tmp/e2e
ANON=$(node -e "console.log(require('/tmp/e2e/keys.json').anon)")
SERVICE=$(node -e "console.log(require('/tmp/e2e/keys.json').service)")
/tmp/postgrest /tmp/e2e/pgrst.conf > /tmp/e2e/pgrst.log 2>&1 & PG_PID=$!
node /tmp/e2e/proxy.mjs > /tmp/e2e/proxy.log 2>&1 & PX_PID=$!
node /tmp/e2e/fake-telegram.mjs > /tmp/e2e/tg.log 2>&1 & TG_PID=$!
cd /home/claude/mix-shop-bd
NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SITE_URL=http://localhost:3100 NEXT_PUBLIC_SUPABASE_ANON_KEY=$ANON SUPABASE_SERVICE_ROLE_KEY=$SERVICE \
  TELEGRAM_BOT_TOKEN=123:fake TELEGRAM_ADMIN_CHAT_ID=999 TELEGRAM_API_BASE=http://127.0.0.1:3999 \
  npx next start -p 3100 > /tmp/e2e/next.log 2>&1 & NX_PID=$!
for i in $(seq 1 40); do curl -s -o /dev/null --max-time 2 http://127.0.0.1:3100/api/health && break; sleep 1; done
node /tmp/e2e/e2e-admin.mjs; CODE=$?
echo "--- next.log (tail)"; tail -8 /tmp/e2e/next.log
kill $NX_PID $PX_PID $PG_PID $TG_PID 2>/dev/null; pkill -f next-server; pkill -x workerd; pkill -x postgrest
exit $CODE
