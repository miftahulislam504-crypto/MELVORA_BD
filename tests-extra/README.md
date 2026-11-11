# tests-extra: checks that are not part of `npm test`

These were used to verify Phases 3 and 4 in a sandbox. They are optional, are not built or deployed, and need tools that
the normal project does not install. They are kept here so a later phase can run them again.

- `sql/0004_orders.test.sql`, `sql/0005_admin.test.sql`: scenarios for the database functions, run with psql on a database that has
  `e2e/stub.sql` and migrations 0001-0005 applied. 0004: `create_order` and the status trigger (out of stock, options, discontinued,
  price changed, double tap, rate limit, anon access). 0005: the out-of-stock clock and hide rule, `admin_update_order` (every pair of
  statuses), `admin_stats` profit numbers, late and unavailable orders and the alert bookkeeping, and that anon / signed-in customers
  cannot call any of it or read the admin tables. Each check raises an error when it fails and the file ends with `ALL CHECKS PASSED`.
- `e2e/`: starts PostgreSQL + PostgREST (behind a small proxy that imitates Supabase's `/rest/v1` and `/auth/v1/user`), a stand-in for
  Telegram, and the built app, then runs `e2e.mjs` (Phase 3: 72 checks, `run.sh`) or `e2e-admin.mjs` (Phase 4: 111 checks, `run-admin.sh`,
  which also runs the scheduled alert job for real). Written for the Linux sandbox: paths are `/tmp/e2e` and `/home/claude/mix-shop-bd`,
  run as root, PostgREST binary at `/tmp/postgrest`. Build the app first with `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321` and the
  anon key from `keys.mjs`. Adjust the paths before reusing.
- `browser/`: the screens (cart, checkout, confirmation, tracking, and all admin screens) in a simulated browser (jsdom).
  Needs `npm install --no-save jsdom @testing-library/react @testing-library/dom`, then `npm run test:browser` (25 tests).
  `--no-save` keeps package.json and the lockfile unchanged.

## Phase 6 (social posting)

- `social/e2e.test.ts` + `social/run.sh`: the real posting job (`automation/social/pipeline.ts`) against PostgreSQL 16 (database `mix` on port 5433 with migrations 0001-0007 and `e2e/stub.sql` applied) through PostgREST behind `social/proxy.mjs`, with stand-ins for Telegram and the Meta Graph API started inside the test (they fetch the picture address like Meta does). 19 checks: switches, placeholder site address, missing secrets, ranking, daily limit, repeat gap, duplicate guard, retries with waiting, giving up and alerting once, price change or out of stock before a retry, "uncertain", a post left queued, dry run (with and without keys), the candidate function, and the admin screen's server code. Needs a PostgREST binary at `/tmp/pgrest-dl/postgrest`. The picture storage is replaced by an in-memory stand-in (Supabase Storage is not part of this harness). Run: `tests-extra/social/run.sh`.
- `browser/admin.dom.test.tsx` now has 4 tests for the Social screen (29 in total). A fixture that depended on today's date ("out of stock 3 days") was made relative to the current time.

## Phase 8 (QA, security, launch)

- `sql/0009_hardening.sql` scenarios: `sql/0009_hardening.test.sql` (47 checks: rate limit counting, window reset, refused hits not extending the window, bad input, `maintenance_prune` deleting only old finished rows and keeping queued posts, trigger functions not callable by anon but still firing, new functions and table server-only). Run on a database with `e2e/stub.sql` and migrations 0001-0009 applied. `0004_orders.test.sql` and `0005_admin.test.sql` still pass on top of 0009 (each needs a FRESH database: they leave data behind).
- `e2e/seed.sql` (new): the fixtures `e2e.mjs` needs (products A-D, variants 101-104, the alice/bob auth users). `run.sh` applies it before each run. Create the database `shop` with the stub + migrations 0001-0009, copy `e2e/` to `/tmp/e2e`, put PostgREST at `/tmp/postgrest`, build with `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321`.
- `e2e/e2e-phase8.mjs` + `e2e/run-phase8.sh` (82 checks; written for the SHIPPED `config/policies.json`: once you fill in contact details or change the days, the checks for "Contact details will be added here", "2 to 4 working days", "within 3 days" and "within 7 working days" need the same edit, then `npm run launch:check` against the local copy): security headers on pages and API, the five policy pages (fees from config, retention numbers, contact placeholder, noindex + canonical), footer and checkout links, health minimal vs with `HEALTH_TOKEN`, body cap (declared length, Bengali bytes, streamed without length), rate limits through the real database function (per order number, per address, IPv4 and IPv6 /64, no header = skipped, forged x-forwarded-for ignored, claim route), stored keys hashed, the public API key unable to call the new or trigger functions through PostgREST. `e2e.mjs` and `e2e-admin.mjs` still pass (72 and 111) after updating their health expectation.
- `browser/analytics.dom.test.tsx` (12 tests; 41 browser tests in total): the pixel/beacon scripts only when configured and valid, nothing on /admin, PageView on navigation, AddToCart / InitiateCheckout / Purchase payloads (no personal data), Purchase once per order, nothing breaks without a pixel. `setup.ts` now also stubs `next/script`.
- Not covered here: a real browser (CSP is checked as a header only), a real Lighthouse run, real GitHub Actions runs of the uptime and backup workflows (the dump, check, encrypt, decrypt and restore commands were run by hand on PostgreSQL 16).
