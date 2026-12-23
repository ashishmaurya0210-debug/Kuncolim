-- Phase 4: admin edits for pickup points and delivery settings, both audited.

-- ── Pickup points: add, rename, reorder, switch on/off (market admins only) ──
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
revoke all on function public.admin_save_drop_point(uuid, uuid, text, boolean, int) from public, anon;
grant execute on function public.admin_save_drop_point(uuid, uuid, text, boolean, int) to authenticated;

-- Direct writes now go through the function above (audited).
revoke insert, update on public.drop_points from authenticated;

-- ── Delivery settings: booking window and minimum order-by gap ──
create or replace function public.admin_set_delivery_settings(
  p_market_id              uuid,
  p_booking_days           int,
  p_min_cutoff_gap_minutes int
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb;
begin
  if not private.is_market_admin(p_market_id) then
    raise exception 'Only admins can change delivery settings' using errcode = '42501';
  end if;
  if p_booking_days is null or p_booking_days < 0 or p_booking_days > 14 then
    raise exception 'Booking window must be 0–14 days' using errcode = '22023';
  end if;
  if p_min_cutoff_gap_minutes is null or p_min_cutoff_gap_minutes < 0 or p_min_cutoff_gap_minutes > 480 then
    raise exception 'Order-by gap must be 0–480 minutes' using errcode = '22023';
  end if;

  select settings into v_old from public.markets where id = p_market_id for update;
  update public.markets
  set settings = settings || jsonb_build_object('booking_days', p_booking_days,
                                                'min_cutoff_gap_minutes', p_min_cutoff_gap_minutes)
  where id = p_market_id;

  -- A longer window opens new runs now (a shorter one keeps runs that already exist).
  perform private.ensure_runs(p_market_id);

  insert into public.audit_logs (market_id, actor_id, action, entity, entity_id, data)
  values (p_market_id, (select auth.uid()), 'settings.delivery', 'market', p_market_id::text,
          jsonb_build_object('from', jsonb_build_object('booking_days', v_old -> 'booking_days',
                                                        'min_cutoff_gap_minutes', v_old -> 'min_cutoff_gap_minutes'),
                             'to', jsonb_build_object('booking_days', p_booking_days,
                                                      'min_cutoff_gap_minutes', p_min_cutoff_gap_minutes)));
  return jsonb_build_object('booking_days', p_booking_days, 'min_cutoff_gap_minutes', p_min_cutoff_gap_minutes);
end $$;
revoke all on function public.admin_set_delivery_settings(uuid, int, int) from public, anon;
grant execute on function public.admin_set_delivery_settings(uuid, int, int) to authenticated;

-- Admins read the delivery settings through this (markets.settings is not exposed).
create or replace function public.get_delivery_settings(p_market_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
           'booking_days', coalesce((settings ->> 'booking_days')::int, 2),
           'min_cutoff_gap_minutes', coalesce((settings ->> 'min_cutoff_gap_minutes')::int, 30))
  from public.markets where id = p_market_id
$$;
revoke all on function public.get_delivery_settings(uuid) from public, anon;
grant execute on function public.get_delivery_settings(uuid) to authenticated;
