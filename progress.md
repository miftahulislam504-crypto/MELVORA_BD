# MELVORA BD - Progress

Last update: Phase 12 (DropbazarBD price rule and look-alike groups) code complete, setup pending. Before that: Phase 11 (second supplier DropbazarBD: catalog sync, supplier-aware order sheet) code complete, setup pending. Before that: Phase 10 (own product titles and English + Bengali descriptions through the AI router) code complete. Before that: Phase 9 (rebrand to MELVORA BD, logo, PWA) code complete. Before that: Phase 8 code complete (QA, security, policies, launch: five policy pages, database rate limits, security headers and CSP, minimal public health, optional Meta Pixel and Cloudflare analytics, uptime and weekly encrypted backup workflows, data clean-up, an env switch for indexing, and `npm run launch:check`). Before that: Phase 7 code complete (comment and Messenger bot: Meta webhook with signature check and a durable event queue, comment sorting and replies, Messenger price/stock answers and a full order flow, hand-over to a person, limits and varied wording, /admin/inbox, a scheduled safety-net job). Before that: Phase 6 code complete (social content engine: product choice, caption through the Phase 5 router, picture drawn from code, posting to Telegram, Facebook Page and Instagram, retries, Telegram alerts, /admin/social). Before that: Phase 5 (AI fallback router: Gemini, Groq, OpenRouter, Cloudflare Workers AI, template; circuit breaker; output checks; /admin/ai). Before that: Phase 4 (admin panel, supplier order queue, profit dashboard, out-of-stock auto-hide, late-order alerts). Phase 1 ও Phase 2 এখনো real Supabase ও real supplier API দিয়ে চালানো হয়নি। Phase 3 ও 4-এর database অংশ (migration 0001-0005) আসল PostgreSQL 16-এ চালানো, আর API ও পেজ আসল Postgres + PostgREST-এর সামনে build করা অ্যাপে চালানো (Phase 3: ৭২ ধাপ, Phase 4: ১১১ ধাপ)। আসল Supabase (বিশেষ করে Auth ও email), আসল ফোনের browser, আসল Telegram ও GitHub Actions-এ schedule এখনো চালানো হয়নি।

## Phase overview

| Phase | Scope | Status |
|---|---|---|
| 0 | Foundation: project, design tokens, DB schema, env, deploy config | Code complete, setup pending |
| 1 | Supplier sync engine (Mohasagor API to database) | Code complete, first real run pending |
| 2 | Storefront core: design system, home, shop, product page, search, SEO | Code complete, setup pending |
| 3 | Cart, checkout, orders, tracking, customer account | Code complete, setup pending |
| 4 | Admin panel and fulfillment automation | Code complete, setup pending |
| 5 | AI fallback router | Code complete, setup pending |
| 6 | Social content engine (Telegram, Facebook, Instagram) | Code complete, setup pending |
| 7 | Comment and Messenger bot | Code complete, setup pending |
| 8 | QA, security, policies, launch | Code complete, setup pending |
| 10 | Own product content: AI English title, English and Bengali description | Code complete, setup pending |
| 11 | More than one supplier: DropbazarBD catalog sync, supplier-aware order sheet | Code complete, setup pending |

Overall: 9 of 9 phases code-complete (Phase 0 to 8). Nothing is live: setup steps, a soft launch and the switch that lets Google in are yours (see Phase 8, Your steps).

## Phase 13: Storefront polish (code complete)

- [x] Product page was cut off on the right on a phone: the page grid had no fixed column, so the column grew to the width of the sideways "Choose a design" row. Fixed with `grid-cols-1` (a column that can shrink) and `min-w-0` on both halves, so no wide child can widen the page again
- [x] "Choose a design" shows two designs (the one you are on and the next) and a "+N More" button; the button opens a popup (bottom sheet on a phone) with every design in a grid. Tap one to open it; Esc, the X or a tap outside closes it (ProductGroupPicker.tsx)
- [x] Home page: one block per category above "All Products" (category name as the title, 4 products, "View All" goes to /category/<slug>). A category with nothing to show is left out (catalog.ts getCategoryShelves, home/CategoryShelves.tsx)
- [x] Shop by Category: the category name is written small under each tile on a phone (the desktop tile already had it inside)
- [x] Hero slider is taller: about 16:10 on a phone, 2:1 on a tablet, 22 to 26 rem on a desktop, with slightly larger text and buttons
- [x] Admin > Dashboard: new "Product text (AI rewrite)" card with a progress bar, how many visible products are rewritten, how many are not yet, and how many are stuck (failed 3 times). The numbers link to two new Admin > Products filters, "No own text yet" and "Text rewritten". Needs migration 0012 (the card is left out without it)

No new migration and no new setting: deploy and open the home page, a product with many designs, and Admin > Dashboard.

## Phase 12: DropbazarBD price rule and look-alike groups (code complete, setup pending)

- [x] DropbazarBD selling price: when DropbazarBD's own suggested price leaves 30% or more over our cost, the price is our cost + a margin chosen by that supplier margin: 70% or more -> 50-55%, 60-69% -> 45-50%, 50-59% -> 35-45%, 40-49% -> 30-35%, 30-39% -> 30%. The price is rounded UP to the next number ending in 9 (177 -> 179), so the real margin can be up to 9 taka higher than the tier. The percent inside a range is fixed per cost + suggested price, so it does not jump between syncs. Products whose supplier margin is BELOW 30% (20, 22, 28, 29 percent ...), with no suggested price, or with no cost are NOT changed: they keep the shop-wide rule exactly as before (suggested price, minus 10 above 150, rounded down to a 9, admin pricing rules still apply). Mohasagor prices are unchanged. Code: automation/sync/pricing.ts (computeDropbazarPricing), switched on by `pricingMode: "tiered-margin"` in the DropbazarBD adapter
- [x] DropbazarBD struck-through ("was") price is now 30-60 percent above the price (was 20-30), a fixed percent per product (same for products with the same prices), rounded up to end in 9. On the tier rule it sits above the selling price; for the unchanged products above the base (suggested) price. DropbazarBD only: Mohasagor keeps 20-30 (COMPARE_AT_MIN_PERCENT / COMPARE_AT_MAX_PERCENT in .env.example); the DropbazarBD range is DROPBAZAR_COMPARE_AT_MIN_PERCENT / MAX in pricing.ts, and SHOW_COMPARE_AT=false still switches it off
- [x] Look-alike products (near-identical name, same cost, same selling price, same category) share a group_key (automation/sync/group.ts, DropbazarBD only). Nothing is merged: every listing stays its own product, so orders and the supplier order sheet are unchanged. The shop lists one card per group (with an "N designs" badge) and the product page shows a "Choose a design" row with the other members. Shop, category, search, home shelves, endless list, deals, related products and category counts list one card per group
- [x] Migration 0015_product_groups.sql (group_key, is_group_head, group_size, refresh_group_heads(), public_products and public_category_counts rebuilt). The head of a group (an in-stock product first, then the oldest) is refreshed after every DropbazarBD sync, by the stock-rule job and by the admin Hide/Show buttons
- [x] The dry run prints how many groups were found and example names, so the matching can be checked by eye before the real run
- [x] 21 new unit tests (tier edges, below 30% unchanged, ends in 9 and rounds up, same price for same cost, struck-through 30-60%, grouping rules)

Your steps (pending):
- [ ] Run supabase/migrations/0015_product_groups.sql in Supabase SQL Editor BEFORE the next DropbazarBD sync
- [ ] Run the DropbazarBD sync as a dry run and read "Look-alike groups" on the Summary page (check the example names), then run it for real: all DropbazarBD prices are recalculated by the new rule
- [ ] Open the shop: look-alike products show as one card; open one and try "Choose a design"

## Phase 0 (setup pending)

- [x] Project, design tokens, schema, env template, Cloudflare config
- [ ] Supabase project + 0001_init.sql + keys
- [ ] GitHub repo + Cloudflare deploy + variables
- [ ] /api/health shows ok and supabase true
- [ ] Telegram bot, Facebook Page + Instagram Business, Meta developer app
- [ ] Mohasagor api-key and secret-key

## Phase 1: Supplier sync

Code (done):
- [x] Paginated supplier fetch with retry/backoff, last_page handling, partial-failure handling
- [x] Normalizer, HTML sanitizer, content-hash diff (only changed products are written)
- [x] Price policy: 9-ending selling price, 20-30% struck-through price, below-cost protection (v2, from your rule)
- [x] Image mirror: WebP 900px + 400px thumbnail into Supabase Storage, limited per run, retry cap
- [x] Categories and variants named through config/categories.json and config/variants.json
- [x] Discontinued handling with safety guard (full runs only, healthy feed only)
- [x] Sync log in sync_runs, Telegram alert on failure/partial, /api/health shows last sync
- [x] GitHub Actions: quick every 4 hours, full nightly, manual run with dry-run mode
- [x] Migration 0002_sync.sql
- [x] Dry-run summary lists category/variant ids with example product names
- [x] 25 unit tests, typecheck, lint, build pass; dry run tested against a mock supplier
- [x] Cloudflare worker bundle: 962 KiB gzip (free limit 3 MiB)

Your steps (pending):
- [ ] Run 0002_sync.sql in Supabase
- [ ] Add GitHub Actions secrets (list in README)
- [ ] Run workflow in dry-run mode (needs only the two supplier secrets), read the Summary page
- [ ] Fill config/categories.json and config/variants.json from the log
- [ ] Run full sync, check product count in Supabase and /api/health lastSync

## Phase 2: Storefront

Code (done):
- [x] Layout: sticky header with logo and search, scrollable category strip, footer, skip-to-content link
- [x] Home: hero, cash-on-delivery / nationwide delivery points, category tiles, featured and new arrivals
- [x] /shop and /category/[slug]: sort (newest, price low/high), filters (category, price range, in stock), 24 per page, pagination
- [x] /product/[slug]: gallery with swipe, price with struck-through price and discount badge, variants, quantity, description, related products
- [x] /search: every word must match product name or code; results pages are noindex
- [x] SEO: per-page title/description/canonical, Open Graph image, JSON-LD (Product, BreadcrumbList, WebSite), robots.txt, sitemap.xml (both follow the noindex switch)
- [x] Design system: tokens plus Price, ProductCard, ProductGrid, Breadcrumbs, Pagination, EmptyState, chips, skeleton (components in src/components)
- [x] Friendly states: no database configured, database unreachable, no results, unknown product/category returns a real 404
- [x] Migration 0003_storefront.sql (category counts view, price and featured indexes)
- [x] 42 unit tests (17 new), typecheck, lint, build pass; all pages rendered against a mock Supabase
- [x] Cloudflare worker bundle: 1038 KiB gzip (free limit 3 MiB)

Your steps (pending):
- [ ] Run 0003_storefront.sql in Supabase
- [ ] Deploy, open the home page, /shop, a category, a product, search; check on your phone
- [ ] Tell me what looks wrong or feels slow (real data and real images are the first true test)

## Phase 3: Cart, checkout, orders, tracking, account

Code (done):
- [x] Cart kept in the browser (localStorage), shared between tabs, with a count badge in the header. Up to 10 of one item and 20 lines. Names and prices are never stored: /api/cart/validate reads them fresh, and an item that became unavailable is flagged and blocks checkout until removed
- [x] Product page: Add to Cart and Buy Now work (Buy Now adds the item and opens checkout; anything already in the cart comes along). Options must all be chosen first
- [x] /checkout: guest checkout. Name, mobile number (Bangladesh mobile checked; Bengali digits and +880 accepted), optional email, district (all 64), thana/upazila, full address, delivery note. Payment is cash on delivery. Delivery fee by district from config/shipping.json; the total shown is the total charged
- [x] Orders are created by one database function (create_order, one transaction): prices, stock and option choices are read from the database, the browser's prices are ignored; if the price changed since the customer looked, the order is refused with the new total; a double tap returns the same order (idempotency key); at most 5 orders per hour per phone number; order numbers MSB-1001, MSB-1002, ...
- [x] Telegram alert to you for every new order (TELEGRAM_BOT_TOKEN + TELEGRAM_ADMIN_CHAT_ID). Does nothing if not set; a failed alert never blocks an order
- [x] /track: order number + phone number shows progress, items, totals and the courier code. It never shows the street address, full phone, email, cost price or supplier reference. A wrong number and a wrong phone give the same answer
- [x] Changing orders.status in the Supabase table editor writes a timeline entry by itself (database trigger), so the customer sees it on /track before the Phase 4 admin panel exists
- [x] Account (Supabase Auth, email + password): sign in, create account, forgot/reset password, my orders, saved name/phone/address (filled in at checkout), add an earlier guest order with its number + phone. Accounts are optional
- [x] /order/success, /cart, /checkout, /track and /account pages are noindex and blocked in robots.txt
- [x] Migration 0004_orders.sql (create_order, status trigger, idempotency key, variant_ids on order items, one default address per customer)
- [x] 93 unit tests (51 new), typecheck, lint, build pass. Cloudflare worker bundle: 1170 KiB gzip (free limit 3 MiB)
- [x] Database: migrations 0001-0004 applied (0004 twice) on real PostgreSQL 16; 18 scenario groups run, kept in tests-extra/sql (out of stock, missing/unavailable option, discontinued, price changed, double tap, rate limit, anon key cannot read orders or call create_order, trigger)
- [x] End to end: 72 checks against the built app + Postgres behind PostgREST (cart check, guest and signed-in orders, errors, tracking privacy, account, claim, 15 pages, noindex). A Telegram failure was tested too (order still succeeds). The harness is in tests-extra/e2e
- [x] Cart, checkout, confirmation and tracking screens were exercised in a simulated browser (jsdom): 10 tests, in tests-extra/browser (run with npm run test:browser after installing jsdom, see tests-extra/README.md)

Your steps (pending):
- [ ] Run 0004_orders.sql in Supabase SQL Editor (after 0003)
- [x] Delivery fees confirmed by you: 60 inside Dhaka, 120 outside (already in config/shipping.json)
- [ ] Supabase > Authentication > URL Configuration: set Site URL to your site and add https://<your-site>/account/reset to Redirect URLs
- [ ] Supabase > Authentication > Email: decide "Confirm email". While testing, turn it off. Before launch, set your own SMTP (Supabase's built-in sender allows only a few emails an hour)
- [ ] Cloudflare: NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be Build variables (accounts need them in the browser); SUPABASE_SERVICE_ROLE_KEY is a runtime secret (orders need it); add TELEGRAM_BOT_TOKEN and TELEGRAM_ADMIN_CHAT_ID as runtime secrets for order alerts
- [ ] Deploy, then on your phone: add a product (with options) to the cart, check out as a guest, look for the Telegram alert, open /track with the order number and phone
- [ ] In Supabase > Table Editor > orders: set status to shipped and fill tracking_code; reload /track and check it changed
- [ ] Create an account, place an order while signed in, find it under My account; try forgot password
- [ ] Delete your test orders afterwards (the order number counter keeps going, which is fine)
- [ ] Tell me what looks wrong or feels slow

## Phase 4: Admin panel, supplier orders, alerts

Code (done):
- [x] Admin access: sign in with the normal account, then you must be listed in the admin_users table. Only SQL in Supabase can add to that list (the app cannot), so nobody can become admin by signing up with someone else's email. The server checks this on every admin request; the admin pages themselves contain no data
- [x] /admin dashboard: orders to do (new, to send, at supplier, on the way), "Needs attention" (late orders, open orders with an out-of-stock item, a failed supplier sync), profit for Today / 7 days / 30 days / All time, product counts, last 5 sync runs
- [x] Profit = product margin (price minus cost) + delivery fee collected - delivery/other cost you enter on the order. Delivered = earned, open = expected, cancelled/returned left out. Orders with an item that has no cost price are flagged (margin counted as zero)
- [x] /admin/orders: inbox with tabs (New, To send, At supplier, Shipped, Delivered, Cancelled/returned, All), search by order number, name or phone (any phone format), paging, flags for "waiting too long" and "item out of stock"
- [x] /admin/orders/MSB-xxxx: customer (call and WhatsApp links), address, items with cost and margin, status buttons showing only the allowed moves (cancel/return ask first), optional message to the customer, tracking code, supplier order number, payment status, delivery/other cost, internal note, history. Cash on delivery turns Paid when the order is marked delivered
- [x] Status rules are forward-only plus cancel or return, enforced by the database function admin_update_order in one transaction (the order is locked; a refused change saves nothing). A test compares the screen's rules with the database's for every pair of statuses
- [x] /admin/queue: confirmed orders waiting for the supplier, oldest first, with a copy-ready sheet (name, phone, district, thana, address, note, product codes and supplier product/variant ids, cash to collect), warnings (out of stock, discontinued, cost went up or above your price), then "Mark sent to supplier" with the supplier's order number and cost. The supplier's order API was not found, so you place the order on their site by hand
- [x] /admin/products: search and filter (visible, hidden, auto-hidden, out of stock, featured), Hide/Show, Feature/Unfeature. A product you hide yourself is remembered as hidden by hand
- [x] Out-of-stock rule: a product out of stock for N days (default 3, set in Settings: 0 = at once, or off) is hidden from the shop and shown again by itself when back in stock; products you hid by hand are never shown again by the rule. The database notes when a product went out of stock (trigger), so the sync code did not change
- [x] Late-order alerts: limits per step in Settings (defaults New 12 h, Confirmed 24 h, At supplier 72 h, Shipped 168 h). A scheduled GitHub Actions job (every 3 hours) applies the stock rule and sends one Telegram message about late orders and open orders with out-of-stock items, each problem once. If Telegram fails, the alert stays pending and is retried next run
- [x] The new-order Telegram alert now links straight to the order in the admin panel
- [x] Shop header and footer are left out on /admin pages. /admin is in robots.txt and noindex
- [x] Migration 0005_admin.sql (admin_users, app_settings, order_alerts, admin_update_order, admin_stats, admin_delayed_orders, admin_unavailable_orders, mark_order_alerts, apply_stock_visibility, out-of-stock trigger). Only the service role can call the functions; anon and signed-in customers cannot call them or read the admin tables
- [x] Bug found by a test and fixed: admin search dropped Bengali vowel signs (marks), so Bengali names could not be found
- [x] 125 unit tests (32 new), typecheck, lint, build pass. Cloudflare worker bundle: 1270 KiB gzip (free limit 3 MiB)
- [x] Database: migration 0005 applied twice on real PostgreSQL 16; 123 checks in tests-extra/sql/0005_admin.test.sql (out-of-stock clock, hide rule, every status pair, profit numbers, late orders and alert bookkeeping, permissions)
- [x] End to end: 111 checks against the built app + Postgres behind PostgREST, including the real alert job against a stand-in Telegram (who may enter, inbox and search, the whole pipeline, notes privacy on /track, queue, profit, hide/show reflected in the shop, settings, late alerts sent once, failed Telegram retried). The Phase 3 suite (72 checks) still passes
- [x] All admin screens exercised in a simulated browser (jsdom): 13 tests; with Phase 3's, 23 in total (npm run test:browser)

Your steps (pending):
- [ ] Run 0005_admin.sql in Supabase SQL Editor (after 0004)
- [ ] Sign in on the site, open /admin, and run the SQL shown on the "Not an admin" page to make yourself admin
- [ ] GitHub repo > Settings > Secrets and variables > Actions: add NEXT_PUBLIC_SITE_URL (your site address). Then Actions > "Order alerts and stock rule" > Run workflow once and check the log
- [ ] Check NEXT_PUBLIC_SITE_URL in Cloudflare is your real address (the Telegram order alert links to it)
- [ ] Deploy, then on your phone: place a test order, open the Telegram link, and go through Confirm, Supplier queue (Mark sent), Shipped with a tracking code, Delivered. Open /track after each step
- [ ] Open the Dashboard and check the profit figures against one order you know
- [ ] Look at Settings and set the late-order limits and the out-of-stock days that suit you
- [ ] Delete your test orders afterwards
- [ ] Tell me what looks wrong, feels slow, or is missing from the supplier sheet

## Phase 5: AI fallback router

Code (done):
- [x] Router `runAi(task, input, deps)` in src/lib/ai/router.ts: tries Gemini, Groq, OpenRouter, Cloudflare Workers AI in the order of config/ai-providers.json, then a plain template. Never throws. Returns where the answer came from (provider or template) and every attempt
- [x] Provider list is config-driven (config/ai-providers.json): id, type (gemini / openai-style / cloudflare), model, enabled, key variables, timeout, retries, JSON mode, base URL, total time budget (25 s), breaker rules. A broken entry is skipped with a warning; the rest still work. Adding another OpenAI-style provider is one more entry
- [x] Provider adapters use plain fetch (no new packages): Gemini generateContent (key in a header, never in the address), OpenAI-style /chat/completions (Groq, OpenRouter), Cloudflare Workers AI REST. Blocked, cut-off and empty answers are recognised; reasoning blocks are removed
- [x] Failure handling: per-attempt timeout limited by the time left; 429 moves on at once (no retry) and pauses the provider for the time it asked (Retry-After header or Gemini retryDelay; at least 5 s, default 2 min, doubling when repeated, max 1 h); timeout/server/network retried with 0.5 s, 1 s backoff and paused after 3 in a row; bad key, missing model (404), empty balance (402) pause for 1 h; after a pause the next call is a trial
- [x] Circuit breaker state saved in the database (ai_provider_state) so scheduled jobs and web requests share it; if the database is down the router keeps working with in-process memory. Every call is logged in ai_runs (task, provider, model, success, time, failure kind, try number); a template answer is logged as provider "template". Secrets are removed from error text
- [x] Output checks (src/lib/ai/validate.ts), same for AI answers and templates: JSON shape (fences tolerated, fixed choices), Bengali letter share (links, hashtags, brand and product names not counted), price and every number unchanged (Bengali digits = same number, links ignored, any new number refused), no emoji (Bengali joiners are not mistaken for emoji), forbidden promises (guarantee, free delivery, refund, warranty, original). A failed check moves to the next provider and does not pause the provider
- [x] Tasks (src/lib/ai/tasks.ts): caption (Phase 6), comment_classify and comment_reply (Phase 7), each with a template that passes its own checks. Supplier and customer text goes inside <data> tags as data, not instructions
- [x] Admin: /admin/ai (provider order, Ready / Paused / No key / Switched off, last 24 h calls, successes, failures, average time, last 30 calls, template use, config warnings, "Try paused providers again"); API /api/admin/ai; "AI" in the admin menu. /api/health reports phase 5
- [x] GitHub Actions "AI providers check" (manual): asks each provider one question and prints a table on the Summary page, plus a sample caption and comment sorting through the router. Needs no database. Local: npm run ai:check
- [x] Migration 0006_ai.sql (ai_runs gets kind and attempt plus indexes; ai_provider_state table; RLS on, server only)
- [x] 193 unit tests (68 new): output checks, config parsing, every provider's request and response shape, error sorting and Retry-After, breaker rules, router chains (failover, no retry on 429, retry on timeout, pause and resume, invalid output, budget, template, broken store or logger, secret removal), tasks and templates, admin summary, database store (with a fake client), and two runs over real HTTP (local servers: a hanging provider times out, a failing one is skipped, a wrong price is refused). Typecheck, lint, build pass. Cloudflare worker bundle: 1283 KiB gzip (free limit 3 MiB)
- [x] Browser (jsdom): the AI screen, 2 new tests; with the earlier ones, 25 in total (npm run test:browser)
- [x] 0006_ai.sql parsed by a PostgreSQL parser (syntax valid)

Your steps (pending):
- [ ] Run 0006_ai.sql in Supabase SQL Editor (after 0005)
- [ ] Get at least one free key (Gemini is the easiest) and add it as a GitHub Actions secret: GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY, CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_AI_TOKEN (see README)
- [ ] Actions > "AI providers check" > Run workflow; read the Summary. Send me the table (or the error text of any row that says FAILED); model names in config/ai-providers.json may need a change
- [ ] Add the same keys in Cloudflare as Runtime secrets (needed from Phase 7)
- [ ] Open /admin/ai after deploy and check it lists the providers with the right status
- [ ] Tell me if the sample caption sounds natural in Bengali, or what to change in the prompt

## Phase 6: Social content engine

Code (done):
- [x] Migration 0007_social.sql: social_posts gets dedupe_key (unique), size, price, ai_source, error_kind, retryable, next_attempt_at, external_url, alerted, updated_at; public bucket `social-creatives`; app_settings row `social` (starts OFF: per day 3, repeat gap 14 days, Telegram only); function `social_candidates` (server only). Run for real on PostgreSQL 16 together with 0001-0006, and 0005-0007 a second time (safe to repeat)
- [x] Product choice (src/lib/social/select.ts): the database returns visible, not discontinued, in stock, priced, with a picture, not posted or waiting in the last N days; the job ranks them: discount (up to 50 points, only if discounts may be shown), new in the last 7 days (30-40), same category as one of the last 3 posts (minus 30/15/5), mirrored picture (5), luck (0-10)
- [x] Picture (automation/social/creative.ts): drawn from code with Satori + sharp, no AI, free; 1:1, 4:5, 9:16 JPEG; brand colour, supplier photo shown whole on a white card, price, "ক্যাশ অন ডেলিভারি", site name; discount badge and struck-through price only when allowed; Bengali names and the ৳ sign render correctly (checked by eye); optional edge crop for supplier watermarks. About 60-100 KB each, 0.2-0.5 s
- [x] Caption: the Phase 5 `caption` task through the router (AI first, template last), then the product link, then hashtags (shop tag, category name, per-category extras from config/social.json, shared tags; limits per platform). Telegram and Facebook links carry utm_source, Instagram gets the address as plain text. Text is shortened to each platform's limit (tags first, caption last)
- [x] Posting without packages (src/lib/social/publishers.ts): Telegram sendPhoto (uploads the picture bytes), Facebook Page /photos, Instagram container then status check then media_publish. Tokens go in headers and are removed from error text. Failures are sorted: rate limit and server errors retry later; bad or expired token, missing permission, refused picture or text do not retry; a lost answer (timeout, cut connection, or a server error at Instagram's publish step) is "uncertain" and is never retried because it could post twice
- [x] Job (automation/social/pipeline.ts, run.ts): marks posts left unfinished by a stopped job (over 30 min) for a person to check; retries failed posts (only if the product is still in stock at the same price, otherwise skipped); stops at today's limit (Bangladesh day) or the switch; tries up to 5 top products (a bad photo or caption moves on to the next); one row per platform with a same-day duplicate guard; posts; reports on the GitHub Summary page. Refuses to post when NEXT_PUBLIC_SITE_URL is a placeholder; skips a platform whose secrets are missing and says which
- [x] Alerts: one Telegram message (with the /admin/social link) for posts that failed for good, sent once per post
- [x] Dry run (`npm run social:dry` or the workflow's dry-run mode): needs no keys, posts nothing, writes nothing to the database (not even the AI log), saves pictures and texts to out/social-preview (a download on GitHub)
- [x] GitHub Actions "Social posting": 11:00, 17:00, 21:00 Bangladesh time, one run at a time, manual run with mode (dry-run / post) and an optional product
- [x] Admin: /admin/social (on/off, posts per day, repeat gap, platforms with the secrets still missing, today's count, last 40 posts with state, caption, links, errors, Retry and Skip); API /api/admin/social; "Social" in the menu. /api/health reports phase 6
- [x] Tests: 271 unit tests (78 new: ranking, hashtags, text limits, config and settings, time, error sorting for Telegram/Facebook/Instagram with a fake transport, picture drawing in all shapes, admin summary); 19 end-to-end checks of the real job against real PostgreSQL 16 through PostgREST with stand-ins for Telegram and the Meta Graph API (tests-extra/social, run.sh); browser tests 29 (4 new). Typecheck, lint, build pass. Cloudflare worker bundle: 1305 KiB gzip (Phase 5: 1283; free limit 3 MiB)

Your steps (pending):
- [ ] Run 0007_social.sql in Supabase SQL Editor (after 0006)
- [ ] GitHub secrets: TELEGRAM_CHANNEL_ID (and the Phase 5 AI keys, NEXT_PUBLIC_SITE_URL as your real site address, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY); for Facebook/Instagram: META_PAGE_ID, META_PAGE_ACCESS_TOKEN, META_IG_USER_ID (see README, Phase 6). Add the new names to your .env.example (it was not in the zip I received, so I did not touch it)
- [ ] Make the bot an admin of your Telegram channel
- [ ] Actions > "Social posting" > Run workflow > dry-run. Read the Summary and open the social-preview download. Check: supplier watermark or logo on the pictures, Bengali caption quality, prices. Send me the Summary text and a picture or two
- [ ] Then switch posting on in /admin/social (Telegram only for a day or two), and add Facebook and Instagram after that
- [ ] Meta: Page access token (long-lived) with the permissions listed in the README; app in Development mode is enough for your own Page and Instagram

## Phase 7: Comment and Messenger bot

Code (done):
- [x] Migration 0008_bot.sql: conversations get state (order flow), state_version (guards two messages at once), last_inbound_at, handoff_reason, handoff_at, needs_attention, last_product_id, welcomed_at; new tables `bot_events` (queue, unique event_key, send_state) and `bot_comments`; app_settings row `bot` (starts OFF); functions `bot_claim_events` (skip locked; work left over 10 min is put back, or marked uncertain if a reply was already going out) and `bot_prune` (deletes old messages, comments, finished events, empty conversations). Server only (RLS on, no policy, functions only for service_role)
- [x] Webhook (src/app/api/meta/webhook/route.ts): GET answers Meta's subscription check; POST checks X-Hub-Signature-256 with the app secret (Web Crypto, constant-time), refuses everything when the secret is missing (503), caps the body at 512 KB, parses (src/lib/bot/parse.ts: Messenger texts, quick replies, buttons, pictures, echoes; Facebook comments; Instagram comments; the Page's own comments and messages are skipped), writes to the queue, answers 200 only after the write (500 otherwise, so Meta resends), then works on at most 2 new events after the response (waitUntil)
- [x] Comments (src/lib/bot/comments.ts): off switch, 24 hour age limit, replies inside a thread left to a person, no-words and spam patterns skipped, AI sort with keyword fallback, price/stock/order/complaint answered through the Phase 5 `comment_reply` task with database facts and the product link, other and spam not answered. Limits per hour, per day (whole page) and per person per day (2). Variety: 3 template wordings per kind, the first not used recently is chosen, the AI is shown recent replies, an AI reply equal to a recent one is swapped for a template. Complaints always alert Telegram
- [x] Messenger (src/lib/bot/messenger.ts, flow.ts, text.ts): greeting menu, product by link, code or name (several matches: pick from a list), price, stock and in-stock options straight from the database, delivery charge from config/shipping.json, order flow (options, quantity, name, mobile, district in Bengali or English with all 64 districts, thana, address, summary, yes) through the same `submitOrder` as the website with a fixed idempotency key and expectedTotal; cancel at any step; 3 wrong answers or 2 not-understood messages hand over to a person; price changed, out of stock and rate limit are explained; any other refusal hands over with every detail in the Telegram alert. Conversation state is saved first with a version check (a second message at the same moment waits and tries again), then the reply goes out. Replies are sent only within 23.5 hours of the customer's last message and at most 12 bot messages an hour per person
- [x] Hand-over: asked for a person, complaint, stuck, order problem: the bot goes quiet for that person, Telegram alert, "Needs you" in /admin/inbox. A message typed by a person in the Page inbox (the echo has no bot mark, and is not within 30 seconds of a bot message) pauses the bot too. Resume bot, Take over, Mark as seen in the admin screen
- [x] Sending (src/lib/bot/graph.ts): Messenger Send API (RESPONSE, bot mark in `metadata`, quick replies cut to Meta's limits), Facebook comment reply (/{comment}/comments), Instagram reply (/{comment}/replies). Failures sorted as in Phase 6 plus window closed and person unavailable; a lost answer or a server error on a comment reply is "uncertain" and never sent again; tokens never appear in errors
- [x] Job (automation/bot/run.ts, workflow "Comment and Messenger bot", every 30 minutes): takes what the webhook left, retries, clean-up of data older than 60 days, report on the GitHub Summary page
- [x] Admin: /admin/inbox (settings, status with missing secrets and queue, Needs you, Messenger conversations with readable threads, recent comments with category, state and reply, Dealt with); API /api/admin/inbox; "Inbox" in the menu. /api/health reports phase 7
- [x] Phase 5 fixes found by the new tests: the keyword sorter took "দর" inside "সুন্দর" for a price question and "কেমন আছেন" for a stock question; the reply check rejected its own template when a product name contains a number (Earbuds X-200)
- [x] Tests: 123 new unit tests (signature incl. an RFC 4231 vector, parser, text and district reading, settings, Graph sending with a fake transport, order flow checked against the real order validation, comment and Messenger handlers with an in-memory database, queue, admin summary). Whole suite 381 pass; the 3 failing tests are the same as before (they need the satori, sharp and sanitize-html packages, which this sandbox does not have). New files type-check clean against stubs for the missing packages

Your steps (pending):
- [ ] Run 0008_bot.sql in Supabase SQL Editor (after 0007)
- [ ] Cloudflare secrets: META_APP_SECRET, META_WEBHOOK_VERIFY_TOKEN, META_PAGE_ACCESS_TOKEN, META_PAGE_ID, META_IG_USER_ID (see README, Phase 7); GitHub: the same Meta secrets already used by Phase 6
- [ ] Meta app: Webhooks callback `https://your-site/api/meta/webhook`, subscribe Page fields messages, messaging_postbacks, message_echoes, feed (and Instagram comments), subscribe the Page to the app, token permissions pages_messaging, pages_manage_engagement, pages_read_engagement, pages_show_list, instagram_manage_comments
- [ ] Start Meta App Review for pages_messaging and the others (and Business Verification if asked) now: in Development mode only people with a role on the app reach the bot
- [ ] Test with your own and a friend's account, with /admin/inbox still Off first (messages should appear there), then turn it On
- [ ] Add a line about customer messages, comments and AI providers to your Privacy Policy (Phase 8)

## Phase 8: QA, security, policies, launch

Code (done):
- [x] Migration 0009_hardening.sql: table `rate_limits` and function `rate_limit_hit` (fixed window, one atomic upsert), `maintenance_prune` (ai_runs 30 days; sync_runs and finished social_posts 90 days; expired rate limit rows; queued posts never), the `uptime` row in app_settings, execute rights for the new functions only for service_role, and the three trigger functions (`set_updated_at`, `log_order_status`, `track_out_of_stock`) no longer callable through the public API (they were). Run on PostgreSQL 16 twice with no error; 47 new SQL checks pass; the Phase 4 and 5 SQL suites still pass on top of it.
- [x] Rate limits (src/lib/rate-limit.ts, rate-limit-server.ts): /api/orders 30 per hour per address; /api/track 60 per 10 minutes per address and 15 per hour per order number; /api/account/claim 30 per hour per address and 15 per hour per order number; /api/cart/validate 240 per minute per address. The address is Cloudflare's cf-connecting-ip (a made-up x-forwarded-for is ignored; without the header the address limit is skipped); IPv6 counts by /64; the key stored is a keyed hash, never the address or the order number. If the counter fails the request goes through. 429 with Retry-After in the error shape the screens already show
- [x] Request bodies are read in pieces and counted in bytes (Bengali is 3 bytes a letter), so a body without or with a false Content-Length cannot fill memory; invalid UTF-8 is refused
- [x] Security headers (src/lib/security-headers.ts, wired in next.config.ts): CSP (default-src self, object-src none, base-uri self, form-action self, frame-ancestors self, connect-src self + your Supabase + analytics hosts only when switched on, img-src any https, script-src with 'unsafe-inline' because Next writes inline scripts, no unsafe-eval), HSTS (no includeSubDomains, no preload), nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy, COOP
- [x] Indexing switch: NEXT_PUBLIC_SITE_INDEXABLE=true (Build variable) turns on indexing, robots.txt and the sitemap; anything else keeps the site hidden (was hard-coded false). The sitemap now lists the five policy pages. Home page got a canonical link
- [x] Policy pages: /delivery, /returns, /refund, /privacy, /terms from config/policies.json (contact, delivery times, return window, change-of-mind, refund days, "confirmed by owner") and config/shipping.json (fees). Footer column "Help & policies" with the contact lines that are filled in, checkout line "By placing your order you agree to ...". The Privacy Policy states retention from one constant (RETENTION in src/lib/policies.ts) and a test compares it with the SQL and the bot job; Pixel and Cloudflare sentences appear only when those are switched on
- [x] /api/health: public answer is ok, database, time (503 when the database cannot be reached); integrations and last sync only with `Authorization: Bearer <HEALTH_TOKEN>` (16+ characters, constant-time compare)
- [x] Analytics (src/lib/analytics.ts, components/Analytics.tsx): Meta Pixel and Cloudflare Web Analytics, each only if its NEXT_PUBLIC_ variable is set and valid (digits only / 32 hex, because the value is written into a script); never on /admin; PageView on in-site navigation; ViewContent, AddToCart (also for Buy Now), InitiateCheckout (once per visit), Purchase (once per order per tab); payloads hold ids, counts and money only
- [x] Uptime (automation/uptime, workflow "Uptime check", every 15 minutes): /api/health must say ok and database, home must answer 200, failures retried 3 times 10 s apart; one Telegram alert when it goes down, a reminder every 6 hours, one message when it is back; the run fails (red) while down. State in app_settings "uptime"; if the database itself is down, at most one alert every 3 hours
- [x] Backup (workflow "Database backup", Fridays 21:40 UTC, plus run by hand): pg_dump of schema public (custom format), checked with pg_restore --list for the main tables, AES-256 gpg with BACKUP_PASSPHRASE, kept 30 days as an artifact, Telegram message if it fails. The commands (dump, list, encrypt, decrypt, restore into an empty database) were run by hand on PostgreSQL 16 and the data came back. README has the restore steps (including the pg_trgm extension and the two Storage buckets, which a public-schema dump does not hold)
- [x] Clean-up (automation/alerts/maintenance.ts, part of the 3-hourly alerts job): pictures of old finished social posts are removed from Storage, then maintenance_prune runs; problems are logged and never stop the alerts
- [x] `npm run launch:check -- [address] [--launch] [--local] [--expect-indexable]`: settings check (policy confirmed, contact set, https site address, analytics, Telegram, HEALTH_TOKEN) plus 17 pages and endpoints: html checks (lang, viewport, title, description, one h1, canonical, noindex matching the switch, img alt and size, rel=noopener, no http resources, JSON-LD parses), headers, robots.txt and sitemap against the switch, /api/health not leaking, /api/admin/* answering 401. Findings it made: home had no canonical link, and /cart, /checkout, /account showed no h1 until the browser had loaded (both fixed)
- [x] Colour contrast of every text/background pair the design uses is tested against WCAG AA 4.5:1 (all 13 pass)
- [x] Fixes found on the way: a lint warning in comments.test.ts; the Phase 3 and 4 end-to-end scripts expected the old health answer (updated) and Phase 3's needed fixtures that were not in the repo (tests-extra/e2e/seed.sql added)
- [x] Tests: 470 unit tests pass (76 new: rate limit and IPv6, stream-capped body, security headers, health, policies config and retention, analytics, uptime, maintenance, page checks, readiness, contrast), 41 browser tests (12 new), SQL 47 new checks, end-to-end Phase 3 72 of 72, Phase 4 111 of 111, Phase 8 82 of 82 plus launch:check with 0 failures (also in a launch setup: indexing on, pixel and Cloudflare analytics on, policies confirmed, strict mode: 0 failures, 0 warnings). Build passes; the Cloudflare build (npm run cf:build) passes and the Worker is 1.34 MiB gzip (limit 3 MiB)

Your steps (pending), in this order:
- [ ] Run 0009_hardening.sql in Supabase SQL Editor (after 0008)
- [ ] Fill config/policies.json (contact: at least one; delivery times, return days, refund days, change of mind), read the five pages, have them checked by a lawyer, then set confirmedByOwner to true. The wording is my proposal, not yours, and I did not check what Bangladeshi consumer or digital commerce rules require for your business
- [ ] GitHub secrets SUPABASE_DB_URL (Session pooler connection string) and BACKUP_PASSPHRASE (16+ characters, keep a copy elsewhere); repository variable PG_MAJOR only if your Supabase Postgres is newer than 17
- [ ] Cloudflare: runtime secret HEALTH_TOKEN (and optionally RATE_LIMIT_SECRET); build variables NEXT_PUBLIC_META_PIXEL_ID and NEXT_PUBLIC_CF_ANALYTICS_TOKEN if you want them; redeploy
- [ ] Run "Database backup" and "Uptime check" by hand once from GitHub Actions; open one backup with the README steps. Add UptimeRobot on /api/health as the main monitor
- [ ] Soft launch while the site is still hidden: one real order from your own phone through the whole path (README, Phase 8, step 7), then cancel it
- [ ] Real Lighthouse runs (README step 8) on a phone-sized view of home, category, product and checkout; send me any score under 90 with the reasons
- [ ] `npm run launch:check -- https://your-site --launch` until it shows 0 failed
- [ ] On the day: set NEXT_PUBLIC_SITE_INDEXABLE=true, redeploy, run launch:check with --expect-indexable, add the site to Google Search Console and submit /sitemap.xml
- [ ] Meta App Review for the Phase 7 bot (pages_messaging etc.) is still the long pole; start it before launch

## Not verified yet (be aware)

- The database write path has not been run against a real Supabase project. It is type-checked, but the first real run may reveal small fixes.
- Supplier fields not in the docs screenshots: where last_page sits (several places are checked), whether a stock quantity exists (auto-detected), what status 3 means, category id to name mapping (names known from your dropdown screenshot, ids not), variant names, the thumbnail_img folder (ignored; the main image is used instead).
- Supplier order form needs: phone (11 digit), name, address, district, thana/upazila, notes, products. Phase 3 checkout now collects all of these. District comes from our list of 64 (English spelling) and thana/upazila is typed by the customer, so Phase 4 must map them to the supplier's own choices.
- Supplier images are assumed to live on the same domain as the API (override with SUPPLIER_IMAGE_BASE_URL).
- The supplier may block requests from GitHub's servers. If the dry run gets HTTP 403, tell me and we will use another route.
- Phase 2: the storefront was tested only against a mock Supabase (my own imitation of its REST API). Real behaviour of the search filter (name/code contains each word), exact product counts, price sorting and the 0003 view is unconfirmed until it runs on your project.
- Phase 2: no real product images or real descriptions were seen, so the layout may need small fixes (image shapes, long names, table descriptions).
- Phase 2: not opened on a real phone browser. Layout was built mobile-first but not eyeballed.
- Phase 3: Supabase Auth was never run against a real Supabase project. In the browser, sign up, sign in, sign out, the password reset email and the reset link were not exercised at all (only the server side check of a sign-in token was tested, with a stand-in). They depend on your dashboard settings (see Your steps).
- Phase 3: nothing was seen on a real phone or real browser: the layout of cart, checkout and account, keyboard behaviour, the district drop-down. Only a simulated browser (jsdom) ran the flows.
- Phase 3: a real Telegram message was never sent (the sandbox has no access to Telegram); only the message text and the failure path were tested.

- Phase 4: the admin sign-in was not run against a real Supabase project (only the server's token check, with a stand-in), so a real session, refresh and sign-out in a browser are unconfirmed.
- Phase 4: the GitHub Actions schedule never ran on GitHub. The alert job itself was run for real against a stand-in Telegram, and a real Telegram message was never sent.
- Phase 4: the supplier sheet is my guess at what Mohasagor's order form needs. In particular "Cash to collect" assumes the supplier collects your total (products + your delivery fee) from the customer. Check this against their form and tell me what differs.
- Phase 4: district and thana are passed as the customer typed them; the supplier's own choices may be spelled differently, so you may need to adjust when typing them in.
- Phase 4: profit ignores anything you do not enter (the supplier's delivery charge, packaging, ad spend). Enter the delivery/other cost on each order, otherwise profit looks higher than it is.
- Phase 4: nothing was seen on a real phone. The admin screens are built mobile-first but not eyeballed.

- Phase 5: nothing in the AI router has been called against a real provider yet (the sandbox cannot reach them). Request and response shapes follow each provider's documented format and were tested against stand-ins, so the first real run may need small fixes (the "AI providers check" workflow is for exactly that).
- Phase 5: model names are my best current choice from the providers' own pages in November 2026 and will drift: gemini-flash-latest (an alias, so it follows Google's newest Flash; confirm it is on your free tier), openai/gpt-oss-120b on Groq (llama-3.3-70b-versatile was shut down for free users on 16 Aug 2026), openrouter/free (OpenRouter picks a free model itself; quality varies and it may not answer Bengali well), @cf/google/gemma-3-12b-it on Workers AI (chosen for multilingual ability and low neuron cost). Gemini and OpenRouter free models may use your prompts for training: product text only, no customer data goes in the caption task, but comment text goes in the Phase 7 tasks
- Phase 5: Bengali quality of free models was not judged. The checks only guarantee form (language share, numbers, no emoji), not good wording. Read real captions before turning on automatic posting (Phase 6)
- Phase 5: migration 0006 was not run on a real PostgreSQL (the sandbox had no database this time); only its syntax was checked. It is small (two columns, two indexes, one table). The database store was tested with a fake client, not a real Supabase project
- Phase 5: the router is used by the Phase 6 posting job for captions (Phase 7 will use it for comment replies)

- Phase 6: nothing was posted to a real Telegram channel, Facebook Page or Instagram account (the sandbox cannot reach them). The request shapes follow Telegram's and Meta's documentation and were tested against stand-ins that behave like them (the Graph stand-in even fetches the picture address, as Meta does), so the first real post may need a small fix. Meta's Graph API version v26.0 is the current one according to articles dated August 2026; check it in your Meta app and set the repository variable META_GRAPH_VERSION if it differs. Meta's permission names and Instagram's rules (professional account linked to a Page, picture must be JPEG, public address, caption up to 2,200 characters) were taken from Meta's documentation and articles, not tried on your accounts
- Phase 6: the picture upload to Supabase Storage was not run for real (the end-to-end run replaced it with an in-memory stand-in); it uses the standard storage upload, so a wrong bucket or policy would show on the first run. The bucket is created by 0007 and is public
- Phase 6: the GitHub Actions workflow never ran on GitHub. Satori reads its fonts from node_modules/@fontsource at run time (it worked here with the same Node and package versions)
- Phase 6: the supplier's real photos were never seen, so I cannot say whether they carry a watermark, what shapes they have, or how product names look (long, Bengali, mixed). The dry run exists for exactly this. The picture shows the photo whole on white, so odd shapes will leave white margins
- Phase 6: real AI captions were never produced (no key reached a provider). The end-to-end checks used the template caption, so the quality of the Bengali wording is still unjudged. Read the dry-run captions before switching posting on
- Phase 6: /admin/social was not seen on a real phone, and Retry and Skip were tested only with a stand-in server and in jsdom
- Phase 6: 9:16 pictures are drawn but Stories are not posted. Only feed posts go out. Comments on those posts get no automatic reply yet (Phase 7)
- Phase 6: GitHub's schedule is not exact: a run can start up to about half an hour late, and a run that GitHub skips under load is simply missed (the next one picks up; the per-day limit is not "caught up")
- Phase 6: because a failed retry or a lost answer cannot be told apart from a slow success with certainty, a very rare double post is possible for Telegram and Facebook after a server error (5xx), which is retried. Instagram's publish step is treated as uncertain and never retried
- Phase 6: the migration check of Phase 5's 0006 is now real: 0006 was run on PostgreSQL 16 in this phase (the note above, that only its syntax was checked, no longer applies)

- Phase 7: nothing was sent to or received from real Meta (the sandbox cannot reach it). Webhook body shapes, the Send API, comment reply endpoints and error codes follow Meta's documentation and were tested against stand-ins, so the first real run may need a small fix. Specifically unconfirmed: that `message_echoes` carries back the `metadata` mark we put on bot messages (this is how a person's reply in the Page inbox is told apart from the bot's; if it does not, every echo looks like a person and the bot would pause after its own first reply, and you would see "You replied from the Page inbox" on conversations you never touched: tell me), the exact error codes for the closed 24 hour window and unavailable users, and that the comment `post_id` Meta sends equals the id Phase 6 stored for Facebook posts (the link from a comment to its product depends on it; Instagram uses the media id)
- Phase 7 (update in Phase 8): migration 0008 HAS now been run on PostgreSQL 16 (alone, twice, and under 0009; all 22 tables have row level security). What follows about the bot store still holds: it was never run against PostgREST. Original note: migration 0008 was NOT run on a real PostgreSQL (the sandbox has no database this time and no SQL parser); I re-read it by eye and fixed one construct (RETURN QUERY with an UPDATE must go through a WITH). The Supabase store (src/lib/bot/store.ts) was type-checked against a loose client and never run against PostgREST, so a wrong column or filter would show on the first real run. The end-to-end harness of Phase 6 (tests-extra) was not extended for the bot
- Phase 7: `waitUntil` from @opennextjs/cloudflare was not run on a real Worker. A Worker has a limited number of outgoing calls per request, and each event costs several (database, AI, Meta), so the webhook handles only 2 new events per delivery and the rest wait for the GitHub job (up to about half an hour). If you see many events stuck, tell me and we will move the work to a Cloudflare Queue or Cron Trigger
- Phase 7: the bot's Messenger wording and Bengali district reading were never tried by a real customer. Keyword rules decide most messages; the AI is asked only when they find nothing. Real customers will write things I did not think of: read the first conversations in /admin/inbox and send me what went wrong
- Phase 7: AI quality for comment sorting and replies is unjudged (no key reached a provider), and Messenger prices and stock are written by code, not the AI, on purpose
- Phase 7: /admin/inbox was not seen on a real phone. Customers are shown only as "Customer …1234" (the end of the Messenger id); the bot never asks Meta for a name
- Phase 7: Instagram direct messages are not handled (only Instagram comments), stories replies are not handled, and hiding spam comments is not done
- Phase 7: GitHub's schedule is not exact (see Phase 6); the job only matters for leftovers

- Phase 8: no real Lighthouse run (the sandbox has no browser). Instead: HTML and header checks, a contrast test of the design colours, image size and alt checks, and the Worker size. Real scores, and what a phone shows, are unknown until you run it
- Phase 8: the Content-Security-Policy is checked as a header, not in a real browser. A wrongly missing host would silently block one feature (for example sign-in if your Supabase address is a custom domain that was not set at build time, or a Meta Pixel call). Watch the browser console on the first real session of sign-up, checkout and a product view with the pixel on
- Phase 8: the Meta Pixel and Cloudflare beacon were checked only in a simulated browser and in the CSP; whether Events Manager receives the events, and whether Meta needs domain verification before ads, is unconfirmed
- Phase 8: the Uptime check and Database backup workflows never ran on GitHub. The backup commands were run by hand with PostgreSQL 16's tools; the real pg_dump on GitHub must be at least your Supabase Postgres version (PG_MAJOR, default 17), and it must use the Session pooler address. The Telegram messages of both were tested against a stand-in only (uptime) or not at all (backup failure notice, plain curl)
- Phase 8: rate limits ran against a real database function through PostgREST, but not on a real Cloudflare Worker: that cf-connecting-ip is present and the only address you can trust there is Cloudflare's documented behaviour, not something I saw
- Phase 8: a limit by network address can block a whole shared mobile network if many customers on it order at once (30 an hour). The numbers are in src/lib/rate-limit.ts; a blocked customer can be freed by deleting rows from rate_limits
- Phase 8: the policy pages are a draft of the owner's terms, not legal advice (see Your steps)
- Phase 8: the clean-up of Storage pictures was tested for its path logic only; the real remove call against Supabase Storage never ran

## Decisions

- Brand: MIx Shop BD, Deep Emerald (#0B5D4B)
- Hosting: Cloudflare (free subdomain for now), database Supabase
- Images: WebP at sync time, Supabase Storage (free 1 GB; if full, switch to Cloudflare R2 or set MIRROR_IMAGES=false)
- Price: selling = reselling_price minus 10, rounded down to end in 9 (560 becomes 549); struck-through price 20-30% above reselling_price, ending in 9, fixed per product; never at or below cost; can be switched off with SHOW_COMPARE_AT=false
- Note: a struck-through price that was never a real price can count as misleading advertising; keep it switchable
- Phase 7: Messenger prices, stock and the order steps are written by code from the database, never by the AI (a wrong price in a chat is worse than a stiff sentence); the AI only sorts messages the keyword rules cannot sort. Comment replies do use the AI (Phase 5 `comment_reply`), but are checked and fall back to templates
- Phase 7: the webhook stores first and answers 200 after, so a database outage gives Meta a 500 and Meta resends; a reply that may already have gone out is never sent twice (send_state, "uncertain")
- Phase 7: orders through Messenger use the website's own order code and rules (5 per hour per phone, price check, stock check) and notify Telegram like any order; cash on delivery only
- Phase 7: the bot never asks Meta for a customer's name, so no profile data is stored beyond the Messenger id; data is deleted after 60 days
- Phase 8: rate limits live in the database (a Worker keeps no memory between requests); the per-address numbers are generous because mobile networks share addresses; the strict limit is per order number
- Phase 8: the CSP keeps 'unsafe-inline' for scripts on purpose (a nonce setup needs middleware that could not be tested on Cloudflare here); everything else in it is enforced
- Phase 8: the public health answer is minimal; details need HEALTH_TOKEN
- Phase 8: analytics are optional and off by default; the Privacy Policy changes with them; no events carry personal data
- Phase 8: policy facts are in config/policies.json and a test refuses to ship them silently confirmed (confirmedByOwner starts false, and launch:check fails on an indexable site with unconfirmed policies)
- Phase 8: backups are weekly, encrypted, kept 30 days in GitHub (Supabase free has no downloadable backups); only the public schema (users of Supabase Auth are not in it)
- Phase 8: still no page cache: pages render per request so prices and stock are always current; Worker is far below its limit
- Admin controls is_visible; the sync only controls is_discontinued and in_stock
- Delivery rule: typecheck + lint + test + build, then one full zip per phase
- Storefront language: English (same as the placeholder). Bengali UI text is not part of Phase 2
- Pages render on every request (no page cache), so new products and price changes show at once. Phase 8 looked at caching and left it out (see the Phase 8 decision)
- Product and category pages have no loading file on purpose, so an unknown address returns a real 404 (not a soft 404). Only /shop and /search show a skeleton
- Out-of-stock products stay listed, after the in-stock ones, with an "Out of stock" badge (until the Phase 4 rule hides them: after 3 days by default, changeable in Settings. The plan said "auto-hide when out of stock"; set the days to 0 for that)
- Search results are noindex; sitemap is empty and robots.txt blocks everything until NEXT_PUBLIC_SITE_INDEXABLE=true is set as a Build variable
- Payment in Phase 3: cash on delivery only. The database already has bKash, Nagad and card for later
- Delivery fee (confirmed by the owner): 60 inside Dhaka (district Dhaka only), 120 outside, from config/shipping.json; no free-delivery rule yet. A change needs a redeploy
- Order numbers: MSB-1001 and up. Customers can order as guests; accounts are optional (email + password through Supabase Auth)
- An order is never linked to an account because the phone number matches (the number is not verified). It is linked only when placed while signed in, or when the customer adds it with its number + phone
- Tracking needs the order number and the phone number; it shows first name, thana and district only
- Limits: 10 of one item, 20 lines per order, 5 orders per hour per phone number
- The cart lives in the browser only (not shared between a customer's devices)
- Buy Now adds to the cart and opens checkout, so it is the same as Add to Cart followed by checkout
- Coupons are not part of Phase 3 (the coupons table exists)
- No confirmation email or SMS yet: you get a Telegram alert, the customer sees the order number on the confirmation page

- Admin: one role (admin). The list is the admin_users table, changed only with SQL in Supabase. Admin screens are fetched after sign-in, never server-rendered with data
- Order status moves are forward-only plus cancel or return; there is no "undo". A wrong tap is fixed in the Supabase Table Editor (the trigger records it in the history)
- The "Message to the customer" on a status change is visible to the customer on /track. The "Internal note" is never shown to them
- Profit: product margin + delivery fee collected - delivery/other cost entered per order; delivered counts as earned, open as expected; orders are grouped by the day they were placed
- Late-order limits (defaults): New 12 h, Confirmed 24 h, At supplier 72 h, Shipped 168 h. Each problem is alerted once per step of an order
- The stock rule and the alert job run together every 3 hours (GitHub Actions), and also when you save Settings or use the stock endpoint
- Supplier ordering stays manual (queue + copy sheet) until an order API exists; the sheet's fields are what an API call would use

- AI (Phase 5): order Gemini, Groq, OpenRouter, Cloudflare Workers AI, template, all free tiers, all in config/ai-providers.json (no code change to reorder, switch off or add)
- AI: a rate limit never retries the same provider; timeouts and server errors retry; a provider is paused by failures but not by answers that failed the checks
- AI: the template is also checked; if it fails (for example no price), the result says so and the caller must not post
- AI: captions never mention "the old price"; a discount is stated only if the caller passes a discount percent. Replies may state a price only from the database and never promise refunds, delivery times or free delivery
- AI: the 25 s total budget keeps web replies (Phase 7) from hanging; scheduled jobs (Phase 6) can pass a different config
- AI: logs are kept in ai_runs without the prompt or the answer text (no customer comments stored by the router)

- Social (Phase 6): posting starts OFF and Telegram-only; you turn it on in /admin/social after reading dry-run output
- Social: the on/off switch, posts per day, repeat gap and platforms are in the database (/admin/social, no deploy); picture shapes, hashtags, retry rules, discount display and edge crop are in config/social.json
- Social: one new product per run goes to every platform that is on; "today" means the Bangladesh day; a product is not repeated for N days (default 14); the same product is never posted twice a day on a platform
- Social: a failed post is retried only if the product is still in stock at the same price; a lost answer is never retried (uncertain: a person checks)
- Social: the discount badge, the struck-through price and any mention of a discount in a caption follow one switch (showDiscount); when off, discounts also stop influencing which product is chosen
- Social: Facebook and Instagram use the Page access token in an Authorization header, never in the address

## Open items and risks

- Mohasagor order, stock, variant endpoints not found by you; Phase 4 will use semi-automatic ordering unless they appear
- Worker size limit (3 MiB gzip on free plan) watched every phase
- Supabase free projects pause after inactivity; the scheduled sync keeps it active
- Meta app stays in Development mode until App Review. In Development mode the Phase 7 bot only hears people who have a role on the app, so real customers need App Review for pages_messaging (and likely Business Verification) before launch. It takes time: start early
- The site stays noindex until you set NEXT_PUBLIC_SITE_INDEXABLE=true; do that only after the launch steps in Phase 8
- The policy pages exist but are my proposal until you confirm them (config/policies.json); the contact details are empty until you fill them
- Bengali search uses plain text matching; spelling variants will not match. A better search can come later if needed
- Without Telegram set up you learn about new orders only by opening /admin (the dashboard and inbox show them). Set TELEGRAM_BOT_TOKEN and TELEGRAM_ADMIN_CHAT_ID so you are told
- Customers get no message after ordering. If they lose the order number they cannot track it (an account or a later email/SMS step fixes this)
- Fake or prank cash-on-delivery orders are a known problem. The 5-per-hour limit per phone and the Phase 8 rate limits help a little. Still not built: phone verification and a list of blocked numbers
- Supabase's built-in email sender is limited to a few emails an hour; password reset and sign-up emails need your own SMTP before launch
- Planned for Phase 3 in Mix_Shop_bd.md but not built: coupons, bKash/Nagad manual payment with TrxID check, wishlist, return requests, and a cart drawer (there is a cart page). The database has tables for coupons and payment methods already. Tell me which of these you want and when
- Admin sign-in is email + password only. Use a strong password. Two-step sign-in (Supabase MFA) was not built in Phase 8; turn it on in the Supabase dashboard for your admin account if your plan offers it
- GitHub switches off scheduled workflows after about 60 days with no activity in the repository. If alerts stop, open Actions and enable them again
- The alert job reads the late-order limits from Settings; if you set a limit very low (1 hour) you will get many alerts at once
- AI free tiers change often and can be cut without notice (Gemini cut its free quota in Dec 2025 and removed Pro from free in Apr 2026). The "AI providers check" workflow and /admin/ai show it quickly; a dead model shows as FAILED (config) in the check and as Paused in the admin
- ai_runs, sync_runs, finished social_posts (with their pictures) and expired rate limit rows are now cleaned up every 3 hours (30 and 90 days)
- OpenRouter free models: 20 requests a minute and 50 a day (1000 after buying $10 of credit), and a negative balance blocks even free models
- Cloudflare Workers AI free: 10,000 neurons a day for all models together; the fallback may run out on a busy day
- Pictures of finished social posts older than 90 days are removed with their rows (Phase 8); product pictures are never touched
- A Meta Page token can expire or be revoked (password change, role change, app change). Posting then stops and you get one Telegram alert; renew the token and update the GitHub secret
- Supplier photos may carry a watermark or another shop's logo; posting them under your name could be a problem. Check in the dry run, use image.cropEdgesPercent if it sits at an edge, and consider asking the supplier whether the photos may be used
- Posting the same pictures and descriptions as every other reseller of the same supplier gives no advantage and Facebook may reduce its reach; the AI caption rewrite helps only a little
- bot_events, bot_comments, messages and conversations hold customer text. The job deletes data older than 60 days (bot_prune), and the Privacy Policy (Phase 8) now says what is kept, why, and that comment and some Messenger text goes to the AI providers; if you change the AI providers in config/ai-providers.json, update the list in src/app/privacy/page.tsx
- Instagram direct messages, story replies and hiding spam comments are not built. Ask if you want them
- A person's reply typed in the Page inbox pauses the bot for that customer only if Meta sends the echo with our mark intact (see Not verified). Until you have seen it work, press Take over in /admin/inbox when you step into a conversation

## Phase 9: Rebrand to MELVORA BD, logo, PWA

- [x] Name changed from MIx Shop BD to MELVORA BD in the site, policy pages, AI prompts, Messenger bot, social posts and hashtag (MelvoraBD), alerts, README and tests. BOT_METADATA ("mixshop-bot") is kept on purpose so older bot messages are still recognised
- [x] Package and Worker name is now melvora-bd (wrangler.jsonc). Cloudflare treats this as a new Worker: set the variables, secrets and domain again on it, or keep the old name in wrangler.jsonc to stay on the old Worker
- [x] Logo: traced from your PNG into public/brand/logo.svg (navy) and logo-white.svg. It is a trace of a 292 px picture, so edges are close but not perfect; send a larger or vector file to replace it
- [x] Brand colour changed from emerald to the logo navy #001D6B (globals.css, theme colour, social post pictures)
- [x] Header and footer show the logo; social post pictures carry the white logo
- [x] PWA: src/app/manifest.ts, icons (192, 512, maskable, Apple touch, favicon), public/sw.js, public/offline.html, public/_headers, PwaRegister and an Install app button in the footer (iPhone gets a Share > Add to Home Screen hint)
- [x] Service worker keeps only the logo, icons and built script/style files. Pages, prices, stock, cart, checkout, account, admin and API are never stored
- [x] Checks: typecheck, lint, 475 unit tests (4 new in src/lib/pwa.test.ts) and build pass; built app served the manifest, worker, offline page and icons
- [ ] Not verified: install on a real phone, and that Cloudflare applies public/_headers to sw.js (if the worker looks stale after a deploy, check the response headers of /sw.js)
- [ ] Update NEXT_PUBLIC_SITE_URL and the GitHub secrets if the address changes with the new name

## Phase 10: Own product content (English title, English and Bengali description)

- [x] Migration 0012_seo_content.sql: products get seo_title, seo_meta_description, seo_description_en, seo_description_bn and bookkeeping (source hash, provider, attempts, last error). `public_products` now returns the AI title as `name` (supplier name when there is none) and the three text fields at the end. Private `seo_content_queue` view (service role only) lists products with no content or changed supplier text (md5 of name + description)
- [x] AI router: tasks can attach pictures (`images`), sent only to providers with `"vision": true` (Gemini); other providers get the text alone. `OutputSpec.check` for field-by-field rules
- [x] Task `product_content` (src/lib/ai/product-content.ts): JSON with title, meta_description, description_en, description_bn. Checks: English title (3+ words, not capitals), English meta and description, Bengali share of description_bn at least 60%, only numbers from the supplier text, no promises or quality claims, no HTML, links or shop name. No template: no good answer means the product keeps the supplier text
- [x] Job `npm run seo:content` (automation/seo): picks from the queue (in stock first, newest first), sends the main photo shrunk to 768 px, writes the result, 5 s between products, stops after 3 unreachable answers in a row without blaming products, 3 failed answers on the same supplier text pause a product. Flags: --dry-run, --limit, --product, --retry-failed. Workflow "Product content" every 4 hours, 30 products per run
- [x] Storefront: product page shows the English text, then the Bengali text (`lang="bn"`); meta description, Product schema and page title use the new text. Pages without content, and databases without migration 0012, behave as before
- [x] Tests: 27 new (task checks, picture requests, router fallback to text only, text blocks, job flow with a fake store and fake AI, hash matching the database md5). Whole suite 544 pass, typecheck, lint and build pass
- [ ] You: run migration 0012, add a Gemini key, run the workflow in dry-run and read the texts before switching to write
- Not verified: no real provider was called (the sandbox cannot reach them), so Bengali quality and whether `gemini-flash-latest` accepts the picture request on your plan are untested. The migration was not run on a real PostgreSQL this phase
- Not done: search still matches the supplier name only (the `search` column is built from `name`); the Messenger/comment bot and the supplier order queue keep showing the supplier name; there is no admin screen to edit or lock a generated text (edit `products.seo_*` in Supabase; a regeneration overwrites it when the supplier text changes)

## Phase 11: Multi-supplier (DropbazarBD)

Code (done):
- [x] Migration 0013_multi_supplier.sql (the version you ran: suppliers with slug, auto_order, supplier_id on products, categories, sync_runs and order_items, and a supplier_orders table for the order phase). The sync looks the supplier id up by slug. Checked on real PostgreSQL 16 after 0001-0012, twice; old rows become Mohasagor; same supplier ids in two suppliers coexist
- [x] Sync adapters (automation/sync/adapter.ts): Mohasagor unchanged, DropbazarBD new. `--supplier=` flag, default mohasagor. Missing/vanished products, discontinue guard and image mirror work per supplier
- [x] DropbazarBD reader: Bearer token, per_page 100, paging read from several possible places, empty page ends the read, an API that ignores the page number is caught, 429/5xx retried, 401/403 explained, success=false is an error
- [x] Price from price (cost) and suggested_price; highest option price counts as cost; per-option stock kept; Mohasagor's status list never applies to DropbazarBD; slugs tagged (name-db42)
- [x] Categories per supplier; the same visible name in two suppliers shares one shop category; unnamed ones hidden but labelled with DropbazarBD's own name; dry run prints a ready-to-paste config
- [x] Dry run also asks the live API for a product detail, the category tree and the wallet and prints only their shapes
- [x] Order sheet splits an order by supplier (badge per item, warning, products total per supplier)
- [x] Workflow: supplier choice, both suppliers on schedule, one failing does not stop the other
- [x] Tests: 40 new (DropbazarBD reader and normalizer, category planner, adapter, sheet). End to end: real sync runs against PostgreSQL 16 + PostgREST with a stand-in DropbazarBD API and Mohasagor API (create, unchanged rerun, quick never discontinues, full discontinues only that supplier's product)
- [x] Phase 11 B: placing orders by API (check = preview, send = place, cancel), status webhook, order status follows. Rules: confirmed COD only, all products DropbazarBD, cash amounts must match, thana chosen when unclear. Migration 0014 (webhook delivery ids). 19 new unit tests plus 22 end-to-end checks on real PostgreSQL 16 + PostgREST (stand-in DropbazarBD API): send, repeat send, 422, cash mismatch, mixed order refused, thana choice, cancel, late/duplicate/out-of-order webhook events, signature and duplicate-id handling in the real route handler
- [ ] Not done yet: orders split across two suppliers by API (delivery fee and discount share is a decision), prepaid orders by API, product-detail gallery and description (waiting for the dry-run shapes). The real DropbazarBD API has not been called: its preview/order response shapes and the variant key format are read from the docs only

Your steps (pending): see README, Phase 11 (SQL first, then key, deploy, dry run, categories, full run).

