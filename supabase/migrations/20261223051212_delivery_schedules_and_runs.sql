-- Phase 4 (1/2): delivery schedules and runs (brief §09, BUSINESS_RULES R4).
-- Sellers and admins edit schedules through save_run_schedule(); runs are generated
-- for the booking window by private.ensure_runs() (daily job + on demand).

create type public.run_status as enum ('open', 'cancelled', 'completed');

create table public.run_schedules (
  id               uuid primary key default gen_random_uuid(),
  market_id        uuid not null references public.markets (id) on delete cascade,
  seller_id        uuid not null,
  days_of_week     smallint[] not null check (cardinality(days_of_week) between 1 and 7
                     and days_of_week <@ array[1,2,3,4,5,6,7]::smallint[]),
  cutoff_time      time not null,
  delivery_start   time not null,
  delivery_end     time not null check (delivery_end > delivery_start),
  min_value_paise  bigint not null check (min_value_paise between 0 and 100000000),
  active           boolean not null default true,
  created_by       uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (cutoff_time < delivery_start),
  unique (id, market_id),
  foreign key (seller_id, market_id) references public.sellers (id, market_id)
);
create index run_schedules_seller_idx on public.run_schedules (seller_id) where active;
create trigger run_schedules_touch before update on public.run_schedules
for each row execute function private.touch_updated_at();

create table public.run_schedule_drop_points (
  schedule_id   uuid not null,
  drop_point_id uuid not null,
  market_id     uuid not null,
  primary key (schedule_id, drop_point_id),
  foreign key (schedule_id, market_id) references public.run_schedules (id, market_id) on delete cascade,
  foreign key (drop_point_id, market_id) references public.drop_points (id, market_id)
);

create table public.delivery_runs (
  id                    uuid primary key default gen_random_uuid(),
  market_id             uuid not null references public.markets (id) on delete cascade,
  seller_id             uuid not null,
  schedule_id           uuid,
  run_date              date not null,
  cutoff_at             timestamptz not null,
  delivery_start_at     timestamptz not null,
  delivery_end_at       timestamptz not null,
  min_value_paise       bigint not null check (min_value_paise >= 0),
  confirmed_value_paise bigint not null default 0 check (confirmed_value_paise >= 0),
  status                public.run_status not null default 'open',
  created_at            timestamptz not null default now(),
  check (cutoff_at < delivery_start_at and delivery_start_at < delivery_end_at),
  unique (schedule_id, run_date),
  unique (id, market_id),
  unique (id, seller_id),
  foreign key (seller_id, market_id) references public.sellers (id, market_id),
  foreign key (schedule_id, market_id) references public.run_schedules (id, market_id) on delete set null (schedule_id)
);
create index delivery_runs_open_idx on public.delivery_runs (seller_id, cutoff_at) where status = 'open';

create table public.run_drop_points (
  run_id        uuid not null,
  drop_point_id uuid not null,
  market_id     uuid not null,
  primary key (run_id, drop_point_id),
  foreign key (run_id, market_id) references public.delivery_runs (id, market_id) on delete cascade,
  foreign key (drop_point_id, market_id) references public.drop_points (id, market_id)
);

-- ── Run generation: one run per schedule occurrence, for today + booking_days ──
create or replace function private.ensure_runs(p_market_id uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_created int;
begin
  with m as (
    select id, timezone, coalesce((settings ->> 'booking_days')::int, 2) as booking_days
    from public.markets where id = p_market_id and active
  ), occ as (
    select s.id as schedule_id, s.market_id, s.seller_id, s.min_value_paise, d::date as run_date,
           (d::date + s.cutoff_time) at time zone m.timezone as cutoff_at,
           (d::date + s.delivery_start) at time zone m.timezone as start_at,
           (d::date + s.delivery_end) at time zone m.timezone as end_at
    from public.run_schedules s
    join m on m.id = s.market_id
    join public.sellers sl on sl.id = s.seller_id and sl.status = 'active'
    cross join lateral generate_series(
      (now() at time zone m.timezone)::date,
      (now() at time zone m.timezone)::date + m.booking_days,
      interval '1 day') d
    where s.active
      and extract(isodow from d)::smallint = any (s.days_of_week)
  ), ins as (
    insert into public.delivery_runs
      (market_id, seller_id, schedule_id, run_date, cutoff_at, delivery_start_at, delivery_end_at, min_value_paise)
    select market_id, seller_id, schedule_id, run_date, cutoff_at, start_at, end_at, min_value_paise
    from occ where cutoff_at > now()
    on conflict (schedule_id, run_date) do nothing
    returning id, schedule_id, market_id
  ), dp as (
    insert into public.run_drop_points (run_id, drop_point_id, market_id)
    select ins.id, sdp.drop_point_id, ins.market_id
    from ins join public.run_schedule_drop_points sdp on sdp.schedule_id = ins.schedule_id
    returning 1
  )
  select count(*) into v_created from ins;
  return v_created;
end $$;
revoke execute on function private.ensure_runs(uuid) from public, anon, authenticated;

create or replace function private.ensure_runs_all()
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select id from public.markets where active loop
    perform private.ensure_runs(r.id);
  end loop;
end $$;
revoke execute on function private.ensure_runs_all() from public, anon, authenticated;

-- ── Create / edit / switch off a schedule (seller of that shop, or a market admin) ──
-- Runs that already have orders are never changed (R4.3); other future runs follow the edit.
-- p_dry_run = true only reports what would change.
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
  v_gap := coalesce((select (settings ->> 'min_cutoff_gap_minutes')::int from public.markets where id = v_market), 30);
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
    -- Future runs of this schedule: replaceable (no orders yet) vs kept (has orders).
    select count(*) filter (where not has_orders), count(*) filter (where has_orders)
    into v_replace, v_keep
    from (
      select r.id, exists (select 1 from public.suborders so where so.run_id = r.id) as has_orders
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
      and not exists (select 1 from public.suborders so where so.run_id = r.id);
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

-- ── Access ──
alter table public.run_schedules enable row level security;
alter table public.run_schedule_drop_points enable row level security;
alter table public.delivery_runs enable row level security;
alter table public.run_drop_points enable row level security;

-- Schedules: that shop's members and market admins. Writes only through save_run_schedule.
grant select on public.run_schedules, public.run_schedule_drop_points to authenticated;
create policy "Shop members and admins read schedules" on public.run_schedules for select to authenticated
using (private.is_seller_member(seller_id) or private.is_market_admin(market_id));
create policy "Shop members and admins read schedule gates" on public.run_schedule_drop_points for select to authenticated
using (exists (select 1 from public.run_schedules s where s.id = schedule_id
               and (private.is_seller_member(s.seller_id) or private.is_market_admin(s.market_id))));

-- Runs and their gates are public (shop cards show next drop and progress). No direct writes.
grant select on public.delivery_runs, public.run_drop_points to anon, authenticated;
create policy "Runs are public" on public.delivery_runs for select to anon, authenticated using (true);
create policy "Run gates are public" on public.run_drop_points for select to anon, authenticated using (true);

revoke execute on function public.save_run_schedule(uuid, uuid, smallint[], time, time, time, bigint, uuid[], boolean, boolean) from public, anon;
grant execute on function public.save_run_schedule(uuid, uuid, smallint[], time, time, time, bigint, uuid[], boolean, boolean) to authenticated;
