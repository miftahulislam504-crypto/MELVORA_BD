-- MIx Shop BD: Phase 5 additions (AI fallback router). Run after 0005_admin.sql.
-- Safe to run twice.

-- 1. ai_runs (created in 0001) gets the kind of failure and which try on the provider this was.
--    One row per call to a provider, plus one row with provider = 'template' when the template answered.
alter table ai_runs add column if not exists kind text;
alter table ai_runs add column if not exists attempt integer;
create index if not exists ai_runs_created_idx on ai_runs (created_at desc);
create index if not exists ai_runs_provider_idx on ai_runs (provider, created_at desc);

-- 2. Circuit breaker memory, so a provider that keeps failing stays paused between runs
--    (scheduled jobs and web requests are separate processes). One row per provider id from config/ai-providers.json.
create table if not exists ai_provider_state (
  provider text primary key,
  failures integer not null default 0 check (failures >= 0),
  open_until timestamptz,
  last_kind text,
  last_error text,
  updated_at timestamptz not null default now()
);

-- Server side only: RLS on and no policy, so anon and signed-in customers cannot read or write either table.
alter table ai_provider_state enable row level security;
alter table ai_runs enable row level security;
