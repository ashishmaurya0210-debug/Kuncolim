-- Demo delivery schedules for kuncolim-dev (fictional shops; test data only).
-- Real shops set their own schedules in the seller workspace; admins can edit any of them.
do $$
declare
  v_market uuid := (select id from public.markets where slug = 'nit-goa');
  v_gates  uuid[] := (select array_agg(id order by sort_order) from public.drop_points where market_id = v_market and active);
  r        record;
  v_id     uuid;
begin
  for r in
    select * from (values
      ('kirana-store', array[1,2,3,4,5,6,7]::smallint[], time '15:00', time '17:00', time '18:00', 100000::bigint),
      ('fresh-basket', array[1,2,3,4,5,6,7]::smallint[], time '11:00', time '13:00', time '14:00',  50000::bigint),
      ('paper-point',  array[1,2,3,4,5,6]::smallint[],   time '12:00', time '16:00', time '17:00',  30000::bigint),
      ('daily-care',   array[1,2,3,4,5,6,7]::smallint[], time '16:00', time '18:00', time '19:00',  40000::bigint),
      ('crust-and-co', array[1,2,3,4,5,6,7]::smallint[], time '18:00', time '19:00', time '20:00',  90000::bigint),
      ('bun-street',   array[1,2,3,4,5,6,7]::smallint[], time '19:00', time '20:00', time '21:00',  60000::bigint),
      ('zaika-kitchen',array[1,2,3,4,5,6,7]::smallint[], time '12:00', time '13:00', time '14:00',  80000::bigint)
    ) as t(slug, days, cutoff, starts, ends, min_paise)
  loop
    if not exists (select 1 from public.run_schedules s join public.sellers sl on sl.id = s.seller_id where sl.slug = r.slug) then
      insert into public.run_schedules (market_id, seller_id, days_of_week, cutoff_time, delivery_start, delivery_end, min_value_paise)
      select v_market, sl.id, r.days, r.cutoff, r.starts, r.ends, r.min_paise from public.sellers sl
      where sl.slug = r.slug and sl.market_id = v_market
      returning id into v_id;
      insert into public.run_schedule_drop_points (schedule_id, drop_point_id, market_id)
      select v_id, g, v_market from unnest(v_gates) g;
    end if;
  end loop;
  perform private.ensure_runs(v_market);
end $$;
