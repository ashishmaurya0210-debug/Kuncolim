-- Phase 4: schedules, runs, checkout, stock holds, PINs and access. Uses the dev test
-- accounts and demo data; everything is rolled back (the block ends with an exception
-- "ROLLBACK_OK ..." when all checks pass).
do $$
declare
  v_market   uuid := (select id from public.markets where slug = 'nit-goa');
  v_s1       uuid := (select id from public.profiles where email = 'student@kuncolim.test');
  v_s2       uuid := (select id from public.profiles where email = 'student2@kuncolim.test');
  v_seller_u uuid := (select id from public.profiles where email = 'seller@kuncolim.test');
  v_admin    uuid := (select id from public.profiles where email = 'admin@kuncolim.test');
  v_kirana   uuid := (select id from public.sellers where slug = 'kirana-store');
  v_fruit    uuid := (select id from public.sellers where slug = 'fresh-basket');
  v_biscuit  uuid := (select id from public.products where name = 'Glucose Biscuits');
  v_chips    uuid := (select id from public.products where name = 'Classic Salted Chips');
  v_mango    uuid := (select id from public.products where name = 'Alphonso Mangoes');
  v_gate1    uuid := (select id from public.drop_points where name = 'Hostel Gate 1');
  v_gate2    uuid := (select id from public.drop_points where name = 'Hostel Gate 2');
  v_run_k    uuid;
  v_run_f    uuid;
  v_run_k2   uuid;
  v_req      uuid := gen_random_uuid();
  v_res      jsonb;
  v_order    uuid;
  v_sub      uuid;
  v_pin      text;
  v_n        int;
  v_val      bigint;
  v_before   int;
  v_sched    uuid;
begin
  select id into v_run_k from public.delivery_runs where seller_id = v_kirana and cutoff_at > now() order by cutoff_at limit 1;
  select id into v_run_k2 from public.delivery_runs where seller_id = v_kirana and cutoff_at > now() order by cutoff_at offset 1 limit 1;
  select id into v_run_f from public.delivery_runs where seller_id = v_fruit and cutoff_at > now() order by cutoff_at limit 1;
  if v_run_k is null or v_run_k2 is null or v_run_f is null then raise exception 'FAIL: demo runs missing'; end if;

  -- Fresh state for the test student.
  delete from public.cart_items where user_id in (v_s1, v_s2);
  update public.inventory set is_available = true where product_id in (v_biscuit, v_chips, v_mango);
  select reserved into v_before from public.inventory where product_id = v_biscuit;
  insert into public.cart_items (user_id, market_id, product_id, option_value_ids, options_key, quantity) values
    (v_s1, v_market, v_biscuit, '{}', '', 3),   -- 3 × ₹10 tracked
    (v_s1, v_market, v_chips, '{}', '', 2),     -- 2 × ₹20
    (v_s1, v_market, v_mango, '{}', '', 1);     -- fruit shop

  -- ── Student 1 places a two-shop order ──
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- Wrong expected total → price_changed, nothing written.
  v_res := public.place_order(v_req, jsonb_build_array(
      jsonb_build_object('seller_id', v_kirana, 'run_id', v_run_k, 'drop_point_id', v_gate1, 'fallback', 'move'),
      jsonb_build_object('seller_id', v_fruit, 'run_id', v_run_f, 'drop_point_id', v_gate2, 'fallback', 'cancel')), 1);
  if v_res ->> 'status' <> 'price_changed' then raise exception 'FAIL: price check (%).', v_res; end if;
  v_val := (v_res ->> 'net_paise')::bigint;

  -- Missing a shop's section → refused.
  begin
    perform public.place_order(gen_random_uuid(), jsonb_build_array(
      jsonb_build_object('seller_id', v_kirana, 'run_id', v_run_k, 'drop_point_id', v_gate1, 'fallback', 'move')), v_val);
    raise exception 'FAIL: order without a slot for every shop was accepted';
  exception when invalid_parameter_value then null;
  end;
  -- Slot of another shop → refused.
  begin
    perform public.place_order(gen_random_uuid(), jsonb_build_array(
      jsonb_build_object('seller_id', v_kirana, 'run_id', v_run_f, 'drop_point_id', v_gate1, 'fallback', 'move'),
      jsonb_build_object('seller_id', v_fruit, 'run_id', v_run_f, 'drop_point_id', v_gate2, 'fallback', 'cancel')), v_val);
    raise exception 'FAIL: another shop''s slot was accepted';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;

  v_res := public.place_order(v_req, jsonb_build_array(
      jsonb_build_object('seller_id', v_kirana, 'run_id', v_run_k, 'drop_point_id', v_gate1, 'fallback', 'move'),
      jsonb_build_object('seller_id', v_fruit, 'run_id', v_run_f, 'drop_point_id', v_gate2, 'fallback', 'cancel')), v_val);
  if v_res ->> 'status' <> 'placed' then raise exception 'FAIL: order not placed (%)', v_res; end if;
  v_order := (v_res ->> 'order_id')::uuid;

  -- Same request again → same order (idempotent), no second order.
  v_res := public.place_order(v_req, '[]'::jsonb, 0);
  if (v_res ->> 'order_id')::uuid <> v_order then raise exception 'FAIL: retry created another order'; end if;
  select count(*) into v_n from public.orders where student_id = v_s1 and checkout_request_id = v_req;
  if v_n <> 1 then raise exception 'FAIL: % orders for one request', v_n; end if;

  select count(*) into v_n from public.suborders where order_id = v_order;
  if v_n <> 2 then raise exception 'FAIL: expected 2 suborders, got %', v_n; end if;
  if exists (select 1 from public.suborders where order_id = v_order and (advance_paise + cod_paise <> net_paise or code !~ '^KN[0-9]+-[12]$')) then
    raise exception 'FAIL: amounts or codes wrong';
  end if;
  select count(*) into v_n from public.cart_items where user_id = v_s1;
  if v_n <> 0 then raise exception 'FAIL: placed items still in cart'; end if;

  select id into v_sub from public.suborders where order_id = v_order and seller_id = v_kirana;
  v_pin := public.get_my_pin(v_sub);
  if v_pin !~ '^[0-9]{4}$' then raise exception 'FAIL: PIN is not 4 digits (%)', coalesce(v_pin, 'null'); end if;
  if public.get_my_pin(v_sub) <> v_pin then raise exception 'FAIL: PIN not stable'; end if;
  begin
    perform 1 from public.pickup_credentials limit 1;
    raise exception 'FAIL: student can read pickup_credentials';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- Stock and run progress.
  if (select reserved from public.inventory where product_id = v_biscuit) <> v_before + 3 then
    raise exception 'FAIL: biscuits not reserved';
  end if;
  if (select confirmed_value_paise from public.delivery_runs where id = v_run_k) <
     (select net_paise from public.suborders where id = v_sub) then
    raise exception 'FAIL: run progress not updated';
  end if;

  -- ── Another student: cannot see the order or its PIN ──
  perform set_config('request.jwt.claims', json_build_object('sub', v_s2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_n from public.orders where id = v_order;
  if v_n <> 0 then raise exception 'FAIL: other student sees the order'; end if;
  select count(*) into v_n from public.suborders where id = v_sub;
  if v_n <> 0 then raise exception 'FAIL: other student sees the suborder'; end if;
  if public.get_my_pin(v_sub) is not null then raise exception 'FAIL: other student got the PIN'; end if;
  begin
    perform public.student_cancel_suborder(v_sub, 'ordinary', 'free', 'not mine');
    raise exception 'FAIL: other student cancelled';
  exception when no_data_found then null;
  end;
  reset role;

  -- ── Seller of Kirana: sees own suborder and items, not the other shop's; no PIN ──
  perform set_config('request.jwt.claims', json_build_object('sub', v_seller_u, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_n from public.suborders where order_id = v_order;
  if v_n <> 1 then raise exception 'FAIL: seller sees % suborders (expected 1)', v_n; end if;
  select count(*) into v_n from public.order_items where suborder_id = v_sub;
  if v_n < 2 then raise exception 'FAIL: seller cannot see items'; end if;
  select count(*) into v_n from public.orders where id = v_order;
  if v_n <> 0 then raise exception 'FAIL: seller can read the student order row'; end if;
  if public.get_my_pin(v_sub) is not null then raise exception 'FAIL: seller got the PIN'; end if;
  begin
    perform public.place_order(gen_random_uuid(), '[]'::jsonb, 0);
    raise exception 'FAIL: seller placed an order';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.orders (market_id, student_id, checkout_request_id, gross_paise, net_paise, cod_paise)
    values (v_market, v_seller_u, gen_random_uuid(), 0, 0, 0);
    raise exception 'FAIL: direct insert into orders allowed';
  exception when insufficient_privilege then null;
  end;

  -- Seller edits own schedule: preview, then save; the run with orders is kept.
  select id into v_sched from public.run_schedules where seller_id = v_kirana;
  v_res := public.save_run_schedule(v_sched, v_kirana, array[1,2,3,4,5,6,7]::smallint[], '14:00', '17:00', '18:00',
                                    120000, array[v_gate1, v_gate2], true, true);
  if v_res ->> 'status' <> 'preview' or (v_res ->> 'runs_kept')::int < 1 then
    raise exception 'FAIL: preview did not report the kept run (%)', v_res;
  end if;
  v_res := public.save_run_schedule(v_sched, v_kirana, array[1,2,3,4,5,6,7]::smallint[], '14:00', '17:00', '18:00',
                                    120000, array[v_gate1, v_gate2], true, false);
  if v_res ->> 'status' <> 'saved' then raise exception 'FAIL: seller could not save own schedule'; end if;
  if (select min_value_paise from public.delivery_runs where id = v_run_k) <> 100000 then
    raise exception 'FAIL: a run with orders was changed by a schedule edit';
  end if;
  if not exists (select 1 from public.delivery_runs where id = v_run_k) then
    raise exception 'FAIL: a run with orders was deleted';
  end if;
  -- Cannot edit another shop.
  begin
    perform public.save_run_schedule(null, v_fruit, array[1]::smallint[], '10:00', '12:00', '13:00', 0, array[v_gate1], true, false);
    raise exception 'FAIL: seller edited another shop''s schedule';
  exception when insufficient_privilege then null;
  end;
  -- Validation: order-by too close to delivery.
  begin
    perform public.save_run_schedule(v_sched, v_kirana, array[1]::smallint[], '16:50', '17:00', '18:00', 0, array[v_gate1], true, true);
    raise exception 'FAIL: cutoff gap not enforced';
  exception when invalid_parameter_value then null;
  end;
  reset role;

  -- ── Admin edits any shop's schedule ──
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select id into v_sched from public.run_schedules where seller_id = v_fruit;
  v_res := public.save_run_schedule(v_sched, v_fruit, array[1,2,3,4,5,6,7]::smallint[], '11:00', '13:00', '14:00',
                                    55000, array[v_gate1, v_gate2], true, false);
  if v_res ->> 'status' <> 'saved' then raise exception 'FAIL: admin could not edit a shop schedule'; end if;
  select count(*) into v_n from public.suborders where order_id = v_order;
  if v_n <> 2 then raise exception 'FAIL: admin cannot see all suborders'; end if;
  if public.get_my_pin(v_sub) is not null then raise exception 'FAIL: admin got the PIN'; end if;
  reset role;

  -- ── Student cancels the Kirana part before cutoff: stock and run total go back ──
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select confirmed_value_paise into v_val from public.delivery_runs where id = v_run_k;
  v_res := public.student_cancel_suborder(v_sub, 'ordinary', 'free', 'changed my mind');
  if v_res ->> 'status' <> 'cancelled' then raise exception 'FAIL: cancel (%)', v_res; end if;
  if public.get_my_pin(v_sub) is not null then raise exception 'FAIL: PIN still shown after cancel'; end if;
  if (select status from public.orders where id = v_order) <> 'confirmed' then
    raise exception 'FAIL: whole order cancelled when one part was';
  end if;
  reset role;
  if (select reserved from public.inventory where product_id = v_biscuit) <> v_before then
    raise exception 'FAIL: stock not released on cancel';
  end if;
  if (select confirmed_value_paise from public.delivery_runs where id = v_run_k) <>
     v_val - (select net_paise from public.suborders where id = v_sub) then
    raise exception 'FAIL: run total not reduced on cancel';
  end if;

  -- ── Stock limit: cannot reserve more than available ──
  -- (the schedule edit above regenerated Kirana's empty runs, so look the slot up again)
  select id into v_run_k2 from public.delivery_runs
  where seller_id = v_kirana and cutoff_at > now() and id <> v_run_k order by cutoff_at limit 1;
  update public.inventory set on_hand = reserved + approved + 1 where product_id = v_biscuit;
  insert into public.cart_items (user_id, market_id, product_id, option_value_ids, options_key, quantity)
  values (v_s2, v_market, v_biscuit, '{}', '', 2);
  perform set_config('request.jwt.claims', json_build_object('sub', v_s2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.place_order(gen_random_uuid(), jsonb_build_array(
      jsonb_build_object('seller_id', v_kirana, 'run_id', v_run_k2, 'drop_point_id', v_gate1, 'fallback', 'move')), 2000);
    raise exception 'FAIL: oversold the last unit';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like 'Only 1 left%' then raise exception 'FAIL: unexpected stock message: %', sqlerrm; end if;
  end;
  reset role;

  -- ── Anonymous: runs are public, orders are not ──
  set local role anon;
  select count(*) into v_n from public.delivery_runs where id = v_run_k;
  if v_n <> 1 then raise exception 'FAIL: anon cannot read runs'; end if;
  begin
    perform 1 from public.orders limit 1;
    raise exception 'FAIL: anon can query orders';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.get_my_pin(v_sub);
    raise exception 'FAIL: anon can call get_my_pin';
  exception when insufficient_privilege then null;
  end;
  reset role;

  raise exception 'ROLLBACK_OK orders RLS: ok';
end $$;

-- Admin settings and pickup points (rolled back the same way).
do $$
declare
  v_market  uuid := (select id from public.markets where slug = 'nit-goa');
  v_student uuid := (select id from public.profiles where email = 'student@kuncolim.test');
  v_seller  uuid := (select id from public.profiles where email = 'seller@kuncolim.test');
  v_admin   uuid := (select id from public.profiles where email = 'admin@kuncolim.test');
  v_gate    uuid;
  v_res     jsonb;
  v_days    int;
begin
  foreach v_res in array array[
    jsonb_build_object('u', v_student), jsonb_build_object('u', v_seller)] loop
    perform set_config('request.jwt.claims', json_build_object('sub', v_res ->> 'u', 'role', 'authenticated')::text, true);
    set local role authenticated;
    begin
      perform public.admin_set_delivery_settings(v_market, 5, 30);
      raise exception 'FAIL: non-admin changed delivery settings';
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.admin_save_drop_point(v_market, null, 'Sneaky Gate', true, null);
      raise exception 'FAIL: non-admin added a pickup point';
    exception when insufficient_privilege then null;
    end;
    reset role;
  end loop;

  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.admin_set_delivery_settings(v_market, 4, 45);
  if (public.get_delivery_settings(v_market) ->> 'booking_days')::int <> 4 then
    raise exception 'FAIL: booking window not saved';
  end if;
  begin
    perform public.admin_set_delivery_settings(v_market, 99, 30);
    raise exception 'FAIL: out-of-range booking window accepted';
  exception when invalid_parameter_value then null;
  end;
  v_gate := public.admin_save_drop_point(v_market, null, 'Library Gate', true, null);
  perform public.admin_save_drop_point(v_market, v_gate, 'Library Gate (north)', false, null);
  begin
    perform public.admin_save_drop_point(v_market, null, 'hostel gate 1', true, null);
    raise exception 'FAIL: duplicate pickup point name accepted';
  exception when invalid_parameter_value then null;
  end;
  reset role;

  -- A longer window creates runs further ahead.
  select max(run_date) - (now() at time zone 'Asia/Kolkata')::date into v_days
  from public.delivery_runs where market_id = v_market;
  if v_days < 4 then raise exception 'FAIL: runs not extended to the new window (% days)', v_days; end if;
  if (select active from public.drop_points where id = v_gate) then raise exception 'FAIL: gate not switched off'; end if;
  if (select count(*) from public.audit_logs where entity_id in (v_gate::text, v_market::text)
        and action in ('drop_point.create', 'drop_point.update', 'settings.delivery')) < 3 then
    raise exception 'FAIL: admin changes not audited';
  end if;

  raise exception 'ROLLBACK_OK admin settings: ok';
end $$;
