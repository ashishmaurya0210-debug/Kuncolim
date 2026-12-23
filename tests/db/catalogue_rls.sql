-- Phase 3 catalogue + cart checks. Uses the dev test accounts and seed data; rolls back.
begin;

do $$
declare
  v_market uuid := (select id from public.markets where slug = 'nit-goa');
  v_student uuid := (select id from public.profiles where email = 'student@kuncolim.test');
  v_seller  uuid := (select id from public.profiles where email = 'seller@kuncolim.test');
  v_admin   uuid := (select id from public.profiles where email = 'admin@kuncolim.test');
  v_kirana uuid := (select id from public.sellers where slug = 'kirana-store');
  v_fresh  uuid := (select id from public.sellers where slug = 'fresh-basket');
  v_chips  uuid := (select id from public.products where name = 'Classic Salted Chips');
  v_paneer uuid := (select id from public.products where name = 'Malai Paneer');
  v_apple  uuid := (select id from public.products where name = 'Apples');
  v_marg   uuid := (select id from public.products where name = 'Classic Margherita');
  v_garden uuid := (select id from public.products where name = 'Garden Feast Pizza');
  v_regular uuid; v_medium uuid; v_cheese uuid; v_olives uuid;
  v_res jsonb; v_count int; v_n int;
begin
  select v.id into v_regular from public.option_values v join public.option_groups g on g.id = v.group_id where g.product_id = v_marg and v.name = 'Regular';
  select v.id into v_medium  from public.option_values v join public.option_groups g on g.id = v.group_id where g.product_id = v_marg and v.name = 'Medium';
  select v.id into v_cheese  from public.option_values v join public.option_groups g on g.id = v.group_id where g.product_id = v_marg and v.name = 'Extra cheese';
  select v.id into v_olives  from public.option_values v join public.option_groups g on g.id = v.group_id where g.product_id = v_marg and v.name = 'Olives';

  -- ── Anonymous: can browse, cannot write ──
  set local role anon;
  -- Every table the shop pages read must work for signed-out visitors.
  perform count(*) from public.departments;
  perform count(*) from public.department_assignments;
  perform count(*) from public.sellers;
  perform count(*) from public.categories;
  perform count(*) from public.menu_tags;
  perform count(*) from public.product_menu_tags;
  perform count(*) from public.option_groups;
  perform count(*) from public.option_values;
  perform count(*) from public.inventory;
  select count(*) into v_count from public.products;
  if v_count < 40 then raise exception 'FAIL: anon sees only % products', v_count; end if;
  begin
    perform phone from public.sellers limit 1;
    raise exception 'FAIL: anon can read seller phone';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- Hide one product: shoppers must not see it.
  update public.products set active = false where id = v_apple;

  -- ── Student ──
  perform set_config('request.jwt.claims', json_build_object('sub', v_student, 'role', 'authenticated')::text, true);
  set local role authenticated;

  if exists (select 1 from public.products where id = v_apple) then
    raise exception 'FAIL: student sees an inactive product';
  end if;

  begin
    update public.products set price_paise = 1 where id = v_chips;
    get diagnostics v_n = row_count;
    if v_n > 0 then raise exception 'FAIL: student changed a price'; end if;
  exception when insufficient_privilege then null;
  end;

  v_res := public.cart_add(v_chips, 2);
  if v_res->>'status' <> 'added' then raise exception 'FAIL: cart_add chips %', v_res; end if;
  v_res := public.cart_add(v_chips, 1);
  if (select quantity from public.cart_items where user_id = v_student and product_id = v_chips) <> 3 then
    raise exception 'FAIL: same item should merge to quantity 3';
  end if;

  begin
    perform public.cart_add(v_paneer, 1);
    raise exception 'FAIL: out-of-stock item added';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;

  begin
    perform public.cart_add(v_marg, 1, array[]::uuid[]);
    raise exception 'FAIL: pizza added without required size';
  exception when invalid_parameter_value then null;
  end;

  v_res := public.cart_add(v_marg, 1, array[v_medium, v_cheese]);
  if v_res->>'status' <> 'added' then raise exception 'FAIL: margherita %', v_res; end if;

  begin
    perform public.cart_add(v_marg, 1, array[v_regular, v_medium]);
    raise exception 'FAIL: two sizes accepted';
  exception when invalid_parameter_value then null;
  end;

  -- Another restaurant → conflict, nothing changes.
  v_res := public.cart_add(v_garden, 1, array[(select v.id from public.option_values v join public.option_groups g on g.id = v.group_id where g.product_id = v_garden and v.name = 'Regular')]);
  if v_res->>'status' <> 'restaurant_conflict' or v_res->>'current_restaurant' <> 'Crust & Co.' then
    raise exception 'FAIL: expected restaurant conflict, got %', v_res;
  end if;
  if not exists (select 1 from public.cart_items where user_id = v_student and product_id = v_marg) then
    raise exception 'FAIL: keep changed the cart';
  end if;

  -- Replace → old restaurant's food removed, Mart items stay.
  v_res := public.cart_add(v_garden, 1, array[(select v.id from public.option_values v join public.option_groups g on g.id = v.group_id where g.product_id = v_garden and v.name = 'Regular')], true);
  if exists (select 1 from public.cart_items where user_id = v_student and product_id = v_marg) then
    raise exception 'FAIL: replace kept the old restaurant';
  end if;
  if not exists (select 1 from public.cart_items where user_id = v_student and product_id = v_chips) then
    raise exception 'FAIL: replace removed a Mart item';
  end if;

  begin
    insert into public.cart_items (user_id, market_id, product_id, quantity) values (v_student, v_market, v_chips, 1);
    raise exception 'FAIL: direct cart insert allowed';
  exception when insufficient_privilege then null;
  end;

  insert into public.saved_items (user_id, product_id) values (v_student, v_chips);
  reset role;

  -- ── Seller (Kirana Store) ──
  perform set_config('request.jwt.claims', json_build_object('sub', v_seller, 'role', 'authenticated')::text, true);
  set local role authenticated;

  update public.products set price_paise = 2200 where id = v_chips;
  if (select price_paise from public.products where id = v_chips) <> 2200 then
    raise exception 'FAIL: seller could not edit own price';
  end if;

  update public.products set price_paise = 1 where seller_id = v_fresh;
  get diagnostics v_n = row_count;
  if v_n > 0 then raise exception 'FAIL: seller edited another shop'; end if;

  -- Availability changes only through set_product_availability (Phase 5, R7.4).
  begin
    update public.inventory set is_available = false where product_id = v_chips;
    raise exception 'FAIL: availability changed directly';
  exception when insufficient_privilege then null;
  end;
  perform public.set_product_availability(v_chips, false, false);
  if (select is_available from public.inventory where product_id = v_chips) then
    raise exception 'FAIL: seller could not mark out of stock';
  end if;

  begin
    update public.inventory set reserved = 5 where product_id = v_chips;
    raise exception 'FAIL: seller changed reserved quantity';
  exception when insufficient_privilege then null;
  end;

  begin
    perform public.cart_add(v_chips, 1);
    raise exception 'FAIL: seller could shop';
  exception when insufficient_privilege then null;
  end;

  select count(*) into v_count from public.saved_items;
  if v_count <> 0 then raise exception 'FAIL: seller sees student saved items'; end if;
  reset role;

  -- ── Admin: one active Mart seller per department ──
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    insert into public.department_assignments (market_id, department_id, seller_id)
    values (v_market, (select id from public.departments where slug = 'groceries'), v_fresh);
    raise exception 'FAIL: second active seller in Groceries accepted';
  exception when unique_violation then null;
  end;
  reset role;

  -- ── Only admins may hold two roles ──
  begin
    insert into public.market_roles (user_id, market_id, role) values (v_seller, v_market, 'student');
    raise exception 'FAIL: seller got a second role';
  exception when check_violation then null;
  end;
  raise exception 'ROLLBACK_OK catalogue RLS: ok';
end $$;

rollback;
