-- Phase 4 (2/2): COD checkout, suborders, stock holds, order codes and private PINs
-- (brief §06, §08, §10; BUSINESS_RULES R5, R7, R8.7, R9.1).
-- All writes go through place_order / cancel_suborder; tables are read-only to clients.

create type public.order_status as enum ('confirmed', 'payment_pending', 'cancelled', 'completed');
create type public.suborder_status as enum ('confirmed', 'approved', 'ready', 'collected', 'cancelled', 'no_show');
create type public.run_fallback as enum ('move', 'cancel');
create type public.credential_status as enum ('active', 'consumed', 'revoked');

create sequence public.order_number_seq start 101;

create table public.orders (
  id                  uuid primary key default gen_random_uuid(),
  market_id           uuid not null references public.markets (id),
  student_id          uuid not null references auth.users (id),
  order_number        bigint not null unique default nextval('public.order_number_seq'),
  checkout_request_id uuid not null,
  status              public.order_status not null default 'confirmed',
  gross_paise         bigint not null check (gross_paise >= 0),
  discount_paise      bigint not null default 0 check (discount_paise >= 0),
  net_paise           bigint not null check (net_paise >= 0),
  advance_paise       bigint not null default 0 check (advance_paise >= 0),
  cod_paise           bigint not null check (cod_paise >= 0),
  created_at          timestamptz not null default now(),
  check (net_paise = gross_paise - discount_paise and advance_paise + cod_paise = net_paise),
  unique (student_id, checkout_request_id),
  unique (id, market_id)
);
create index orders_student_idx on public.orders (student_id, created_at desc);

create table public.suborders (
  id             uuid primary key default gen_random_uuid(),
  market_id      uuid not null,
  order_id       uuid not null,
  seller_id      uuid not null,
  run_id         uuid not null,
  drop_point_id  uuid not null,
  fallback       public.run_fallback not null,
  code           text not null unique check (code ~ '^KN[0-9]+-[0-9]+$'),
  status         public.suborder_status not null default 'confirmed',
  gross_paise    bigint not null check (gross_paise >= 0),
  discount_paise bigint not null default 0 check (discount_paise >= 0),
  net_paise      bigint not null check (net_paise >= 0),
  advance_paise  bigint not null default 0 check (advance_paise >= 0),
  cod_paise      bigint not null check (cod_paise >= 0),
  rollover_count int not null default 0,
  cancelled_at   timestamptz,
  cancelled_by   text check (cancelled_by in ('student', 'seller', 'admin', 'system')),
  cancel_reason  text check (cancel_reason is null or length(cancel_reason) <= 200),
  created_at     timestamptz not null default now(),
  check (net_paise = gross_paise - discount_paise and advance_paise + cod_paise = net_paise),
  check ((status = 'cancelled') = (cancelled_at is not null)),
  unique (id, market_id),
  foreign key (order_id, market_id) references public.orders (id, market_id),
  foreign key (seller_id, market_id) references public.sellers (id, market_id),
  foreign key (run_id, seller_id) references public.delivery_runs (id, seller_id),
  foreign key (drop_point_id, market_id) references public.drop_points (id, market_id)
);
create index suborders_order_idx on public.suborders (order_id);
create index suborders_run_idx on public.suborders (run_id) where status <> 'cancelled';
create index suborders_seller_idx on public.suborders (seller_id, created_at desc);

create table public.order_items (
  id               uuid primary key default gen_random_uuid(),
  market_id        uuid not null,
  suborder_id      uuid not null,
  product_id       uuid not null references public.products (id),
  name             text not null,
  pack_size        text,
  unit_price_paise bigint not null check (unit_price_paise >= 0),
  options          jsonb not null default '[]',
  quantity         int not null check (quantity between 1 and 20),
  line_total_paise bigint not null check (line_total_paise = unit_price_paise * quantity),
  reserved_qty     int not null default 0 check (reserved_qty between 0 and quantity),
  status           text not null default 'active' check (status in ('active', 'removed')),
  foreign key (suborder_id, market_id) references public.suborders (id, market_id) on delete cascade
);
create index order_items_suborder_idx on public.order_items (suborder_id);

create table public.suborder_events (
  id          bigint generated always as identity primary key,
  market_id   uuid not null,
  suborder_id uuid not null,
  actor_id    uuid,
  event       text not null,
  data        jsonb not null default '{}',
  created_at  timestamptz not null default now(),
  foreign key (suborder_id, market_id) references public.suborders (id, market_id) on delete cascade
);
create index suborder_events_idx on public.suborder_events (suborder_id, created_at);

-- PINs are never stored: the PIN is derived on demand as HMAC(secret, suborder:version)
-- with a key kept in Supabase Vault. Rotating = bumping version. Only the owner can read it.
create table public.pickup_credentials (
  suborder_id     uuid primary key,
  market_id       uuid not null,
  version         int not null default 1 check (version >= 1),
  status          public.credential_status not null default 'active',
  failed_attempts int not null default 0 check (failed_attempts >= 0),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  foreign key (suborder_id, market_id) references public.suborders (id, market_id) on delete cascade
);
create trigger pickup_credentials_touch before update on public.pickup_credentials
for each row execute function private.touch_updated_at();

select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'kuncolim_pin_secret',
                           'HMAC key for pickup PINs (never expose)')
where not exists (select 1 from vault.secrets where name = 'kuncolim_pin_secret');

create or replace function private.pickup_pin(p_suborder_id uuid, p_version int)
returns text language sql stable security definer set search_path = '' as $$
  select lpad(((('x' || substr(encode(extensions.hmac(
           p_suborder_id::text || ':' || p_version::text,
           (select decrypted_secret from vault.decrypted_secrets where name = 'kuncolim_pin_secret'),
           'sha256'), 'hex'), 1, 7))::bit(28)::int) % 10000)::text, 4, '0');
$$;
revoke execute on function private.pickup_pin(uuid, int) from public, anon, authenticated;

-- ── Who may see a suborder: its student, that shop's members, market admins ──
create or replace function private.can_see_suborder(p_suborder_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.suborders s join public.orders o on o.id = s.order_id
    where s.id = p_suborder_id
      and (o.student_id = (select auth.uid())
           or private.is_seller_member(s.seller_id)
           or private.is_market_admin(s.market_id)));
$$;
revoke execute on function private.can_see_suborder(uuid) from public;
grant execute on function private.can_see_suborder(uuid) to authenticated;

alter table public.orders enable row level security;
alter table public.suborders enable row level security;
alter table public.order_items enable row level security;
alter table public.suborder_events enable row level security;
alter table public.pickup_credentials enable row level security;

grant select on public.orders, public.suborders, public.order_items, public.suborder_events to authenticated;
create policy "Students read their orders; admins read all" on public.orders for select to authenticated
using (student_id = (select auth.uid()) or private.is_market_admin(market_id));
create policy "Owner, shop and admins read suborders" on public.suborders for select to authenticated
using (private.can_see_suborder(id));
create policy "Owner, shop and admins read items" on public.order_items for select to authenticated
using (private.can_see_suborder(suborder_id));
create policy "Owner, shop and admins read events" on public.suborder_events for select to authenticated
using (private.can_see_suborder(suborder_id));
-- pickup_credentials: no client access at all (RLS on, no policies, no grants).
revoke all on public.pickup_credentials from anon, authenticated;

-- ── Place an order: COD Mart sections of the cart (food waits for online payment, Phase 6) ──
-- p_sections: [{"seller_id","run_id","drop_point_id","fallback"}] for every Mart shop in the cart.
-- Returns {status:'placed', order_id} | {status:'price_changed', net_paise}.
create or replace function public.place_order(
  p_checkout_request_id uuid,
  p_sections            jsonb,
  p_expected_net_paise  bigint
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user     uuid := (select auth.uid());
  v_market   uuid;
  v_order    uuid;
  v_number   bigint;
  v_total    bigint;
  v_bad      text;
  v_row      record;
  v_idx      int := 0;
  v_sub      uuid;
  v_sub_net  bigint;
  v_sec      record;
begin
  if v_user is null then
    raise exception 'Sign in to place an order' using errcode = '42501';
  end if;
  if p_checkout_request_id is null then
    raise exception 'Missing checkout request' using errcode = '22023';
  end if;
  select market_id into v_market from public.profiles where id = v_user;
  if v_market is null or not private.has_market_role(v_market, 'student') then
    raise exception 'Only students can place orders' using errcode = '42501';
  end if;

  -- One checkout at a time per student; a repeated request returns the same order.
  perform pg_advisory_xact_lock(hashtextextended('place_order:' || v_user::text, 0));
  select id into v_order from public.orders
  where student_id = v_user and checkout_request_id = p_checkout_request_id;
  if found then
    return jsonb_build_object('status', 'placed', 'order_id', v_order, 'repeat', true);
  end if;

  perform private.ensure_runs(v_market);
  perform 1 from public.cart_items where user_id = v_user for update;

  -- Price Mart lines from current data.
  create temp table if not exists kc_lines (
    cart_item_id uuid, product_id uuid, seller_id uuid, seller_name text, seller_open boolean,
    name text, pack_size text, unit_price bigint, options jsonb, quantity int, tracked boolean, ok boolean
  ) on commit drop;
  truncate pg_temp.kc_lines;
  insert into pg_temp.kc_lines
  select c.id, c.product_id, p.seller_id, s.name, s.is_open, p.name, p.pack_size,
         p.price_paise + coalesce((select sum(v.price_delta_paise) from public.option_values v
                                   where v.id = any (c.option_value_ids)), 0),
         coalesce((select jsonb_agg(jsonb_build_object('name', v.name, 'price_delta_paise', v.price_delta_paise)
                                    order by g.sort_order, v.sort_order)
                   from public.option_values v join public.option_groups g on g.id = v.group_id
                   where v.id = any (c.option_value_ids)), '[]'::jsonb),
         c.quantity,
         coalesce(i.stock_mode = 'tracked', false),
         p.active and s.status = 'active' and coalesce(i.is_available, false)
           and not exists (select 1 from unnest(c.option_value_ids) x
                           where not exists (select 1 from public.option_values v where v.id = x and v.active))
  from public.cart_items c
  join public.products p on p.id = c.product_id
  join public.sellers s on s.id = p.seller_id
  left join public.inventory i on i.product_id = p.id
  where c.user_id = v_user and c.market_id = v_market and s.kind = 'mart';

  if not exists (select 1 from pg_temp.kc_lines) then
    raise exception 'Your cart has no Mart items to order' using errcode = 'P0001';
  end if;
  select name into v_bad from pg_temp.kc_lines where not ok limit 1;
  if found then
    raise exception '% is no longer available. Remove it from your cart.', v_bad using errcode = 'P0001';
  end if;
  select seller_name into v_bad from pg_temp.kc_lines where not seller_open limit 1;
  if found then
    raise exception '% is closed today', v_bad using errcode = 'P0001';
  end if;

  -- Every shop needs a valid open slot, a gate that run serves, and a fallback.
  create temp table if not exists kc_secs (seller_id uuid, run_id uuid, drop_point_id uuid, fallback text) on commit drop;
  truncate pg_temp.kc_secs;
  insert into pg_temp.kc_secs
  select (x ->> 'seller_id')::uuid, (x ->> 'run_id')::uuid, (x ->> 'drop_point_id')::uuid, x ->> 'fallback'
  from jsonb_array_elements(coalesce(p_sections, '[]'::jsonb)) x;

  for v_row in select distinct seller_id, seller_name from pg_temp.kc_lines order by seller_name loop
    select * into v_sec from pg_temp.kc_secs where seller_id = v_row.seller_id;
    if not found or v_sec.run_id is null or v_sec.drop_point_id is null then
      raise exception 'Choose a delivery slot and pickup point for %', v_row.seller_name using errcode = '22023';
    end if;
    if v_sec.fallback is null or v_sec.fallback not in ('move', 'cancel') then
      raise exception 'Choose what happens if % cannot deliver', v_row.seller_name using errcode = '22023';
    end if;
    perform 1 from public.delivery_runs r
    where r.id = v_sec.run_id and r.seller_id = v_row.seller_id and r.market_id = v_market
      and r.status = 'open' and r.cutoff_at > now()
    for update;
    if not found then
      raise exception 'The slot you chose for % has closed. Pick another slot.', v_row.seller_name using errcode = 'P0001';
    end if;
    perform 1 from public.run_drop_points rd join public.drop_points d on d.id = rd.drop_point_id
    where rd.run_id = v_sec.run_id and rd.drop_point_id = v_sec.drop_point_id and d.active;
    if not found then
      raise exception '% does not deliver to that pickup point in this slot', v_row.seller_name using errcode = 'P0001';
    end if;
  end loop;

  -- Price check: the student confirms the total they saw.
  select sum(unit_price * quantity) into v_total from pg_temp.kc_lines;
  if p_expected_net_paise is distinct from v_total then
    return jsonb_build_object('status', 'price_changed', 'net_paise', v_total);
  end if;

  -- Hold stock atomically (row locks in product order; never below zero).
  for v_row in
    select product_id, max(name) as name, sum(quantity) as qty from pg_temp.kc_lines
    where tracked group by product_id order by product_id
  loop
    update public.inventory set reserved = reserved + v_row.qty, updated_at = now()
    where product_id = v_row.product_id and on_hand - reserved - approved >= v_row.qty;
    if not found then
      select greatest(on_hand - reserved - approved, 0) into v_total from public.inventory where product_id = v_row.product_id;
      raise exception 'Only % left of %. Update your cart.', v_total, v_row.name using errcode = 'P0001';
    end if;
  end loop;

  select sum(unit_price * quantity) into v_total from pg_temp.kc_lines;
  insert into public.orders (market_id, student_id, checkout_request_id, status,
                             gross_paise, discount_paise, net_paise, advance_paise, cod_paise)
  values (v_market, v_user, p_checkout_request_id, 'confirmed', v_total, 0, v_total, 0, v_total)
  returning id, order_number into v_order, v_number;

  for v_row in
    select l.seller_id, max(l.seller_name) as seller_name, sum(l.unit_price * l.quantity) as net
    from pg_temp.kc_lines l group by l.seller_id order by max(l.seller_name)
  loop
    v_idx := v_idx + 1;
    select * into v_sec from pg_temp.kc_secs where seller_id = v_row.seller_id;
    v_sub_net := v_row.net;
    insert into public.suborders (market_id, order_id, seller_id, run_id, drop_point_id, fallback, code, status,
                                  gross_paise, discount_paise, net_paise, advance_paise, cod_paise)
    values (v_market, v_order, v_row.seller_id, v_sec.run_id, v_sec.drop_point_id, v_sec.fallback::public.run_fallback,
            'KN' || v_number || '-' || v_idx, 'confirmed', v_sub_net, 0, v_sub_net, 0, v_sub_net)
    returning id into v_sub;

    insert into public.order_items (market_id, suborder_id, product_id, name, pack_size, unit_price_paise,
                                    options, quantity, line_total_paise, reserved_qty)
    select v_market, v_sub, product_id, name, pack_size, unit_price, options, quantity,
           unit_price * quantity, case when tracked then quantity else 0 end
    from pg_temp.kc_lines where seller_id = v_row.seller_id;

    -- Only confirmed suborders count toward run progress (R5.8).
    update public.delivery_runs set confirmed_value_paise = confirmed_value_paise + v_sub_net
    where id = v_sec.run_id;

    insert into public.pickup_credentials (suborder_id, market_id) values (v_sub, v_market);
    insert into public.suborder_events (market_id, suborder_id, actor_id, event, data)
    values (v_market, v_sub, v_user, 'placed', jsonb_build_object('run_id', v_sec.run_id, 'net_paise', v_sub_net));
  end loop;

  delete from public.cart_items where id in (select cart_item_id from pg_temp.kc_lines);

  return jsonb_build_object('status', 'placed', 'order_id', v_order, 'order_number', v_number);
end $$;
revoke execute on function public.place_order(uuid, jsonb, bigint) from public, anon;
grant execute on function public.place_order(uuid, jsonb, bigint) to authenticated;

-- ── Student cancels one shop's part, free until that run's order-by time (R9.1) ──
create or replace function public.cancel_suborder(p_suborder_id uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_sub  record;
  v_item record;
begin
  select s.*, o.student_id into v_sub
  from public.suborders s join public.orders o on o.id = s.order_id
  where s.id = p_suborder_id
  for update of s;
  if not found or v_sub.student_id is distinct from v_user then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;
  if v_sub.status = 'cancelled' then
    return jsonb_build_object('status', 'already_cancelled');
  end if;
  if v_sub.status <> 'confirmed' then
    raise exception 'This order can no longer be cancelled here' using errcode = 'P0001';
  end if;
  perform 1 from public.delivery_runs where id = v_sub.run_id and cutoff_at > now() for update;
  if not found then
    raise exception 'Free cancellation ended at the order-by time' using errcode = 'P0001';
  end if;

  for v_item in
    select product_id, sum(reserved_qty) as qty from public.order_items
    where suborder_id = p_suborder_id and status = 'active' and reserved_qty > 0
    group by product_id order by product_id
  loop
    update public.inventory set reserved = reserved - v_item.qty, updated_at = now()
    where product_id = v_item.product_id and reserved >= v_item.qty;
    if not found then
      raise exception 'Stock record mismatch; contact support' using errcode = 'XX000';
    end if;
  end loop;
  update public.order_items set reserved_qty = 0 where suborder_id = p_suborder_id;

  update public.delivery_runs set confirmed_value_paise = confirmed_value_paise - v_sub.net_paise
  where id = v_sub.run_id;
  update public.suborders
  set status = 'cancelled', cancelled_at = now(), cancelled_by = 'student', cancel_reason = left(p_reason, 200)
  where id = p_suborder_id;
  update public.pickup_credentials set status = 'revoked' where suborder_id = p_suborder_id;
  insert into public.suborder_events (market_id, suborder_id, actor_id, event, data)
  values (v_sub.market_id, p_suborder_id, v_user, 'cancelled', jsonb_build_object('by', 'student', 'free', true));

  if not exists (select 1 from public.suborders where order_id = v_sub.order_id and status <> 'cancelled') then
    update public.orders set status = 'cancelled' where id = v_sub.order_id;
  end if;
  return jsonb_build_object('status', 'cancelled');
end $$;
revoke execute on function public.cancel_suborder(uuid, text) from public, anon;
grant execute on function public.cancel_suborder(uuid, text) to authenticated;

-- ── The student's own PIN for one suborder (never for sellers, admins or logs) ──
create or replace function public.get_my_pin(p_suborder_id uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
declare v record;
begin
  select c.version into v
  from public.suborders s
  join public.orders o on o.id = s.order_id
  join public.pickup_credentials c on c.suborder_id = s.id
  where s.id = p_suborder_id and o.student_id = (select auth.uid())
    and s.status in ('confirmed', 'approved', 'ready') and c.status = 'active';
  if not found then
    return null;
  end if;
  return private.pickup_pin(p_suborder_id, v.version);
end $$;
revoke execute on function public.get_my_pin(uuid) from public, anon;
grant execute on function public.get_my_pin(uuid) to authenticated;

-- ── Daily run generation at 00:05 India time (18:35 UTC) ──
create extension if not exists pg_cron;
select cron.schedule('kuncolim-ensure-runs', '35 18 * * *', $$select private.ensure_runs_all()$$);
