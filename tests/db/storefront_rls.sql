-- Storefront: pickup points and sponsored ads. Uses the dev test accounts; rolls back.
begin;

do $$
declare
  v_market  uuid := (select id from public.markets where slug = 'nit-goa');
  v_student uuid := (select id from public.profiles where email = 'student@kuncolim.test');
  v_seller  uuid := (select id from public.profiles where email = 'seller@kuncolim.test');
  v_admin   uuid := (select id from public.profiles where email = 'admin@kuncolim.test');
  v_live uuid; v_off uuid; v_old uuid; v_count int; v_n int;
begin
  -- Fixtures (as table owner).
  insert into public.ads (market_id, placement, title, active) values (v_market, 'mart', 'Live ad', true) returning id into v_live;
  insert into public.ads (market_id, placement, title, active) values (v_market, 'mart', 'Draft ad', false) returning id into v_off;
  insert into public.ads (market_id, placement, title, active, starts_at, ends_at)
  values (v_market, 'food', 'Ended ad', true, now() - interval '2 days', now() - interval '1 day') returning id into v_old;

  -- ── Anonymous: sees live ads and active gates only, writes nothing ──
  set local role anon;
  select count(*) into v_count from public.ads where id in (v_live, v_off, v_old);
  if v_count <> 1 then raise exception 'FAIL: anon sees % of 3 test ads (expected only the live one)', v_count; end if;
  select count(*) into v_count from public.drop_points where market_id = v_market;
  if v_count < 2 then raise exception 'FAIL: anon sees % drop points', v_count; end if;
  begin
    insert into public.ads (market_id, placement, title) values (v_market, 'mart', 'Anon ad');
    raise exception 'FAIL: anon created an ad';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- ── Student: cannot create, edit or delete ads or gates ──
  perform set_config('request.jwt.claims', json_build_object('sub', v_student, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    insert into public.ads (market_id, placement, title, active) values (v_market, 'mart', 'Student ad', true);
    raise exception 'FAIL: student created an ad';
  exception when insufficient_privilege then null;
  end;
  update public.ads set title = 'Hacked' where id = v_live;
  get diagnostics v_n = row_count;
  if v_n > 0 then raise exception 'FAIL: student edited an ad'; end if;
  delete from public.ads where id = v_live;
  get diagnostics v_n = row_count;
  if v_n > 0 then raise exception 'FAIL: student deleted an ad'; end if;
  begin
    insert into public.drop_points (market_id, name) values (v_market, 'Fake Gate');
    raise exception 'FAIL: student added a drop point';
  exception when insufficient_privilege then null;
  end;
  begin
    perform created_by from public.ads limit 1;
  exception when insufficient_privilege then
    raise exception 'FAIL: column grant for created_by missing for authenticated';
  end;
  reset role;

  -- ── Seller: same as student for ads ──
  perform set_config('request.jwt.claims', json_build_object('sub', v_seller, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_count from public.ads where id = v_off;
  if v_count <> 0 then raise exception 'FAIL: seller sees a draft ad'; end if;
  begin
    insert into public.ads (market_id, placement, title) values (v_market, 'mart', 'Seller ad');
    raise exception 'FAIL: seller created an ad';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- ── Admin: full control, audited, internal links only ──
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_count from public.ads where id in (v_live, v_off, v_old);
  if v_count <> 3 then raise exception 'FAIL: admin sees % of 3 ads', v_count; end if;
  update public.ads set active = true where id = v_off;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'FAIL: admin could not turn an ad on'; end if;
  begin
    insert into public.ads (market_id, placement, title, link_path) values (v_market, 'mart', 'Phish', 'https://evil.example');
    raise exception 'FAIL: external ad link accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.ads (market_id, placement, title, link_path) values (v_market, 'mart', 'Phish', '//evil.example');
    raise exception 'FAIL: protocol-relative ad link accepted';
  exception when check_violation then null;
  end;
  delete from public.ads where id = v_old;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'FAIL: admin could not delete an ad'; end if;
  perform public.admin_save_drop_point(v_market, null, 'Test Gate', true, null);
  begin
    insert into public.drop_points (market_id, name) values (v_market, 'Direct Gate');
    raise exception 'FAIL: direct drop point insert allowed (should go through the audited function)';
  exception when insufficient_privilege then null;
  end;
  reset role;

  select count(*) into v_count from public.audit_logs where entity = 'ad' and entity_id in (v_live::text, v_off::text, v_old::text);
  if v_count < 5 then raise exception 'FAIL: ad changes not audited (% rows)', v_count; end if;
  if not exists (select 1 from public.audit_logs where action = 'drop_point.create' and data ->> 'name' = 'Test Gate') then
    raise exception 'FAIL: pickup point change not audited';
  end if;

  raise notice 'storefront RLS: ok';
end $$;

rollback;
