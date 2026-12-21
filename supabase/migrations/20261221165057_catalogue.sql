-- Phase 3: catalogue (brief §02–05, §16). Market-scoped with composite FKs.

create type public.seller_kind as enum ('mart', 'restaurant');
create type public.seller_status as enum ('invited', 'active', 'suspended');
create type public.stock_mode as enum ('tracked', 'simple');
create type public.diet_type as enum ('veg', 'non_veg', 'egg');

-- ── Sellers ──
create table public.sellers (
  id             uuid primary key default gen_random_uuid(),
  market_id      uuid not null references public.markets (id),
  kind           public.seller_kind not null,
  name           text not null check (length(trim(name)) between 2 and 80),
  slug           text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description    text check (description is null or length(description) <= 200),
  location_label text check (location_label is null or length(location_label) <= 80),
  distance_m     int check (distance_m is null or distance_m between 0 and 50000),
  rating         numeric(2,1) check (rating is null or rating between 0 and 5),
  illustration   text check (illustration is null or length(illustration) <= 16),
  image_url      text,
  phone          text check (phone is null or phone ~ '^[6-9][0-9]{9}$'),
  fssai_number   text check (fssai_number is null or fssai_number ~ '^[0-9]{14}$'),
  status         public.seller_status not null default 'invited',
  is_open        boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (market_id, slug),
  unique (id, market_id)
);
create trigger sellers_set_updated_at before update on public.sellers
for each row execute function public.set_updated_at();

create table public.seller_memberships (
  seller_id  uuid not null,
  market_id  uuid not null,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  role       text not null default 'owner' check (role in ('owner', 'staff')),
  created_at timestamptz not null default now(),
  primary key (seller_id, user_id),
  foreign key (seller_id, market_id) references public.sellers (id, market_id)
);
create index seller_memberships_user_idx on public.seller_memberships (user_id);

-- ── Departments (Mart) and the pilot rule: one active seller per department ──
create table public.departments (
  id           uuid primary key default gen_random_uuid(),
  market_id    uuid not null references public.markets (id),
  name         text not null,
  slug         text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  illustration text,
  sort_order   int not null default 0,
  active       boolean not null default true,
  unique (market_id, slug),
  unique (id, market_id)
);

create table public.department_assignments (
  id            uuid primary key default gen_random_uuid(),
  market_id     uuid not null,
  department_id uuid not null,
  seller_id     uuid not null,
  active        boolean not null default true,
  created_by    uuid references public.profiles (id),
  created_at    timestamptz not null default now(),
  foreign key (department_id, market_id) references public.departments (id, market_id),
  foreign key (seller_id, market_id) references public.sellers (id, market_id)
);
-- Brief §18: reject a second active Mart assignment in a pilot department.
create unique index department_assignments_one_active
  on public.department_assignments (department_id) where active;
create index department_assignments_seller_idx on public.department_assignments (seller_id);

-- ── Categories (a seller's sidebar subcategories) and food tags ──
create table public.categories (
  id         uuid primary key default gen_random_uuid(),
  market_id  uuid not null,
  seller_id  uuid not null,
  name       text not null check (length(trim(name)) between 1 and 40),
  slug       text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  sort_order int not null default 0,
  unique (seller_id, slug),
  unique (id, seller_id),
  foreign key (seller_id, market_id) references public.sellers (id, market_id)
);

create table public.menu_tags (
  id           uuid primary key default gen_random_uuid(),
  market_id    uuid not null references public.markets (id),
  name         text not null,
  slug         text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  illustration text,
  sort_order   int not null default 0,
  unique (market_id, slug),
  unique (id, market_id)
);

-- ── Products ──
create table public.products (
  id           uuid primary key default gen_random_uuid(),
  market_id    uuid not null,
  seller_id    uuid not null,
  category_id  uuid,
  name         text not null check (length(trim(name)) between 2 and 80),
  description  text check (description is null or length(description) <= 300),
  pack_size    text check (pack_size is null or length(pack_size) <= 30),
  price_paise  bigint not null check (price_paise > 0 and price_paise <= 10000000),
  barcode      text check (barcode is null or barcode ~ '^[0-9A-Za-z-]{4,32}$'),
  diet         public.diet_type,
  illustration text check (illustration is null or length(illustration) <= 16),
  image_url    text,
  is_popular   boolean not null default false,
  sort_order   int not null default 0,
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, market_id),
  unique (id, seller_id),
  foreign key (seller_id, market_id) references public.sellers (id, market_id),
  foreign key (category_id, seller_id) references public.categories (id, seller_id)
);
create unique index products_seller_barcode on public.products (seller_id, barcode) where barcode is not null;
create index products_seller_active_idx on public.products (seller_id, active, sort_order);
create index products_name_search_idx on public.products using gin (to_tsvector('simple', name));
create trigger products_set_updated_at before update on public.products
for each row execute function public.set_updated_at();

create table public.product_menu_tags (
  product_id  uuid not null,
  menu_tag_id uuid not null,
  market_id   uuid not null,
  primary key (product_id, menu_tag_id),
  foreign key (product_id, market_id) references public.products (id, market_id) on delete cascade,
  foreign key (menu_tag_id, market_id) references public.menu_tags (id, market_id)
);
create index product_menu_tags_tag_idx on public.product_menu_tags (menu_tag_id);

-- ── Sizes and extras ──
create table public.option_groups (
  id         uuid primary key default gen_random_uuid(),
  market_id  uuid not null,
  product_id uuid not null,
  name       text not null check (length(trim(name)) between 1 and 40),
  min_select int not null default 0 check (min_select >= 0),
  max_select int not null default 1 check (max_select >= 1),
  sort_order int not null default 0,
  check (min_select <= max_select),
  unique (id, product_id),
  foreign key (product_id, market_id) references public.products (id, market_id) on delete cascade
);

create table public.option_values (
  id                uuid primary key default gen_random_uuid(),
  group_id          uuid not null references public.option_groups (id) on delete cascade,
  name              text not null check (length(trim(name)) between 1 and 40),
  price_delta_paise bigint not null default 0 check (price_delta_paise >= 0 and price_delta_paise <= 1000000),
  is_default        boolean not null default false,
  sort_order        int not null default 0,
  active            boolean not null default true
);
create index option_values_group_idx on public.option_values (group_id);

-- ── Inventory: free = on_hand − reserved − approved (brief §10) ──
create table public.inventory (
  product_id   uuid primary key,
  market_id    uuid not null,
  stock_mode   public.stock_mode not null default 'simple',
  on_hand      int not null default 0 check (on_hand >= 0),
  reserved     int not null default 0 check (reserved >= 0),
  approved     int not null default 0 check (approved >= 0),
  is_available boolean not null default true,
  updated_at   timestamptz not null default now(),
  check (stock_mode = 'simple' or reserved + approved <= on_hand),
  foreign key (product_id, market_id) references public.products (id, market_id) on delete cascade
);
create trigger inventory_set_updated_at before update on public.inventory
for each row execute function public.set_updated_at();

-- ── Saved items and cart ──
create table public.saved_items (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

create table public.cart_items (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles (id) on delete cascade,
  market_id        uuid not null references public.markets (id),
  product_id       uuid not null references public.products (id),
  option_value_ids uuid[] not null default '{}',
  options_key      text not null default '',
  quantity         int not null check (quantity between 1 and 20),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (user_id, product_id, options_key)
);
create index cart_items_user_idx on public.cart_items (user_id);
create trigger cart_items_set_updated_at before update on public.cart_items
for each row execute function public.set_updated_at();

-- ── Helpers ──
create or replace function private.is_seller_member(p_seller_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.seller_memberships m
    where m.seller_id = p_seller_id and m.user_id = (select auth.uid())
  );
$$;
revoke execute on function private.is_seller_member(uuid) from public, anon;
grant execute on function private.is_seller_member(uuid) to authenticated;

create or replace function private.is_market_admin(p_market_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$ select private.has_market_role(p_market_id, 'admin'); $$;
revoke execute on function private.is_market_admin(uuid) from public, anon;
grant execute on function private.is_market_admin(uuid) to authenticated;

-- Product is visible to shoppers: active product of an active seller.
create or replace function private.product_is_public(p_product_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.products p join public.sellers s on s.id = p.seller_id
    where p.id = p_product_id and p.active and s.status = 'active'
  );
$$;
revoke execute on function private.product_is_public(uuid) from public;
grant execute on function private.product_is_public(uuid) to anon, authenticated;

-- ── Row Level Security ──
alter table public.sellers enable row level security;
alter table public.seller_memberships enable row level security;
alter table public.departments enable row level security;
alter table public.department_assignments enable row level security;
alter table public.categories enable row level security;
alter table public.menu_tags enable row level security;
alter table public.products enable row level security;
alter table public.product_menu_tags enable row level security;
alter table public.option_groups enable row level security;
alter table public.option_values enable row level security;
alter table public.inventory enable row level security;
alter table public.saved_items enable row level security;
alter table public.cart_items enable row level security;

revoke all on public.sellers, public.seller_memberships, public.departments,
  public.department_assignments, public.categories, public.menu_tags, public.products,
  public.product_menu_tags, public.option_groups, public.option_values, public.inventory,
  public.saved_items, public.cart_items from anon, authenticated;

-- Public catalogue reads
grant select on public.departments, public.department_assignments, public.categories,
  public.menu_tags, public.product_menu_tags, public.option_groups, public.option_values,
  public.inventory to anon, authenticated;
grant select (id, market_id, kind, name, slug, description, location_label, distance_m, rating,
  illustration, image_url, status, is_open) on public.sellers to anon, authenticated;
grant select (phone, fssai_number, created_at, updated_at) on public.sellers to authenticated;
grant select on public.products to anon, authenticated;

create policy "Active sellers are public" on public.sellers for select to anon, authenticated
using (status = 'active');
create policy "Members and admins see their sellers" on public.sellers for select to authenticated
using (private.is_seller_member(id) or private.is_market_admin(market_id));

create policy "Departments are public" on public.departments for select to anon, authenticated
using (active);
create policy "Assignments are public" on public.department_assignments for select to anon, authenticated
using (active or private.is_market_admin(market_id));
create policy "Categories are public" on public.categories for select to anon, authenticated using (true);
create policy "Menu tags are public" on public.menu_tags for select to anon, authenticated using (true);

create policy "Public products" on public.products for select to anon, authenticated
using (private.product_is_public(id));
create policy "Members and admins see all their products" on public.products for select to authenticated
using (private.is_seller_member(seller_id) or private.is_market_admin(market_id));

create policy "Product tags readable" on public.product_menu_tags for select to anon, authenticated using (true);
create policy "Option groups readable" on public.option_groups for select to anon, authenticated using (true);
create policy "Option values readable" on public.option_values for select to anon, authenticated using (true);
create policy "Inventory readable" on public.inventory for select to anon, authenticated using (true);

-- Seller writes (own shop only). Reserved/approved quantities change only via functions.
grant insert (market_id, seller_id, category_id, name, description, pack_size, price_paise, barcode,
  diet, illustration, image_url, is_popular, sort_order, active) on public.products to authenticated;
grant update (category_id, name, description, pack_size, price_paise, barcode, diet, illustration,
  image_url, is_popular, sort_order, active) on public.products to authenticated;
create policy "Members insert own products" on public.products for insert to authenticated
with check (private.is_seller_member(seller_id));
create policy "Members update own products" on public.products for update to authenticated
using (private.is_seller_member(seller_id)) with check (private.is_seller_member(seller_id));

grant insert (product_id, market_id, stock_mode, on_hand, is_available) on public.inventory to authenticated;
grant update (stock_mode, on_hand, is_available) on public.inventory to authenticated;
create policy "Members insert own inventory" on public.inventory for insert to authenticated
with check (exists (select 1 from public.products p where p.id = product_id and private.is_seller_member(p.seller_id)));
create policy "Members update own inventory" on public.inventory for update to authenticated
using (exists (select 1 from public.products p where p.id = product_id and private.is_seller_member(p.seller_id)))
with check (exists (select 1 from public.products p where p.id = product_id and private.is_seller_member(p.seller_id)));

grant insert (market_id, seller_id, name, slug, sort_order) on public.categories to authenticated;
grant update (name, sort_order) on public.categories to authenticated;
create policy "Members insert own categories" on public.categories for insert to authenticated
with check (private.is_seller_member(seller_id));
create policy "Members update own categories" on public.categories for update to authenticated
using (private.is_seller_member(seller_id)) with check (private.is_seller_member(seller_id));

grant insert, delete on public.product_menu_tags to authenticated;
create policy "Members tag own products" on public.product_menu_tags for insert to authenticated
with check (exists (select 1 from public.products p where p.id = product_id and private.is_seller_member(p.seller_id)));
create policy "Members untag own products" on public.product_menu_tags for delete to authenticated
using (exists (select 1 from public.products p where p.id = product_id and private.is_seller_member(p.seller_id)));

-- Memberships: a user sees their own; admins see their market's.
grant select on public.seller_memberships to authenticated;
create policy "Own memberships" on public.seller_memberships for select to authenticated
using (user_id = (select auth.uid()) or private.is_market_admin(market_id));

-- Admin writes: sellers and department assignments.
grant insert (market_id, kind, name, slug, description, location_label, distance_m, rating,
  illustration, image_url, phone, fssai_number, status, is_open) on public.sellers to authenticated;
grant update (name, description, location_label, distance_m, rating, illustration, image_url,
  phone, fssai_number, status) on public.sellers to authenticated;
create policy "Admins insert sellers" on public.sellers for insert to authenticated
with check (private.is_market_admin(market_id));
create policy "Admins update sellers" on public.sellers for update to authenticated
using (private.is_market_admin(market_id)) with check (private.is_market_admin(market_id));

grant update (is_open) on public.sellers to authenticated;
create policy "Members open or close their shop" on public.sellers for update to authenticated
using (private.is_seller_member(id)) with check (private.is_seller_member(id));

grant insert (market_id, department_id, seller_id, active, created_by) on public.department_assignments to authenticated;
grant update (active) on public.department_assignments to authenticated;
create policy "Admins assign departments" on public.department_assignments for insert to authenticated
with check (private.is_market_admin(market_id));
create policy "Admins end assignments" on public.department_assignments for update to authenticated
using (private.is_market_admin(market_id)) with check (private.is_market_admin(market_id));

-- Saved items and cart: owner only. Cart rows are written only by cart functions.
grant select, insert, delete on public.saved_items to authenticated;
create policy "Own saved items" on public.saved_items for select to authenticated
using (user_id = (select auth.uid()));
create policy "Save public products" on public.saved_items for insert to authenticated
with check (user_id = (select auth.uid()) and private.product_is_public(product_id));
create policy "Unsave own items" on public.saved_items for delete to authenticated
using (user_id = (select auth.uid()));

grant select on public.cart_items to authenticated;
create policy "Own cart" on public.cart_items for select to authenticated
using (user_id = (select auth.uid()));

-- ── Cart commands (brief §05: one restaurant per cart, enforced on the server) ──
create or replace function public.cart_add(
  p_product_id uuid,
  p_quantity int,
  p_option_value_ids uuid[] default '{}',
  p_replace_restaurant boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_product record;
  v_conflict record;
  v_ids uuid[];
  v_key text;
  v_group record;
  v_count int;
begin
  if v_user is null then
    raise exception 'Sign in to add items' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 20 then
    raise exception 'Quantity must be between 1 and 20' using errcode = '22023';
  end if;

  select p.id, p.market_id, p.seller_id, s.kind, s.name as seller_name, s.is_open,
         i.is_available, i.stock_mode, i.on_hand - i.reserved - i.approved as free
  into v_product
  from public.products p
  join public.sellers s on s.id = p.seller_id
  left join public.inventory i on i.product_id = p.id
  where p.id = p_product_id and p.active and s.status = 'active';
  if not found then
    raise exception 'This item is no longer available' using errcode = 'P0002';
  end if;
  if not private.has_market_role(v_product.market_id, 'student') then
    raise exception 'Only students can shop' using errcode = '42501';
  end if;
  if coalesce(v_product.is_available, false) = false
     or (v_product.stock_mode = 'tracked' and v_product.free < 1) then
    raise exception 'This item is out of stock' using errcode = 'P0001';
  end if;

  -- Validate options: belong to this product, respect min/max per group.
  v_ids := coalesce((select array_agg(distinct x order by x) from unnest(p_option_value_ids) x), '{}');
  if exists (
    select 1 from unnest(v_ids) x
    where not exists (
      select 1 from public.option_values v join public.option_groups g on g.id = v.group_id
      where v.id = x and v.active and g.product_id = p_product_id))
  then
    raise exception 'Invalid option' using errcode = '22023';
  end if;
  for v_group in select id, name, min_select, max_select from public.option_groups where product_id = p_product_id loop
    select count(*) into v_count from public.option_values v where v.group_id = v_group.id and v.id = any (v_ids);
    if v_count < v_group.min_select or v_count > v_group.max_select then
      raise exception 'Choose % for %', v_group.min_select, v_group.name using errcode = '22023';
    end if;
  end loop;
  v_key := array_to_string(v_ids, ',');

  -- One restaurant at a time; Mart items are never touched.
  if v_product.kind = 'restaurant' then
    select s.id, s.name into v_conflict
    from public.cart_items c
    join public.products p on p.id = c.product_id
    join public.sellers s on s.id = p.seller_id
    where c.user_id = v_user and s.kind = 'restaurant' and s.id <> v_product.seller_id
    limit 1;
    if found then
      if not p_replace_restaurant then
        return jsonb_build_object('status', 'restaurant_conflict',
          'current_restaurant', v_conflict.name, 'new_restaurant', v_product.seller_name);
      end if;
      delete from public.cart_items c
      using public.products p, public.sellers s
      where c.product_id = p.id and p.seller_id = s.id
        and c.user_id = v_user and s.kind = 'restaurant' and s.id <> v_product.seller_id;
    end if;
  end if;

  insert into public.cart_items (user_id, market_id, product_id, option_value_ids, options_key, quantity)
  values (v_user, v_product.market_id, p_product_id, v_ids, v_key, p_quantity)
  on conflict (user_id, product_id, options_key)
  do update set quantity = least(20, public.cart_items.quantity + excluded.quantity);

  return jsonb_build_object('status', 'added');
end;
$$;
revoke all on function public.cart_add(uuid, int, uuid[], boolean) from public, anon;
grant execute on function public.cart_add(uuid, int, uuid[], boolean) to authenticated;

create or replace function public.cart_set_quantity(p_item_id uuid, p_quantity int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_quantity is null or p_quantity < 0 or p_quantity > 20 then
    raise exception 'Quantity must be between 0 and 20' using errcode = '22023';
  end if;
  if p_quantity = 0 then
    delete from public.cart_items where id = p_item_id and user_id = (select auth.uid());
  else
    update public.cart_items set quantity = p_quantity
    where id = p_item_id and user_id = (select auth.uid());
  end if;
end;
$$;
revoke all on function public.cart_set_quantity(uuid, int) from public, anon;
grant execute on function public.cart_set_quantity(uuid, int) to authenticated;

-- ── Product images bucket: public read, sellers write under their seller id ──
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "Sellers upload product images" on storage.objects for insert to authenticated
with check (bucket_id = 'product-images'
  and private.is_seller_member(((storage.foldername(name))[1])::uuid));
create policy "Sellers replace product images" on storage.objects for update to authenticated
using (bucket_id = 'product-images'
  and private.is_seller_member(((storage.foldername(name))[1])::uuid));
