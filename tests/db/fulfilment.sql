-- Phase 5: run close and decisions, cancellation record, Can't collect and reschedule, PIN pickup,
-- no-shows, seller requests, availability, settings, behaviour record and pickup points.
-- Uses the dev test accounts and demo shops. Everything is rolled back: each section runs in its
-- own subtransaction, and the script ends with the error "ROLLBACK_OK fulfilment: …" when all
-- sections pass. now() is fixed inside a transaction, so "time passing" is simulated by moving
-- the test runs' timestamps.

-- Places an order for one student from a list of {product, qty} into the given sections.
create function pg_temp.kc_place(p_student uuid, p_lines jsonb, p_sections jsonb) returns jsonb
language plpgsql as $f$
declare
  v_market uuid := (select market_id from public.profiles where id = p_student);
  v_net    bigint;
  v_res    jsonb;
begin
  delete from public.cart_items where user_id = p_student;
  insert into public.cart_items (user_id, market_id, product_id, option_value_ids, options_key, quantity)
  select p_student, v_market, (l ->> 'product')::uuid, '{}', '', (l ->> 'qty')::int from jsonb_array_elements(p_lines) l;
  select sum(p.price_paise * (l ->> 'qty')::int) into v_net
  from jsonb_array_elements(p_lines) l join public.products p on p.id = (l ->> 'product')::uuid;
  perform set_config('request.jwt.claims', json_build_object('sub', p_student, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.place_order(gen_random_uuid(), p_sections, v_net);
  reset role;
  if v_res ->> 'status' <> 'placed' then
    raise exception 'FAIL: order not placed (%)', v_res;
  end if;
  return v_res;
end $f$;

-- The suborder of an order for one shop.
create function pg_temp.kc_sub(p_res jsonb, p_seller uuid) returns uuid language sql as $f$
  select id from public.suborders where order_id = (p_res ->> 'order_id')::uuid and seller_id = p_seller;
$f$;

-- Moves a run past its order-by time (window still ahead) and its orders past the free deadline.
create function pg_temp.kc_past_cutoff(p_run uuid) returns void language sql as $f$
  update public.delivery_runs
  set cutoff_at = now() - interval '1 minute', delivery_start_at = now() + interval '30 minutes',
      delivery_end_at = now() + interval '90 minutes'
  where id = p_run;
  update public.suborders set free_cancel_until = least(free_cancel_until, now() - interval '31 minutes')
  where run_id = p_run;
$f$;

-- Makes a run's delivery window current (today, started, not ended).
create function pg_temp.kc_window_now(p_run uuid) returns void language sql as $f$
  update public.delivery_runs
  set run_date = (now() at time zone 'Asia/Kolkata')::date, cutoff_at = now() - interval '2 hours',
      delivery_start_at = now() - interval '30 minutes', delivery_end_at = now() + interval '30 minutes'
  where id = p_run;
  update public.suborders set free_cancel_until = least(free_cancel_until, now() - interval '150 minutes')
  where run_id = p_run;
$f$;

create function pg_temp.kc_login(p_user uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $f$;

do $$
declare
  v_market  uuid := (select id from public.markets where slug = 'nit-goa');
  v_s1      uuid := (select id from public.profiles where email = 'student@kuncolim.test');
  v_s2      uuid := (select id from public.profiles where email = 'student2@kuncolim.test');
  v_s3      uuid := (select id from public.profiles where email = 'student3@kuncolim.test');
  v_seller  uuid := (select id from public.profiles where email = 'seller@kuncolim.test');
  v_admin   uuid := (select id from public.profiles where email = 'admin@kuncolim.test');
  v_kirana  uuid := (select id from public.sellers where slug = 'kirana-store');
  v_fruit   uuid := (select id from public.sellers where slug = 'fresh-basket');
  v_biscuit uuid := (select id from public.products where name = 'Glucose Biscuits');   -- tracked, ₹10
  v_cola    uuid := (select id from public.products where name = 'Cola');               -- simple, ₹40
  v_chips   uuid := (select id from public.products where name = 'Classic Salted Chips'); -- simple, ₹20
  v_bread   uuid := (select id from public.products where name = 'Brown Bread');        -- simple, ₹50
  v_mango   uuid := (select id from public.products where name = 'Alphonso Mangoes');   -- tracked, ₹120
  v_gate1   uuid := (select id from public.drop_points where name = 'Hostel Gate 1');
  v_gate2   uuid := (select id from public.drop_points where name = 'Hostel Gate 2');
  v_today   date := (now() at time zone 'Asia/Kolkata')::date;
  v_a       uuid;  -- Kirana test run today
  v_b       uuid;  -- tomorrow
  v_c       uuid;  -- in two days
  v_f       uuid;  -- Fresh Basket's next open run
  v_res     jsonb;
  v_res2    jsonb;
  v_sub     uuid;
  v_sub2    uuid;
  v_sub3    uuid;
  v_item    uuid;
  v_req     uuid;
  v_pin     text;
  v_pin2    text;
  v_code    text;
  v_code2   text;
  v_code3   text;
  v_n       int;
  v_val     bigint;
  v_val2    bigint;
  v_inv     record;
  v_ok      int := 0;
  v_section text;
begin
  if v_s1 is null or v_s2 is null or v_s3 is null or v_seller is null or v_admin is null
     or v_biscuit is null or v_cola is null or v_bread is null or v_mango is null or v_gate1 is null or v_gate2 is null then
    raise exception 'FAIL: dev test accounts or demo data missing';
  end if;

  -- ── Setup (rolled back at the end) ──
  update public.profiles set is_test = true where email like '%@kuncolim.test';
  update public.sellers set is_open = true where id in (v_kirana, v_fruit);
  update public.inventory set is_available = true, on_hand = 50, reserved = 0, approved = 0
  where product_id in (v_biscuit, v_mango);
  update public.inventory set is_available = true where product_id in (v_cola, v_chips, v_bread);
  update public.markets
  set settings = settings || '{"late_cancel_window_minutes": 30, "mistake_window_minutes": 2, "perishable_max_days": 1,
                               "pickup_pin_max_attempts": 5, "max_rollovers": 1}'::jsonb
  where id = v_market;
  perform private.ensure_runs(v_market);
  -- Only the runs made here are open for Kirana, so "next eligible run" is predictable.
  update public.delivery_runs set status = 'cancelled' where seller_id = v_kirana and status = 'open';
  insert into public.delivery_runs (market_id, seller_id, run_date, cutoff_at, delivery_start_at, delivery_end_at, min_value_paise)
  values (v_market, v_kirana, v_today, now() + interval '2 hours', now() + interval '3 hours', now() + interval '4 hours', 100000)
  returning id into v_a;
  insert into public.delivery_runs (market_id, seller_id, run_date, cutoff_at, delivery_start_at, delivery_end_at, min_value_paise)
  values (v_market, v_kirana, v_today + 1, now() + interval '26 hours', now() + interval '27 hours', now() + interval '28 hours', 100000)
  returning id into v_b;
  insert into public.delivery_runs (market_id, seller_id, run_date, cutoff_at, delivery_start_at, delivery_end_at, min_value_paise)
  values (v_market, v_kirana, v_today + 2, now() + interval '50 hours', now() + interval '51 hours', now() + interval '52 hours', 100000)
  returning id into v_c;
  insert into public.run_drop_points (run_id, drop_point_id, market_id)
  select r, g, v_market from unnest(array[v_a, v_b, v_c]) r cross join unnest(array[v_gate1, v_gate2]) g;
  select id into v_f from public.delivery_runs
  where seller_id = v_fruit and status = 'open' and cutoff_at > now() order by cutoff_at limit 1;
  if v_f is null then raise exception 'FAIL: no open Fresh Basket run'; end if;

  -- ═══ 1. Free deadline, warning before a late cancellation, stock and totals ═══
  v_section := '1 free/late';
  begin
    v_res := pg_temp.kc_place(v_s1, jsonb_build_array(jsonb_build_object('product', v_biscuit, 'qty', 3)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_a, 'drop_point_id', v_gate1, 'fallback', 'move')));
    v_sub := pg_temp.kc_sub(v_res, v_kirana);
    if (select free_cancel_until from public.suborders where id = v_sub) <> now() + interval '90 minutes' then
      raise exception 'FAIL: free deadline should be 30 min before the order-by time';
    end if;
    if (select reserved from public.inventory where product_id = v_biscuit) <> 3 then raise exception 'FAIL: stock not held'; end if;

    perform pg_temp.kc_login(v_s1);
    set local role authenticated;
    v_res := public.get_my_order_options((v_res ->> 'order_id')::uuid) -> v_sub::text;
    if v_res -> 'cancel' ->> 'kind' <> 'free' or (v_res -> 'cant_collect' ->> 'allowed')::boolean then
      raise exception 'FAIL: options before the free deadline (%)', v_res;
    end if;
    reset role;

    update public.suborders set free_cancel_until = now() - interval '1 minute' where id = v_sub;
    perform pg_temp.kc_login(v_s1);
    set local role authenticated;
    v_res := public.student_cancel_suborder(v_sub, 'ordinary', 'free', null);
    if v_res ->> 'status' <> 'confirm' or v_res ->> 'kind' <> 'late' then
      raise exception 'FAIL: late cancellation not confirmed first (%)', v_res;
    end if;
    if (select status from public.suborders where id = v_sub) <> 'confirmed' then raise exception 'FAIL: cancelled without confirming'; end if;
    v_res := public.student_cancel_suborder(v_sub, 'ordinary', 'late', 'plans changed');
    if v_res ->> 'kind' <> 'late' then raise exception 'FAIL: late cancel (%)', v_res; end if;
    if public.get_my_pin(v_sub) is not null then raise exception 'FAIL: PIN shown after cancel'; end if;
    v_res := public.student_cancel_suborder(v_sub, 'ordinary', 'late', null);
    if v_res ->> 'status' <> 'already_cancelled' then raise exception 'FAIL: repeat cancel (%)', v_res; end if;
    reset role;
    if (select cancel_kind || '/' || cancelled_by || '/' || cancel_minutes_before_cutoff from public.suborders where id = v_sub)
       <> 'late/student/120' then
      raise exception 'FAIL: cancellation record wrong';
    end if;
    if (select reserved from public.inventory where product_id = v_biscuit) <> 0 then raise exception 'FAIL: stock not released'; end if;
    if (select confirmed_value_paise from public.delivery_runs where id = v_a) <> 0 then raise exception 'FAIL: run total not reduced'; end if;

    -- Mistake window: 2 minutes after placing when the order-by time is close; never after it.
    update public.delivery_runs set cutoff_at = now() + interval '10 minutes' where id = v_a;
    v_res := pg_temp.kc_place(v_s1, jsonb_build_array(jsonb_build_object('product', v_chips, 'qty', 1)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_a, 'drop_point_id', v_gate1, 'fallback', 'move')));
    if (select free_cancel_until from public.suborders where id = pg_temp.kc_sub(v_res, v_kirana)) <> now() + interval '2 minutes' then
      raise exception 'FAIL: 2-minute mistake window';
    end if;
    update public.delivery_runs set cutoff_at = now() + interval '1 minute' where id = v_a;
    v_res := pg_temp.kc_place(v_s1, jsonb_build_array(jsonb_build_object('product', v_chips, 'qty', 1)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_a, 'drop_point_id', v_gate1, 'fallback', 'move')));
    if (select free_cancel_until from public.suborders where id = pg_temp.kc_sub(v_res, v_kirana)) <> now() + interval '1 minute' then
      raise exception 'FAIL: free deadline went past the order-by time';
    end if;

    -- Phase 4 screens: the old cancel works while free, refuses once it would be late.
    v_sub := pg_temp.kc_sub(v_res, v_kirana);
    perform pg_temp.kc_login(v_s1);
    set local role authenticated;
    v_res := public.cancel_suborder(v_sub, null);
    if v_res ->> 'status' <> 'cancelled' then raise exception 'FAIL: old free cancel (%)', v_res; end if;
    reset role;
    raise exception 'SECTION_OK';
  exception when others then
    if sqlerrm <> 'SECTION_OK' then raise exception 'Section %: %', v_section, sqlerrm; end if;
    v_ok := v_ok + 1;
  end;

  -- ═══ 2. After the order-by time: Can't collect only, recorded by stage ═══
  v_section := '2 after order-by';
  begin
    v_res := pg_temp.kc_place(v_s1, jsonb_build_array(jsonb_build_object('product', v_biscuit, 'qty', 2)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_a, 'drop_point_id', v_gate1, 'fallback', 'move')));
    v_sub := pg_temp.kc_sub(v_res, v_kirana);
    v_res2 := pg_temp.kc_place(v_s2, jsonb_build_array(jsonb_build_object('product', v_chips, 'qty', 1)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_a, 'drop_point_id', v_gate2, 'fallback', 'move')));
    v_sub2 := pg_temp.kc_sub(v_res2, v_kirana);
    perform pg_temp.kc_past_cutoff(v_a);
    -- No later run reaches Gate 2 → "no reschedule possible".
    delete from public.run_drop_points where run_id in (v_b, v_c) and drop_point_id = v_gate2;

    perform pg_temp.kc_login(v_s1);
    set local role authenticated;
    begin
      perform public.student_cancel_suborder(v_sub, 'ordinary', 'late', null);
      raise exception 'FAIL: ordinary cancel after the order-by time';
    exception when raise_exception then
      if sqlerrm like 'FAIL%' then raise; end if;
    end;
    reset role;

    perform pg_temp.kc_login(v_s1);
    set local role authenticated;
    v_res := public.get_my_order_options((v_res ->> 'order_id')::uuid) -> v_sub::text;
    if v_res -> 'cant_collect' ->> 'cancel_kind' <> 'after_order_by'
       or (v_res -> 'cant_collect' -> 'reschedule' ->> 'run_id')::uuid <> v_b then
      raise exception 'FAIL: Can''t collect options (%)', v_res;
    end if;
    v_res := public.student_cancel_suborder(v_sub, 'cant_collect', 'after_order_by', 'exam moved');
    if v_res ->> 'kind' <> 'after_order_by' then raise exception 'FAIL: after-order-by cancel (%)', v_res; end if;
    reset role;
    -- The first change after the order-by time closed the run with its snapshot.
    if (select status::text || '/' || total_at_cutoff_paise || '/' || confirmed_value_paise from public.delivery_runs where id = v_a)
       <> 'awaiting_decision/4000/2000' then
      raise exception 'FAIL: run not closed with its snapshot (%)',
        (select status::text || '/' || total_at_cutoff_paise || '/' || confirmed_value_paise from public.delivery_runs where id = v_a);
    end if;

    perform pg_temp.kc_login(v_s2);
    set local role authenticated;
    v_res := public.get_my_order_options((v_res2 ->> 'order_id')::uuid) -> v_sub2::text;
    if v_res -> 'cant_collect' ->> 'cancel_kind' <> 'no_reschedule'
       or v_res -> 'cant_collect' -> 'reschedule' ->> 'reason' <> 'no_run' then
      raise exception 'FAIL: no-reschedule options (%)', v_res;
    end if;
    v_res := public.student_cancel_suborder(v_sub2, 'cant_collect', 'no_reschedule', null);
    if v_res ->> 'kind' <> 'no_reschedule' then raise exception 'FAIL: no-reschedule cancel (%)', v_res; end if;
    reset role;
    -- Nothing left to deliver → the run completes; its snapshot stays.
    if (select status::text || '/' || total_at_cutoff_paise from public.delivery_runs where id = v_a) <> 'completed/4000' then
      raise exception 'FAIL: emptied run not completed with snapshot kept';
    end if;
    raise exception 'SECTION_OK';
  exception when others then
    if sqlerrm <> 'SECTION_OK' then raise exception 'Section %: %', v_section, sqlerrm; end if;
    v_ok := v_ok + 1;
  end;

  -- ═══ 3. One student reschedule; afterwards no cancel option, only a recorded cancellation ═══
  v_section := '3 reschedule';
  begin
    v_res := pg_temp.kc_place(v_s1, jsonb_build_array(jsonb_build_object('product', v_biscuit, 'qty', 2),
                                                       jsonb_build_object('product', v_cola, 'qty', 1)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_a, 'drop_point_id', v_gate1, 'fallback', 'cancel')));
    v_sub := pg_temp.kc_sub(v_res, v_kirana);
    update public.suborders set free_cancel_until = now() - interval '1 minute' where id = v_sub;
    perform pg_temp.kc_login(v_s1);
    set local role authenticated;
    v_pin := public.get_my_pin(v_sub);
    v_res2 := public.reschedule_suborder(v_sub, v_c);
    if v_res2 ->> 'status' <> 'changed' or (v_res2 ->> 'run_id')::uuid <> v_b then
      raise exception 'FAIL: stale slot not caught (%)', v_res2;
    end if;
    v_res2 := public.reschedule_suborder(v_sub, v_b);
    if v_res2 ->> 'status' <> 'rescheduled' then raise exception 'FAIL: reschedule (%)', v_res2; end if;
    v_pin2 := public.get_my_pin(v_sub);
    if v_pin is null or v_pin2 is null then raise exception 'FAIL: no PIN before/after reschedule'; end if;
    v_res2 := public.reschedule_suborder(v_sub, v_b);
    if (v_res2 ->> 'repeat')::boolean is not true then raise exception 'FAIL: repeated request not idempotent (%)', v_res2; end if;
    begin
      perform public.reschedule_suborder(v_sub, v_c);
      raise exception 'FAIL: second reschedule allowed';
    exception when raise_exception then
      if sqlerrm like 'FAIL%' then raise; end if;
    end;
    v_res2 := public.get_my_order_options((v_res ->> 'order_id')::uuid) -> v_sub::text;
    if (v_res2 -> 'cancel' ->> 'allowed')::boolean or v_res2 -> 'cant_collect' ->> 'cancel_kind' <> 'after_reschedule'
       or v_res2 -> 'cant_collect' -> 'reschedule' ->> 'reason' <> 'used' then
      raise exception 'FAIL: options after reschedule (%)', v_res2;
    end if;
    begin
      perform public.student_cancel_suborder(v_sub, 'ordinary', 'free', null);
      raise exception 'FAIL: ordinary cancel after a reschedule';
    exception when raise_exception then
      if sqlerrm like 'FAIL%' then raise; end if;
    end;
    reset role;
    if (select version from public.pickup_credentials where suborder_id = v_sub) <> 2
       or private.pickup_pin(v_sub, 2) <> v_pin2 then
      raise exception 'FAIL: PIN not replaced by the reschedule';
    end if;
    if (select run_id::text || '/' || student_reschedule_count || '/' || reschedule_notice || '/' || rescheduled_from_run_id::text
        from public.suborders where id = v_sub) <> v_b::text || '/1/before_order_by/' || v_a::text then
      raise exception 'FAIL: reschedule record';
    end if;
    if (select confirmed_value_paise from public.delivery_runs where id = v_a) <> 0
       or (select confirmed_value_paise from public.delivery_runs where id = v_b) <> 6000 then
      raise exception 'FAIL: run totals after reschedule';
    end if;
    if (select reserved from public.inventory where product_id = v_biscuit) <> 2 then raise exception 'FAIL: stock changed by reschedule'; end if;

    perform pg_temp.kc_login(v_s1);
    set local role authenticated;
    v_res2 := public.student_cancel_suborder(v_sub, 'cant_collect', 'after_reschedule', null);
    if v_res2 ->> 'kind' <> 'after_reschedule' then raise exception 'FAIL: cancel after reschedule (%)', v_res2; end if;
    reset role;
    raise exception 'SECTION_OK';
  exception when others then
    if sqlerrm <> 'SECTION_OK' then raise exception 'Section %: %', v_section, sqlerrm; end if;
    v_ok := v_ok + 1;
  end;

  -- ═══ 4. Perishable orders reschedule to the next day only; notice stages ═══
  v_section := '4 perishable';
  begin
    update public.products set perishable = true where id = v_bread;
    v_res := pg_temp.kc_place(v_s1, jsonb_build_array(jsonb_build_object('product', v_bread, 'qty', 1)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_a, 'drop_point_id', v_gate1, 'fallback', 'cancel')));
    v_sub := pg_temp.kc_sub(v_res, v_kirana);
    perform pg_temp.kc_past_cutoff(v_a);
    delete from public.run_drop_points where run_id = v_b and drop_point_id = v_gate1;  -- only C (two days on) is left
    perform pg_temp.kc_login(v_s1);
    set local role authenticated;
    v_res2 := public.get_my_order_options((v_res ->> 'order_id')::uuid) -> v_sub::text;
    if v_res2 -> 'cant_collect' -> 'reschedule' ->> 'reason' <> 'perishable'
       or v_res2 -> 'cant_collect' ->> 'cancel_kind' <> 'no_reschedule' then
      raise exception 'FAIL: perishable rule (%)', v_res2;
    end if;
    reset role;
    insert into public.run_drop_points (run_id, drop_point_id, market_id) values (v_b, v_gate1, v_market);
    -- After the shop decided and arrived, a reschedule is still allowed and the stage is recorded.
    perform pg_temp.kc_login(v_seller);
    set local role authenticated;
    perform public.decide_run(v_a, 'deliver_anyway', null, false);
    reset role;
    perform pg_temp.kc_window_now(v_a);
    perform pg_temp.kc_login(v_seller);
    set local role authenticated;
    perform public.seller_mark_arrived(v_a, v_gate1);
    reset role;
    if (select status from public.suborders where id = v_sub) <> 'ready' then raise exception 'FAIL: arrival did not ready the order'; end if;
    perform pg_temp.kc_login(v_s1);
    set local role authenticated;
    v_res2 := public.reschedule_suborder(v_sub, v_b);
    if v_res2 ->> 'status' <> 'rescheduled' then raise exception 'FAIL: perishable next-day reschedule (%)', v_res2; end if;
    reset role;
    if (select status::text || '/' || reschedule_notice from public.suborders where id = v_sub) <> 'approved/after_arrival' then
      raise exception 'FAIL: reschedule after arrival (%)', (select status::text || '/' || reschedule_notice from public.suborders where id = v_sub);
    end if;
    if (select must_go from public.delivery_runs where id = v_b) is not null then raise exception 'FAIL: target run touched'; end if;
    raise exception 'SECTION_OK';
  exception when others then
    if sqlerrm <> 'SECTION_OK' then raise exception 'Section %: %', v_section, sqlerrm; end if;
    v_ok := v_ok + 1;
  end;

  -- ═══ 5. Decisions: Move (consent, no consent), must-go, Move unavailable, admin on the seller's behalf ═══
  v_section := '5 decisions';
  begin
    v_res := pg_temp.kc_place(v_s1, jsonb_build_array(jsonb_build_object('product', v_biscuit, 'qty', 3)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_a, 'drop_point_id', v_gate1, 'fallback', 'move')));
    v_sub := pg_temp.kc_sub(v_res, v_kirana);
    v_res2 := pg_temp.kc_place(v_s2, jsonb_build_array(jsonb_build_object('product', v_chips, 'qty', 1)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_a, 'drop_point_id', v_gate1, 'fallback', 'cancel')));
    v_sub2 := pg_temp.kc_sub(v_res2, v_kirana);
    -- A student can't decide; a decision needs the run closed.
    perform pg_temp.kc_login(v_s1);
    set local role authenticated;
    begin
      perform public.decide_run(v_a, 'pack', null, false);
      raise exception 'FAIL: student decided a run';
    exception when insufficient_privilege then null;
    end;
    reset role;
    perform pg_temp.kc_login(v_seller);
    set local role authenticated;
    begin
      perform public.decide_run(v_a, 'pack', null, false);
      raise exception 'FAIL: decided an open run';
    exception when raise_exception then
      if sqlerrm like 'FAIL%' then raise; end if;
    end;
    reset role;
    perform pg_temp.kc_past_cutoff(v_a);
    perform pg_temp.kc_login(v_seller);
    set local role authenticated;
    begin
      perform public.decide_run(v_a, 'pack', null, false);
      raise exception 'FAIL: packed below the minimum';
    exception when raise_exception then
      if sqlerrm like 'FAIL%' then raise; end if;
    end;
    v_res := public.decide_run(v_a, 'move', null, true);
    if (v_res ->> 'available')::boolean is not true or (v_res ->> 'moving')::int <> 1 or (v_res ->> 'cancelling')::int <> 1 then
      raise exception 'FAIL: move preview (%)', v_res;
    end if;
    v_res := public.decide_run(v_a, 'move', null, false);
    if (v_res ->> 'moved')::int <> 1 or (v_res ->> 'cancelled')::int <> 1 then raise exception 'FAIL: move (%)', v_res; end if;
    reset role;
    if (select run_id::text || '/' || rollover_count || '/' || seller_moved_into_run_id::text || '/' || student_reschedule_count
        from public.suborders where id = v_sub) <> v_b::text || '/1/' || v_b::text || '/0' then
      raise exception 'FAIL: shop move record';
    end if;
    if (select version from public.pickup_credentials where suborder_id = v_sub) <> 2 then
      raise exception 'FAIL: PIN not changed by the move';
    end if;
    if (select cancel_kind || '/' || cancelled_by from public.suborders where id = v_sub2) <> 'no_fault/system' then
      raise exception 'FAIL: non-consenting order not cancelled without fault';
    end if;
    if (select status::text || '/' || decided_via from public.delivery_runs where id = v_a) <> 'moved/seller' then
      raise exception 'FAIL: run not marked moved';
    end if;
    if not exists (select 1 from public.audit_logs where entity_id = v_a::text and action = 'run.decide') then
      raise exception 'FAIL: decision not audited';
    end if;
    -- The student may cancel a shop-moved order without fault until the new order-by time.
    perform pg_temp.kc_login(v_s1);
    set local role authenticated;
    if (public.get_my_order_options((select order_id from public.suborders where id = v_sub)) -> v_sub::text
        -> 'cancel' ->> 'kind') <> 'no_fault' then
      raise exception 'FAIL: shop-moved order not cancellable without fault';
    end if;
    reset role;
    -- The receiving run must go; Deliver anyway / Move are refused there.
    perform pg_temp.kc_past_cutoff(v_b);
    perform pg_temp.kc_login(v_seller);
    set local role authenticated;
    begin
      perform public.decide_run(v_b, 'move', null, false);
      raise exception 'FAIL: moved a must-go run';
    exception when raise_exception then
      if sqlerrm like 'FAIL%' then raise; end if;
    end;
    v_res := public.decide_run(v_b, 'pack', null, false);
    if (v_res ->> 'approved')::int <> 1 then raise exception 'FAIL: pack (%)', v_res; end if;
    reset role;
    if not (select must_go from public.delivery_runs where id = v_b) then raise exception 'FAIL: must-go not recorded'; end if;
    select reserved, approved into v_inv from public.inventory where product_id = v_biscuit;
    if v_inv.reserved <> 0 or v_inv.approved <> 3 then raise exception 'FAIL: approval stock (%/%)', v_inv.reserved, v_inv.approved; end if;
    if (select approved_qty from public.order_items where suborder_id = v_sub) <> 3 then raise exception 'FAIL: item approval'; end if;
    raise exception 'SECTION_OK';
  exception when others then
    if sqlerrm <> 'SECTION_OK' then raise exception 'Section %: %', v_section, sqlerrm; end if;
    v_ok := v_ok + 1;
  end;

  v_section := '5b move unavailable, admin decision';
  begin
    v_res := pg_temp.kc_place(v_s1, jsonb_build_array(jsonb_build_object('product', v_chips, 'qty', 1)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_a, 'drop_point_id', v_gate2, 'fallback', 'move')));
    v_sub := pg_temp.kc_sub(v_res, v_kirana);
    delete from public.run_drop_points where run_id in (v_b, v_c) and drop_point_id = v_gate2;
    perform pg_temp.kc_past_cutoff(v_a);
    perform pg_temp.kc_login(v_seller);
    set local role authenticated;
    v_res := public.decide_run(v_a, 'move', null, true);
    if (v_res ->> 'available')::boolean or (v_res ->> 'blocked')::int <> 1 then raise exception 'FAIL: blocked move preview (%)', v_res; end if;
    begin
      perform public.decide_run(v_a, 'move', null, false);
      raise exception 'FAIL: move allowed with no later run';
    exception when raise_exception then
      if sqlerrm like 'FAIL%' then raise; end if;
    end;
    reset role;
    perform pg_temp.kc_login(v_admin);
    set local role authenticated;
    begin
      perform public.decide_run(v_a, 'deliver_anyway', null, false);
      raise exception 'FAIL: admin decided without a reason';
    exception when invalid_parameter_value then null;
    end;
    perform public.decide_run(v_a, 'deliver_anyway', 'Owner confirmed by phone', false);
    reset role;
    if (select status::text || '/' || decision || '/' || decided_via from public.delivery_runs where id = v_a)
       <> 'confirmed/deliver_anyway/admin' then
      raise exception 'FAIL: admin decision record';
    end if;
    if (select reason from public.audit_logs where entity_id = v_a::text and action = 'run.decide') <> 'Owner confirmed by phone' then
      raise exception 'FAIL: admin reason not audited';
    end if;
    raise exception 'SECTION_OK';
  exception when others then
    if sqlerrm <> 'SECTION_OK' then raise exception 'Section %: %', v_section, sqlerrm; end if;
    v_ok := v_ok + 1;
  end;

  -- ═══ 6. Pickup: arrival, wrong PIN, leading zero, cash, one handoff, stock ═══
  v_section := '6 pickup';
  begin
    update public.delivery_runs set min_value_paise = 0 where id = v_a;
    v_res := pg_temp.kc_place(v_s1, jsonb_build_array(jsonb_build_object('product', v_biscuit, 'qty', 2),
                                                       jsonb_build_object('product', v_cola, 'qty', 1)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_a, 'drop_point_id', v_gate1, 'fallback', 'move')));
    v_sub := pg_temp.kc_sub(v_res, v_kirana);
    v_code := (select code from public.suborders where id = v_sub);
    -- Leading zero: move to a version whose PIN starts with 0.
    v_n := 1;
    while private.pickup_pin(v_sub, v_n) not like '0%' and v_n < 2000 loop
      v_n := v_n + 1;
    end loop;
    update public.pickup_credentials set version = v_n where suborder_id = v_sub;
    v_pin := private.pickup_pin(v_sub, v_n);
    if v_pin !~ '^0[0-9]{3}$' then raise exception 'FAIL: no leading-zero PIN found'; end if;
    perform pg_temp.kc_login(v_s1);
    set local role authenticated;
    if public.get_my_pin(v_sub) <> v_pin then raise exception 'FAIL: student PIN lost its leading zero'; end if;
    reset role;

    perform pg_temp.kc_past_cutoff(v_a);
    perform pg_temp.kc_login(v_seller);
    set local role authenticated;
    v_res := public.check_pickup(v_code, v_pin);
    if v_res ->> 'status' <> 'not_ready' then raise exception 'FAIL: pickup before the decision (%)', v_res; end if;
    perform public.decide_run(v_a, 'pack', null, false);
    v_res := public.check_pickup(v_code, v_pin);
    if v_res ->> 'status' <> 'not_arrived' then raise exception 'FAIL: pickup before arrival (%)', v_res; end if;
    v_res := public.seller_mark_arrived(v_a, v_gate1);
    if (v_res ->> 'ready')::int <> 1 then raise exception 'FAIL: arrival (%)', v_res; end if;
    v_res := public.seller_mark_arrived(v_a, v_gate1);
    if (v_res ->> 'repeat')::boolean is not true then raise exception 'FAIL: repeated arrival (%)', v_res; end if;
    v_res := public.check_pickup(lower(v_code), 'abc');
    if v_res ->> 'status' <> 'invalid_pin_format' then raise exception 'FAIL: PIN format (%)', v_res; end if;
    v_res := public.check_pickup(v_code, case when v_pin = '0000' then '0001' else '0000' end);
    if v_res ->> 'status' <> 'wrong_pin' or (v_res ->> 'attempts_left')::int <> 4 then raise exception 'FAIL: wrong PIN (%)', v_res; end if;
    v_res := public.check_pickup(lower(v_code), v_pin);
    if v_res ->> 'status' <> 'ok' or (v_res ->> 'cod_due_paise')::bigint <> 6000 or jsonb_array_length(v_res -> 'items') <> 2 then
      raise exception 'FAIL: PIN check (%)', v_res;
    end if;
    if v_res ? 'pin' then raise exception 'FAIL: PIN returned to the seller'; end if;
    v_res := public.complete_pickup(v_code, v_pin, 5000);
    if v_res ->> 'status' <> 'amount_mismatch' then raise exception 'FAIL: wrong cash accepted (%)', v_res; end if;
    v_res := public.complete_pickup(v_code, v_pin, 6000);
    if v_res ->> 'status' <> 'collected' then raise exception 'FAIL: handoff (%)', v_res; end if;
    v_res := public.complete_pickup(v_code, v_pin, 6000);
    if v_res ->> 'status' <> 'already_collected' then raise exception 'FAIL: replay accepted (%)', v_res; end if;
    -- Sellers never read credentials.
    begin
      perform 1 from public.pickup_credentials;
      raise exception 'FAIL: seller read credentials';
    exception when insufficient_privilege then null;
    end;
    reset role;
    if (select status::text || '/' || cod_collected_paise from public.suborders where id = v_sub) <> 'collected/6000' then
      raise exception 'FAIL: collection record';
    end if;
    if (select status from public.pickup_credentials where suborder_id = v_sub) <> 'consumed' then raise exception 'FAIL: PIN not used up'; end if;
    if (select failed_attempts from public.pickup_credentials where suborder_id = v_sub) <> 1 then
      raise exception 'FAIL: failed attempts not kept';
    end if;
    select on_hand, reserved, approved into v_inv from public.inventory where product_id = v_biscuit;
    if v_inv.on_hand <> 48 or v_inv.reserved <> 0 or v_inv.approved <> 0 then
      raise exception 'FAIL: stock after handoff (%/%/%)', v_inv.on_hand, v_inv.reserved, v_inv.approved;
    end if;
    if (select o.status from public.orders o join public.suborders s on s.order_id = o.id where s.id = v_sub) <> 'completed' then
      raise exception 'FAIL: order not completed';
    end if;
    if (select status from public.delivery_runs where id = v_a) <> 'completed' then raise exception 'FAIL: run not completed'; end if;
    if exists (select 1 from public.suborder_events where suborder_id = v_sub and data ? 'pin') then
      raise exception 'FAIL: PIN found in events';
    end if;
    if not exists (select 1 from public.suborder_events where suborder_id = v_sub and event = 'pin_failed') then
      raise exception 'FAIL: failed attempt not logged';
    end if;
    perform pg_temp.kc_login(v_s1);
    set local role authenticated;
    if public.get_my_pin(v_sub) is not null then raise exception 'FAIL: PIN shown after collection'; end if;
    reset role;
    raise exception 'SECTION_OK';
  exception when others then
    if sqlerrm <> 'SECTION_OK' then raise exception 'Section %: %', v_section, sqlerrm; end if;
    v_ok := v_ok + 1;
  end;

  -- ═══ 7. Lock after 5 wrong PINs, admin reset; another shop's, rescheduled and expired codes ═══
  v_section := '7 lock and codes';
  begin
    update public.delivery_runs set min_value_paise = 0 where id in (v_a, v_b);
    v_res := pg_temp.kc_place(v_s1, jsonb_build_array(jsonb_build_object('product', v_chips, 'qty', 1)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_a, 'drop_point_id', v_gate1, 'fallback', 'move')));
    v_sub := pg_temp.kc_sub(v_res, v_kirana);
    v_res := pg_temp.kc_place(v_s2, jsonb_build_array(jsonb_build_object('product', v_mango, 'qty', 1)),
               jsonb_build_array(jsonb_build_object('seller_id', v_fruit, 'run_id', v_f, 'drop_point_id', v_gate1, 'fallback', 'move')));
    v_sub2 := pg_temp.kc_sub(v_res, v_fruit);
    v_res := pg_temp.kc_place(v_s3, jsonb_build_array(jsonb_build_object('product', v_chips, 'qty', 1)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_a, 'drop_point_id', v_gate1, 'fallback', 'move')));
    v_sub3 := pg_temp.kc_sub(v_res, v_kirana);
    select code into v_code from public.suborders where id = v_sub;
    select code into v_code2 from public.suborders where id = v_sub2;
    select code into v_code3 from public.suborders where id = v_sub3;
    perform pg_temp.kc_window_now(v_a);
    perform pg_temp.kc_login(v_seller);
    set local role authenticated;
    perform public.decide_run(v_a, 'pack', null, false);
    perform public.seller_mark_arrived(v_a, v_gate1);
    reset role;
    v_pin := (select private.pickup_pin(v_sub, version) from public.pickup_credentials where suborder_id = v_sub);
    v_pin2 := lpad(((v_pin::int + 1) % 10000)::text, 4, '0');
    perform pg_temp.kc_login(v_seller);
    set local role authenticated;
    for i in 1..4 loop
      v_res := public.check_pickup(v_code, v_pin2);
      if v_res ->> 'status' <> 'wrong_pin' then raise exception 'FAIL: attempt % (%)', i, v_res; end if;
    end loop;
    v_res := public.check_pickup(v_code, v_pin2);
    if v_res ->> 'status' <> 'locked' then raise exception 'FAIL: not locked after 5 (%)', v_res; end if;
    v_res := public.check_pickup(v_code, v_pin);
    if v_res ->> 'status' <> 'locked' then raise exception 'FAIL: right PIN worked while locked (%)', v_res; end if;
    v_res := public.check_pickup(v_code2, '1234');
    if v_res ->> 'status' <> 'not_found' then raise exception 'FAIL: another shop''s code (%)', v_res; end if;
    begin
      perform public.admin_reset_pickup_pin(v_sub, 'seller asked');
      raise exception 'FAIL: seller reset a PIN';
    exception when insufficient_privilege then null;
    end;
    reset role;
    perform pg_temp.kc_login(v_admin);
    set local role authenticated;
    if not exists (select 1 from public.admin_locked_pins(v_market) where suborder_id = v_sub) then
      raise exception 'FAIL: locked PIN not listed for admins';
    end if;
    begin
      perform public.admin_reset_pickup_pin(v_sub, '');
      raise exception 'FAIL: reset without a reason';
    exception when invalid_parameter_value then null;
    end;
    perform public.admin_reset_pickup_pin(v_sub, 'Student showed ID at the gate');
    reset role;
    v_pin2 := (select private.pickup_pin(v_sub, version) from public.pickup_credentials where suborder_id = v_sub);
    perform pg_temp.kc_login(v_seller);
    set local role authenticated;
    v_res := public.complete_pickup(v_code, v_pin2, 2000);
    if v_res ->> 'status' <> 'collected' then raise exception 'FAIL: pickup after reset (%)', v_res; end if;
    reset role;
    if not exists (select 1 from public.audit_logs where entity_id = v_sub::text and action = 'pin.reset') then
      raise exception 'FAIL: reset not audited';
    end if;

    -- A code rescheduled to another day fails at today's handoff.
    perform pg_temp.kc_login(v_s3);
    set local role authenticated;
    v_res := public.reschedule_suborder(v_sub3, v_b);
    if v_res ->> 'status' <> 'rescheduled' then raise exception 'FAIL: reschedule from the gate (%)', v_res; end if;
    reset role;
    v_pin := (select private.pickup_pin(v_sub3, version) from public.pickup_credentials where suborder_id = v_sub3);
    perform pg_temp.kc_login(v_seller);
    set local role authenticated;
    v_res := public.check_pickup(v_code3, v_pin);
    if v_res ->> 'status' <> 'rescheduled' then raise exception 'FAIL: rescheduled code (%)', v_res; end if;
    reset role;
    -- After midnight of the delivery day the PIN has expired.
    perform pg_temp.kc_past_cutoff(v_b);
    perform pg_temp.kc_login(v_seller);
    set local role authenticated;
    perform public.decide_run(v_b, 'pack', null, false);
    reset role;
    update public.delivery_runs set run_date = v_today - 1 where id = v_b;
    perform pg_temp.kc_login(v_seller);
    set local role authenticated;
    v_res := public.check_pickup(v_code3, v_pin);
    if v_res ->> 'status' <> 'expired' then raise exception 'FAIL: expired code (%)', v_res; end if;
    reset role;
    raise exception 'SECTION_OK';
  exception when others then
    if sqlerrm <> 'SECTION_OK' then raise exception 'Section %: %', v_section, sqlerrm; end if;
    v_ok := v_ok + 1;
  end;

  -- ═══ 8. No-shows: only after the window, only where the shop arrived; admin verdicts and corrections ═══
  v_section := '8 no-show';
  begin
    update public.delivery_runs set min_value_paise = 0 where id = v_a;
    v_res := pg_temp.kc_place(v_s1, jsonb_build_array(jsonb_build_object('product', v_biscuit, 'qty', 1)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_a, 'drop_point_id', v_gate1, 'fallback', 'move')));
    v_sub := pg_temp.kc_sub(v_res, v_kirana);
    v_res := pg_temp.kc_place(v_s2, jsonb_build_array(jsonb_build_object('product', v_chips, 'qty', 1)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_a, 'drop_point_id', v_gate2, 'fallback', 'move')));
    v_sub2 := pg_temp.kc_sub(v_res, v_kirana);
    v_res := pg_temp.kc_place(v_s3, jsonb_build_array(jsonb_build_object('product', v_chips, 'qty', 2)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_a, 'drop_point_id', v_gate1, 'fallback', 'move')));
    v_sub3 := pg_temp.kc_sub(v_res, v_kirana);
    perform pg_temp.kc_window_now(v_a);
    perform pg_temp.kc_login(v_seller);
    set local role authenticated;
    perform public.decide_run(v_a, 'pack', null, false);
    perform public.seller_mark_arrived(v_a, v_gate1);
    begin
      perform public.report_no_show(v_sub, 'did not come');
      raise exception 'FAIL: no-show reported during the window';
    exception when raise_exception then
      if sqlerrm like 'FAIL%' then raise; end if;
    end;
    reset role;
    update public.delivery_runs set delivery_end_at = now() - interval '1 minute', delivery_start_at = now() - interval '61 minutes'
    where id = v_a;
    perform pg_temp.kc_login(v_seller);
    set local role authenticated;
    begin
      perform public.report_no_show(v_sub2, 'did not come');
      raise exception 'FAIL: no-show at a point the shop never reached';
    exception when raise_exception then
      if sqlerrm like 'FAIL%' then raise; end if;
    end;
    v_res := public.report_no_show(v_sub, 'Waited 30 minutes');
    if v_res ->> 'status' <> 'reported' then raise exception 'FAIL: report (%)', v_res; end if;
    perform public.report_no_show(v_sub3, 'Not seen');
    reset role;
    if (select status from public.suborders where id = v_sub) <> 'ready' then raise exception 'FAIL: report changed status before review'; end if;

    perform pg_temp.kc_login(v_s1);
    set local role authenticated;
    begin
      perform public.admin_resolve_no_show(v_sub, 'rejected', 'I was there');
      raise exception 'FAIL: student resolved a no-show';
    exception when insufficient_privilege then null;
    end;
    reset role;
    perform pg_temp.kc_login(v_admin);
    set local role authenticated;
    perform public.admin_resolve_no_show(v_sub, 'confirmed', 'Arrival time matches the gate log');
    perform public.admin_resolve_no_show(v_sub3, 'rejected', 'Shop arrived 40 minutes late', true);
    reset role;
    if (select status::text || '/' || no_show_verdict from public.suborders where id = v_sub) <> 'no_show/confirmed' then
      raise exception 'FAIL: confirmed no-show';
    end if;
    if (select approved from public.inventory where product_id = v_biscuit) <> 0 then raise exception 'FAIL: no-show stock not returned'; end if;
    if (select status from public.pickup_credentials where suborder_id = v_sub) <> 'revoked' then raise exception 'FAIL: no-show PIN still active'; end if;
    if (select status::text || '/' || cancel_kind || '/' || seller_failure from public.suborders where id = v_sub3)
       <> 'cancelled/no_fault/true' then
      raise exception 'FAIL: rejected report not closed without fault';
    end if;
    -- Correction of a mistaken verdict.
    perform pg_temp.kc_login(v_admin);
    set local role authenticated;
    perform public.admin_resolve_no_show(v_sub, 'rejected', 'Student sent a photo from the gate');
    reset role;
    if (select status::text || '/' || cancel_kind || '/' || no_show_verdict from public.suborders where id = v_sub)
       <> 'cancelled/no_fault/rejected' then
      raise exception 'FAIL: verdict correction';
    end if;
    if (select count(*) from public.audit_logs where entity_id = v_sub::text and action = 'no_show.resolve') <> 2 then
      raise exception 'FAIL: verdicts not audited';
    end if;
    raise exception 'SECTION_OK';
  exception when others then
    if sqlerrm <> 'SECTION_OK' then raise exception 'Section %: %', v_section, sqlerrm; end if;
    v_ok := v_ok + 1;
  end;

  -- ═══ 9. Seller requests: cancel an order, can't supply approved stock, cancel a run ═══
  v_section := '9 requests';
  begin
    update public.delivery_runs set min_value_paise = 0 where id = v_a;
    v_res := pg_temp.kc_place(v_s1, jsonb_build_array(jsonb_build_object('product', v_biscuit, 'qty', 2),
                                                       jsonb_build_object('product', v_cola, 'qty', 1)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_a, 'drop_point_id', v_gate1, 'fallback', 'move')));
    v_sub := pg_temp.kc_sub(v_res, v_kirana);
    v_res := pg_temp.kc_place(v_s2, jsonb_build_array(jsonb_build_object('product', v_chips, 'qty', 1)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_a, 'drop_point_id', v_gate1, 'fallback', 'move')));
    v_sub2 := pg_temp.kc_sub(v_res, v_kirana);
    select id into v_item from public.order_items where suborder_id = v_sub and product_id = v_biscuit;

    perform pg_temp.kc_login(v_s1);
    set local role authenticated;
    begin
      perform public.seller_request('cancel_order', v_sub2, 'not a seller');
      raise exception 'FAIL: student made a seller request';
    exception when no_data_found then null;
    end;
    reset role;
    perform pg_temp.kc_login(v_seller);
    set local role authenticated;
    begin
      perform public.seller_request('cant_supply', v_item, 'Biscuits damaged');
      raise exception 'FAIL: can''t-supply accepted before approval';
    exception when raise_exception then
      if sqlerrm like 'FAIL%' then raise; end if;
    end;
    v_res := public.seller_request('cancel_order', v_sub2, 'Customer asked by phone');
    v_req := (v_res ->> 'id')::uuid;
    v_res := public.seller_request('cancel_order', v_sub2, 'Again');
    if v_res ->> 'status' <> 'already_requested' then raise exception 'FAIL: duplicate request (%)', v_res; end if;
    begin
      perform public.admin_decide_request(v_req, true, 'approving myself');
      raise exception 'FAIL: seller approved own request';
    exception when no_data_found then null;
    end;
    reset role;
    perform pg_temp.kc_login(v_admin);
    set local role authenticated;
    perform public.admin_decide_request(v_req, true, 'Checked with the student');
    reset role;
    if (select cancel_kind || '/' || cancelled_by || '/' || seller_failure from public.suborders where id = v_sub2)
       <> 'no_fault/admin/true' then
      raise exception 'FAIL: approved seller cancellation';
    end if;

    -- Can't supply after approval: item removed at a revised price, stock written down.
    perform pg_temp.kc_past_cutoff(v_a);
    perform pg_temp.kc_login(v_seller);
    set local role authenticated;
    perform public.decide_run(v_a, 'pack', null, false);
    v_res := public.seller_request('cant_supply', v_item, 'Two packs were damaged');
    v_req := (v_res ->> 'id')::uuid;
    reset role;
    select on_hand into v_n from public.inventory where product_id = v_biscuit;
    perform pg_temp.kc_login(v_admin);
    set local role authenticated;
    perform public.admin_decide_request(v_req, true, 'Seller confirmed damage');
    reset role;
    if (select net_paise || '/' || cod_paise || '/' || seller_failure || '/' || (changed_by_shop_at is not null)
        from public.suborders where id = v_sub) <> '4000/4000/true/true' then
      raise exception 'FAIL: revised price after can''t supply';
    end if;
    if (select status from public.order_items where id = v_item) <> 'removed' then raise exception 'FAIL: item not removed'; end if;
    select on_hand, approved into v_inv from public.inventory where product_id = v_biscuit;
    if v_inv.approved <> 0 or v_inv.on_hand <> v_n - 2 then raise exception 'FAIL: stock after can''t supply (%/%)', v_inv.on_hand, v_inv.approved; end if;
    if (select confirmed_value_paise from public.delivery_runs where id = v_a) <> 4000 then raise exception 'FAIL: run total after removal'; end if;
    -- The student may now cancel without fault.
    perform pg_temp.kc_login(v_s1);
    set local role authenticated;
    v_res := public.get_my_order_options((select order_id from public.suborders where id = v_sub)) -> v_sub::text;
    if v_res -> 'cant_collect' ->> 'cancel_kind' <> 'no_fault' then raise exception 'FAIL: no-fault after shop change (%)', v_res; end if;
    reset role;

    -- Cancel a whole run.
    perform pg_temp.kc_login(v_seller);
    set local role authenticated;
    v_res := public.seller_request('cancel_run', v_a, 'Van broke down');
    v_req := (v_res ->> 'id')::uuid;
    reset role;
    perform pg_temp.kc_login(v_admin);
    set local role authenticated;
    v_res := public.admin_decide_request(v_req, true, 'Confirmed with the owner');
    reset role;
    if (v_res ->> 'orders_affected')::int <> 1 or (select status from public.delivery_runs where id = v_a) <> 'cancelled' then
      raise exception 'FAIL: run cancellation (%)', v_res;
    end if;
    if (select cancel_kind || '/' || seller_failure from public.suborders where id = v_sub) <> 'no_fault/true' then
      raise exception 'FAIL: run cancellation record';
    end if;
    raise exception 'SECTION_OK';
  exception when others then
    if sqlerrm <> 'SECTION_OK' then raise exception 'Section %: %', v_section, sqlerrm; end if;
    v_ok := v_ok + 1;
  end;

  -- ═══ 10. Unavailability: preview, removal from unapproved orders, approved orders protected ═══
  v_section := '10 availability';
  begin
    update public.delivery_runs set min_value_paise = 0 where id in (v_a, v_b);
    v_res := pg_temp.kc_place(v_s1, jsonb_build_array(jsonb_build_object('product', v_cola, 'qty', 1)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_a, 'drop_point_id', v_gate1, 'fallback', 'move')));
    v_sub := pg_temp.kc_sub(v_res, v_kirana);   -- cola only → cancelled
    v_res := pg_temp.kc_place(v_s2, jsonb_build_array(jsonb_build_object('product', v_cola, 'qty', 2),
                                                       jsonb_build_object('product', v_biscuit, 'qty', 1)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_a, 'drop_point_id', v_gate1, 'fallback', 'move')));
    v_sub2 := pg_temp.kc_sub(v_res, v_kirana);  -- cola removed, biscuit stays
    v_res := pg_temp.kc_place(v_s3, jsonb_build_array(jsonb_build_object('product', v_cola, 'qty', 1)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_b, 'drop_point_id', v_gate1, 'fallback', 'move')));
    v_sub3 := pg_temp.kc_sub(v_res, v_kirana);  -- approved → protected
    perform pg_temp.kc_past_cutoff(v_b);
    perform pg_temp.kc_login(v_seller);
    set local role authenticated;
    perform public.decide_run(v_b, 'pack', null, false);
    begin
      update public.inventory set is_available = false where product_id = v_cola;
      raise exception 'FAIL: availability changed directly';
    exception when insufficient_privilege then null;
    end;
    v_res := public.set_product_availability(v_cola, false, true);
    if (v_res ->> 'affected_count')::int <> 2 or (v_res ->> 'cancel_count')::int <> 1 or (v_res ->> 'protected_count')::int <> 1 then
      raise exception 'FAIL: availability preview (%)', v_res;
    end if;
    v_res := public.set_product_availability(v_cola, false, false);
    if (v_res ->> 'orders_changed')::int <> 2 or (v_res ->> 'orders_cancelled')::int <> 1 then
      raise exception 'FAIL: availability apply (%)', v_res;
    end if;
    reset role;
    if (select cancel_kind || '/' || cancelled_by from public.suborders where id = v_sub) <> 'no_fault/system' then
      raise exception 'FAIL: emptied order not cancelled without fault';
    end if;
    if (select net_paise from public.suborders where id = v_sub2) <> 1000 then raise exception 'FAIL: revised price after removal'; end if;
    if (select confirmed_value_paise from public.delivery_runs where id = v_a) <> 1000 then raise exception 'FAIL: run total after removal'; end if;
    if (select status from public.order_items where suborder_id = v_sub3 and product_id = v_cola) <> 'active' then
      raise exception 'FAIL: approved order lost its item';
    end if;
    if (select is_available from public.inventory where product_id = v_cola) then raise exception 'FAIL: still available'; end if;
    -- New orders with the product are refused.
    begin
      perform pg_temp.kc_place(v_s1, jsonb_build_array(jsonb_build_object('product', v_cola, 'qty', 1)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_c, 'drop_point_id', v_gate1, 'fallback', 'move')));
      raise exception 'FAIL: unavailable product ordered';
    exception when raise_exception then
      if sqlerrm like 'FAIL: unavailable%' then raise; end if;
    end;
    perform pg_temp.kc_login(v_s1);
    set local role authenticated;
    begin
      perform public.set_product_availability(v_cola, true, false);
      raise exception 'FAIL: student changed availability';
    exception when insufficient_privilege then null;
    end;
    reset role;
    -- Admins can switch it back on (and set perishable) for a shop.
    perform pg_temp.kc_login(v_admin);
    set local role authenticated;
    perform public.set_product_availability(v_cola, true, false);
    perform public.set_product_perishable(v_cola, true);
    reset role;
    if not (select is_available from public.inventory where product_id = v_cola)
       or not (select perishable from public.products where id = v_cola) then
      raise exception 'FAIL: admin availability/perishable';
    end if;
    raise exception 'SECTION_OK';
  exception when others then
    if sqlerrm <> 'SECTION_OK' then raise exception 'Section %: %', v_section, sqlerrm; end if;
    v_ok := v_ok + 1;
  end;

  -- ═══ 11. Settings, pickup points, behaviour record and metrics ═══
  v_section := '11 settings and records';
  begin
    perform pg_temp.kc_login(v_seller);
    set local role authenticated;
    begin
      perform public.admin_save_market_settings(v_market, '{"late_cancel_window_minutes": 45}');
      raise exception 'FAIL: seller changed settings';
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.admin_student_behaviour(v_market, null);
      raise exception 'FAIL: seller saw behaviour records';
    exception when insufficient_privilege then null;
    end;
    reset role;
    perform pg_temp.kc_login(v_admin);
    set local role authenticated;
    v_res := public.admin_save_market_settings(v_market, '{"late_cancel_window_minutes": 45, "pickup_pin_max_attempts": 6}');
    if (v_res ->> 'late_cancel_window_minutes')::int <> 45 or (v_res ->> 'pickup_pin_max_attempts')::int <> 6 then
      raise exception 'FAIL: settings saved (%)', v_res;
    end if;
    begin
      perform public.admin_save_market_settings(v_market, '{"mistake_window_minutes": 99}');
      raise exception 'FAIL: out-of-range setting';
    exception when invalid_parameter_value then null;
    end;
    begin
      perform public.admin_save_market_settings(v_market, '{"advance_percent": 5}');
      raise exception 'FAIL: unknown setting';
    exception when invalid_parameter_value then null;
    end;
    begin
      perform public.admin_save_market_settings(v_market, '{"perishable_max_days": 1.5}');
      raise exception 'FAIL: fractional setting';
    exception when invalid_parameter_value then null;
    end;
    reset role;
    if not exists (select 1 from public.audit_logs where entity_id = v_market::text and action = 'settings.update') then
      raise exception 'FAIL: settings not audited';
    end if;
    -- New orders use the new window; existing ones keep theirs.
    v_res := pg_temp.kc_place(v_s2, jsonb_build_array(jsonb_build_object('product', v_chips, 'qty', 1)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_a, 'drop_point_id', v_gate1, 'fallback', 'move')));
    if (select free_cancel_until from public.suborders where id = pg_temp.kc_sub(v_res, v_kirana)) <> now() + interval '75 minutes' then
      raise exception 'FAIL: new late window not applied';
    end if;

    -- Pickup point with open orders can't be switched off.
    perform pg_temp.kc_login(v_admin);
    set local role authenticated;
    begin
      perform public.admin_save_drop_point(v_market, v_gate1, 'Hostel Gate 1', false, null);
      raise exception 'FAIL: switched off a pickup point with open orders';
    exception when raise_exception then
      if sqlerrm like 'FAIL%' then raise; end if;
    end;
    reset role;

    -- Behaviour: one late cancellation per checkout; test accounts excluded until marked real.
    update public.profiles set is_test = false where id = v_s3;
    perform pg_temp.kc_login(v_admin);
    set local role authenticated;
    select coalesce(max(cancel_late), 0), coalesce(max(suborders), 0) into v_n, v_val
    from public.admin_student_behaviour(v_market, null) where student_id = v_s3;
    reset role;
    v_res := pg_temp.kc_place(v_s3, jsonb_build_array(jsonb_build_object('product', v_chips, 'qty', 1),
                                                       jsonb_build_object('product', v_mango, 'qty', 1)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_a, 'drop_point_id', v_gate1, 'fallback', 'move'),
                                 jsonb_build_object('seller_id', v_fruit, 'run_id', v_f, 'drop_point_id', v_gate1, 'fallback', 'move')));
    update public.suborders set free_cancel_until = now() - interval '1 minute' where order_id = (v_res ->> 'order_id')::uuid;
    update public.delivery_runs set cutoff_at = greatest(cutoff_at, now() + interval '10 minutes') where id = v_f;
    v_sub := pg_temp.kc_sub(v_res, v_kirana);
    v_sub2 := pg_temp.kc_sub(v_res, v_fruit);
    perform pg_temp.kc_login(v_s3);
    set local role authenticated;
    perform public.student_cancel_suborder(v_sub, 'ordinary', 'late', null);
    perform public.student_cancel_suborder(v_sub2, 'ordinary', 'late', null);
    reset role;
    perform pg_temp.kc_login(v_admin);
    set local role authenticated;
    select cancel_late - v_n, suborders - v_val into v_n, v_val
    from public.admin_student_behaviour(v_market, null) where student_id = v_s3;
    if v_n <> 1 or v_val <> 2 then raise exception 'FAIL: late cancellations per checkout (+% late, +% parts)', v_n, v_val; end if;
    if exists (select 1 from public.admin_student_behaviour(v_market, null) where student_id = v_s1) then
      raise exception 'FAIL: test account in the behaviour record';
    end if;
    v_res := public.admin_pilot_metrics(v_market);
    if (v_res -> 'orders' ->> 'cancel_late')::int < 2 or v_res -> 'runs' is null then raise exception 'FAIL: metrics (%)', v_res; end if;
    reset role;
    raise exception 'SECTION_OK';
  exception when others then
    if sqlerrm <> 'SECTION_OK' then raise exception 'Section %: %', v_section, sqlerrm; end if;
    v_ok := v_ok + 1;
  end;

  -- ═══ 12. Closing on demand: due runs close with a snapshot; empty runs complete ═══
  v_section := '12 close';
  begin
    v_res := pg_temp.kc_place(v_s1, jsonb_build_array(jsonb_build_object('product', v_chips, 'qty', 1)),
               jsonb_build_array(jsonb_build_object('seller_id', v_kirana, 'run_id', v_a, 'drop_point_id', v_gate1, 'fallback', 'move')));
    perform pg_temp.kc_past_cutoff(v_a);
    perform pg_temp.kc_past_cutoff(v_c);
    perform pg_temp.kc_login(v_s1);
    set local role authenticated;
    v_n := public.close_due_runs_now();
    reset role;
    if v_n < 2 then raise exception 'FAIL: due runs not closed (%)', v_n; end if;
    if (select status::text || '/' || total_at_cutoff_paise || '/' || must_go from public.delivery_runs where id = v_a)
       <> 'awaiting_decision/2000/false' then
      raise exception 'FAIL: closed run snapshot';
    end if;
    if (select status from public.delivery_runs where id = v_c) <> 'completed' then raise exception 'FAIL: empty run not completed'; end if;
    raise exception 'SECTION_OK';
  exception when others then
    if sqlerrm <> 'SECTION_OK' then raise exception 'Section %: %', v_section, sqlerrm; end if;
    v_ok := v_ok + 1;
  end;

  raise exception 'ROLLBACK_OK fulfilment: % sections ok', v_ok;
end $$;
