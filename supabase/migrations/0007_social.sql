-- MIx Shop BD: Phase 6 additions (social content engine). Run after 0006_ai.sql.
-- Safe to run twice.

-- 1. social_posts (created in 0001) gets what the posting job needs to remember.
--    One row per product per platform per post.
alter table social_posts add column if not exists dedupe_key text;          -- "<product id>:<platform>:<Dhaka date>": the same product is never posted twice a day on a platform
alter table social_posts add column if not exists size text;                -- creative shape: 1:1, 4:5 or 9:16
alter table social_posts add column if not exists price numeric(12,2);      -- selling price the caption was written for (a retry is skipped if it changed)
alter table social_posts add column if not exists ai_source text;           -- which AI provider wrote the caption, or 'template'
alter table social_posts add column if not exists error_kind text;          -- rate_limit, auth, rejected, network, ...
alter table social_posts add column if not exists retryable boolean not null default true;
alter table social_posts add column if not exists next_attempt_at timestamptz;
alter table social_posts add column if not exists external_url text;        -- link to the post, when the platform gives one
alter table social_posts add column if not exists alerted boolean not null default false;  -- the final failure was sent to Telegram
alter table social_posts add column if not exists updated_at timestamptz not null default now();

drop trigger if exists social_posts_updated_at on social_posts;
create trigger social_posts_updated_at before update on social_posts for each row execute function set_updated_at();

create unique index if not exists social_posts_dedupe_idx on social_posts (dedupe_key) where dedupe_key is not null;
create index if not exists social_posts_status_idx on social_posts (status, platform, created_at desc);
create index if not exists social_posts_created_idx on social_posts (created_at desc);

-- 2. Public bucket for the creatives we draw (Instagram needs a public address to fetch the picture from).
insert into storage.buckets (id, name, public)
values ('social-creatives', 'social-creatives', true)
on conflict (id) do nothing;

-- 3. Posting settings live in app_settings under the key 'social' (Admin > Social). Posting starts switched OFF:
--    nothing is posted until you read some real captions and turn it on.
insert into app_settings (key, value) values
  ('social', '{"enabled": false, "per_day": 3, "cooldown_days": 14, "telegram": true, "facebook": false, "instagram": false}')
on conflict (key) do nothing;

-- 4. Products that may be posted now: visible, not discontinued, in stock, priced, with a picture, and not posted
--    (or waiting to be posted) in the last p_cooldown_days days. New products come first, then discounted ones,
--    then a random sample of the rest; the job ranks them. Only the server (service role) may call it.
create or replace function social_candidates(p_cooldown_days integer default 14, p_new_days integer default 7, p_limit integer default 300)
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
  from (
    select p.id, p.name, p.slug, p.product_code, p.category_id,
           c.slug as category_slug, c.name as category_name,
           p.description_html, p.selling_price, p.compare_at_price, p.created_at,
           img.url as image_url, img.is_mirrored
    from products p
    join lateral (
      select i.url, i.is_mirrored from product_images i
      where i.product_id = p.id
      order by i.is_mirrored desc, i.sort_order, i.id
      limit 1
    ) img on true
    left join categories c on c.id = p.category_id
    where p.is_visible and not p.is_discontinued and p.in_stock
      and p.selling_price is not null and p.selling_price > 0
      and not exists (
        select 1 from social_posts s
        where s.product_id = p.id
          and s.status in ('queued', 'posted')
          and s.created_at > now() - make_interval(days => greatest(p_cooldown_days, 0))
      )
    order by (p.created_at > now() - make_interval(days => greatest(p_new_days, 0))) desc,
             (p.compare_at_price is not null and p.compare_at_price > p.selling_price) desc,
             random()
    limit greatest(least(p_limit, 1000), 1)
  ) t
$$;

revoke all on function social_candidates(integer, integer, integer) from public, anon, authenticated;
grant execute on function social_candidates(integer, integer, integer) to service_role;
