-- MIx Shop BD: Phase 7 additions (comment and Messenger bot). Run after 0007_social.sql.
-- Safe to run twice.

-- 1. conversations / messages (created in 0001) get what the Messenger flow needs to remember.
--    A conversation is one Messenger person (platform 'facebook', external_user_id = the page-scoped id).
alter table conversations add column if not exists state jsonb not null default '{}'::jsonb;   -- where the person is in the order flow
alter table conversations add column if not exists state_version integer not null default 0;   -- guards against two events changing the state at once
alter table conversations add column if not exists state_updated_at timestamptz;
alter table conversations add column if not exists last_inbound_at timestamptz;                -- last message FROM the person: Meta lets us answer only within 24 hours of it
alter table conversations add column if not exists handoff_reason text;                        -- human_requested, complaint, order_problem, bot_stuck, human_replied, admin
alter table conversations add column if not exists handoff_at timestamptz;
alter table conversations add column if not exists needs_attention boolean not null default false;  -- a person must look at this conversation
alter table conversations add column if not exists last_product_id uuid references products(id) on delete set null;
alter table conversations add column if not exists welcomed_at timestamptz;                    -- the welcome menu is sent at most once a day

create index if not exists conversations_attention_idx on conversations (needs_attention, last_message_at desc);
create index if not exists conversations_recent_idx on conversations (last_message_at desc);
create index if not exists messages_conversation_idx on messages (conversation_id, created_at desc);
create index if not exists messages_out_recent_idx on messages (created_at desc) where direction = 'out';

-- 2. Everything Meta sends us goes into this queue first, so the webhook can answer 200 at once and a retry from Meta
--    (it repeats a delivery that was not answered quickly) never creates a second reply: event_key is unique.
create table if not exists bot_events (
  id bigint generated always as identity primary key,
  event_key text not null unique,                       -- message id, comment id, ...
  source text not null check (source in ('messenger', 'fb_comment', 'ig_comment', 'echo')),
  payload jsonb not null,                               -- our own cleaned-up copy, not Meta's raw body
  status text not null default 'pending' check (status in ('pending', 'processing', 'done', 'ignored', 'failed', 'uncertain')),
  attempts integer not null default 0,
  send_state text check (send_state in ('sending', 'sent')),  -- set just before a reply goes out: a stopped worker then means "uncertain", never a second reply
  error text,
  run_after timestamptz not null default now(),
  locked_at timestamptz,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);
create index if not exists bot_events_pending_idx on bot_events (run_after, id) where status = 'pending';
create index if not exists bot_events_received_idx on bot_events (received_at desc);

-- 3. Comments on our posts: what was asked, how it was sorted, what we answered.
create table if not exists bot_comments (
  id bigint generated always as identity primary key,
  platform social_platform not null check (platform in ('facebook', 'instagram')),
  comment_id text not null unique,
  post_external_id text,                                -- the post the comment is on (matches social_posts.external_post_id)
  social_post_id bigint references social_posts(id) on delete set null,
  product_id uuid references products(id) on delete set null,
  author_id text,
  author_name text,
  body text not null,
  category text check (category in ('price', 'stock', 'order', 'complaint', 'spam', 'other')),
  state text not null default 'received' check (state in ('received', 'replied', 'ignored', 'needs_you', 'failed')),
  reply_text text,
  reply_id text,
  ai_source text,                                       -- AI provider that wrote the reply, or 'template'
  error text,
  error_kind text,
  created_at timestamptz not null default now(),
  replied_at timestamptz
);
create index if not exists bot_comments_created_idx on bot_comments (created_at desc);
create index if not exists bot_comments_replied_idx on bot_comments (replied_at desc) where state = 'replied';
create index if not exists bot_comments_author_idx on bot_comments (platform, author_id, created_at desc);

-- Server side only: RLS on and no policy, so anon and signed-in customers cannot read or write these tables.
alter table bot_events enable row level security;
alter table bot_comments enable row level security;

-- 4. Bot settings live in app_settings under the key 'bot' (Admin > Inbox). The bot starts switched OFF:
--    the webhook still stores what Meta sends, but nothing is answered until you turn it on.
insert into app_settings (key, value) values
  ('bot', '{"enabled": false, "comments": true, "messenger": true, "comments_per_hour": 20, "comments_per_day": 100, "messages_per_hour": 12}')
on conflict (key) do nothing;

-- 5. Take the next events to work on. Safe with several workers at once (skip locked).
--    Work left "processing" by a stopped worker for over 10 minutes: if nothing had been sent it goes back in the queue,
--    if a reply was already going out it is marked "uncertain" for a person to check (a second reply could be a duplicate).
create or replace function bot_claim_events(p_limit integer default 5, p_ids bigint[] default null)
returns setof bot_events
language plpgsql security definer set search_path = public as $$
begin
  update bot_events
     set status = 'uncertain', processed_at = now(),
         error = 'The worker stopped while a reply was going out. Check the page before replying by hand.'
   where status = 'processing' and locked_at < now() - interval '10 minutes' and send_state is not null;

  update bot_events set status = 'pending', locked_at = null
   where status = 'processing' and locked_at < now() - interval '10 minutes' and send_state is null;

  -- RETURN QUERY needs a SELECT, so the UPDATE runs inside a WITH and its rows are selected.
  return query
  with picked as (
    select id from bot_events
     where status = 'pending' and run_after <= now() and (p_ids is null or id = any (p_ids))
     order by run_after, id
     limit greatest(least(p_limit, 50), 1)
     for update skip locked
  ),
  claimed as (
    update bot_events e
       set status = 'processing', locked_at = now(), attempts = e.attempts + 1
      from picked
     where e.id = picked.id
    returning e.*
  )
  select * from claimed;
end
$$;

-- 6. Customer messages and comments are personal data: keep them only as long as needed.
--    Removes finished events, old messages and comments, and conversations with nothing left. Returns what it removed.
create or replace function bot_prune(p_days integer default 60)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_cut timestamptz := now() - make_interval(days => greatest(p_days, 7));
  v_events integer;
  v_messages integer;
  v_comments integer;
  v_conversations integer;
begin
  delete from bot_events where status in ('done', 'ignored', 'failed') and received_at < v_cut;
  get diagnostics v_events = row_count;
  delete from messages where created_at < v_cut;
  get diagnostics v_messages = row_count;
  delete from bot_comments where created_at < v_cut;
  get diagnostics v_comments = row_count;
  delete from conversations c
   where coalesce(c.last_message_at, c.created_at) < v_cut and not c.needs_attention
     and not exists (select 1 from messages m where m.conversation_id = c.id);
  get diagnostics v_conversations = row_count;
  return jsonb_build_object('events', v_events, 'messages', v_messages, 'comments', v_comments, 'conversations', v_conversations);
end
$$;

revoke all on function bot_claim_events(integer, bigint[]) from public, anon, authenticated;
revoke all on function bot_prune(integer) from public, anon, authenticated;
grant execute on function bot_claim_events(integer, bigint[]) to service_role;
grant execute on function bot_prune(integer) to service_role;
