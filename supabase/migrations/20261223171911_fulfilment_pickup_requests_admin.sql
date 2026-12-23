-- Phase 5 (4/4): arrival and PIN pickup, no-shows, seller requests, availability with preview,
-- admin tools, settings, behaviour record and pilot metrics.
-- BUSINESS_RULES R7.4–R7.6, R8.5–R8.9, R9.6, R12; DECISIONS D34–D38.

-- ── Helpers ──
create or replace function private.market_today(p_market_id uuid)
returns date language sql stable security definer set search_path = '' as $$
  select (now() at time zone coalesce((select timezone from public.markets where id = p_market_id), 'Asia/Kolkata'))::date;
$$;

-- Order status follows its parts: open while any part is open, then completed if any part was
-- collected or ended as a verified no-show, otherwise cancelled. Also used after admin corrections.
create or replace function private.settle_order(p_order_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_status public.order_status;
begin
  if exists (select 1 from public.suborders
             where order_id = p_order_id and status in ('confirmed', 'approved', 'ready')) then
    return;
  end if;
  v_status := case when exists (select 1 from public.suborders
                                where order_id = p_order_id and status in ('collected', 'no_show'))
                   then 'completed'::public.order_status else 'cancelled'::public.order_status end;
  update public.orders set status = v_status where id = p_order_id and status is distinct from v_status;
end $$;

-- ── Arrival at a pickup point (R8.6): orders there become ready for pickup ──
create or replace function public.seller_mark_arrived(p_run_id uuid, p_drop_point_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user    uuid := (select auth.uid());
  v_run     record;
  v_arrived timestamptz;
  v_found   boolean;
  v_ready   int;
begin
  select * into v_run from public.delivery_runs where id = p_run_id for update;
  if not found or not private.is_seller_member(v_run.seller_id) then
    raise exception 'Run not found' using errcode = 'P0002';
  end if;
  select true, arrived_at into v_found, v_arrived from public.run_drop_points
  where run_id = p_run_id and drop_point_id = p_drop_point_id for update;
  if v_found is null then
    raise exception 'This delivery does not go to that pickup point' using errcode = 'P0001';
  end if;
  if v_arrived is not null then
    return jsonb_build_object('status', 'arrived', 'arrived_at', v_arrived, 'repeat', true);
  end if;
  if v_run.status in ('completed', 'cancelled', 'moved') then
    raise exception 'This delivery has no orders left to hand over' using errcode = 'P0001';
  end if;
  if v_run.status <> 'confirmed' then
    raise exception 'Confirm this delivery before marking arrival' using errcode = 'P0001';
  end if;
  if private.market_today(v_run.market_id) <> v_run.run_date then
    raise exception 'Arrival can be marked only on the delivery day' using errcode = 'P0001';
  end if;
  if now() >= v_run.delivery_end_at then
    raise exception 'The delivery window has ended' using errcode = 'P0001';
  end if;

  update public.run_drop_points set arrived_at = now() where run_id = p_run_id and drop_point_id = p_drop_point_id;
  with r as (
    update public.suborders set status = 'ready', ready_at = now()
    where run_id = p_run_id and drop_point_id = p_drop_point_id and status = 'approved'
    returning id, market_id
  )
  insert into public.suborder_events (market_id, suborder_id, actor_id, event, data)
  select market_id, id, v_user, 'ready', jsonb_build_object('drop_point_id', p_drop_point_id) from r;
  get diagnostics v_ready = row_count;
  insert into public.audit_logs (market_id, actor_id, action, entity, entity_id, data)
  values (v_run.market_id, v_user, 'run.arrived', 'delivery_run', p_run_id::text,
          jsonb_build_object('drop_point_id', p_drop_point_id, 'ready', v_ready));
  return jsonb_build_object('status', 'arrived', 'arrived_at', now(), 'ready', v_ready);
end $$;

-- ── PIN pickup (R8.6–R8.7). Returns a status instead of raising, so failed attempts are kept. ──
-- Statuses: not_found, invalid_pin_format, changed, cancelled, already_collected, closed,
-- rescheduled, not_today, expired, not_ready, not_arrived, locked, wrong_pin, ok,
-- amount_mismatch, collected. The PIN itself is never stored, logged or returned.
create or replace function private.pickup_attempt(p_code text, p_pin text, p_cod_paise bigint, p_complete boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user    uuid := (select auth.uid());
  v_code    text := upper(btrim(coalesce(p_code, '')));
  v_sub_id  uuid;
  v_run_id  uuid;
  v_seller  uuid;
  v_run     record;
  v_s       record;
  v_cred    record;
  v_max     int;
  v_today   date;
  v_arrived timestamptz;
  v_point   text;
  v_fails   int;
  v_item    record;
begin
  select id, run_id, seller_id into v_sub_id, v_run_id, v_seller from public.suborders where code = v_code;
  if v_sub_id is null or not private.is_seller_member(v_seller) then
    return jsonb_build_object('status', 'not_found');
  end if;
  if coalesce(p_pin, '') !~ '^[0-9]{4}$' then
    return jsonb_build_object('status', 'invalid_pin_format');
  end if;

  -- Lock order: run, then the order, then its credential.
  select * into v_run from public.delivery_runs where id = v_run_id for update;
  select * into v_s from public.suborders where id = v_sub_id and run_id = v_run_id for update;
  if not found then
    return jsonb_build_object('status', 'changed');
  end if;
  if v_s.status = 'cancelled' then
    return jsonb_build_object('status', 'cancelled', 'code', v_s.code);
  elsif v_s.status = 'collected' then
    return jsonb_build_object('status', 'already_collected', 'code', v_s.code, 'collected_at', v_s.collected_at);
  elsif v_s.status = 'no_show' then
    return jsonb_build_object('status', 'closed', 'code', v_s.code);
  end if;

  v_today := private.market_today(v_s.market_id);
  if v_run.run_date > v_today then
    return jsonb_build_object('status',
             case when v_s.rescheduled_at is not null or v_s.seller_moved_at is not null then 'rescheduled' else 'not_today' end,
             'code', v_s.code, 'delivery_start_at', v_run.delivery_start_at);
  end if;
  if v_run.run_date < v_today then
    return jsonb_build_object('status', 'expired', 'code', v_s.code);
  end if;
  if v_s.status = 'confirmed' then
    return jsonb_build_object('status', 'not_ready', 'code', v_s.code);
  end if;
  select rd.arrived_at, d.name into v_arrived, v_point
  from public.run_drop_points rd join public.drop_points d on d.id = rd.drop_point_id
  where rd.run_id = v_run.id and rd.drop_point_id = v_s.drop_point_id;
  if v_arrived is null then
    return jsonb_build_object('status', 'not_arrived', 'code', v_s.code, 'drop_point', v_point);
  end if;

  select * into v_cred from public.pickup_credentials where suborder_id = v_sub_id for update;
  if not found or v_cred.status <> 'active' then
    return jsonb_build_object('status', 'closed', 'code', v_s.code);
  end if;
  v_max := private.setting_int(v_s.market_id, 'pickup_pin_max_attempts', 5);
  if v_cred.failed_attempts >= v_max then
    return jsonb_build_object('status', 'locked', 'code', v_s.code);
  end if;
  if private.pickup_pin(v_sub_id, v_cred.version) <> p_pin then
    v_fails := v_cred.failed_attempts + 1;
    update public.pickup_credentials set failed_attempts = v_fails where suborder_id = v_sub_id;
    insert into public.suborder_events (market_id, suborder_id, actor_id, event, data)
    values (v_s.market_id, v_sub_id, v_user, case when v_fails >= v_max then 'pin_locked' else 'pin_failed' end,
            jsonb_build_object('attempt', v_fails));
    if v_fails >= v_max then
      return jsonb_build_object('status', 'locked', 'code', v_s.code);
    end if;
    return jsonb_build_object('status', 'wrong_pin', 'code', v_s.code, 'attempts_left', v_max - v_fails);
  end if;

  if not p_complete then
    return jsonb_build_object(
      'status', 'ok', 'code', v_s.code, 'cod_due_paise', v_s.cod_paise, 'net_paise', v_s.net_paise,
      'drop_point', v_point,
      'items', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'pack_size', pack_size,
                                                             'quantity', quantity, 'options', options) order by name)
                         from public.order_items where suborder_id = v_sub_id and status = 'active'), '[]'::jsonb));
  end if;
  if p_cod_paise is distinct from v_s.cod_paise then
    return jsonb_build_object('status', 'amount_mismatch', 'code', v_s.code, 'cod_due_paise', v_s.cod_paise);
  end if;

  -- Hand over: approved units leave the shelf; handoff, cash and PIN use commit together.
  for v_item in
    select product_id, sum(approved_qty) as qty from public.order_items
    where suborder_id = v_sub_id and approved_qty > 0
    group by product_id order by product_id
  loop
    update public.inventory
    set approved = greatest(approved - v_item.qty, 0), on_hand = greatest(on_hand - v_item.qty, 0)
    where product_id = v_item.product_id;
  end loop;
  update public.order_items set approved_qty = 0 where suborder_id = v_sub_id and approved_qty > 0;
  update public.suborders set status = 'collected', collected_at = now(), cod_collected_paise = p_cod_paise
  where id = v_sub_id;
  update public.pickup_credentials set status = 'consumed' where suborder_id = v_sub_id;
  insert into public.suborder_events (market_id, suborder_id, actor_id, event, data)
  values (v_s.market_id, v_sub_id, v_user, 'collected', jsonb_build_object('cod_paise', p_cod_paise));
  perform private.settle_order(v_s.order_id);
  perform private.settle_run(v_run.id);
  return jsonb_build_object('status', 'collected', 'code', v_s.code, 'cod_paise', p_cod_paise);
end $$;

create or replace function public.check_pickup(p_code text, p_pin text)
returns jsonb language sql security definer set search_path = '' as $$
  select private.pickup_attempt(p_code, p_pin, null, false);
$$;

create or replace function public.complete_pickup(p_code text, p_pin text, p_cod_paise bigint)
returns jsonb language sql security definer set search_path = '' as $$
  select private.pickup_attempt(p_code, p_pin, p_cod_paise, true);
$$;

-- ── No-show (R8.8): reported by the shop after the window at a point it arrived at; counts only
-- after an admin verifies it. A rejected report closes the order with no fault. ──
create or replace function public.report_no_show(p_suborder_id uuid, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user    uuid := (select auth.uid());
  v_run_id  uuid;
  v_seller  uuid;
  v_run     record;
  v_s       record;
  v_arrived timestamptz;
begin
  select run_id, seller_id into v_run_id, v_seller from public.suborders where id = p_suborder_id;
  if v_run_id is null or not private.is_seller_member(v_seller) then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;
  select * into v_run from public.delivery_runs where id = v_run_id for update;
  select * into v_s from public.suborders where id = p_suborder_id and run_id = v_run_id for update;
  if not found then
    raise exception 'This order just changed. Refresh and try again.' using errcode = 'P0001';
  end if;
  if v_s.no_show_reported_at is not null then
    return jsonb_build_object('status', 'already_reported');
  end if;
  if v_s.status not in ('approved', 'ready') then
    raise exception 'Only orders waiting for pickup can be reported' using errcode = 'P0001';
  end if;
  if now() < v_run.delivery_end_at then
    raise exception 'A no-show can be reported only after the delivery window ends' using errcode = 'P0001';
  end if;
  select arrived_at into v_arrived from public.run_drop_points
  where run_id = v_run.id and drop_point_id = v_s.drop_point_id;
  if v_arrived is null then
    raise exception 'You did not mark Arrived at this pickup point, so a no-show can''t be reported'
      using errcode = 'P0001';
  end if;
  update public.suborders
  set no_show_reported_at = now(), no_show_note = left(nullif(btrim(coalesce(p_note, '')), ''), 300)
  where id = p_suborder_id;
  insert into public.suborder_events (market_id, suborder_id, actor_id, event, data)
  values (v_s.market_id, p_suborder_id, v_user, 'no_show_reported', jsonb_build_object('arrived_at', v_arrived));
  return jsonb_build_object('status', 'reported');
end $$;

create or replace function public.admin_resolve_no_show(
  p_suborder_id    uuid,
  p_verdict        text,
  p_note           text,
  p_seller_failure boolean default false
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user   uuid := (select auth.uid());
  v_market uuid;
  v_run_id uuid;
  v_s      record;
  v_prev   text;
begin
  select market_id, run_id into v_market, v_run_id from public.suborders where id = p_suborder_id;
  if v_market is null or not private.is_market_admin(v_market) then
    raise exception 'Only admins can verify no-shows' using errcode = '42501';
  end if;
  if p_verdict is null or p_verdict not in ('confirmed', 'rejected') then
    raise exception 'Choose confirm or reject' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_note, ''))) < 5 then
    raise exception 'Add a short note on how you checked' using errcode = '22023';
  end if;
  perform 1 from public.delivery_runs where id = v_run_id for update;
  select * into v_s from public.suborders where id = p_suborder_id and run_id = v_run_id for update;
  if not found then
    raise exception 'This order just changed. Refresh and try again.' using errcode = 'P0001';
  end if;
  if v_s.no_show_reported_at is null then
    raise exception 'No no-show was reported for this order' using errcode = 'P0001';
  end if;
  v_prev := v_s.no_show_verdict;
  if v_prev is not distinct from p_verdict then
    return jsonb_build_object('status', 'unchanged');
  end if;

  if v_prev is null then
    if v_s.status not in ('approved', 'ready') then
      raise exception 'This order is already closed' using errcode = 'P0001';
    end if;
    if p_verdict = 'confirmed' then
      perform private.release_stock(p_suborder_id);
      update public.delivery_runs set confirmed_value_paise = greatest(confirmed_value_paise - v_s.net_paise, 0)
      where id = v_run_id;
      update public.suborders set status = 'no_show', no_show_verdict = 'confirmed', no_show_verdict_at = now()
      where id = p_suborder_id;
      perform private.revoke_pin(p_suborder_id);
    else
      update public.suborders set no_show_verdict = 'rejected', no_show_verdict_at = now() where id = p_suborder_id;
      perform private.cancel_suborder_core(p_suborder_id, 'no_fault', 'admin', v_user,
                                           'No-show report not upheld', p_seller_failure);
    end if;
  elsif p_verdict = 'rejected' then
    -- Correction: a confirmed no-show is withdrawn and closed with no fault (stock already returned).
    update public.suborders
    set status = 'cancelled', cancel_kind = 'no_fault', cancelled_at = now(), cancelled_by = 'admin',
        cancel_reason = 'No-show report not upheld', no_show_verdict = 'rejected', no_show_verdict_at = now(),
        seller_failure = seller_failure or coalesce(p_seller_failure, false)
    where id = p_suborder_id;
  else
    -- Correction: a rejected report is upheld after all.
    update public.suborders
    set status = 'no_show', cancel_kind = null, cancelled_at = null, cancelled_by = null, cancel_reason = null,
        cancel_minutes_before_cutoff = null, no_show_verdict = 'confirmed', no_show_verdict_at = now()
    where id = p_suborder_id;
  end if;
  perform private.settle_order(v_s.order_id);
  perform private.settle_run(v_run_id);

  insert into public.suborder_events (market_id, suborder_id, actor_id, event, data)
  values (v_market, p_suborder_id, v_user, 'no_show_verdict',
          jsonb_build_object('verdict', p_verdict, 'correction', v_prev is not null));
  insert into public.audit_logs (market_id, actor_id, action, entity, entity_id, reason, data)
  values (v_market, v_user, 'no_show.resolve', 'suborder', p_suborder_id::text, btrim(p_note),
          jsonb_build_object('verdict', p_verdict, 'previous', v_prev, 'seller_failure', coalesce(p_seller_failure, false)));
  return jsonb_build_object('status', 'resolved', 'verdict', p_verdict);
end $$;

-- ── Admin tools: reset a locked PIN (new PIN), cancel an order as an exception ──
create or replace function public.admin_reset_pickup_pin(p_suborder_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user   uuid := (select auth.uid());
  v_market uuid;
  v_run_id uuid;
  v_status public.suborder_status;
  v_fails  int;
begin
  select market_id, run_id into v_market, v_run_id from public.suborders where id = p_suborder_id;
  if v_market is null or not private.is_market_admin(v_market) then
    raise exception 'Only admins can reset a PIN' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Add a short reason' using errcode = '22023';
  end if;
  perform 1 from public.delivery_runs where id = v_run_id for update;
  select status into v_status from public.suborders where id = p_suborder_id and run_id = v_run_id for update;
  if not found then
    raise exception 'This order just changed. Refresh and try again.' using errcode = 'P0001';
  end if;
  if v_status not in ('confirmed', 'approved', 'ready') then
    raise exception 'This order is already closed' using errcode = 'P0001';
  end if;
  select failed_attempts into v_fails from public.pickup_credentials where suborder_id = p_suborder_id for update;
  perform private.rotate_pin(p_suborder_id);
  insert into public.suborder_events (market_id, suborder_id, actor_id, event, data)
  values (v_market, p_suborder_id, v_user, 'pin_reset', jsonb_build_object('failed_attempts', v_fails));
  insert into public.audit_logs (market_id, actor_id, action, entity, entity_id, reason, data)
  values (v_market, v_user, 'pin.reset', 'suborder', p_suborder_id::text, btrim(p_reason),
          jsonb_build_object('failed_attempts', v_fails));
  return jsonb_build_object('status', 'reset');
end $$;

create or replace function public.admin_cancel_suborder(p_suborder_id uuid, p_reason text, p_seller_failure boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user   uuid := (select auth.uid());
  v_market uuid;
  v_run_id uuid;
  v_status public.suborder_status;
begin
  select market_id, run_id into v_market, v_run_id from public.suborders where id = p_suborder_id;
  if v_market is null or not private.is_market_admin(v_market) then
    raise exception 'Only admins can cancel orders here' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Add a short reason' using errcode = '22023';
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
  if v_status not in ('confirmed', 'approved', 'ready') then
    raise exception 'This order is already closed' using errcode = 'P0001';
  end if;
  perform private.cancel_suborder_core(p_suborder_id, 'no_fault', 'admin', v_user, btrim(p_reason), p_seller_failure);
  insert into public.audit_logs (market_id, actor_id, action, entity, entity_id, reason, data)
  values (v_market, v_user, 'order.cancel', 'suborder', p_suborder_id::text, btrim(p_reason),
          jsonb_build_object('seller_failure', coalesce(p_seller_failure, false)));
  return jsonb_build_object('status', 'cancelled');
end $$;

-- ── Seller requests (R8.9, R7.4): cancel an order or a run, or report approved stock it can't supply ──
-- p_target_id: the run (cancel_run), the suborder (cancel_order) or the order item (cant_supply).
create or replace function public.seller_request(p_kind text, p_target_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user   uuid := (select auth.uid());
  v_seller uuid;
  v_market uuid;
  v_run    uuid;
  v_sub    uuid;
  v_item   uuid;
  v_status text;
  v_id     uuid;
begin
  if p_kind = 'cancel_run' then
    select seller_id, market_id, id, status::text into v_seller, v_market, v_run, v_status
    from public.delivery_runs where id = p_target_id;
    if v_status is not null and v_status not in ('open', 'awaiting_decision', 'confirmed') then
      raise exception 'This delivery is already finished' using errcode = 'P0001';
    end if;
    if v_run is not null and not exists (select 1 from public.suborders
                                         where run_id = v_run and status in ('confirmed', 'approved', 'ready')) then
      raise exception 'This delivery has no open orders' using errcode = 'P0001';
    end if;
  elsif p_kind = 'cancel_order' then
    select seller_id, market_id, id, status::text into v_seller, v_market, v_sub, v_status
    from public.suborders where id = p_target_id;
    if v_status is not null and v_status not in ('confirmed', 'approved', 'ready') then
      raise exception 'This order is already closed' using errcode = 'P0001';
    end if;
  elsif p_kind = 'cant_supply' then
    select s.seller_id, s.market_id, s.id, oi.id, s.status::text into v_seller, v_market, v_sub, v_item, v_status
    from public.order_items oi join public.suborders s on s.id = oi.suborder_id
    where oi.id = p_target_id and oi.status = 'active';
    if v_status is not null and v_status not in ('approved', 'ready') then
      raise exception 'Only approved items can be reported. Mark the product unavailable instead.' using errcode = 'P0001';
    end if;
  else
    raise exception 'Unknown request' using errcode = '22023';
  end if;
  if v_seller is null or not private.is_seller_member(v_seller) then
    raise exception 'Not found' using errcode = 'P0002';
  end if;
  if length(btrim(coalesce(p_reason, ''))) not between 3 and 300 then
    raise exception 'Give a reason (3–300 characters)' using errcode = '22023';
  end if;

  begin
    insert into public.seller_requests (market_id, seller_id, kind, run_id, suborder_id, order_item_id, reason, requested_by)
    values (v_market, v_seller, p_kind, v_run, v_sub, v_item, btrim(p_reason), v_user)
    returning id into v_id;
  exception when unique_violation then
    return jsonb_build_object('status', 'already_requested');
  end;
  insert into public.audit_logs (market_id, actor_id, action, entity, entity_id, reason, data)
  values (v_market, v_user, 'seller_request.create', 'seller_request', v_id::text, btrim(p_reason),
          jsonb_build_object('kind', p_kind, 'target', p_target_id));
  return jsonb_build_object('status', 'requested', 'id', v_id);
end $$;

create or replace function public.admin_decide_request(p_request_id uuid, p_approve boolean, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user  uuid := (select auth.uid());
  v_req   record;
  v_s     record;
  v_item  record;
  v_drop  bigint;
  v_n     int := 0;
  v_run   uuid;
begin
  select * into v_req from public.seller_requests where id = p_request_id;
  if not found or not private.is_market_admin(v_req.market_id) then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  if p_approve is null then
    raise exception 'Approve or reject' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_note, ''))) < 5 then
    raise exception 'Add a short note' using errcode = '22023';
  end if;

  if p_approve then
    v_run := coalesce(v_req.run_id, (select run_id from public.suborders where id = v_req.suborder_id));
    perform private.close_run(v_run);
    perform 1 from public.delivery_runs where id = v_run for update;
  end if;
  select * into v_req from public.seller_requests where id = p_request_id for update;
  if v_req.status <> 'pending' then
    raise exception 'This request was already decided' using errcode = 'P0001';
  end if;

  if p_approve and v_req.kind = 'cancel_order' then
    select * into v_s from public.suborders where id = v_req.suborder_id and run_id = v_run for update;
    if not found then
      raise exception 'This order just changed. Refresh and try again.' using errcode = 'P0001';
    end if;
    if v_s.status not in ('confirmed', 'approved', 'ready') then
      raise exception 'This order is no longer open. Reject the request instead.' using errcode = 'P0001';
    end if;
    perform private.cancel_suborder_core(v_s.id, 'no_fault', 'admin', v_user, v_req.reason, true);
    v_n := 1;
  elsif p_approve and v_req.kind = 'cancel_run' then
    if not exists (select 1 from public.delivery_runs where id = v_run and status = 'open')
       and not exists (select 1 from public.suborders
                       where run_id = v_run and status in ('confirmed', 'approved', 'ready')) then
      raise exception 'This delivery has no open orders. Reject the request instead.' using errcode = 'P0001';
    end if;
    for v_s in
      select id from public.suborders where run_id = v_run and status in ('confirmed', 'approved', 'ready')
      order by id for update
    loop
      perform private.cancel_suborder_core(v_s.id, 'no_fault', 'admin', v_user, v_req.reason, true);
      v_n := v_n + 1;
    end loop;
    update public.delivery_runs set status = 'cancelled', completed_at = now() where id = v_run;
  elsif p_approve and v_req.kind = 'cant_supply' then
    select * into v_s from public.suborders where id = v_req.suborder_id and run_id = v_run for update;
    if not found then
      raise exception 'This order just changed. Refresh and try again.' using errcode = 'P0001';
    end if;
    select * into v_item from public.order_items where id = v_req.order_item_id for update;
    if v_s.status not in ('approved', 'ready') or v_item.status <> 'active' then
      raise exception 'This item is no longer open. Reject the request instead.' using errcode = 'P0001';
    end if;
    update public.order_items set status = 'removed', approved_qty = 0, reserved_qty = 0 where id = v_item.id;
    -- The shop doesn't have these units: approved and on-hand stock both fall.
    update public.inventory
    set approved = greatest(approved - v_item.approved_qty, 0),
        reserved = greatest(reserved - v_item.reserved_qty, 0),
        on_hand  = greatest(on_hand - v_item.approved_qty,
                            greatest(reserved - v_item.reserved_qty, 0) + greatest(approved - v_item.approved_qty, 0))
    where product_id = v_item.product_id and (v_item.approved_qty > 0 or v_item.reserved_qty > 0);
    v_drop := private.recalc_suborder(v_s.id);
    update public.delivery_runs set confirmed_value_paise = greatest(confirmed_value_paise - v_drop, 0) where id = v_run;
    update public.suborders set changed_by_shop_at = now(), seller_failure = true where id = v_s.id;
    insert into public.suborder_events (market_id, suborder_id, actor_id, event, data)
    values (v_s.market_id, v_s.id, v_user, 'item_removed',
            jsonb_build_object('name', v_item.name, 'quantity', v_item.quantity, 'reason', 'cant_supply'));
    if not exists (select 1 from public.order_items where suborder_id = v_s.id and status = 'active') then
      perform private.cancel_suborder_core(v_s.id, 'no_fault', 'admin', v_user, 'The shop could not supply the items', true);
    end if;
    v_n := 1;
  end if;

  update public.seller_requests
  set status = case when p_approve then 'approved' else 'rejected' end, decided_at = now(), admin_note = btrim(p_note)
  where id = p_request_id;
  insert into public.audit_logs (market_id, actor_id, action, entity, entity_id, reason, data)
  values (v_req.market_id, v_user, 'seller_request.decide', 'seller_request', p_request_id::text, btrim(p_note),
          jsonb_build_object('kind', v_req.kind, 'approved', p_approve, 'orders_affected', v_n));
  return jsonb_build_object('status', case when p_approve then 'approved' else 'rejected' end, 'orders_affected', v_n);
end $$;

-- ── Availability (R7.4): preview, then remove the product from unapproved orders at a revised
-- price; an order left empty is cancelled with no fault. Approved orders are protected. ──
create or replace function public.set_product_availability(p_product_id uuid, p_available boolean, p_dry_run boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user     uuid := (select auth.uid());
  v_p        record;
  v_is_admin boolean;
  v_run      record;
  v_sub      record;
  v_res      int;
  v_released int := 0;
  v_drop     bigint;
  v_count    int := 0;
  v_empty    int := 0;
  v_preview  jsonb;
  v_protect  int;
begin
  select id, seller_id, market_id, name into v_p from public.products where id = p_product_id;
  if not found then
    raise exception 'Product not found' using errcode = 'P0002';
  end if;
  v_is_admin := private.is_market_admin(v_p.market_id);
  if not (private.is_seller_member(v_p.seller_id) or v_is_admin) then
    raise exception 'You cannot change this product' using errcode = '42501';
  end if;
  if p_available is null then
    raise exception 'Choose available or unavailable' using errcode = '22023';
  end if;
  if not exists (select 1 from public.inventory where product_id = p_product_id) then
    raise exception 'This product has no stock record' using errcode = 'P0002';
  end if;

  if p_dry_run then
    if p_available then
      return jsonb_build_object('status', 'preview', 'affected', '[]'::jsonb, 'affected_count', 0,
                                'cancel_count', 0, 'protected_count', 0);
    end if;
    select coalesce(jsonb_agg(jsonb_build_object(
             'code', x.code, 'quantity', x.qty, 'value_paise', x.value, 'empty', x.empty,
             'delivery_start_at', x.delivery_start_at) order by x.delivery_start_at, x.code), '[]'::jsonb)
    into v_preview
    from (
      select s.code, r.delivery_start_at,
             sum(oi.quantity) as qty, sum(oi.line_total_paise) as value,
             not exists (select 1 from public.order_items o2
                         where o2.suborder_id = s.id and o2.status = 'active' and o2.product_id <> p_product_id) as empty
      from public.suborders s
      join public.order_items oi on oi.suborder_id = s.id and oi.product_id = p_product_id and oi.status = 'active'
      join public.delivery_runs r on r.id = s.run_id
      where s.seller_id = v_p.seller_id and s.status = 'confirmed'
      group by s.id, s.code, r.delivery_start_at
    ) x;
    select count(distinct s.id) into v_protect
    from public.suborders s
    join public.order_items oi on oi.suborder_id = s.id and oi.product_id = p_product_id and oi.status = 'active'
    where s.seller_id = v_p.seller_id and s.status in ('approved', 'ready');
    return jsonb_build_object('status', 'preview', 'affected', v_preview,
                              'affected_count', jsonb_array_length(v_preview),
                              'cancel_count', (select count(*) from jsonb_array_elements(v_preview) e
                                               where (e ->> 'empty')::boolean),
                              'protected_count', v_protect);
  end if;

  if not p_available then
    -- Lock this shop's runs that can still take or change orders (earliest first) so no order
    -- with this product is placed meanwhile; close any that are due so their snapshot is right.
    for v_run in
      select id, status, cutoff_at from public.delivery_runs
      where seller_id = v_p.seller_id and status in ('open', 'awaiting_decision')
      order by delivery_start_at, id
      for update
    loop
      if v_run.status = 'open' and v_run.cutoff_at <= now() then
        perform private.close_run(v_run.id);
      end if;
    end loop;
    for v_sub in
      select s.id, s.run_id, s.market_id from public.suborders s
      where s.seller_id = v_p.seller_id and s.status = 'confirmed'
        and exists (select 1 from public.order_items oi
                    where oi.suborder_id = s.id and oi.product_id = p_product_id and oi.status = 'active')
      order by s.id
      for update
    loop
      select coalesce(sum(reserved_qty), 0) into v_res from public.order_items
      where suborder_id = v_sub.id and product_id = p_product_id and status = 'active';
      update public.order_items set status = 'removed', reserved_qty = 0
      where suborder_id = v_sub.id and product_id = p_product_id and status = 'active';
      v_released := v_released + v_res;
      v_drop := private.recalc_suborder(v_sub.id);
      update public.delivery_runs set confirmed_value_paise = greatest(confirmed_value_paise - v_drop, 0)
      where id = v_sub.run_id;
      update public.suborders set changed_by_shop_at = now() where id = v_sub.id;
      insert into public.suborder_events (market_id, suborder_id, actor_id, event, data)
      values (v_sub.market_id, v_sub.id, v_user, 'item_removed',
              jsonb_build_object('name', v_p.name, 'reason', 'unavailable'));
      v_count := v_count + 1;
      if not exists (select 1 from public.order_items where suborder_id = v_sub.id and status = 'active') then
        perform private.cancel_suborder_core(v_sub.id, 'no_fault', 'system', v_user, 'Item no longer available', false);
        v_empty := v_empty + 1;
      end if;
    end loop;
  end if;

  update public.inventory
  set is_available = p_available, reserved = greatest(reserved - v_released, 0)
  where product_id = p_product_id;
  insert into public.audit_logs (market_id, actor_id, action, entity, entity_id, data)
  values (v_p.market_id, v_user, 'product.availability', 'product', p_product_id::text,
          jsonb_build_object('available', p_available, 'orders_changed', v_count, 'orders_cancelled', v_empty,
                             'by_admin', v_is_admin and not private.is_seller_member(v_p.seller_id)));
  return jsonb_build_object('status', 'saved', 'available', p_available,
                            'orders_changed', v_count, 'orders_cancelled', v_empty);
end $$;

-- Perishable flag (R7.6): sellers also set it in the product form; this lets admins set it too.
create or replace function public.set_product_perishable(p_product_id uuid, p_perishable boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_p record;
begin
  select id, seller_id, market_id into v_p from public.products where id = p_product_id;
  if not found or not (private.is_seller_member(v_p.seller_id) or private.is_market_admin(v_p.market_id)) then
    raise exception 'Product not found' using errcode = 'P0002';
  end if;
  if p_perishable is null then
    raise exception 'Choose yes or no' using errcode = '22023';
  end if;
  update public.products set perishable = p_perishable where id = p_product_id;
  insert into public.audit_logs (market_id, actor_id, action, entity, entity_id, data)
  values (v_p.market_id, (select auth.uid()), 'product.perishable', 'product', p_product_id::text,
          jsonb_build_object('perishable', p_perishable));
  return jsonb_build_object('status', 'saved', 'perishable', p_perishable);
end $$;

-- ── Pickup points: never switch off one that open orders still use ──
create or replace function public.admin_save_drop_point(
  p_market_id  uuid,
  p_id         uuid,
  p_name       text,
  p_active     boolean default true,
  p_sort_order int default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_market uuid;
  v_id     uuid := p_id;
  v_name   text := btrim(coalesce(p_name, ''));
  v_open   int;
begin
  if v_id is null then
    v_market := p_market_id;
  else
    select market_id into v_market from public.drop_points where id = v_id and market_id = p_market_id;
  end if;
  if v_market is null or not private.is_market_admin(v_market) then
    raise exception 'Only admins can change pickup points' using errcode = '42501';
  end if;
  if length(v_name) < 2 or length(v_name) > 60 then
    raise exception 'Name must be 2–60 characters' using errcode = '22023';
  end if;
  if exists (select 1 from public.drop_points
             where market_id = v_market and lower(name) = lower(v_name) and id is distinct from v_id) then
    raise exception 'A pickup point with that name already exists' using errcode = '22023';
  end if;
  if v_id is not null and p_active is false then
    select count(*) into v_open from public.suborders
    where drop_point_id = v_id and status in ('confirmed', 'approved', 'ready');
    if v_open > 0 then
      raise exception '% open order(s) still use this pickup point. Switch it off after they are collected or cancelled.', v_open
        using errcode = 'P0001';
    end if;
  end if;

  if v_id is null then
    insert into public.drop_points (market_id, name, active, sort_order)
    values (v_market, v_name, coalesce(p_active, true),
            coalesce(p_sort_order, (select coalesce(max(sort_order), 0) + 1 from public.drop_points where market_id = v_market)))
    returning id into v_id;
  else
    update public.drop_points
    set name = v_name, active = coalesce(p_active, active), sort_order = coalesce(p_sort_order, sort_order)
    where id = v_id;
  end if;

  insert into public.audit_logs (market_id, actor_id, action, entity, entity_id, data)
  values (v_market, (select auth.uid()),
          case when p_id is null then 'drop_point.create' else 'drop_point.update' end,
          'drop_point', v_id::text,
          jsonb_build_object('name', v_name, 'active', p_active, 'sort_order', p_sort_order));
  return v_id;
end $$;

-- ── Settings (admin-editable; R9.1, R7.6, R8.3, R8.6). Only listed keys, each within range. ──
create or replace function public.admin_save_market_settings(p_market_id uuid, p_settings jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_limits jsonb := '{
    "booking_days": [0, 14], "min_cutoff_gap_minutes": [0, 480], "late_cancel_window_minutes": [0, 240],
    "mistake_window_minutes": [0, 30], "perishable_max_days": [0, 7], "pickup_pin_max_attempts": [3, 10],
    "max_rollovers": [0, 1]}';
  v_key   text;
  v_val   jsonb;
  v_num   numeric;
  v_new   jsonb := '{}'::jsonb;
  v_old   jsonb;
begin
  if not private.is_market_admin(p_market_id) then
    raise exception 'Only admins can change settings' using errcode = '42501';
  end if;
  if p_settings is null or jsonb_typeof(p_settings) <> 'object' or p_settings = '{}'::jsonb then
    raise exception 'Nothing to save' using errcode = '22023';
  end if;
  for v_key, v_val in select key, value from jsonb_each(p_settings) loop
    if not v_limits ? v_key then
      raise exception 'Unknown setting %', v_key using errcode = '22023';
    end if;
    if jsonb_typeof(v_val) <> 'number' then
      raise exception '% must be a whole number', v_key using errcode = '22023';
    end if;
    v_num := v_val::text::numeric;
    if v_num <> trunc(v_num) or v_num < (v_limits -> v_key ->> 0)::numeric or v_num > (v_limits -> v_key ->> 1)::numeric then
      raise exception '% must be a whole number from % to %', v_key, v_limits -> v_key ->> 0, v_limits -> v_key ->> 1
        using errcode = '22023';
    end if;
    v_new := v_new || jsonb_build_object(v_key, v_num::int);
  end loop;

  select settings into v_old from public.markets where id = p_market_id for update;
  update public.markets set settings = settings || v_new where id = p_market_id;
  perform private.ensure_runs(p_market_id);
  insert into public.audit_logs (market_id, actor_id, action, entity, entity_id, data)
  values (p_market_id, (select auth.uid()), 'settings.update', 'market', p_market_id::text,
          jsonb_build_object('from', (select jsonb_object_agg(k, v_old -> k) from jsonb_object_keys(v_new) k),
                             'to', v_new));
  return public.get_delivery_settings(p_market_id);
end $$;

create or replace function public.get_delivery_settings(p_market_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
           'booking_days', coalesce((settings ->> 'booking_days')::int, 2),
           'min_cutoff_gap_minutes', coalesce((settings ->> 'min_cutoff_gap_minutes')::int, 30),
           'late_cancel_window_minutes', coalesce((settings ->> 'late_cancel_window_minutes')::int, 30),
           'mistake_window_minutes', coalesce((settings ->> 'mistake_window_minutes')::int, 2),
           'perishable_max_days', coalesce((settings ->> 'perishable_max_days')::int, 1),
           'pickup_pin_max_attempts', coalesce((settings ->> 'pickup_pin_max_attempts')::int, 5),
           'max_rollovers', coalesce((settings ->> 'max_rollovers')::int, 1))
  from public.markets where id = p_market_id
$$;

-- ── Admin views: locked PINs (credentials are not readable by clients) ──
create or replace function public.admin_locked_pins(p_market_id uuid)
returns table (suborder_id uuid, code text, failed_attempts int, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_market_admin(p_market_id) then
    raise exception 'Only admins can see this' using errcode = '42501';
  end if;
  return query
  select s.id, s.code, c.failed_attempts, c.updated_at
  from public.pickup_credentials c join public.suborders s on s.id = c.suborder_id
  where c.market_id = p_market_id and c.status = 'active'
    and s.status in ('confirmed', 'approved', 'ready')
    and c.failed_attempts >= private.setting_int(p_market_id, 'pickup_pin_max_attempts', 5)
  order by c.updated_at desc;
end $$;

-- ── Behaviour record (R12.1–R12.3): counts only, no score; test accounts excluded; one late
-- cancellation per checkout. Admins only — sellers never see it. ──
create or replace function public.admin_student_behaviour(p_market_id uuid, p_days int default null)
returns table (
  student_id uuid, email text, full_name text, suborders int, collected_original int,
  collected_after_reschedule int, reschedules int, cancel_free int, cancel_late int,
  cancel_after_order_by int, cancel_no_reschedule int, cancel_after_reschedule int,
  no_fault int, no_shows int, last_order_at timestamptz
) language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_market_admin(p_market_id) then
    raise exception 'Only admins can see this' using errcode = '42501';
  end if;
  return query
  select p.id, p.email, p.full_name,
         count(*)::int,
         count(*) filter (where s.status = 'collected' and s.student_reschedule_count = 0)::int,
         count(*) filter (where s.status = 'collected' and s.student_reschedule_count = 1)::int,
         count(*) filter (where s.student_reschedule_count = 1)::int,
         count(*) filter (where s.cancel_kind = 'free')::int,
         count(distinct s.order_id) filter (where s.cancel_kind = 'late')::int,
         count(*) filter (where s.cancel_kind = 'after_order_by')::int,
         count(*) filter (where s.cancel_kind = 'no_reschedule')::int,
         count(*) filter (where s.cancel_kind = 'after_reschedule')::int,
         count(*) filter (where s.cancel_kind = 'no_fault')::int,
         count(*) filter (where s.status = 'no_show')::int,
         max(s.created_at)
  from public.suborders s
  join public.orders o on o.id = s.order_id
  join public.profiles p on p.id = o.student_id
  where s.market_id = p_market_id and not p.is_test
    and (p_days is null or s.created_at >= now() - make_interval(days => p_days))
  group by p.id, p.email, p.full_name
  order by max(s.created_at) desc;
end $$;

-- ── Pilot metrics (owner's list): real students only ──
create or replace function public.admin_pilot_metrics(p_market_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_orders jsonb;
  v_runs   jsonb;
  v_reqs   jsonb;
  v_max    int := private.setting_int(p_market_id, 'pickup_pin_max_attempts', 5);
begin
  if not private.is_market_admin(p_market_id) then
    raise exception 'Only admins can see this' using errcode = '42501';
  end if;
  with s as (
    select s.*, o.student_id as student from public.suborders s
    join public.orders o on o.id = s.order_id
    join public.profiles p on p.id = o.student_id
    where s.market_id = p_market_id and not p.is_test
  )
  select jsonb_build_object(
    'suborders', count(*),
    'collected', count(*) filter (where status = 'collected'),
    'collected_original_slot', count(*) filter (where status = 'collected' and student_reschedule_count = 0),
    'collected_after_reschedule', count(*) filter (where status = 'collected' and student_reschedule_count = 1),
    'open', count(*) filter (where status in ('confirmed', 'approved', 'ready')),
    'cancel_free', count(*) filter (where cancel_kind = 'free'),
    'cancel_late', count(*) filter (where cancel_kind = 'late'),
    'cancel_after_order_by', count(*) filter (where cancel_kind = 'after_order_by'),
    'cancel_no_reschedule', count(*) filter (where cancel_kind = 'no_reschedule'),
    'cancel_after_reschedule', count(*) filter (where cancel_kind = 'after_reschedule'),
    'cancel_no_fault', count(*) filter (where cancel_kind = 'no_fault'),
    'no_shows_verified', count(*) filter (where status = 'no_show'),
    'no_show_reports', count(*) filter (where no_show_reported_at is not null),
    'no_show_reports_rejected', count(*) filter (where no_show_verdict = 'rejected'),
    'student_reschedules', count(*) filter (where student_reschedule_count = 1),
    'reschedule_before_order_by', count(*) filter (where reschedule_notice = 'before_order_by'),
    'reschedule_after_order_by', count(*) filter (where reschedule_notice = 'after_order_by'),
    'reschedule_after_decision', count(*) filter (where reschedule_notice = 'after_decision'),
    'reschedule_after_arrival', count(*) filter (where reschedule_notice = 'after_arrival'),
    'shop_moves', coalesce(sum(rollover_count), 0),
    'seller_failures', count(*) filter (where seller_failure),
    'shop_changed_orders', count(*) filter (where changed_by_shop_at is not null),
    'cod_collected_paise', coalesce(sum(cod_collected_paise), 0),
    'students', count(distinct student),
    'students_rescheduling_twice_or_more', (
      select count(*) from (
        select s2.student from s s2 where s2.student_reschedule_count = 1
        group by s2.student having count(*) >= 2) t)
  ) into v_orders from s;

  select jsonb_build_object(
    'closed', count(*) filter (where closed_at is not null),
    'awaiting_decision', count(*) filter (where status = 'awaiting_decision'),
    'below_minimum', count(*) filter (where closed_at is not null and total_at_cutoff_paise < min_value_paise
                                      and total_at_cutoff_paise > 0),
    'must_go', count(*) filter (where must_go),
    'decided_pack', count(*) filter (where decision = 'pack'),
    'decided_deliver_anyway', count(*) filter (where decision = 'deliver_anyway'),
    'decided_move', count(*) filter (where decision = 'move'),
    'decided_by_admin', count(*) filter (where decided_via = 'admin'),
    'cancelled', count(*) filter (where status = 'cancelled'))
  into v_runs
  from public.delivery_runs where market_id = p_market_id;

  select jsonb_build_object(
    'cancel_order', count(*) filter (where kind = 'cancel_order'),
    'cancel_run', count(*) filter (where kind = 'cancel_run'),
    'cant_supply', count(*) filter (where kind = 'cant_supply'),
    'pending', count(*) filter (where status = 'pending'),
    'approved', count(*) filter (where status = 'approved'),
    'rejected', count(*) filter (where status = 'rejected'))
  into v_reqs
  from public.seller_requests where market_id = p_market_id;

  return jsonb_build_object(
    'orders', v_orders, 'runs', v_runs, 'seller_requests', v_reqs,
    'pins_locked', (select count(*) from public.pickup_credentials
                    where market_id = p_market_id and failed_attempts >= v_max),
    'generated_at', now());
end $$;

-- ── Checkout re-checks availability after locking the runs (same function, one added check) ──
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

  -- A product may have been marked unavailable while we waited for the run locks (R7.4).
  select l.name into v_bad from pg_temp.kc_lines l join public.inventory i on i.product_id = l.product_id
  where not i.is_available limit 1;
  if found then
    raise exception '% is no longer available. Remove it from your cart.', v_bad using errcode = 'P0001';
  end if;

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

-- ── Access ──
revoke execute on function private.market_today(uuid) from public, anon, authenticated;
revoke execute on function private.settle_order(uuid) from public, anon, authenticated;
revoke execute on function private.pickup_attempt(text, text, bigint, boolean) from public, anon, authenticated;

revoke execute on function public.seller_mark_arrived(uuid, uuid) from public, anon;
grant execute on function public.seller_mark_arrived(uuid, uuid) to authenticated;
revoke execute on function public.check_pickup(text, text) from public, anon;
grant execute on function public.check_pickup(text, text) to authenticated;
revoke execute on function public.complete_pickup(text, text, bigint) from public, anon;
grant execute on function public.complete_pickup(text, text, bigint) to authenticated;
revoke execute on function public.report_no_show(uuid, text) from public, anon;
grant execute on function public.report_no_show(uuid, text) to authenticated;
revoke execute on function public.admin_resolve_no_show(uuid, text, text, boolean) from public, anon;
grant execute on function public.admin_resolve_no_show(uuid, text, text, boolean) to authenticated;
revoke execute on function public.admin_reset_pickup_pin(uuid, text) from public, anon;
grant execute on function public.admin_reset_pickup_pin(uuid, text) to authenticated;
revoke execute on function public.admin_cancel_suborder(uuid, text, boolean) from public, anon;
grant execute on function public.admin_cancel_suborder(uuid, text, boolean) to authenticated;
revoke execute on function public.seller_request(text, uuid, text) from public, anon;
grant execute on function public.seller_request(text, uuid, text) to authenticated;
revoke execute on function public.admin_decide_request(uuid, boolean, text) from public, anon;
grant execute on function public.admin_decide_request(uuid, boolean, text) to authenticated;
revoke execute on function public.set_product_availability(uuid, boolean, boolean) from public, anon;
grant execute on function public.set_product_availability(uuid, boolean, boolean) to authenticated;
revoke execute on function public.set_product_perishable(uuid, boolean) from public, anon;
grant execute on function public.set_product_perishable(uuid, boolean) to authenticated;
revoke execute on function public.admin_save_market_settings(uuid, jsonb) from public, anon;
grant execute on function public.admin_save_market_settings(uuid, jsonb) to authenticated;
revoke execute on function public.admin_locked_pins(uuid) from public, anon;
grant execute on function public.admin_locked_pins(uuid) to authenticated;
revoke execute on function public.admin_student_behaviour(uuid, int) from public, anon;
grant execute on function public.admin_student_behaviour(uuid, int) to authenticated;
revoke execute on function public.admin_pilot_metrics(uuid) from public, anon;
grant execute on function public.admin_pilot_metrics(uuid) to authenticated;
