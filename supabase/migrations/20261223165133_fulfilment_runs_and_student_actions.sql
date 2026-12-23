-- Phase 5 (3/4): run closing and decisions, student cancellation, Can't collect and reschedule.
-- BUSINESS_RULES R7.3, R8.1–R8.3, R9.1–R9.8. Lock order everywhere: the order's current run,
-- then later runs (earliest first), then suborders, then credentials and inventory (product order).

-- ── Helpers (private: only other server functions call these) ──
create or replace function private.setting_int(p_market_id uuid, p_key text, p_default int)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce((select (settings ->> p_key)::int from public.markets where id = p_market_id), p_default);
$$;

-- Stock held for an order goes back: reserved units (not yet approved) and approved units.
create or replace function private.release_stock(p_suborder_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v record;
begin
  for v in
    select product_id, sum(reserved_qty) as res, sum(approved_qty) as appr
    from public.order_items
    where suborder_id = p_suborder_id and (reserved_qty > 0 or approved_qty > 0)
    group by product_id order by product_id
  loop
    update public.inventory
    set reserved = greatest(reserved - v.res, 0), approved = greatest(approved - v.appr, 0)
    where product_id = v.product_id;
  end loop;
  update public.order_items set reserved_qty = 0, approved_qty = 0
  where suborder_id = p_suborder_id and (reserved_qty > 0 or approved_qty > 0);
end $$;

-- Amounts follow the active items (revised price after a removal). Returns how much the net fell.
create or replace function private.recalc_suborder(p_suborder_id uuid)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_old   bigint;
  v_gross bigint;
begin
  select net_paise into v_old from public.suborders where id = p_suborder_id;
  select coalesce(sum(line_total_paise), 0) into v_gross
  from public.order_items where suborder_id = p_suborder_id and status = 'active';
  -- Every expression reads the old row, so advance + COD = net holds afterwards.
  update public.suborders
  set gross_paise    = v_gross,
      discount_paise = least(discount_paise, v_gross),
      net_paise      = v_gross - least(discount_paise, v_gross),
      advance_paise  = least(advance_paise, v_gross - least(discount_paise, v_gross)),
      cod_paise      = (v_gross - least(discount_paise, v_gross))
                       - least(advance_paise, v_gross - least(discount_paise, v_gross))
  where id = p_suborder_id;
  return v_old - (select net_paise from public.suborders where id = p_suborder_id);
end $$;

create or replace function private.rotate_pin(p_suborder_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.pickup_credentials set version = version + 1, status = 'active', failed_attempts = 0
  where suborder_id = p_suborder_id;
$$;

create or replace function private.revoke_pin(p_suborder_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.pickup_credentials set status = 'revoked' where suborder_id = p_suborder_id and status = 'active';
$$;

-- An order closes when nothing is left to hand over: completed if any part was collected or
-- ended as a verified no-show, cancelled if every part was cancelled.
create or replace function private.settle_order(p_order_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.suborders
                 where order_id = p_order_id and status in ('confirmed', 'approved', 'ready')) then
    update public.orders
    set status = case when exists (select 1 from public.suborders
                                   where order_id = p_order_id and status in ('collected', 'no_show'))
                      then 'completed'::public.order_status else 'cancelled'::public.order_status end
    where id = p_order_id and status not in ('completed', 'cancelled');
  end if;
end $$;

-- A closed run with nothing left to hand over is completed.
create or replace function private.settle_run(p_run_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.delivery_runs set status = 'completed', completed_at = now()
  where id = p_run_id and status in ('awaiting_decision', 'confirmed')
    and not exists (select 1 from public.suborders
                    where run_id = p_run_id and status in ('confirmed', 'approved', 'ready'));
$$;

-- Cancel one suborder (students, admins and the system share this). False if already cancelled.
create or replace function private.cancel_suborder_core(
  p_suborder_id    uuid,
  p_kind           text,
  p_by             text,
  p_actor          uuid,
  p_reason         text,
  p_seller_failure boolean default false
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_sub    record;
  v_cutoff timestamptz;
begin
  select * into v_sub from public.suborders where id = p_suborder_id for update;
  if not found or v_sub.status = 'cancelled' then
    return false;
  end if;
  if v_sub.status not in ('confirmed', 'approved', 'ready') then
    raise exception 'This order is already closed' using errcode = 'P0001';
  end if;
  select cutoff_at into v_cutoff from public.delivery_runs where id = v_sub.run_id;

  perform private.release_stock(p_suborder_id);
  update public.delivery_runs set confirmed_value_paise = greatest(confirmed_value_paise - v_sub.net_paise, 0)
  where id = v_sub.run_id;
  update public.suborders
  set status = 'cancelled', cancelled_at = now(), cancelled_by = p_by, cancel_kind = p_kind,
      cancel_reason = left(nullif(btrim(coalesce(p_reason, '')), ''), 200),
      cancel_minutes_before_cutoff = floor(extract(epoch from (v_cutoff - now())) / 60)::int,
      seller_failure = seller_failure or coalesce(p_seller_failure, false)
  where id = p_suborder_id;
  perform private.revoke_pin(p_suborder_id);
  insert into public.suborder_events (market_id, suborder_id, actor_id, event, data)
  values (v_sub.market_id, p_suborder_id, p_actor, 'cancelled',
          jsonb_build_object('kind', p_kind, 'by', p_by, 'seller_failure', coalesce(p_seller_failure, false)));
  perform private.settle_order(v_sub.order_id);
  perform private.settle_run(v_sub.run_id);
  return true;
end $$;

-- Next eligible run (R8.1): same shop, serves the order's pickup point, still before its own
-- order-by time, delivering later than p_from_run. With p_perishable_rule, an order holding a
-- perishable item may go at most perishable_max_days after the original delivery day (R7.6).
create or replace function private.next_eligible_run(p_suborder_id uuid, p_from_run uuid, p_perishable_rule boolean)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  v_sub        record;
  v_from       record;
  v_perishable boolean;
  v_days       int;
  v_run        uuid;
begin
  select id, seller_id, market_id, drop_point_id into v_sub from public.suborders where id = p_suborder_id;
  select id, delivery_start_at, run_date into v_from from public.delivery_runs where id = p_from_run;
  if v_sub.id is null or v_from.id is null then
    return null;
  end if;
  v_perishable := p_perishable_rule and exists (
    select 1 from public.order_items oi join public.products p on p.id = oi.product_id
    where oi.suborder_id = p_suborder_id and oi.status = 'active' and p.perishable);
  v_days := private.setting_int(v_sub.market_id, 'perishable_max_days', 1);
  select r.id into v_run
  from public.delivery_runs r
  where r.seller_id = v_sub.seller_id and r.id <> v_from.id
    and r.status = 'open' and r.cutoff_at > now()
    and r.delivery_start_at > v_from.delivery_start_at
    and exists (select 1 from public.run_drop_points rd join public.drop_points d on d.id = rd.drop_point_id
                where rd.run_id = r.id and rd.drop_point_id = v_sub.drop_point_id and d.active)
    and (not v_perishable or r.run_date <= v_from.run_date + v_days)
  order by r.delivery_start_at, r.id
  limit 1;
  return v_run;
end $$;

-- ── Closing runs at the order-by time (R8.2). Idempotent: every minute and on demand. ──
create or replace function private.close_run(p_run_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_run    record;
  v_total  bigint;
  v_active int;
  v_must   boolean;
begin
  select r.id, r.status, r.cutoff_at, s.kind as seller_kind into v_run
  from public.delivery_runs r join public.sellers s on s.id = r.seller_id
  where r.id = p_run_id
  for update of r;
  if not found or v_run.status <> 'open' or v_run.cutoff_at > now() then
    return;
  end if;
  select coalesce(sum(net_paise), 0), count(*) into v_total, v_active
  from public.suborders where run_id = p_run_id and status in ('confirmed', 'approved', 'ready');
  -- Must go: food runs, and runs holding an order the shop moved into this run (R8.2).
  v_must := v_run.seller_kind = 'restaurant' or exists (
    select 1 from public.suborders
    where run_id = p_run_id and seller_moved_into_run_id = p_run_id and status in ('confirmed', 'approved', 'ready'));
  update public.delivery_runs
  set status = case when v_active = 0 then 'completed'::public.run_status else 'awaiting_decision'::public.run_status end,
      closed_at = now(), total_at_cutoff_paise = v_total, must_go = v_must, confirmed_value_paise = v_total,
      completed_at = case when v_active = 0 then now() end
  where id = p_run_id;
end $$;

create or replace function private.close_due_runs(p_market_id uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v record;
  n int := 0;
begin
  for v in
    select id from public.delivery_runs
    where status = 'open' and cutoff_at <= now() and (p_market_id is null or market_id = p_market_id)
    order by cutoff_at, id
  loop
    perform private.close_run(v.id);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function private.close_due_runs_all()
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.close_due_runs(null);
end $$;

-- Pages call this so runs close the moment their order-by time passes (the job also runs every
-- minute) and upcoming runs exist for reschedules and moves.
create or replace function public.close_due_runs_now()
returns int language plpgsql security definer set search_path = '' as $$
declare v_market uuid;
begin
  select market_id into v_market from public.profiles where id = (select auth.uid());
  if v_market is null then
    return 0;
  end if;
  perform private.ensure_runs(v_market);
  return private.close_due_runs(v_market);
end $$;

-- ── Run decision (R8.2–R8.3, R7.3): a member of the shop, or an admin with a recorded reason ──
-- p_decision: 'pack' (at/above minimum, or must go), 'deliver_anyway' or 'move' (below minimum).
-- p_dry_run returns what would happen; for 'move' it says whether Move is available.
create or replace function public.decide_run(
  p_run_id   uuid,
  p_decision text,
  p_note     text default null,
  p_dry_run  boolean default false
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user      uuid := (select auth.uid());
  v_market    uuid;
  v_run       record;
  v_is_admin  boolean;
  v_is_member boolean;
  v_by        text;
  v_below     boolean;
  v_max       int;
  v_blocked   int;
  v_moving    int := 0;
  v_cancel    int := 0;
  v_approved  int := 0;
  v_targets   jsonb := '[]'::jsonb;
  v_sub       record;
  v_item      record;
  v_to        uuid;
begin
  select market_id into v_market from public.delivery_runs where id = p_run_id;
  if v_market is null then
    raise exception 'Run not found' using errcode = 'P0002';
  end if;
  perform private.ensure_runs(v_market);
  perform private.close_run(p_run_id);
  select r.*, s.kind as seller_kind into v_run
  from public.delivery_runs r join public.sellers s on s.id = r.seller_id
  where r.id = p_run_id
  for update of r;
  v_is_member := private.is_seller_member(v_run.seller_id);
  v_is_admin := private.is_market_admin(v_run.market_id);
  if not (v_is_member or v_is_admin) then
    raise exception 'You cannot decide this run' using errcode = '42501';
  end if;
  v_by := case when v_is_member then 'seller' else 'admin' end;
  if p_decision is null or p_decision not in ('pack', 'deliver_anyway', 'move') then
    raise exception 'Choose a decision' using errcode = '22023';
  end if;
  if not p_dry_run and v_by = 'admin' and length(btrim(coalesce(p_note, ''))) < 5 then
    raise exception 'Record why you are deciding for the shop (for example: owner confirmed by phone)'
      using errcode = '22023';
  end if;
  if v_run.status = 'open' then
    raise exception 'This run is still taking orders' using errcode = 'P0001';
  end if;
  if v_run.status = 'completed' and v_run.decision is null then
    raise exception 'This run has no orders left to deliver' using errcode = 'P0001';
  end if;
  if v_run.status <> 'awaiting_decision' then
    raise exception 'This run has already been decided' using errcode = 'P0001';
  end if;

  v_below := v_run.total_at_cutoff_paise < v_run.min_value_paise;
  v_max := private.setting_int(v_run.market_id, 'max_rollovers', 1);
  if p_decision = 'pack' and v_below and not v_run.must_go then
    raise exception 'This run is below its minimum: choose Deliver anyway or Move' using errcode = 'P0001';
  end if;
  if p_decision in ('deliver_anyway', 'move') and (v_run.must_go or not v_below) then
    raise exception 'This run goes ahead: use Confirm and pack' using errcode = 'P0001';
  end if;

  if p_decision = 'move' then
    -- Unavailable if a consenting order the shop has not moved yet has no eligible run (R8.3).
    select count(*) into v_blocked from public.suborders s
    where s.run_id = p_run_id and s.status in ('confirmed', 'approved', 'ready')
      and s.fallback = 'move' and s.rollover_count < v_max
      and private.next_eligible_run(s.id, p_run_id, false) is null;
    select count(*) filter (where fallback = 'move' and rollover_count < v_max),
           count(*) filter (where not (fallback = 'move' and rollover_count < v_max))
    into v_moving, v_cancel
    from public.suborders where run_id = p_run_id and status in ('confirmed', 'approved', 'ready');
    select coalesce(jsonb_agg(distinct jsonb_build_object(
             'run_id', t.id, 'delivery_start_at', t.delivery_start_at, 'delivery_end_at', t.delivery_end_at)), '[]'::jsonb)
    into v_targets
    from public.suborders s
    join public.delivery_runs t on t.id = private.next_eligible_run(s.id, p_run_id, false)
    where s.run_id = p_run_id and s.status in ('confirmed', 'approved', 'ready')
      and s.fallback = 'move' and s.rollover_count < v_max;
    if p_dry_run then
      return jsonb_build_object('status', 'preview', 'decision', 'move', 'available', v_blocked = 0,
                                'blocked', v_blocked, 'moving', v_moving, 'cancelling', v_cancel,
                                'targets', v_targets);
    end if;
    if v_blocked > 0 then
      raise exception 'Move is not possible: % consenting order(s) have no later run to their pickup point. Deliver anyway instead.', v_blocked
        using errcode = 'P0001';
    end if;

    -- Lock every target run first (earliest first), then the orders.
    perform 1 from public.delivery_runs t
    where t.id in (select (x ->> 'run_id')::uuid from jsonb_array_elements(v_targets) x)
    order by t.delivery_start_at, t.id
    for update;
    for v_sub in
      select id, net_paise, fallback, rollover_count, market_id from public.suborders
      where run_id = p_run_id and status in ('confirmed', 'approved', 'ready')
      order by id
      for update
    loop
      if v_sub.fallback = 'move' and v_sub.rollover_count < v_max then
        v_to := private.next_eligible_run(v_sub.id, p_run_id, false);
        if v_to is null then
          raise exception 'A later run just closed. Refresh and decide again.' using errcode = 'P0001';
        end if;
        perform 1 from public.delivery_runs where id = v_to for update;
        update public.suborders
        set run_id = v_to, rollover_count = rollover_count + 1, seller_moved_into_run_id = v_to,
            seller_moved_at = now(), ready_at = null,
            status = case when status = 'ready' then 'approved'::public.suborder_status else status end
        where id = v_sub.id;
        update public.delivery_runs set confirmed_value_paise = greatest(confirmed_value_paise - v_sub.net_paise, 0)
        where id = p_run_id;
        update public.delivery_runs set confirmed_value_paise = confirmed_value_paise + v_sub.net_paise
        where id = v_to;
        perform private.rotate_pin(v_sub.id);
        insert into public.suborder_events (market_id, suborder_id, actor_id, event, data)
        values (v_sub.market_id, v_sub.id, v_user, 'moved_by_shop', jsonb_build_object('from', p_run_id, 'to', v_to));
      else
        perform private.cancel_suborder_core(v_sub.id, 'no_fault', 'system', v_user,
                                             'The delivery did not reach its minimum', false);
      end if;
    end loop;
    update public.delivery_runs
    set status = 'moved', decision = 'move', decided_at = now(), decided_via = v_by
    where id = p_run_id;
  else
    if p_dry_run then
      select count(*) into v_approved from public.suborders
      where run_id = p_run_id and status in ('confirmed', 'approved', 'ready');
      return jsonb_build_object('status', 'preview', 'decision', p_decision, 'available', true, 'orders', v_approved);
    end if;
    perform 1 from public.suborders where run_id = p_run_id and status = 'confirmed' order by id for update;
    -- Approve every remaining order at once: reserved units become approved units (R7.3).
    for v_item in
      select oi.product_id, sum(oi.reserved_qty) as qty
      from public.order_items oi join public.suborders s on s.id = oi.suborder_id
      where s.run_id = p_run_id and s.status = 'confirmed' and oi.reserved_qty > 0
      group by oi.product_id order by oi.product_id
    loop
      update public.inventory
      set reserved = greatest(reserved - v_item.qty, 0), approved = approved + v_item.qty
      where product_id = v_item.product_id;
    end loop;
    update public.order_items oi
    set approved_qty = oi.approved_qty + oi.reserved_qty, reserved_qty = 0
    from public.suborders s
    where s.id = oi.suborder_id and s.run_id = p_run_id and s.status = 'confirmed' and oi.reserved_qty > 0;
    with a as (
      update public.suborders set status = 'approved', approved_at = now()
      where run_id = p_run_id and status = 'confirmed'
      returning id, market_id
    )
    insert into public.suborder_events (market_id, suborder_id, actor_id, event, data)
    select market_id, id, v_user, 'approved', jsonb_build_object('decision', p_decision) from a;
    get diagnostics v_approved = row_count;
    update public.delivery_runs
    set status = 'confirmed', decision = p_decision, decided_at = now(), decided_via = v_by
    where id = p_run_id;
    perform private.settle_run(p_run_id);
  end if;

  insert into public.audit_logs (market_id, actor_id, action, entity, entity_id, reason, data)
  values (v_run.market_id, v_user, 'run.decide', 'delivery_run', p_run_id::text,
          nullif(btrim(coalesce(p_note, '')), ''),
          jsonb_build_object('decision', p_decision, 'by', v_by,
                             'total_at_cutoff_paise', v_run.total_at_cutoff_paise,
                             'min_value_paise', v_run.min_value_paise, 'must_go', v_run.must_go,
                             'moved', v_moving, 'cancelled', v_cancel, 'approved', v_approved));
  return jsonb_build_object('status', 'decided', 'decision', p_decision,
                            'moved', v_moving, 'cancelled', v_cancel, 'approved', v_approved);
end $$;

-- ── What the signed-in student can do with one Mart suborder (R9.1–R9.6, R8.3) ──
create or replace function private.student_options(p_suborder_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_s        record;
  v_r        record;
  v_changed  boolean;
  v_cancel   boolean := false;
  v_kind     text;
  v_cant     boolean;
  v_cc_kind  text;
  v_resched  jsonb := jsonb_build_object('available', false);
  v_next     uuid;
  v_reason   text;
  v_start    timestamptz;
  v_end      timestamptz;
begin
  select s.*, o.student_id, sl.kind as seller_kind into v_s
  from public.suborders s
  join public.orders o on o.id = s.order_id
  join public.sellers sl on sl.id = s.seller_id
  where s.id = p_suborder_id;
  if not found or v_s.student_id is distinct from (select auth.uid()) then
    return null;
  end if;
  select id, cutoff_at, delivery_end_at into v_r from public.delivery_runs where id = v_s.run_id;

  if v_s.status not in ('confirmed', 'approved', 'ready') or now() >= v_r.delivery_end_at
     or v_s.seller_kind <> 'mart' then
    return jsonb_build_object(
      'cancel', jsonb_build_object('allowed', false),
      'cant_collect', jsonb_build_object('allowed', false),
      'rescheduled', v_s.student_reschedule_count >= 1,
      'free_cancel_until', v_s.free_cancel_until, 'cutoff_at', v_r.cutoff_at, 'delivery_end_at', v_r.delivery_end_at);
  end if;

  -- The shop changed this order: it moved it here and its new order-by time has not passed (R8.3),
  -- or it removed items since the student last chose a slot (R9.6). Cancelling is then no fault.
  v_changed := (v_s.seller_moved_into_run_id = v_s.run_id and now() < v_r.cutoff_at)
            or (v_s.changed_by_shop_at is not null
                and (v_s.rescheduled_at is null or v_s.changed_by_shop_at > v_s.rescheduled_at));

  -- Ordinary cancel (R9.2): before the order-by time; never after a student reschedule (R9.5)
  -- unless the shop changed the order afterwards.
  if now() < v_r.cutoff_at and (v_s.student_reschedule_count = 0 or v_changed) then
    v_cancel := true;
    v_kind := case when v_changed then 'no_fault'
                   when now() < v_s.free_cancel_until then 'free'
                   else 'late' end;
  end if;

  -- Can't collect (R9.3): from the free-cancellation deadline to the end of the delivery window.
  v_cant := now() >= v_s.free_cancel_until;
  if v_cant then
    if v_s.student_reschedule_count >= 1 then
      v_reason := 'used';
    else
      v_next := private.next_eligible_run(v_s.id, v_s.run_id, true);
      if v_next is null then
        v_reason := case when private.next_eligible_run(v_s.id, v_s.run_id, false) is not null
                         then 'perishable' else 'no_run' end;
      end if;
    end if;
    v_cc_kind := case
      when v_changed then 'no_fault'
      when v_s.student_reschedule_count >= 1 then 'after_reschedule'
      when now() < v_r.cutoff_at then 'late'
      when v_next is not null then 'after_order_by'
      else 'no_reschedule' end;
    if v_next is not null then
      select delivery_start_at, delivery_end_at into v_start, v_end from public.delivery_runs where id = v_next;
      v_resched := jsonb_build_object('available', true, 'run_id', v_next,
                                      'delivery_start_at', v_start, 'delivery_end_at', v_end);
    else
      v_resched := jsonb_build_object('available', false, 'reason', v_reason);
    end if;
  end if;

  return jsonb_build_object(
    'cancel', jsonb_build_object('allowed', v_cancel, 'kind', v_kind),
    'cant_collect', jsonb_build_object('allowed', v_cant, 'cancel_kind', v_cc_kind, 'reschedule', v_resched),
    'rescheduled', v_s.student_reschedule_count >= 1,
    'free_cancel_until', v_s.free_cancel_until, 'cutoff_at', v_r.cutoff_at, 'delivery_end_at', v_r.delivery_end_at);
end $$;

-- Options for every part of one of the student's orders, keyed by suborder id.
create or replace function public.get_my_order_options(p_order_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(s.id, private.student_options(s.id)), '{}'::jsonb)
  from public.suborders s join public.orders o on o.id = s.order_id
  where s.order_id = p_order_id and o.student_id = (select auth.uid());
$$;

-- p_mode 'ordinary' (Cancel) or 'cant_collect'. p_expected_kind is the record the student was
-- warned about; if the server's answer differs nothing happens and the new kind comes back so
-- the student can confirm again (R9.2 warning before confirming).
create or replace function public.student_cancel_suborder(
  p_suborder_id   uuid,
  p_mode          text,
  p_expected_kind text,
  p_reason        text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user    uuid := (select auth.uid());
  v_run_id  uuid;
  v_owner   uuid;
  v_status  public.suborder_status;
  v_opts    jsonb;
  v_allowed boolean;
  v_kind    text;
begin
  select s.run_id, o.student_id into v_run_id, v_owner
  from public.suborders s join public.orders o on o.id = s.order_id where s.id = p_suborder_id;
  if v_run_id is null or v_owner is distinct from v_user then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;
  perform private.close_run(v_run_id);
  perform 1 from public.delivery_runs where id = v_run_id for update;
  select status into v_status from public.suborders where id = p_suborder_id and run_id = v_run_id for update;
  if not found then
    raise exception 'This order just changed. Refresh and try again.' using errcode = 'P0001';
  end if;
  if v_status = 'cancelled' then
    return jsonb_build_object('status', 'already_cancelled');
  end if;

  v_opts := private.student_options(p_suborder_id);
  if p_mode = 'ordinary' then
    v_allowed := coalesce((v_opts -> 'cancel' ->> 'allowed')::boolean, false);
    v_kind := v_opts -> 'cancel' ->> 'kind';
  elsif p_mode = 'cant_collect' then
    v_allowed := coalesce((v_opts -> 'cant_collect' ->> 'allowed')::boolean, false);
    v_kind := v_opts -> 'cant_collect' ->> 'cancel_kind';
  else
    raise exception 'Unknown action' using errcode = '22023';
  end if;
  if not v_allowed then
    if p_mode = 'ordinary' and coalesce((v_opts ->> 'rescheduled')::boolean, false) then
      raise exception 'You rescheduled this order, so it can''t be cancelled the usual way. Use Can''t collect.'
        using errcode = 'P0001';
    elsif p_mode = 'ordinary' then
      raise exception 'Ordinary cancellation ended at the order-by time. Use Can''t collect.' using errcode = 'P0001';
    else
      raise exception 'Can''t collect isn''t available for this order now.' using errcode = 'P0001';
    end if;
  end if;
  if p_expected_kind is distinct from v_kind then
    return jsonb_build_object('status', 'confirm', 'kind', v_kind);
  end if;
  perform private.cancel_suborder_core(p_suborder_id, v_kind, 'student', v_user, p_reason, false);
  return jsonb_build_object('status', 'cancelled', 'kind', v_kind);
end $$;

-- Phase 4 screens call this until Phase 5 is deployed: free and no-fault cancellations only.
-- Deprecated; dropped in Phase 6.
create or replace function public.cancel_suborder(p_suborder_id uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_kind text;
begin
  v_kind := private.student_options(p_suborder_id) -> 'cancel' ->> 'kind';
  if v_kind in ('free', 'no_fault') then
    return public.student_cancel_suborder(p_suborder_id, 'ordinary', v_kind, p_reason);
  end if;
  raise exception 'Free cancellation has ended for this order, so it can''t be cancelled from this screen.'
    using errcode = 'P0001';
end $$;

-- One student reschedule per Mart suborder (R9.4). p_expected_run_id is the slot the student saw.
create or replace function public.reschedule_suborder(p_suborder_id uuid, p_expected_run_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user   uuid := (select auth.uid());
  v_run_id uuid;
  v_owner  uuid;
  v_count  smallint;
  v_market uuid;
  v_from   record;
  v_s      record;
  v_opts   jsonb;
  v_to     uuid;
  v_to_run record;
  v_notice text;
begin
  select s.run_id, o.student_id, s.student_reschedule_count, s.market_id
  into v_run_id, v_owner, v_count, v_market
  from public.suborders s join public.orders o on o.id = s.order_id where s.id = p_suborder_id;
  if v_run_id is null or v_owner is distinct from v_user then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;
  if v_count >= 1 and v_run_id = p_expected_run_id then
    return jsonb_build_object('status', 'rescheduled', 'run_id', v_run_id, 'repeat', true);
  end if;

  perform private.ensure_runs(v_market);
  perform private.close_run(v_run_id);
  select * into v_from from public.delivery_runs where id = v_run_id for update;

  -- Pick and lock the target run before the order (earlier run → later run → order).
  v_opts := private.student_options(p_suborder_id);
  if not coalesce((v_opts -> 'cant_collect' ->> 'allowed')::boolean, false) then
    raise exception 'Rescheduling isn''t available for this order now' using errcode = 'P0001';
  end if;
  if not coalesce((v_opts -> 'cant_collect' -> 'reschedule' ->> 'available')::boolean, false) then
    raise exception '%', case v_opts -> 'cant_collect' -> 'reschedule' ->> 'reason'
        when 'used' then 'You have already rescheduled this order once'
        when 'perishable' then 'Fresh items can only move to the next day''s delivery, and there isn''t one'
        else 'There is no later delivery to your pickup point' end
      using errcode = 'P0001';
  end if;
  v_to := (v_opts -> 'cant_collect' -> 'reschedule' ->> 'run_id')::uuid;
  if p_expected_run_id is distinct from v_to then
    return jsonb_build_object('status', 'changed', 'run_id', v_to);
  end if;
  select * into v_to_run from public.delivery_runs where id = v_to and status = 'open' and cutoff_at > now() for update;
  if not found then
    raise exception 'That delivery just closed. Try again.' using errcode = 'P0001';
  end if;

  select * into v_s from public.suborders where id = p_suborder_id and run_id = v_run_id for update;
  if not found then
    raise exception 'This order just changed. Refresh and try again.' using errcode = 'P0001';
  end if;
  -- Re-check under the lock (a parallel request may have rescheduled or cancelled it).
  v_opts := private.student_options(p_suborder_id);
  if not coalesce((v_opts -> 'cant_collect' -> 'reschedule' ->> 'available')::boolean, false)
     or (v_opts -> 'cant_collect' -> 'reschedule' ->> 'run_id')::uuid is distinct from v_to then
    raise exception 'This order just changed. Refresh and try again.' using errcode = 'P0001';
  end if;

  v_notice := case
    when now() < v_from.cutoff_at then 'before_order_by'
    when exists (select 1 from public.run_drop_points
                 where run_id = v_from.id and drop_point_id = v_s.drop_point_id and arrived_at is not null) then 'after_arrival'
    when v_from.decided_at is not null then 'after_decision'
    else 'after_order_by' end;

  update public.suborders
  set run_id = v_to, student_reschedule_count = 1, rescheduled_at = now(), rescheduled_from_run_id = v_from.id,
      reschedule_notice = v_notice, ready_at = null,
      status = case when status = 'ready' then 'approved'::public.suborder_status else status end
  where id = p_suborder_id;
  update public.delivery_runs set confirmed_value_paise = greatest(confirmed_value_paise - v_s.net_paise, 0)
  where id = v_from.id;
  update public.delivery_runs set confirmed_value_paise = confirmed_value_paise + v_s.net_paise where id = v_to;
  perform private.rotate_pin(p_suborder_id);
  insert into public.suborder_events (market_id, suborder_id, actor_id, event, data)
  values (v_s.market_id, p_suborder_id, v_user, 'rescheduled_by_student',
          jsonb_build_object('from', v_from.id, 'to', v_to, 'notice', v_notice));
  perform private.settle_run(v_from.id);
  return jsonb_build_object('status', 'rescheduled', 'run_id', v_to,
                            'delivery_start_at', v_to_run.delivery_start_at, 'delivery_end_at', v_to_run.delivery_end_at);
end $$;

-- ── Schedule edits never delete a run that orders, moves, reschedules or requests point to ──
create or replace function private.run_is_referenced(p_run_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.suborders
                 where run_id = p_run_id or rescheduled_from_run_id = p_run_id or seller_moved_into_run_id = p_run_id)
      or exists (select 1 from public.seller_requests where run_id = p_run_id);
$$;

create or replace function public.save_run_schedule(
  p_schedule_id     uuid,
  p_seller_id       uuid,
  p_days            smallint[],
  p_cutoff          time,
  p_start           time,
  p_end             time,
  p_min_paise       bigint,
  p_drop_point_ids  uuid[],
  p_active          boolean default true,
  p_dry_run         boolean default false
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_market   uuid;
  v_gap      int;
  v_days     smallint[];
  v_points   uuid[];
  v_id       uuid := p_schedule_id;
  v_replace  int := 0;
  v_keep     int := 0;
  v_is_admin boolean;
begin
  select market_id into v_market from public.sellers where id = p_seller_id;
  if v_market is null then
    raise exception 'Shop not found' using errcode = 'P0002';
  end if;
  v_is_admin := private.is_market_admin(v_market);
  if not (v_is_admin or private.is_seller_member(p_seller_id)) then
    raise exception 'You cannot change this shop''s schedule' using errcode = '42501';
  end if;

  v_days := (select array_agg(distinct d order by d) from unnest(p_days) d);
  if v_days is null or not (v_days <@ array[1,2,3,4,5,6,7]::smallint[]) then
    raise exception 'Choose at least one day' using errcode = '22023';
  end if;
  if p_start is null or p_end is null or p_cutoff is null or p_end <= p_start then
    raise exception 'The delivery window must end after it starts' using errcode = '22023';
  end if;
  v_gap := private.setting_int(v_market, 'min_cutoff_gap_minutes', 30);
  if p_cutoff > p_start - make_interval(mins => v_gap) then
    raise exception 'Order-by time must be at least % minutes before delivery starts', v_gap using errcode = '22023';
  end if;
  if p_min_paise is null or p_min_paise < 0 or p_min_paise > 100000000 then
    raise exception 'Enter a minimum between ₹0 and ₹10,00,000' using errcode = '22023';
  end if;
  v_points := (select array_agg(distinct x) from unnest(p_drop_point_ids) x);
  if v_points is null or exists (
    select 1 from unnest(v_points) x
    where not exists (select 1 from public.drop_points dp where dp.id = x and dp.market_id = v_market and dp.active))
  then
    raise exception 'Choose at least one pickup point' using errcode = '22023';
  end if;

  if v_id is not null then
    perform 1 from public.run_schedules where id = v_id and seller_id = p_seller_id for update;
    if not found then
      raise exception 'Schedule not found' using errcode = 'P0002';
    end if;
    -- Future runs of this schedule: replaceable (nothing points to them) vs kept.
    select count(*) filter (where not used), count(*) filter (where used)
    into v_replace, v_keep
    from (
      select private.run_is_referenced(r.id) as used
      from public.delivery_runs r
      where r.schedule_id = v_id and r.status = 'open' and r.cutoff_at > now()
    ) x;
  end if;

  if p_dry_run then
    return jsonb_build_object('status', 'preview', 'runs_updated', v_replace, 'runs_kept', v_keep);
  end if;

  if v_id is null then
    insert into public.run_schedules
      (market_id, seller_id, days_of_week, cutoff_time, delivery_start, delivery_end, min_value_paise, active, created_by)
    values (v_market, p_seller_id, v_days, p_cutoff, p_start, p_end, p_min_paise, p_active, (select auth.uid()))
    returning id into v_id;
  else
    update public.run_schedules
    set days_of_week = v_days, cutoff_time = p_cutoff, delivery_start = p_start, delivery_end = p_end,
        min_value_paise = p_min_paise, active = p_active
    where id = v_id;
    delete from public.run_schedule_drop_points where schedule_id = v_id;
    delete from public.delivery_runs r
    where r.schedule_id = v_id and r.status = 'open' and r.cutoff_at > now()
      and not private.run_is_referenced(r.id);
  end if;

  insert into public.run_schedule_drop_points (schedule_id, drop_point_id, market_id)
  select v_id, x, v_market from unnest(v_points) x;

  perform private.ensure_runs(v_market);

  insert into public.audit_logs (market_id, actor_id, action, entity, entity_id, data)
  values (v_market, (select auth.uid()),
          case when p_schedule_id is null then 'schedule.create' else 'schedule.update' end,
          'run_schedule', v_id::text,
          jsonb_build_object('seller_id', p_seller_id, 'days', v_days, 'cutoff', p_cutoff, 'start', p_start,
                             'end', p_end, 'min_paise', p_min_paise, 'drop_points', v_points,
                             'active', p_active, 'by_admin', v_is_admin,
                             'runs_updated', v_replace, 'runs_kept', v_keep));

  return jsonb_build_object('status', 'saved', 'schedule_id', v_id, 'runs_updated', v_replace, 'runs_kept', v_keep);
end $$;

-- ── Access: private helpers have no client access; RPCs are for signed-in users only ──
revoke execute on function private.setting_int(uuid, text, int) from public, anon, authenticated;
revoke execute on function private.release_stock(uuid) from public, anon, authenticated;
revoke execute on function private.recalc_suborder(uuid) from public, anon, authenticated;
revoke execute on function private.rotate_pin(uuid) from public, anon, authenticated;
revoke execute on function private.revoke_pin(uuid) from public, anon, authenticated;
revoke execute on function private.settle_order(uuid) from public, anon, authenticated;
revoke execute on function private.settle_run(uuid) from public, anon, authenticated;
revoke execute on function private.cancel_suborder_core(uuid, text, text, uuid, text, boolean) from public, anon, authenticated;
revoke execute on function private.next_eligible_run(uuid, uuid, boolean) from public, anon, authenticated;
revoke execute on function private.close_run(uuid) from public, anon, authenticated;
revoke execute on function private.close_due_runs(uuid) from public, anon, authenticated;
revoke execute on function private.close_due_runs_all() from public, anon, authenticated;
revoke execute on function private.student_options(uuid) from public, anon, authenticated;
revoke execute on function private.run_is_referenced(uuid) from public, anon, authenticated;

revoke execute on function public.close_due_runs_now() from public, anon;
grant execute on function public.close_due_runs_now() to authenticated;
revoke execute on function public.decide_run(uuid, text, text, boolean) from public, anon;
grant execute on function public.decide_run(uuid, text, text, boolean) to authenticated;
revoke execute on function public.get_my_order_options(uuid) from public, anon;
grant execute on function public.get_my_order_options(uuid) to authenticated;
revoke execute on function public.student_cancel_suborder(uuid, text, text, text) from public, anon;
grant execute on function public.student_cancel_suborder(uuid, text, text, text) to authenticated;
revoke execute on function public.reschedule_suborder(uuid, uuid) from public, anon;
grant execute on function public.reschedule_suborder(uuid, uuid) to authenticated;

-- Close due runs every minute (R8.2).
select cron.schedule('kuncolim-close-runs', '* * * * *', $$select private.close_due_runs_all()$$);
