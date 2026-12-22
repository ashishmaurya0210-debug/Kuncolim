-- Storefront redesign (22 Dec): pickup points in the header, admin-controlled ads,
-- and picture slots that admins fill later.

-- ── Pickup (drop) points: data, never hard-coded ──
create table public.drop_points (
  id uuid primary key default gen_random_uuid(),
  market_id uuid not null references public.markets (id) on delete cascade,
  name text not null check (length(btrim(name)) between 2 and 60),
  sort_order int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (market_id, name),
  unique (id, market_id)
);
alter table public.drop_points enable row level security;
grant select on public.drop_points to anon, authenticated;
create policy "Active drop points are public" on public.drop_points for select to anon, authenticated
using (active);
create policy "Admins see all drop points" on public.drop_points for select to authenticated
using (private.is_market_admin(market_id));
grant insert (market_id, name, sort_order, active) on public.drop_points to authenticated;
grant update (name, sort_order, active) on public.drop_points to authenticated;
create policy "Admins add drop points" on public.drop_points for insert to authenticated
with check (private.is_market_admin(market_id));
create policy "Admins edit drop points" on public.drop_points for update to authenticated
using (private.is_market_admin(market_id)) with check (private.is_market_admin(market_id));

-- ── Picture slots (filled by admins later; illustration stays the fallback) ──
alter table public.categories add column image_url text;
alter table public.departments add column image_url text;
alter table public.menu_tags add column image_url text;

-- ── Sponsored ads: shown only when an admin turns them on ──
create type public.ad_placement as enum ('mart', 'food');

create table public.ads (
  id uuid primary key default gen_random_uuid(),
  market_id uuid not null references public.markets (id) on delete cascade,
  placement public.ad_placement not null,
  title text not null check (length(btrim(title)) between 2 and 60),
  subtitle text check (subtitle is null or length(subtitle) <= 120),
  cta_label text check (cta_label is null or length(cta_label) between 2 and 24),
  -- Internal links only, so an ad can never send students off-site.
  link_path text check (link_path is null or (link_path ~ '^/[A-Za-z0-9/_?=&%.-]*$' and link_path !~ '^//')),
  image_url text,
  active boolean not null default false,
  starts_at timestamptz,
  ends_at timestamptz,
  sort_order int not null default 0,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create index ads_market_placement_idx on public.ads (market_id, placement) where active;
alter table public.ads enable row level security;

grant select (id, market_id, placement, title, subtitle, cta_label, link_path, image_url,
  active, starts_at, ends_at, sort_order) on public.ads to anon, authenticated;
grant select (created_by, created_at, updated_at) on public.ads to authenticated;
create policy "Live ads are public" on public.ads for select to anon, authenticated
using (active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()));
create policy "Admins see all ads" on public.ads for select to authenticated
using (private.is_market_admin(market_id));

grant insert (market_id, placement, title, subtitle, cta_label, link_path, image_url, active,
  starts_at, ends_at, sort_order) on public.ads to authenticated;
grant update (placement, title, subtitle, cta_label, link_path, image_url, active, starts_at,
  ends_at, sort_order) on public.ads to authenticated;
grant delete on public.ads to authenticated;
create policy "Admins create ads" on public.ads for insert to authenticated
with check (private.is_market_admin(market_id));
create policy "Admins edit ads" on public.ads for update to authenticated
using (private.is_market_admin(market_id)) with check (private.is_market_admin(market_id));
create policy "Admins delete ads" on public.ads for delete to authenticated
using (private.is_market_admin(market_id));

create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger ads_touch before update on public.ads
for each row execute function private.touch_updated_at();

-- Every ad change is audited.
create or replace function private.audit_ad_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_row public.ads := coalesce(new, old);
begin
  insert into public.audit_logs (market_id, actor_id, action, entity, entity_id, data)
  values (v_row.market_id, (select auth.uid()), 'ad.' || lower(tg_op), 'ad', v_row.id::text,
          jsonb_build_object('title', v_row.title, 'active', v_row.active, 'placement', v_row.placement));
  return null;
end $$;
revoke execute on function private.audit_ad_change() from public, anon, authenticated;
create trigger ads_audit after insert or update or delete on public.ads
for each row execute function private.audit_ad_change();

-- Ad pictures: public bucket, path "<market_id>/<file>", admins of that market write.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ad-images', 'ad-images', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "Admins upload ad images" on storage.objects for insert to authenticated
with check (bucket_id = 'ad-images'
  and private.is_market_admin(((storage.foldername(name))[1])::uuid));
create policy "Admins replace ad images" on storage.objects for update to authenticated
using (bucket_id = 'ad-images'
  and private.is_market_admin(((storage.foldername(name))[1])::uuid));
create policy "Admins delete ad images" on storage.objects for delete to authenticated
using (bucket_id = 'ad-images'
  and private.is_market_admin(((storage.foldername(name))[1])::uuid));
