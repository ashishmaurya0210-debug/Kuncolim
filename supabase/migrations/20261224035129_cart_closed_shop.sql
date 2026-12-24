-- A closed shop takes no new cart items: cart_add refuses its products and cart_set_quantity
-- refuses increases (lowering or removing still works). Checkout already refuses closed shops.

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
  -- A closed shop takes no new items (owner rule, 24 Dec 2026). Items already in the cart stay;
  -- checkout refuses them until the shop opens again.
  if not v_product.is_open then
    raise exception '% is closed right now. You can add its items when it opens again.', v_product.seller_name
      using errcode = 'P0001';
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
declare
  v_item record;
begin
  if p_quantity is null or p_quantity < 0 or p_quantity > 20 then
    raise exception 'Quantity must be between 0 and 20' using errcode = '22023';
  end if;
  if p_quantity = 0 then
    delete from public.cart_items where id = p_item_id and user_id = (select auth.uid());
    return;
  end if;
  select c.quantity, s.is_open, s.name as seller_name
  into v_item
  from public.cart_items c
  join public.products p on p.id = c.product_id
  join public.sellers s on s.id = p.seller_id
  where c.id = p_item_id and c.user_id = (select auth.uid());
  if found and p_quantity > v_item.quantity and not v_item.is_open then
    raise exception '% is closed right now. You can add its items when it opens again.', v_item.seller_name
      using errcode = 'P0001';
  end if;
  update public.cart_items set quantity = p_quantity
  where id = p_item_id and user_id = (select auth.uid());
end;
$$;

revoke all on function public.cart_set_quantity(uuid, int) from public, anon;
grant execute on function public.cart_set_quantity(uuid, int) to authenticated;
