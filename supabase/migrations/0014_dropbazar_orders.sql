-- MELVORA BD: placing orders with DropbazarBD and receiving its status webhook. Run after 0013_multi_supplier.sql. Safe to run twice.

-- Every webhook delivery carries an id (X-Webhook-Id). DropbazarBD retries a failed delivery up to 5 times, so the same id can arrive again:
-- an id seen here was already handled and is acknowledged without doing the work twice. Server only (RLS on, no policy).
create table if not exists supplier_webhook_events (
  supplier_id bigint not null references suppliers(id),
  webhook_id text not null check (length(webhook_id) between 1 and 200),
  event text not null check (length(event) <= 100),
  outcome text not null default 'handled' check (length(outcome) <= 300),
  received_at timestamptz not null default now(),
  primary key (supplier_id, webhook_id)
);
alter table supplier_webhook_events enable row level security;

-- Old ids are of no use: DropbazarBD stops retrying after about an hour.
create index if not exists supplier_webhook_events_received_idx on supplier_webhook_events (received_at);
