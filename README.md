# MELVORA BD

Dropshipping storefront + automation. Stack: Next.js 15, Tailwind v4, Supabase, Cloudflare. Progress: see `progress.md`.

## Local run

```
npm install
cp .env.example .env.local
npm run dev
```

Verify before every delivery: `npm run verify` (typecheck, lint, build).

## Setup phase 0

1. Supabase
   - supabase.com এ নতুন project খুলুন (free plan)
   - SQL Editor এ `supabase/migrations/0001_init.sql` পুরোটা paste করে Run করুন
   - Project Settings > API থেকে URL, anon key, service_role key নিন
   - service_role key কখনো browser বা GitHub-এ রাখবেন না

2. GitHub
   - এই project একটা private repo তে push করুন

3. Cloudflare (Workers & Pages > Create > Import a repository)
   - Build command: `npm run cf:build`
   - Deploy command: `npx wrangler deploy`
   - Build variables: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - Runtime secrets: `SUPABASE_SERVICE_ROLE_KEY`, `SUPPLIER_*`, এবং বাকি `.env.example`-এর key গুলো
   - Dashboard-এর label বদলাতে পারে। Android/Termux এ `wrangler` চলে না, তাই dashboard এর Git integration ব্যবহার করুন
   - Deploy শেষে `https://<your-subdomain>/api/health` খুলুন: `ok: true` এবং `database: true` দেখালে Phase 0 শেষ (Phase 8 থেকে সবার জন্য শুধু এই দুটোই দেখায়; integration-এর বিস্তারিত দেখতে `HEALTH_TOKEN` লাগে, নিচে দেখুন)

4. Telegram: @BotFather এ `/newbot`, তারপর একটা channel বানিয়ে bot কে admin করুন
5. Meta: developers.facebook.com এ app খুলুন, Facebook Page ও Instagram Business account link করুন

## Phase 1: Supplier sync

Supplier থেকে product, image, description নিজে নিজে database-এ আসে। কোড `automation/sync/`, চলে GitHub Actions-এ (`.github/workflows/sync.yml`)।

1. Supabase SQL Editor-এ `supabase/migrations/0002_sync.sql` run করুন (0001-এর পরে)।
2. GitHub repo > Settings > Secrets and variables > Actions এ এই secrets দিন: `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPPLIER_API_BASE_URL`, `SUPPLIER_API_KEY`, `SUPPLIER_SECRET_KEY`, এবং চাইলে `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_CHAT_ID`।
3. প্রথমে Actions > Supplier sync > Run workflow > mode `dry-run`। এটা শুধু supplier পড়ে, কিছু লেখে না, তাই Supabase ছাড়া শুধু `SUPPLIER_API_KEY` ও `SUPPLIER_SECRET_KEY` secret দিলেই চলে। Run শেষে job-এর Summary পেজে দেখবেন: কতগুলো product, status-এর মান, আর প্রতিটি category/variant id-র পাশে কয়েকটা product-এর নাম।
4. ঠিক থাকলে mode `full` চালান। তারপর automatic: প্রতি ৪ ঘণ্টায় quick, প্রতি রাত ২টায় (Bangladesh) full।
5. Summary-তে category id-র পাশের product নাম দেখে supplier panel-এর category list-এর সাথে মিলিয়ে `config/categories.json` এ নাম বসান (GitHub-এ ফাইল edit করলেই হবে)। Variant একইভাবে `config/variants.json` এ। নাম না বসানো category লুকানো থাকে, নাম না বসানো variant customer দেখে না।
6. দাম (সব product-এ একই নিয়ম):
   - base = supplier-এর `reselling_price` (যেমন 560)
   - selling price = base থেকে 10 বিয়োগ, তারপর নিচের দিকে নামিয়ে শেষ digit 9 (560 হলে 549, 750 হলে 739)
   - struck-through দাম = base এর 20-30% বেশি, শেষ digit 9 (560 হলে 679 থেকে 729-এর মধ্যে)। প্রতিটি product-এর percentage ঠিক করা থাকে, sync-এ বদলায় না
   - selling price কখনো নিজের cost (`sale_price`) বা তার নিচে যাবে না, গেলে নিজে ঠিক করে নেয়
   - বদলাতে `.env` এর `PRICE_STEP_DOWN`, `SHOW_COMPARE_AT`, `COMPARE_AT_MIN_PERCENT`, `COMPARE_AT_MAX_PERCENT`
7. `/api/health` এ `lastSync` দেখে বুঝবেন শেষ sync কখন, কেমন হলো।

নিজের machine এ চালাতে: `.env.local` এ key বসিয়ে `npm run sync:dry`, `npm run sync:quick`, `npm run sync:full`।

Safety: API ব্যর্থ হলে বা অর্ধেক data এলে পুরোনো catalog অক্ষত থাকে। অনুপস্থিত product শুধু full run-এ, সম্পূর্ণ ও সুস্থ feed হলে discontinued হয়।

## Phase 2: Storefront

Customer-facing দোকান: home, shop, category, product page, search, SEO। কোড `src/app/`, `src/components/`, `src/lib/catalog.ts`।

1. Supabase SQL Editor-এ `supabase/migrations/0003_storefront.sql` run করুন (0002-এর পরে)। এটা category-wise product count-এর view আর কয়েকটা index বানায়। এটা না চালালেও সাইট চলে, শুধু product-হীন category-ও menu-তে দেখা যাবে।
2. Deploy করে `https://<your-subdomain>/` খুলুন। Product না থাকলে "Products are on the way" দেখাবে, Phase 1 এর full sync চালানোর পর product আসবে।
3. পেজ: `/` (home), `/shop` (সব product, sort + filter + page), `/category/<slug>`, `/product/<slug>`, `/search?q=...`, `/robots.txt`, `/sitemap.xml`, 404 পেজ।
4. Category menu-তে শুধু সেই category আসে যার নাম `config/categories.json`-এ বসানো আছে এবং অন্তত একটা দৃশ্যমান product আছে।
5. Search: প্রতিটি শব্দ product-এর নাম বা code-এর কোনো অংশের সাথে মিললে দেখায় (বাংলা শব্দও একই নিয়মে খোঁজে, আসল ডেটায় পরীক্ষা বাকি)।
6. Product page-এ variant ও quantity বাছাই করা যায়। Add to Cart / Buy Now Phase 3-এ চালু হয়েছে (নিচে দেখুন)।
7. সাইট এখনো `noindex`, `robots.txt` সবকিছু block করে, `sitemap.xml` ফাঁকা। Phase 8-এ `src/lib/config.ts`-এর `indexable` true করলে একসাথে চালু হবে।
8. দাম ও struck-through দাম Phase 1-এর নিয়মেই আসে; `SHOW_COMPARE_AT=false` দিয়ে sync চালালে struck-through দাম ও discount badge দুটোই চলে যায়।

`npm test` এখন `automation/` ও `src/` দুই জায়গার test চালায়।

## Phase 3: Cart, checkout, orders, account

Cart, checkout (cash on delivery), অর্ডার, order tracking আর customer account। কোড `src/app/` (পেজ ও `api/`), `src/components/`, `src/lib/`, আর `supabase/migrations/0004_orders.sql`।

1. Supabase SQL Editor-এ `supabase/migrations/0004_orders.sql` run করুন (0003-এর পরে)। এটা অর্ডার তৈরির function `create_order` বানায়। এটা না চালালে অর্ডার নেওয়া যাবে না।
2. ডেলিভারি চার্জ `config/shipping.json`-এ আছে: ঢাকার ভিতরে ৬০, বাইরে ১২০ (আপনার নিশ্চিত করা)। বদলাতে চাইলে ফাইলটা edit করে আবার deploy করতে হবে।
3. Supabase > Authentication > URL Configuration: Site URL-এ আপনার সাইটের ঠিকানা দিন, আর Redirect URLs-এ `https://<আপনার-সাইট>/account/reset` যোগ করুন (password reset-এর লিংক ওখানে আসে)।
4. Supabase > Authentication > Email: "Confirm email" নিয়ে সিদ্ধান্ত নিন। পরীক্ষার সময় বন্ধ রাখুন। চালুর আগে নিজের SMTP দিন, কারণ Supabase-এর নিজস্ব email ঘণ্টায় অল্প কয়েকটা পাঠায়।
5. Cloudflare: `NEXT_PUBLIC_SUPABASE_URL` ও `NEXT_PUBLIC_SUPABASE_ANON_KEY` অবশ্যই Build variable (account browser-এ এগুলো লাগে)। `SUPABASE_SERVICE_ROLE_KEY` Runtime secret (অর্ডারের জন্য লাগে)। নতুন অর্ডারের Telegram alert চাইলে `TELEGRAM_BOT_TOKEN` ও `TELEGRAM_ADMIN_CHAT_ID` Runtime secret দিন (bot-কে আগে একবার `/start` পাঠান, নইলে আপনাকে message পাঠাতে পারবে না)।
6. পেজ: `/cart`, `/checkout`, `/order/success`, `/track`, `/account`, `/account/login`, `/account/reset`। API: `/api/cart/validate`, `/api/orders`, `/api/track`, `/api/account`, `/api/account/claim`। সবগুলো পেজ `noindex`।
7. অর্ডার সামলানো এখন Phase 4-এর admin panel থেকে (নিচে দেখুন)। Supabase Table Editor থেকে `orders.status` বদলালেও customer-এর `/track` নিজে থেকে হালনাগাদ হয় (database trigger), তবে নিয়ম মানা হয় না, তাই সাধারণত admin panel ব্যবহার করুন।
8. Customer নিজের অর্ডার দেখে অর্ডার নম্বর + ফোন নম্বর দিয়ে `/track`-এ। ফোন নম্বরের সাথে মিললেই কোনো account-এ অর্ডার জোড়া লাগে না, শুধু sign in করা অবস্থায় দেওয়া অর্ডার, অথবা `/account`-এর "Add an earlier order" দিয়ে।
9. সীমা: এক পণ্য সর্বোচ্চ ১০টা, এক অর্ডারে সর্বোচ্চ ২০ লাইন, একই ফোন নম্বর থেকে ঘণ্টায় সর্বোচ্চ ৫টা অর্ডার।
10. পরীক্ষা: ফোনে একটা পণ্য cart-এ দিয়ে guest হিসেবে অর্ডার করুন, Telegram alert আর `/track` দেখুন। তারপর Supabase-এ `status` = `shipped` ও `tracking_code` দিয়ে `/track` আবার খুলুন। শেষে নিজের test অর্ডারগুলো `orders` টেবিল থেকে মুছে দিন।

`npm test` এখন ১৯৩টা test চালায়।

`tests-extra/` ফোল্ডারে বাড়তি যাচাইয়ের সরঞ্জাম আছে (database, end-to-end, browser)। এগুলো `npm test`, build বা deploy-এ ঢোকে না। বিস্তারিত `tests-extra/README.md`-তে।

## Phase 4: Admin panel, supplier orders, alerts

Order inbox ও status pipeline, supplier-কে অর্ডার পাঠানোর queue, লাভের dashboard, out-of-stock পণ্য নিজে লুকানো, আর দেরি হওয়া অর্ডারের Telegram alert। কোড `src/app/admin/`, `src/app/api/admin/`, `src/components/Admin*.tsx`, `src/lib/admin-*.ts`, `automation/alerts/`, আর `supabase/migrations/0005_admin.sql`।

1. Supabase SQL Editor-এ `supabase/migrations/0005_admin.sql` run করুন (0004-এর পরে)। এটা না চালালে `/admin` লিখবে "Admin is not set up yet"।
2. **নিজেকে admin বানান।** আগে সাইটের `/account/login` থেকে account খুলুন (বা sign in করুন), তারপর `/admin`-এ যান। "Not an admin" পাতায় আপনার email সহ একটা SQL দেখাবে। সেটা Supabase SQL Editor-এ run করুন:
   `insert into admin_users (user_id) select id from auth.users where email = 'আপনার-email';`
   এরপর `/admin` reload করুন। শুধু এই টেবিলে নাম থাকলেই কেউ admin হয়। অ্যাপ থেকে এটা বদলানো যায় না, তাই কেউ আপনার email দিয়ে account খুলে admin হতে পারবে না।
3. পেজ: `/admin` (dashboard), `/admin/orders`, `/admin/orders/MSB-1001`, `/admin/queue`, `/admin/products`, `/admin/settings`। API: `/api/admin/*`। সবগুলো `noindex`, আর admin না হলে কোনো তথ্যই পায় না (server প্রতিটা request-এ যাচাই করে)।
4. **অর্ডারের কাজের ধারা:** নতুন অর্ডারের Telegram alert-এ admin-এর লিংক থাকে। অর্ডার খুলে (দরকার হলে ফোন বা WhatsApp-এ কথা বলে) **Confirm order**। তারপর **Supplier queue**-তে গিয়ে details copy করে supplier-এর সাইটে অর্ডার দিন, এরপর **Mark sent to supplier** (supplier-এর অর্ডার নম্বর ও তাদের ডেলিভারি খরচ লিখলে লাভের হিসাব ঠিক হয়)। কুরিয়ার দিলে **Mark shipped** (tracking code দিন, গ্রাহক `/track`-এ দেখবে)। পৌঁছালে **Mark delivered**: cash on delivery অর্ডারের payment নিজে `Paid` হয়ে যায়।
5. **status-এর নিয়ম:** শুধু সামনের দিকে, আর cancel বা return। New → Confirmed → At supplier → Shipped → Delivered। Cancelled আর Returned শেষ অবস্থা। ভুল ট্যাপ হলে Supabase Table Editor-এ `orders.status` ঠিক করুন (history-তে লেখা হয়)।
6. **গ্রাহককে দেখানো লেখা বনাম নিজের note:** status বদলানোর সময় "Message to the customer" গ্রাহকের `/track`-এ history-তে দেখা যায়, তাই ব্যক্তিগত কিছু লিখবেন না। "Internal note" শুধু আপনি দেখেন।
7. **লাভের হিসাব** (Dashboard): লাভ = পণ্যের margin (বিক্রির দাম − cost price) + গ্রাহকের দেওয়া ডেলিভারি ফি − আপনার দেওয়া ডেলিভারি/অন্য খরচ। Delivered অর্ডার "earned", খোলা অর্ডার "expected", cancelled/returned লাভে ধরা হয় না। অর্ডার গোনা হয় যেদিন দেওয়া হয়েছে সেদিন ধরে। supplier-এর ডেলিভারি খরচ না লিখলে লাভ বেশি দেখাবে।
8. **Out-of-stock নিজে লুকানো:** ডিফল্টে কোনো পণ্য ৩ দিন টানা out of stock থাকলে shop থেকে লুকিয়ে যায়, আবার stock এলে নিজে ফিরে আসে। **Settings**-এ দিনের সংখ্যা বদলান (০ = সাথে সাথে, বন্ধও করা যায়)। আপনি নিজে "Hide" করা পণ্য এই নিয়ম কখনো ফিরিয়ে আনে না।
9. **দেরির alert:** ডিফল্ট সীমা: New ১২ ঘণ্টা, Confirmed ২৪ ঘণ্টা, At supplier ৭২ ঘণ্টা (৩ দিন), Shipped ১৬৮ ঘণ্টা (৭ দিন)। Settings-এ বদলানো যায়। Dashboard-এ "Needs attention"-এ দেখায়, আর Telegram-এ প্রতিটা সমস্যার জন্য একবারই alert যায়। supplier-এ পাঠানোর আগে কোনো পণ্য out of stock হয়ে গেলেও একই alert আসে।
10. alert আর out-of-stock নিয়ম চালায় GitHub Actions-এর `Order alerts and stock rule` (প্রতি ৩ ঘণ্টায়, `.github/workflows/alerts.yml`)। GitHub repo > Settings > Secrets and variables > Actions-এ sync-এর secrets আগে থেকেই আছে। শুধু একটা যোগ করুন: `NEXT_PUBLIC_SITE_URL` (সাইটের ঠিকানা, Telegram-এর লিংকের জন্য)। প্রথমবার Actions ট্যাব থেকে হাতে **Run workflow** দিয়ে দেখুন।
11. Cloudflare-এ নতুন কিছু লাগে না। নতুন অর্ডারের alert-এ admin-এর লিংক ঠিক আসতে `NEXT_PUBLIC_SITE_URL` সঠিক সাইট-ঠিকানা হওয়া চাই (Build variable)।
12. পরীক্ষা: ফোনে একটা test অর্ডার দিন, Telegram-এর লিংকে admin-এ খুলুন, Confirm → queue → Mark sent → Shipped (tracking code দিন) → Delivered করুন, আর প্রতিবার `/track` খুলে দেখুন। তারপর Dashboard-এর লাভ দেখুন। শেষে test অর্ডার মুছে দিন।
13. supplier-এর order API এখনো পাওয়া যায়নি, তাই অর্ডার supplier-এর সাইটে আপনি নিজে দেন (queue-র sheet থেকে copy করে)। API পেলে একই তথ্য দিয়ে সেটা স্বয়ংক্রিয় করা যাবে।

`npm run test:browser` browser-flow test চালায় (আগে `npm install --no-save jsdom @testing-library/react @testing-library/dom`, দেখুন `tests-extra/README.md`)।

## Phase 5: AI fallback router

Caption, comment sorting আর reply-র জন্য AI। একটা provider থেমে গেলে বা ভুল লিখলে পরেরটা চেষ্টা হয়; কেউ ঠিক উত্তর না দিলে সাধারণ template ব্যবহার হয়। এই Phase-এ নিজে থেকে কিছু post হয় না: Phase 6 (social post) ও Phase 7 (comment/Messenger bot) এই router ব্যবহার করবে। কোড `src/lib/ai/`, config `config/ai-providers.json`, admin screen `/admin/ai`, আর `supabase/migrations/0006_ai.sql`।

1. Supabase SQL Editor-এ `supabase/migrations/0006_ai.sql` run করুন (0005-এর পরে)। না চালালে router চলে, তবে log ও "paused" মনে রাখা হয় না, আর `/admin/ai` লিখবে "AI tables are not set up"।
2. Free key নিন (সবগুলো লাগে না, যেটা পারেন; যত বেশি তত নির্ভরযোগ্য):
   - Gemini: aistudio.google.com থেকে API key → `GEMINI_API_KEY`
   - Groq: console.groq.com → `GROQ_API_KEY`
   - OpenRouter: openrouter.ai/keys → `OPENROUTER_API_KEY` (free model দিনে ৫০টা request, balance ঋণাত্মক হলে free model-ও চলে না)
   - Cloudflare Workers AI: Account ID → `CLOUDFLARE_ACCOUNT_ID`, আর "Workers AI" অনুমতিসহ API token → `CLOUDFLARE_AI_TOKEN` (দিনে ১০,০০০ neuron free)
3. Key বসান: GitHub repo > Settings > Secrets and variables > Actions (Phase 6-এর scheduled job-এর জন্য) এবং Cloudflare > Runtime secrets (Phase 7-এর webhook-এর জন্য)।
4. পরীক্ষা: GitHub > Actions > **AI providers check** > Run workflow। Database লাগে না। Run শেষে Summary পেজে দেখবেন প্রতিটি provider কাজ করছে কিনা, কত সময় নিল, আর একটা নমুনা caption ও comment sorting কোন provider করল।
5. `/admin/ai`: provider-গুলো কোন ক্রমে চেষ্টা হয়, কোনটা Ready / Paused / No key, গত ২৪ ঘণ্টায় কত call, কতটা সফল, গড় সময়, আর শেষ ৩০টা call-এর log। Key বা model ঠিক করার পর **Try paused providers again** চাপুন।

**ক্রম ও সীমা (`config/ai-providers.json`):** Gemini → Groq → OpenRouter → Cloudflare Workers AI → template। Free সীমা ও model-এর নাম প্রায়ই বদলায় (যেমন Groq-এর llama-3.3-70b-versatile ২০২৬-এর আগস্টে বন্ধ হয়েছে), তাই সব কিছু এই ফাইলে: `id`, `type` (gemini / openai / cloudflare), `model`, `enabled`, `keyEnv` (কোন secret লাগবে), `timeoutMs`, `retries`, `jsonMode`, আর `baseUrl` (openai ধরনের জন্য)। নতুন OpenAI-style provider যোগ করতে একটা entry বাড়ান। `budgetMs` (ডিফল্ট ২৫ সেকেন্ড) পুরো call-এর মোট সময়, `breaker` অংশে pause-এর নিয়ম। ভুল entry বাদ যায় আর `/admin/ai`-তে সতর্কবার্তা দেখায়, বাকিগুলো চলে। বদলাতে GitHub-এ ফাইল edit করুন; Cloudflare-এ নতুন deploy হলে কার্যকর হয়।

**কীভাবে বাছাই হয়:**
- Provider বন্ধ করা (`enabled: false`) বা key না থাকলে বাদ।
- 429 (rate limit): একই provider-এ আবার চেষ্টা না করে সাথে সাথে পরেরটায়; provider যতক্ষণ বলে (অন্তত ৫ সেকেন্ড, না বললে ২ মিনিট) ততক্ষণ সেটা pause, বারবার হলে সময় দ্বিগুণ করে করে বাড়ে (সর্বোচ্চ ১ ঘণ্টা)।
- Timeout, server error, network সমস্যা: একই provider-এ `retries` বার আবার চেষ্টা; পরপর ৩ বার ব্যর্থ হলে pause।
- ভুল key, model নেই (404), balance শেষ: ১ ঘণ্টা pause (মিনিটে নিজে ঠিক হয় না)।
- Pause শেষে প্রথম call একটা পরীক্ষা: সফল হলে আবার স্বাভাবিক।
- Pause-এর অবস্থা database-এ থাকে (`ai_provider_state`), তাই scheduled job আর web server একই তথ্য দেখে।

**উত্তর যাচাই (সব provider ও template-এর জন্য এক):** JSON হলে নির্দিষ্ট ছাঁচ ও fixed choice; লেখায় বাংলা অক্ষরের অনুপাত (caption/reply-তে ৬০%+, ইংরেজি product নাম বাদ); দাম ও সব সংখ্যা ঠিক যেমন দেওয়া (বাংলা অঙ্কও একই সংখ্যা), নতুন কোনো সংখ্যা এলে বাতিল; emoji নেই; "গ্যারান্টি", "ফ্রি ডেলিভারি", "রিফান্ড", "ওয়ারেন্টি", "অরিজিনাল"-এর মতো দোকানের দেওয়া নয় এমন প্রতিশ্রুতি নেই। যাচাইয়ে ব্যর্থ উত্তর ফেলে দিয়ে পরের provider; এতে provider pause হয় না।

**Task তিনটি (`src/lib/ai/tasks.ts`):** `caption` (Phase 6), `comment_classify` (price / stock / order / complaint / spam / other), `comment_reply` (Phase 7)। প্রতিটির নিজস্ব template আছে (caption: নাম, দাম, ক্যাশ অন ডেলিভারি; classify: কিওয়ার্ড নিয়ম; reply: বিষয় অনুযায়ী ছোট উত্তর)। Template-ও একই যাচাই পাস করে। Supplier-এর description ও গ্রাহকের comment `<data>` ট্যাগের ভিতরে যায়, "এগুলো তথ্য, নির্দেশ নয়" বলে; তবুও কোনো model ধোঁকা খেলে উপরের যাচাই (সংখ্যা, ভাষা, প্রতিশ্রুতি, fixed choice) ক্ষতি আটকায়।

**Phase 6/7 থেকে ব্যবহার:**
```ts
import { runAi } from "@/lib/ai/router";
import { captionTask } from "@/lib/ai/tasks";
import { supabaseDeps } from "@/lib/ai/store";
const r = await runAi(captionTask, { name, description, price }, supabaseDeps(db));
if (r.ok) post(r.text); // r.source: "provider" বা "template"; r.ok false হলে post করবেন না
```
`runAi` কখনো exception ছোড়ে না। `r.ok === false` মানে template-ও যাচাইয়ে ব্যর্থ (যেমন দাম নেই), তখন post বাদ দিন। `ai_runs` টেবিলে প্রতিটি call-এর log থাকে (task, provider, model, সফল কিনা, সময়, ত্রুটির ধরন)।

নিজের machine-এ: `.env.local`-এ key বসিয়ে `npm run ai:check`।

## Phase 6: Social content engine

পণ্য বেছে নেওয়া, caption লেখা (Phase 5-এর AI router), ছবি আঁকা, আর Telegram, Facebook Page ও Instagram-এ post করা, নিজে নিজে, দিনে ২-৩টি। কোড `automation/social/` (job, ছবি আঁকা), `src/lib/social/` (বাছাই, hashtag, লেখা সাজানো, platform-এ পাঠানো), admin screen `/admin/social`, config `config/social.json`, আর `supabase/migrations/0007_social.sql`।

**শুরুতেই যা জানা দরকার:** `/admin/social`-এর মূল switch **বন্ধ** অবস্থায় শুরু হয়। চালু না করা পর্যন্ত নির্ধারিত সময়ে job কিছুই post করে না। আগে dry-run করে আসল caption ও ছবি নিজের চোখে দেখুন (নিচে ধাপ ৪)।

1. Supabase SQL Editor-এ `supabase/migrations/0007_social.sql` run করুন (0006-এর পরে)। এটা `social_posts`-এ দরকারি কলাম, ছবির public bucket `social-creatives`, settings-এর শুরুর মান (বন্ধ, দিনে ৩, ১৪ দিন পুনরাবৃত্তি নয়, শুধু Telegram) আর পণ্য বাছাইয়ের function বানায়।
2. **Telegram:** channel বানান, bot-কে channel-এর admin করুন (post করার অনুমতিসহ)। `TELEGRAM_CHANNEL_ID` = `@channel_username` অথবা private channel হলে `-100…` নম্বর। `TELEGRAM_BOT_TOKEN` আর `TELEGRAM_ADMIN_CHAT_ID` (ব্যর্থতার alert এখানে আসে) আগের মতোই।
3. **GitHub repo > Settings > Secrets and variables > Actions**-এ secret যোগ করুন (আগেরগুলোর বাইরে নতুন): `TELEGRAM_CHANNEL_ID`, এবং Facebook/Instagram চাইলে `META_PAGE_ID`, `META_PAGE_ACCESS_TOKEN`, `META_IG_USER_ID`। Caption-এর জন্য Phase 5-এর AI key-গুলোই লাগে (`GEMINI_API_KEY` ইত্যাদি), না থাকলে সাধারণ template caption যায়। `NEXT_PUBLIC_SITE_URL` অবশ্যই আপনার আসল সাইটের ঠিকানা হতে হবে, নইলে job post-এর লিংক ভুল হবে বলে কিছুই post করে না। Cloudflare-এ নতুন কিছু লাগে না। Variables ট্যাবে চাইলে `META_GRAPH_VERSION` দিতে পারেন (ডিফল্ট `v26.0`; Meta নতুন version আনলে এখানে বদলান)।
4. **আগে dry-run:** GitHub > Actions > **Social posting** > Run workflow > mode `dry-run`। কিছু post হয় না, database-ও বদলায় না। Run শেষে Summary পেজে caption ও কোন product বাছা হলো দেখাবে, আর run-এর নিচে **social-preview** নামে একটা download থাকবে: তাতে ছবি (JPEG) ও প্রতিটি platform-এর পুরো লেখা। এখানে দেখুন: (ক) ছবিতে supplier-এর watermark বা লোগো আছে কিনা, (খ) বাংলা caption স্বাভাবিক শোনায় কিনা, (গ) দাম ঠিক কিনা। ছবির কিনারায় watermark থাকলে `config/social.json`-এ `image.cropEdgesPercent` (০-১৫) বাড়ান, ছবির চারদিক থেকে ততটা কেটে নেওয়া হবে।
5. **চালু করুন:** `/admin/social`-এ "Post automatically" টিক দিন, কোন platform চাই বেছে নিন, **Save settings**। প্রথমে শুধু Telegram রেখে দু-একদিন দেখুন, তারপর Facebook ও Instagram যোগ করুন। Platform-এর secret না থাকলে সেটা বাদ যায় আর screen-এ কোন secret নেই তা লেখা থাকে।
6. **সময়:** GitHub Actions রোজ বাংলাদেশ সময় ১১:০০, ১৭:০০, ২১:০০-এ চলে (`.github/workflows/social.yml`-এর `cron`, UTC-তে ০৫, ১১, ১৫ টা; GitHub মাঝে আধঘণ্টা দেরি করতে পারে)। প্রতি run-এ **একটি** নতুন পণ্য সব চালু platform-এ যায়। দিনের সীমা (ডিফল্ট ৩) "বাংলাদেশের দিন" ধরে গোনা হয়। সময় বদলাতে `cron` বদলান।
7. হাতে একটা পণ্য post: Actions > Social posting > Run workflow > mode `post`, "product" ঘরে পণ্যের code বা address-নাম। এটা দিনের সীমা ও পুনরাবৃত্তির নিয়ম মানে না (তবে একই পণ্য একই দিনে একই platform-এ দুইবার যায় না)।

**কোন পণ্য যায়:** দেখা যায় (hidden নয়), discontinued নয়, stock-এ আছে, দাম আছে, ছবি আছে, আর গত N দিনে (settings-এ, ডিফল্ট ১৪) post হয়নি বা অপেক্ষায় নেই। এর মধ্যে নতুন পণ্য (`newProductDays`, ডিফল্ট ৭ দিন) আর ছাড়ের পণ্য আগে; একই category বারবার না আসতে একটু কমানো হয়; একটু এলোমেলোভাবও আছে। নিয়ম `src/lib/social/select.ts`-এ।

**ছবি:** কোড দিয়ে আঁকা, AI নয়, বিনামূল্যে। গাঢ় সবুজ জমি, সাদা কার্ডে supplier-এর ছবি (পুরোটা দেখায়, কাটা হয় না), দাম, ক্যাশ অন ডেলিভারি, সাইটের নাম। ছাড় থাকলে "২৫% OFF" badge ও কাটা দাম। তিনটি shape: `1:1`, `4:5`, `9:16`। প্রতিটি platform কোনটা নেবে `config/social.json`-এর `platforms.<নাম>.size`-এ (ডিফল্ট সবাই `4:5`)। `9:16` আঁকা যায়, কিন্তু Story হিসেবে post করার অংশ এখনো বানানো হয়নি। ছবি Supabase Storage-এর `social-creatives` bucket-এ জমে (পণ্য-ভেদে প্রায় ৭০-১০০ KB), Instagram সেখান থেকে ছবি নেয়।

**Caption ও hashtag:** Phase 5-এর `caption` task: description থেকে হালকা বাংলা rewrite, তথ্য ও দাম অপরিবর্তিত, emoji নেই, "গ্যারান্টি/ফ্রি ডেলিভারি/রিফান্ড" ধরনের প্রতিশ্রুতি নেই। তারপর যোগ হয় পণ্যের লিংক ("অর্ডার করুন: …") আর hashtag (আগে দোকানের tag, তারপর category-র নাম থেকে বানানো tag, `config/social.json`-এর `hashtags.byCategory` থেকে বাড়তি tag, তারপর সবার জন্য `base`)। প্রতি platform-এ সর্বোচ্চ কয়টা tag: `hashtags.perPlatform` (ডিফল্ট ৫, ৫, ১০)। Telegram ও Facebook-এর লিংকে `utm_source=…` যুক্ত থাকে। Instagram লিংক ক্লিক করার মতো করে না, তাই সেখানে `https://` ছাড়া সাধারণ লেখা হিসেবে যায়। `byCategory`-র key হলো category-র slug (category পেজের ঠিকানার শেষ অংশ)।

**ছাড় দেখানো:** `showDiscount` (`config/social.json`; env `SOCIAL_SHOW_DISCOUNT=false` দিয়েও বন্ধ করা যায়)। বন্ধ থাকলে ছবিতে badge ও কাটা দাম, caption-এ ছাড়ের কথা, আর বাছাইয়ে ছাড়ের অগ্রাধিকার সব যায়। মনে রাখবেন: যে কাটা দাম কখনো আসল দাম ছিল না তা বিজ্ঞাপনে বিভ্রান্তিকর হতে পারে (Phase 1-এ একই সতর্কতা)।

**ব্যর্থ হলে:**
- Rate limit, server error, কানেকশন না হওয়া: `retryDelayMinutes` (ডিফল্ট ৩০ মিনিট; platform নিজে সময় বললে সেটা) পরে পরের run-এ আবার, মোট `maxAttempts` (ডিফল্ট ৩) বার। Retry-র আগে দেখা হয় পণ্য এখনো stock-এ আছে ও দাম একই কিনা; না হলে post বাতিল (skipped), ভুল দামের post যায় না।
- Token মেয়াদ শেষ বা অনুমতি নেই, ছবি/লেখা প্রত্যাখ্যাত: **retry হয় না**, সাথে সাথে Telegram-এ alert।
- **"uncertain":** request হয়তো পৌঁছে গিয়েছিল কিন্তু উত্তর আসেনি (timeout, সংযোগ কেটে যাওয়া, Instagram-এর publish ধাপে server error)। আবার চেষ্টা করলে দুইবার post হতে পারে, তাই job থামে ও আপনাকে জানায়। Page-এ দেখে নিন, গিয়ে থাকলে **Skip**, না গিয়ে থাকলে **Retry**।
- যে post শেষ পর্যন্ত ব্যর্থ, তার জন্য admin Telegram chat-এ **একবার** alert যায় (`/admin/social`-এর লিংকসহ)।
- Job মাঝপথে থেমে গেলে অর্ধেক হয়ে থাকা post (৩০ মিনিটের বেশি পুরোনো) পরের run "uncertain" চিহ্ন দিয়ে আপনার দেখার জন্য রাখে।

**`/admin/social`:** চালু/বন্ধ, দিনে কয়টা, পুনরাবৃত্তির দিন, platform বাছাই (কোন secret বাকি তা সহ), আজ কয়টা গেল, শেষ ৪০টা post (অবস্থা, caption, পোস্টের লিংক, ছবি, ত্রুটি), আর **Retry** ও **Skip** বোতাম। Retry চাপলে পরের নির্ধারিত run পোস্টটা আবার চেষ্টা করে।

**Meta (Facebook/Instagram) নিয়ে:**
- Page access token দরকার, `pages_manage_posts` ও `pages_read_engagement` অনুমতিসহ। Instagram-এর জন্য Instagram Business/Creator account Facebook Page-এর সাথে যুক্ত থাকতে হবে, আর অনুমতি `instagram_basic` ও `instagram_content_publish`। `META_IG_USER_ID` হলো সেই Instagram account-এর ID (Page-এর `instagram_business_account` থেকে পাবেন)।
- Meta app **Development mode**-এ থাকলে app-এর admin/developer role-ধারী আপনার নিজের Page ও Instagram-এ post চলে। অন্য কারো Page-এ বা সবার জন্য চালু করতে App Review লাগে (Phase 7/8)।
- স্থায়ী (long-lived) Page token বানান, নইলে কিছুদিন পর মেয়াদ শেষ হয়ে post থেমে যাবে; তখন Telegram alert আসবে ("renew the token")। নতুন token GitHub secret-এ বসান।
- Instagram-এ দিনে API দিয়ে post-এর একটা সীমা আছে (Meta-র নথি অনুযায়ী বদলায়); দিনে ২-৩টায় সমস্যা হওয়ার কথা নয়।

নিজের machine-এ: `.env.local`-এ key বসিয়ে `npm run social:dry` (ছবি ও লেখা `out/social-preview`-এ), `npm run social` (আসল post, শুধু `/admin/social` চালু থাকলে), `npm run social -- --product=MS-4821`।

নতুন environment variable (`.env.example`-এ যোগ করুন): `TELEGRAM_CHANNEL_ID`, `META_PAGE_ID`, `META_PAGE_ACCESS_TOKEN`, `META_IG_USER_ID` (এগুলো `src/lib/env.ts`-এ আগে থেকেই তালিকাভুক্ত), আর ঐচ্ছিক `META_GRAPH_VERSION`, `SOCIAL_SHOW_DISCOUNT`।

## Phase 7: Comment ও Messenger bot

Facebook/Instagram post-এর comment আর Facebook Messenger-এর মেসেজের উত্তর নিজে নিজে দেওয়া: দাম ও stock বলা, Messenger-এ অর্ডার নেওয়া, আর দরকারে মানুষের হাতে দেওয়া। কোড `src/lib/bot/` (সব যুক্তি), webhook `src/app/api/meta/webhook/route.ts`, scheduled job `automation/bot/run.ts`, admin screen `/admin/inbox`, আর `supabase/migrations/0008_bot.sql`।

**শুরুতেই যা জানা দরকার:** `/admin/inbox`-এর মূল switch **বন্ধ** অবস্থায় শুরু হয়। বন্ধ থাকলে Meta-র মেসেজ জমা হয় ও Inbox-এ দেখা যায়, কিন্তু কাউকে উত্তর যায় না। আগে নিজের বা বন্ধুর account দিয়ে পরীক্ষা করুন, তারপর চালু করুন।

**কীভাবে কাজ করে:**
- Meta প্রতিটি comment/মেসেজ আপনার সাইটের `/api/meta/webhook`-এ পাঠায়। সাইট app secret দিয়ে সই (`X-Hub-Signature-256`) মিলিয়ে দেখে; না মিললে বা secret না থাকলে কিছুই নেয় না। ঘটনাগুলো আগে `bot_events` queue-তে লেখা হয়, তারপর Meta-কে `200` দেওয়া হয় (queue-তে লিখতে না পারলে `500`, Meta তখন আবার পাঠায়)। একই ঘটনা Meta দুইবার পাঠালেও একবারই চলে।
- উত্তর তৈরির কাজ response-এর পরে (`waitUntil`) চলে, একবারে সর্বোচ্চ ২টি ঘটনা। বাকিগুলো, আর যেগুলো আবার চেষ্টা করতে হবে, সেগুলো GitHub Actions-এর **Comment and Messenger bot** job (প্রতি ৩০ মিনিটে) তুলে নেয়। এই job ৬০ দিনের বেশি পুরোনো মেসেজ ও comment মুছেও দেয় (গোপনীয়তা)।
- **Comment:** AI router দিয়ে sort করে: price, stock, order, complaint, spam, other (AI না পেলে keyword নিয়ম)। price/stock/order/complaint-এ বাংলায় উত্তর যায়, পণ্য চেনা গেলে লিংকসহ। দাম ও stock সবসময় database থেকে, AI থেকে নয়, আর উত্তর Phase 5-এর পরীক্ষা (ভাষা, সংখ্যা, নিষিদ্ধ প্রতিশ্রুতি) পার হলে তবেই যায়। Spam, emoji-only, "other", আর comment-এর নিচে অন্যের উত্তরে লেখা comment-এ কিছু যায় না। Complaint-এ উত্তরও যায়, সাথে Telegram alert।
- **বৈচিত্র্য ও সীমা:** প্রতিটি ধরনের ৩টি করে template লেখা আছে, আর সাম্প্রতিক উত্তরের মতো লেখা হলে বদলে অন্যটি যায়; AI-কেও আগের উত্তরগুলো দেখিয়ে "অন্যভাবে লেখো" বলা হয়। সীমা (Inbox-এ বদলানো যায়): পুরো page-এ ঘণ্টায় ২০ ও দিনে ১০০টি comment-উত্তর, একজনকে দিনে সর্বোচ্চ ২টি, Messenger-এ একজনকে ঘণ্টায় ১২টি bot-মেসেজ।
- **Messenger:** পণ্যের নাম, code বা সাইটের লিংক পাঠালে দাম, stock, আর (থাকলে) size/colour-এর তালিকা জানায়, উত্তরের লেখা কোড দিয়ে database-এর সারি থেকে বানানো। "অর্ডার করতে চাই" বললে ধাপে ধাপে নেয়: size/colour, সংখ্যা, নাম, মোবাইল, জেলা (বাংলা বা ইংরেজি), থানা, ঠিকানা, তারপর সারসংক্ষেপ দেখিয়ে "হ্যাঁ" চায়। অর্ডার ওয়েবসাইটের একই কোডে (`submitOrder`) যায়, আপনার Telegram alert-সহ, আর অর্ডার-key আগে থেকেই ঠিক করা থাকে তাই দুইবার "হ্যাঁ" লিখলেও একটাই অর্ডার হয়। যেকোনো ধাপে "বাতিল" চলে। ৩ বার ভুল উত্তর বা না-বোঝা মেসেজে মানুষের হাতে যায়।
- **মানুষের হাতে দেওয়া:** কেউ মানুষ চাইলে, অভিযোগ করলে, বা bot অর্ডার বসাতে না পারলে (তখন Telegram alert-এ গ্রাহকের সব তথ্য থাকে, আপনি হাতে বসাতে পারেন) bot ওই ব্যক্তির জন্য চুপ হয়ে যায়। আপনি Page inbox (Meta Business Suite) থেকে নিজে উত্তর দিলে bot নিজে থেকেই সরে যায়। আবার চালু করতে `/admin/inbox`-এ **Resume bot**।
- Meta শুধু গ্রাহকের শেষ মেসেজের ২৪ ঘণ্টার মধ্যে উত্তর দিতে দেয়; bot ২৩.৫ ঘণ্টার পরের মেসেজে উত্তর দেয় না, বরং Inbox-এ আপনার জন্য চিহ্ন দেয়।

**সেটআপ:**
1. Supabase SQL Editor-এ `supabase/migrations/0008_bot.sql` run করুন (0007-এর পরে)।
2. **Cloudflare (সাইট)-এ secret/variable:** `META_APP_SECRET` (Meta app > Settings > Basic), `META_WEBHOOK_VERIFY_TOKEN` (আপনার বানানো যেকোনো দীর্ঘ এলোমেলো লেখা), `META_PAGE_ACCESS_TOKEN`, `META_PAGE_ID`, `META_IG_USER_ID` (Instagram চাইলে)। Telegram-এর তিনটি আগের মতোই।
3. **GitHub:** Secrets-এ `META_PAGE_ID`, `META_PAGE_ACCESS_TOKEN`, `META_IG_USER_ID`, Phase 5-এর AI key, `TELEGRAM_*`, `NEXT_PUBLIC_*` (Phase 6-এ দেওয়াগুলোই)। নতুন কিছু লাগে না।
4. **Meta app > Webhooks:** Callback URL `https://আপনার-সাইট/api/meta/webhook`, Verify token = `META_WEBHOOK_VERIFY_TOKEN`। **Page** object-এ subscribe করুন: `messages`, `messaging_postbacks`, `message_echoes`, `feed`। Instagram চাইলে **Instagram** object-এ `comments`। তারপর Page-কে app-এ subscribe করুন (Messenger > Settings > "Add subscriptions", অথবা `POST /{page-id}/subscribed_apps` সেই fields-সহ)।
5. **অনুমতি (Page token):** `pages_messaging`, `pages_manage_engagement`, `pages_read_engagement`, `pages_show_list`; Instagram comment-এর জন্য `instagram_manage_comments`।
6. `/admin/inbox` খুলুন: Status অংশে কোন secret বাকি দেখাবে। সীমাগুলো দেখে **Save settings**, তারপর "Answer comments and messages automatically" টিক দিয়ে চালু করুন।
7. বন্ধুর account দিয়ে আপনার একটি post-এ "দাম কত?" comment করুন, আর Page-এ মেসেজ পাঠিয়ে একটি পুরো অর্ডার করে দেখুন।

**Meta-র নিয়ম যা মনে রাখা দরকার:** Meta app **Development mode**-এ থাকলে শুধু app-এ role থাকা মানুষের (admin/developer/tester) মেসেজ ও comment আপনার webhook-এ পৌঁছায়। আসল গ্রাহকের জন্য `pages_messaging` ও বাকি অনুমতির **App Review** (এবং সম্ভবত Business Verification) লাগে। এটা সময় নেয়, তাই এখনই আবেদন শুরু করুন।

**ব্যর্থ হলে:** Rate limit বা সংযোগ সমস্যায় comment-উত্তর পরের job run-এ আবার চেষ্টা হয় (সর্বোচ্চ ৩ বার)। Token মেয়াদ শেষ বা অনুমতি নেই হলে retry হয় না, আর Telegram-এ একবার alert যায়। উত্তর গেছে কিনা নিশ্চিত না হলে (timeout) তা আর পাঠানো হয় না: Inbox-এ লাল সতর্কতা দেখায়, Page-এ দেখে নিন। Messenger উত্তর পাঠানো না গেলে ওই আলাপে "Needs you" চিহ্ন পড়ে।

**গোপনীয়তা:** গ্রাহকের মেসেজ ও comment `messages`, `bot_comments`, `bot_events`-এ জমে এবং ৬০ দিন পরে মুছে যায় (`npm run bot -- --days=30` দিয়ে কমানো যায়, সর্বনিম্ন ৭)। Comment-এর লেখা AI provider-এ যায় (sort ও উত্তরের জন্য), আর Messenger-এর লেখা শুধু তখন যায় যখন keyword নিয়মে বোঝা যায়নি। Gemini ও OpenRouter-এর free model আপনার লেখা training-এ ব্যবহার করতে পারে। আপনার Privacy Policy-তে (Phase 8) এটা লিখতে হবে।

নিজের machine-এ: `npm run bot` (queue-র বাকি কাজ ও clean-up), `npm run bot -- --no-prune`।

নতুন environment variable (`.env.example`-এ যোগ করুন): সবগুলো `src/lib/env.ts`-এ আগে থেকেই আছে (`META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`, `META_PAGE_ACCESS_TOKEN`, `META_PAGE_ID`, `META_IG_USER_ID`)।

## Phase 8: QA, security, policy, launch

এই phase-এ সাইট খোলার আগের কাজ: policy page, security, rate limit, analytics, নজরদারি, backup, আর launch যাচাই। **সাইট এখনো Google থেকে লুকানো** (noindex); আপনি নিজে switch চালু না করা পর্যন্ত তা-ই থাকবে।

**কী যোগ হয়েছে**
- **৫টি policy page:** `/delivery`, `/returns`, `/refund`, `/privacy`, `/terms` (footer ও sitemap-এ লিংক, checkout-এ "Terms, Return policy ও Privacy policy মেনে নিচ্ছেন" লাইন)। তথ্য আসে `config/policies.json` (যোগাযোগ, delivery সময়, return ও refund দিন) আর `config/shipping.json` (delivery fee, তাই checkout-এর সাথে কখনো অমিল হবে না) থেকে। Privacy page শুধু সেটাই বলে যা কোড সত্যিই করে (কী সংগ্রহ হয়, কে পায়, AI provider-এর কাছে শুধু comment/message-এর লেখা যায়, কতদিন রাখা হয়)। Pixel বা Cloudflare analytics চালু না থাকলে সে অংশ পেজে আসে না।
- **Rate limit** (`0009_hardening.sql` + `src/lib/rate-limit.ts`): `/api/orders` ঘণ্টায় ৩০টি, `/api/track` ১০ মিনিটে ৬০টি (প্রতি network address), আর **প্রতি order number-এ ঘণ্টায় ১৫টি চেষ্টা** (`/api/track` ও `/api/account/claim`, সব address মিলিয়ে), যা অন্যের ফোন নম্বর অনুমান করা অসম্ভব করে। address-এর limit ইচ্ছে করে উদার, কারণ মোবাইল নেটওয়ার্কে অনেকে একই IP ব্যবহার করে। IPv6 হলে পুরো /64 একজন ধরা হয়। address কখনো সরাসরি রাখা হয় না, শুধু গোপন চাবি দিয়ে বানানো hash। counter নষ্ট হলে অর্ডার আটকায় না। কেউ ভুলে আটকে গেলে Supabase SQL Editor-এ `delete from rate_limits;` চালান।
- **Security header** (`src/lib/security-headers.ts`, `next.config.ts`): CSP, HSTS, nosniff, frame, referrer, permissions। CSP-তে script-এর জন্য `'unsafe-inline'` আছে (Next.js নিজে inline script লেখে); বাকি সুরক্ষা (plugin, `<base>`, বাইরের form, framing, বাইরের জায়গায় fetch) চালু। launch-এর পরে কোনো feature ব্লক হলে browser console-এ "violates the Content Security Policy" লেখা আসবে ও host-এর নাম থাকবে; ওই host `security-headers.ts`-এর সংশ্লিষ্ট তালিকায় যোগ করুন। request body এখন **byte** গুনে পড়া হয় (বাংলা অক্ষর ৩ byte), limit পেরোলেই থামে।
- **`/api/health`:** সবার জন্য শুধু `ok`, `database`, `time` (database না পেলে HTTP 503, যাতে monitor ধরতে পারে)। বিস্তারিত (কোন integration চালু, শেষ sync) পেতে Cloudflare-এ `HEALTH_TOKEN` (১৬+ অক্ষর) দিন, তারপর `curl -H "Authorization: Bearer <token>" https://your-site/api/health`।
- **Analytics (ঐচ্ছিক, না দিলে কিছুই লোড হয় না):** `NEXT_PUBLIC_META_PIXEL_ID` (শুধু সংখ্যা) ও/বা `NEXT_PUBLIC_CF_ANALYTICS_TOKEN` (Cloudflare Web Analytics, cookie ছাড়া)। দুটোই **Build variable** (বদলালে redeploy)। Pixel-এ যায়: PageView, ViewContent, AddToCart, InitiateCheckout, Purchase (reload করলে দ্বিতীয়বার গোনা হয় না), শুধু product id, সংখ্যা ও টাকা, কখনো নাম/ফোন/ঠিকানা নয়। /admin-এ কিছুই লোড হয় না।
- **নজরদারি:** `Uptime check` workflow প্রতি ১৫ মিনিটে `/api/health` ও home page দেখে; বন্ধ হলে Telegram-এ একবার জানায়, চালু থাকলে ৬ ঘণ্টা পরপর মনে করায়, ফিরলে জানায়। এটা বিকল্প; প্রধান হিসেবে বিনামূল্যের UptimeRobot-এ `https://your-site/api/health` (৫ মিনিট) বসান।
- **Backup:** `Database backup` workflow প্রতি শুক্রবার রাত ২১:৪০ UTC (শনিবার ভোর ০৩:৪০ বাংলাদেশ) পুরো `public` schema dump করে, পড়া যায় কিনা ও মূল table আছে কিনা যাচাই করে, AES-256 দিয়ে encrypt করে ৩০ দিন GitHub-এ রাখে। ব্যর্থ হলে Telegram-এ জানায়।
- **Clean-up:** alerts job (প্রতি ৩ ঘণ্টা) এখন পুরনো data মোছে: `ai_runs` ৩০ দিন, `sync_runs` ও শেষ হওয়া `social_posts` ৯০ দিন (ছবিসহ, Storage থেকেও), মেয়াদ-শেষ rate limit সারি। queue-তে থাকা post কখনো মোছা হয় না।
- **`npm run launch:check`:** আপনার settings দেখে আর live সাইট খুলে ১৭টি page/endpoint যাচাই করে: প্রতি page-এ ঠিক একটি h1, title, description, canonical, ছবিতে alt ও মাপ, নিরাপদ লিংক, structured data, security header, robots.txt ও sitemap indexing switch-এর সাথে মেলে কিনা, health সবার জন্য খোলা তথ্য দেয় কিনা, আর admin API সাইন-ইন ছাড়া ৪০১ দেয় কিনা। কিছু ব্যর্থ হলে exit code ১।

**আপনার ধাপ (সাজানো ক্রমে)**
1. Supabase SQL Editor-এ `supabase/migrations/0009_hardening.sql` run করুন (0008-এর পরে)।
2. `config/policies.json` খুলুন: `contact` (অন্তত একটি: ফোন, WhatsApp, email, Facebook Page), delivery সময়, return দিন, refund দিন নিজের মতো ঠিক করুন। পাঁচটা page পড়ে যা আপনার কাজের সাথে মেলে না বদলান, একজন আইনজীবীকে দেখান, তারপর `"confirmedByOwner": true` করুন। **page-এর ভাষা আমার প্রস্তাব, আপনার নিশ্চিত করা নয়; বাংলাদেশের ভোক্তা-অধিকার ও ডিজিটাল কমার্স নিয়ম আপনার ব্যবসার জন্য কী চায় তা আমি যাচাই করিনি।**
3. GitHub secrets: `SUPABASE_DB_URL` (Supabase > Connect > **Session pooler** connection string, পাসওয়ার্ডসহ; GitHub-এর server IPv4 তাই direct connection চলবে না), `BACKUP_PASSPHRASE` (১৬+ অক্ষর, **কোথাও আলাদা করে লিখে রাখুন: হারালে backup খোলা যাবে না**)। আপনার Supabase-এর Postgres সংস্করণ ১৭-এর কম হলে চলবে; বেশি হলে repository variable `PG_MAJOR` দিন। Uptime workflow আগের secret-গুলোই (`NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, Telegram দুটি) ব্যবহার করে।
4. Cloudflare: Runtime secret `HEALTH_TOKEN`, আর ঐচ্ছিক `RATE_LIMIT_SECRET` (না দিলে service key দিয়ে চলে)। Build variable: `NEXT_PUBLIC_META_PIXEL_ID`, `NEXT_PUBLIC_CF_ANALYTICS_TOKEN` (চাইলে)। Redeploy।
5. GitHub > Actions থেকে **Database backup** ও **Uptime check** একবার হাতে চালান (Run workflow)। backup-এর artifact নামিয়ে নিন, নিচের পদ্ধতিতে একবার খুলে দেখুন।
6. Uptime alert আসে কিনা পরীক্ষা: GitHub secret `NEXT_PUBLIC_SITE_URL`-এ সাময়িকভাবে একটি ভুল ঠিকানা দিয়ে **Uptime check** চালান; Telegram-এ "not working" বার্তা আসা উচিত। তারপর ঠিক ঠিকানা ফিরিয়ে আবার চালান; "is back up" বার্তা আসবে।
7. **Soft launch (ছোট ক্যাটালগ, সাইট তখনো লুকানো):** নিজের ফোন থেকে একটি আসল অর্ডার দিন (নিজের নম্বর, ছোট দামের পণ্য)। মিলিয়ে দেখুন: confirmation page ও order number; Telegram-এ নতুন অর্ডার; `/admin/orders`-এ অর্ডার ও supplier queue; `/track`-এ order number + ফোন দিয়ে খোঁজা (ভুল নম্বরে একই সাধারণ বার্তা); status বদলালে `/track`-এ timeline; Supplier-এ হাতে অর্ডার দিয়ে ঠিক টাকা তোলার ঘর; শেষে অর্ডারটি Cancelled করুন। Messenger bot চালু করার আগে এটা করুন।
8. **Lighthouse (আসলটা আমি চালাতে পারিনি):** Chrome-এ আপনার সাইট খুলে DevTools > Lighthouse > Mobile, অথবা pagespeed.web.dev। home, একটি category, একটি product, checkout, চারটিই। লক্ষ্য Performance/Accessibility/Best Practices/SEO ৯০+। SEO-তে "noindex" আসবে (সাইট লুকানো) যতক্ষণ switch চালু না করেন; এটা ঠিক আছে। কম পেলে স্কোরের নিচের কারণ আমাকে পাঠান।
9. `npm run launch:check -- https://your-site --launch` চালান (Termux-এ না চললে GitHub Codespaces বা অন্য কম্পিউটার)। ব্যর্থ ০ না হওয়া পর্যন্ত খুলবেন না।
10. **খোলার দিন:** Cloudflare Build variable `NEXT_PUBLIC_SITE_INDEXABLE` = `true`, redeploy। তারপর `npm run launch:check -- https://your-site --launch --expect-indexable`। Google Search Console-এ সাইট যোগ করে `https://your-site/sitemap.xml` জমা দিন।

**Backup থেকে ফেরত আনা**
1. GitHub > Actions > Database backup > সর্বশেষ run > Artifacts থেকে `.gpg` ফাইল নামান।
2. `gpg --decrypt melvora-YYYY-MM-DD.dump.gpg > backup.dump` (BACKUP_PASSPHRASE চাইবে)।
3. নতুন Supabase project-এ SQL Editor-এ `create extension if not exists pg_trgm;` চালান, তারপর `0001`–`0009` migration-গুলো **না চালিয়ে** সরাসরি: `pg_restore --no-owner --no-privileges --dbname "<Session pooler URL>" backup.dump`। শুধু "schema public already exists" সতর্কবার্তা আসা স্বাভাবিক।
4. Storage bucket দুটি (`product-images`, `social-creatives`) backup-এ নেই, কারণ সেগুলো `public` schema-র বাইরে। SQL Editor-এ `0002_sync.sql` ও `0007_social.sql`-এর `insert into storage.buckets ...` অংশ দুটি আবার চালান (দুটিই `on conflict do nothing`, তাই নিরাপদ)।
5. `admin_users`-এ নিজের user id আবার বসান (Supabase Auth-এর ব্যবহারকারী backup-এ নেই; গ্রাহকরা নতুন করে account খুলবেন, অর্ডার ও track আগের মতোই কাজ করবে)। পণ্যের ছবি Storage-এ আছে; হারালে sync আবার ছবি বানাবে।

**কী করা হয়নি (জেনে রাখুন)**
- সাইটের page cache নেই: প্রতি অনুরোধে render হয়, তাই দাম ও stock সঙ্গে সঙ্গে বদলায়। এখনকার Worker (gzip ১.৩ MiB, সীমা ৩ MiB) ভার সামলাবে; ধীর লাগলে আলাদা করে ঠিক করা হবে।
- Admin MFA, ফোন যাচাই বা fake-COD blocklist বানানো হয়নি। আগের মতোই ঘণ্টায় ৫ অর্ডার/ফোন সীমা আছে।
- নতুন Phase 3-এর অসমাপ্ত জিনিস (coupon, bKash/Nagad হাতে-যাচাই, wishlist, return request, cart drawer) এখনো বানানো হয়নি; বলুন কোনটা কবে চান।

## Phase 10: Product content (নিজস্ব title ও description, English + বাংলা)

Mohasagor-এর title ও description সব reseller-এর একই, তাই Google এগুলোকে duplicate ধরে। এই Phase-এ AI router প্রতিটা প্রোডাক্টের supplier title, description ও main ছবি দেখে নিজস্ব **English title**, meta description, **English description** আর **বাংলা description** লেখে। Supplier-এর মূল লেখা `name` ও `description_html`-এ অক্ষত থাকে (order, sync ও supplier queue সেগুলোই ব্যবহার করে)। URL (`slug`) কখনো বদলায় না।

1. Supabase SQL Editor-এ `supabase/migrations/0012_seo_content.sql` run করুন (0011-এর পরে)। এটা না চালালে সাইট আগের মতোই চলে।
2. অন্তত একটা AI key GitHub secret-এ রাখুন (Phase 5)। **Gemini key দিন**: শুধু Gemini প্রোডাক্টের ছবি দেখে, বাকি provider শুধু লেখা দেখে।
3. Actions > "Product content" > Run workflow > mode `dry-run`, limit `5`। Summary page-এ লেখাগুলো পড়ুন (title, meta, English, বাংলা)। ভালো মনে হলে mode `write` দিয়ে আবার চালান।
4. এরপর প্রতি ৪ ঘণ্টায় নিজে নিজে ৩০টা করে প্রোডাক্ট হয়। কিছু বাকি না থাকলে run কয়েক সেকেন্ডে শেষ হয়।

**কীভাবে কাজ করে:** `seo_content_queue` view দেখায় কোন প্রোডাক্টের নিজস্ব লেখা নেই বা supplier-এর লেখা বদলেছে। লেখা সাইটে দেখায় product page-এ (English আগে, তারপর "পণ্যের বিবরণ" বাংলায়), আর `public_products` view-এর `name` তখন AI title হয়ে যায়, তাই card, cart ও wishlist-এও একই নাম দেখায়। AI-র উত্তর কড়া checks পার না হলে (title English কিনা, বাংলা অংশে যথেষ্ট বাংলা কিনা, supplier-এর লেখায় নেই এমন সংখ্যা, "original", "100%", "warranty", "best quality"-র মতো দাবি, HTML, link) সেটা save হয় না; প্রোডাক্ট supplier-এর লেখাই দেখায় আর পরের run-এ আবার চেষ্টা হয়। একই লেখায় ৩ বার ব্যর্থ হলে supplier-এর লেখা বদলানো পর্যন্ত থামে (`--retry-failed` দিলে আবার চেষ্টা হয়)।

**হাতে চালাতে:** `npm run seo:content:dry`, `npm run seo:content -- --limit=100`, `npm run seo:content -- --product=MS-4821` (একটা প্রোডাক্ট, আগে লেখা থাকলেও আবার লেখে)। কোড `automation/seo/` ও `src/lib/ai/product-content.ts`।

**মনে রাখবেন:** Gemini ও OpenRouter-এর free plan-এ prompt training-এ ব্যবহার হতে পারে। এখানে শুধু প্রোডাক্টের লেখা ও ছবি যায়, কোনো customer data নয়। Free plan-এর per-minute limit-এর জন্য প্রতি প্রোডাক্টের মাঝে ৫ সেকেন্ড বিরতি থাকে (`SEO_DELAY_MS`, `SEO_BATCH` env দিয়ে বদলানো যায়)।

## Phase 11: একাধিক supplier (Mohasagor + DropbazarBD)

এখন একাধিক supplier থেকে product আনা যায়। প্রতিটি product, category ও sync log কোন supplier-এর সেটা database-এ লেখা থাকে (`suppliers` টেবিল)। আগের সব product আপনাআপনি Mohasagor (supplier 1) হিসেবে থাকে, সাইটে কিছু বদলায় না। কোড: `automation/sync/adapter.ts` (supplier-এর তালিকা), `automation/sync/dropbazar.ts`, `automation/sync/categories.ts`, `supabase/migrations/0013_multi_supplier.sql`।

**এই ধাপে যা হয়:** DropbazarBD-র product, দাম, stock, size/colour option ও ছবির লিংক আপনার দোকানে আসে। অর্ডার আগের মতোই queue-র sheet দেখে নিজে দিতে হয়; এক অর্ডারে দুই supplier-এর product থাকলে sheet আলাদা করে দেখায়। DropbazarBD-তে অর্ডার নিজে থেকে পাঠানো আর status webhook নিচের "Phase 11, ধাপ B" অংশে।

**ক্রম গুরুত্বপূর্ণ: আগে SQL, তারপর deploy।** নইলে admin-এর অর্ডার পেজ `suppliers` খুঁজে না পেয়ে error দেবে।

1. Supabase SQL Editor-এ `supabase/migrations/0013_multi_supplier.sql` run করুন (0012-এর পরে)। দুইবার চালালেও ক্ষতি নেই।
2. DropbazarBD > Dashboard > API Integration > Step 1 থেকে API Key কপি করুন (একবারই দেখায়)।
3. GitHub repo > Settings > Secrets and variables > Actions: `DROPBAZAR_API_KEY` যোগ করুন। (`DROPBAZAR_API_BASE_URL` লাগে না, ডিফল্ট `https://www.dropbazarbd.com/api/v1`।) product sync-এর জন্য শুধু এটুকুই লাগে। অর্ডার পাঠাতে হলে Cloudflare-এও লাগবে, নিচের ধাপ B দেখুন।
4. Deploy করুন (GitHub-এ ফাইল push)।
5. **আগে dry run:** GitHub > Actions > Supplier sync > Run workflow > mode `dry-run`, supplier `dropbazar`। এটা কিছু লেখে না। Summary পেজে দেখবেন: কতগুলো product, category-র নাম সহ ready-to-paste তালিকা, আর "What the live API sends": product detail, category ও wallet আসলে কেমন আসে। এই অংশটা আমাকে পাঠান, কারণ API docs-এর সব field দেখানো নেই।
6. Summary-র category তালিকা `config/categories.dropbazar.json`-এ বসান (নাম বদলাতে পারেন, যা মেনুতে চান না তা বাদ দিন)। Mohasagor-এর কোনো category-র সাথে একই নাম দিলে দুটো একটা category হিসেবে দেখা যায়। একটা product-এ একাধিক category থাকলে, config-এ যেটার নাম দিয়েছেন সেটা বাছা হয়।
7. তারপর mode `full`, supplier `dropbazar` চালান। এরপর schedule-এ দুই supplier-ই নিজে চলে (Dropbazar শুধু key থাকলে)। একটা supplier আটকে গেলে অন্যটা থামে না।

দাম: Mohasagor-এর মতোই। cost = DropbazarBD-র `price`, base = তাদের `suggested_price`, selling price = base থেকে ১০ কম, শেষ digit ৯। কোনো option-এর নিজের দাম বেশি হলে সবচেয়ে বেশি দামটাই cost ধরা হয়, যাতে লাভ বাড়িয়ে দেখানো না হয়।

নতুন command: `npm run sync:dropbazar`, `npm run sync:dropbazar:dry`। Mohasagor-এর `npm run sync` আগের মতোই চলে (`--supplier=mohasagor` ডিফল্ট)।

সীমা: ছবি এখন শুধু list-এর `thumbnail` (এবং list-এ gallery থাকলে সেটা)। বর্ণনা list-এ থাকলে আসে, নইলে Phase 10-এর AI লেখে। dry run-এর ফল দেখে gallery ও বর্ণনার জন্য product-detail API যোগ করা হবে।

### Phase 11, ধাপ B: DropbazarBD-তে অর্ডার পাঠানো ও status webhook

কোড: `src/lib/dropbazar-order.ts` (অর্ডার সাজানো ও নিয়ম), `dropbazar-api.ts`, `dropbazar-actions.ts`, `dropbazar-webhook.ts`, `src/components/DropbazarOrderPanel.tsx`, `src/app/api/webhooks/dropbazar/route.ts`, `supabase/migrations/0014_dropbazar_orders.sql`।

**কী হয়:** Supplier queue ও অর্ডারের পেজে DropbazarBD-র product-ওয়ালা অর্ডারে একটা "DropbazarBD" বক্স আসে। **Check** চাপলে DropbazarBD অর্ডারের হিসাব করে (কিছু তৈরি হয় না) আর কত টাকা cash তুলবে বলে। **Send** চাপলে অর্ডার সত্যিই পাঠানো হয়, আপনার অর্ডার "sent to supplier" হয়, আর DropbazarBD-র অর্ডার নম্বর সেখানে লেখা হয়। দুইবার Send করলেও একটাই অর্ডার হয় (আপনার অর্ডার নম্বরই DropbazarBD-র `external_order_id`)। তারপর DropbazarBD webhook-এ জানালে অর্ডার নিজে shipped / delivered / returned / cancelled হয়, courier ও tracking code বসে যায়, আর delivered হলে COD টাকা paid ধরা হয়।

**নিরাপত্তার নিয়ম (এগুলো না মিললে পাঠানো হয় না, কারণ সহ বলে দেয়):**
- অর্ডার আগে customer-এর সাথে confirm করা থাকতে হবে।
- শুধু cash on delivery অর্ডার (prepaid অর্ডারে DropbazarBD-কে কত cash তুলতে হবে বোঝানো যায় না, সেগুলো হাতে দিন)।
- সব product DropbazarBD-র হতে হবে। দুই supplier-এর product মেশানো অর্ডার আগের মতো হাতে দিতে হয়, কারণ delivery fee ও discount দুই ভাগে কীভাবে ভাগ হবে সেটা আপনার সিদ্ধান্ত।
- DropbazarBD যে cash তুলবে বলে আর customer-কে যা বলা হয়েছে, দুটো টাকা মিলতে হবে। না মিললে পাঠানো থামে।
- Customer-এর thana আপনার লেখা area-র সাথে পরিষ্কার না মিললে (যেমন "Banani" কিন্তু DropbazarBD-তে দুটো Banani আছে) তালিকা দেখায়, আপনি বেছে দেন। District নাম না মিললে (Cumilla/Comilla ইত্যাদি বানান ধরা হয়) হাতে দিতে বলে।
- DropbazarBD "Cancel" শুধু shipped হওয়ার আগে করতে দেয়। Cancel চাপলে শুধু DropbazarBD-র অংশ cancel হয়, আপনার অর্ডার খোলা থাকে (অন্য supplier থেকে পাঠানোর সুযোগ রাখতে)।

**Setup (ক্রম গুরুত্বপূর্ণ):**
1. Supabase SQL Editor-এ `0013_multi_supplier.sql` (না চালিয়ে থাকলে) তারপর `0014_dropbazar_orders.sql` চালান।
2. নিজে একটা লম্বা random গোপন লাইন বানান (যেমন ৪০+ অক্ষর, কোথাও আগে ব্যবহার করেননি এমন)। এটাই signing secret।
3. Cloudflare > আপনার Worker > Settings > Variables and Secrets: `DROPBAZAR_API_KEY` (DropbazarBD-র API Key) আর `DROPBAZAR_WEBHOOK_SECRET` (ধাপ ২-এর secret), দুটোই **Secret** হিসেবে যোগ করুন। তারপর Deploy করুন।
4. DropbazarBD > API Integration > **Step 2 (Webhook)**: 
   - **Webhook URL:** `https://<আপনার-সাইটের-ঠিকানা>/api/webhooks/dropbazar`
   - **Signing secret:** ধাপ ২-এর **একই** secret পেস্ট করুন (খালি রাখলে ওরা নিজে বানায়, তখন সেটা কপি করে Cloudflare-এর `DROPBAZAR_WEBHOOK_SECRET`-এ দিতে হবে)
   - "Active — send status updates" টিক থাকবে, তারপর **Connect**।
5. প্রথমে একটা ছোট আসল অর্ডার দিয়ে পরীক্ষা করুন: confirm করে "Check", তারপর "Send"। DropbazarBD-র panel-এ অর্ডারটা এসেছে কি না দেখুন। (`external_order_id`-এ আপনার অর্ডার নম্বর দেখাবে।)

Webhook-এর সময় 10 সেকেন্ডের মধ্যে উত্তর দেওয়া হয়। কোনো কারণে আটকে গেলে DropbazarBD ৫ বার আবার পাঠায় (১ মি → ৫ মি → ১৫ মি → ১ ঘণ্টা), আর একই delivery দুইবার এলে একবারই কাজ হয়।

সীমা: ওদের API docs-এ preview/order-এর পুরো response আর variant-এর key (আমরা `{"size": "38"}` পাঠাই, option-এর নাম ছোট হাতের করে) দেখানো নেই, তাই প্রথম আসল অর্ডারে Check ঠিকঠাক এসেছে কি না দেখে নিন। কিছু ভুল হলে ওদের বার্তা (যেমন "variant required") সরাসরি বক্সে দেখায়।

