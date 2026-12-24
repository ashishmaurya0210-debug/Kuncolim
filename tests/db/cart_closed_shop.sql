-- A closed shop takes no new cart items (owner rule, 24 Dec 2026): cart_add refuses its products
-- and cart_set_quantity refuses increases; lowering and removing still work. Uses the dev test
-- accounts and seed data; rolls back.
begin;

do $$
declare
  v_student uuid := (select id from public.profiles where email = 'student@kuncolim.test');
  v_seller  uuid := (select id from public.profiles where email = 'seller@kuncolim.test');
  v_kirana  uuid := (select id from public.sellers where slug = 'kirana-store');
  v_chips   uuid := (select id from public.products where name = 'Classic Salted Chips');
  v_noodles uuid := (select id from public.products where name = 'Instant Noodles');
  v_item uuid;
  v_res jsonb;
begin
  -- Known starting point (all rolled back): shop open, empty cart for the test student.
  update public.sellers set is_open = true where id = v_kirana;
  delete from public.cart_items where user_id = v_student;

  -- ── Open shop: adding works ──
  perform set_config('request.jwt.claims', json_build_object('sub', v_student, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.cart_add(v_chips, 2);
  if v_res->>'status' <> 'added' then raise exception 'FAIL: add while open %', v_res; end if;
  select id into v_item from public.cart_items where user_id = v_student and product_id = v_chips;
  reset role;

  -- ── The seller closes the shop (same update the Shop open switch makes) ──
  perform set_config('request.jwt.claims', json_build_object('sub', v_seller, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.sellers set is_open = false where id = v_kirana;
  reset role;
  if (select is_open from public.sellers where id = v_kirana) then
    raise exception 'FAIL: the seller could not close the shop';
  end if;

  -- ── Closed: nothing new, not even more of an item already in the cart ──
  perform set_config('request.jwt.claims', json_build_object('sub', v_student, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.cart_add(v_noodles, 1);
    raise exception 'FAIL: added an item from a closed shop';
  exception when others then
    if sqlerrm not like 'Kirana Store is closed right now%' then raise; end if;
  end;
  begin
    perform public.cart_add(v_chips, 1);
    raise exception 'FAIL: cart_add raised a quantity for a closed shop';
  exception when others then
    if sqlerrm not like 'Kirana Store is closed right now%' then raise; end if;
  end;
  begin
    perform public.cart_set_quantity(v_item, 3);
    raise exception 'FAIL: cart_set_quantity raised a quantity for a closed shop';
  exception when others then
    if sqlerrm not like 'Kirana Store is closed right now%' then raise; end if;
  end;
  if (select quantity from public.cart_items where id = v_item) <> 2 then
    raise exception 'FAIL: the quantity changed while the shop was closed';
  end if;

  -- Lowering, keeping and removing still work.
  perform public.cart_set_quantity(v_item, 1);
  if (select quantity from public.cart_items where id = v_item) <> 1 then
    raise exception 'FAIL: could not lower the quantity of a closed shop''s item';
  end if;
  perform public.cart_set_quantity(v_item, 1);
  perform public.cart_set_quantity(v_item, 0);
  if exists (select 1 from public.cart_items where id = v_item) then
    raise exception 'FAIL: could not remove a closed shop''s item';
  end if;
  reset role;

  -- ── Reopened: adding works again ──
  update public.sellers set is_open = true where id = v_kirana;
  perform set_config('request.jwt.claims', json_build_object('sub', v_student, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.cart_add(v_noodles, 1);
  if v_res->>'status' <> 'added' then raise exception 'FAIL: add after reopening %', v_res; end if;
  reset role;

  raise exception 'ROLLBACK_OK cart closed shop: ok';
end $$;

rollback;
