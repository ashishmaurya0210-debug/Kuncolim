-- Phase 2 identity and RLS checks. Runs inside a transaction and rolls back.
-- Run on kuncolim-dev (SQL editor or psql). Raises on the first failure.

begin;

-- Fixture: allow a test college domain on NIT Goa for this transaction only.
update public.markets
set allowed_email_domains = array['students.test']
where slug = 'nit-goa';

-- Users: two students (college domain), one outsider, one invited admin.
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'Asha@Students.test', '{}', '{"full_name":"Asha"}', now(), now()),
  ('00000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'ravi@students.test', '{}', '{"full_name":"Ravi"}', now(), now()),
  ('00000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'outsider@gmail.test', '{}', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'admin@kuncolim.test',
   jsonb_build_object('market_id', (select id from public.markets where slug = 'nit-goa'), 'role', 'admin'),
   '{}', now(), now());

do $$
declare
  v_market uuid := (select id from public.markets where slug = 'nit-goa');
  v_count  int;
begin
  -- Trigger results
  if not exists (select 1 from public.market_roles where user_id = '00000000-0000-4000-8000-000000000001' and role = 'student' and market_id = v_market) then
    raise exception 'FAIL: college-domain user did not get the student role';
  end if;
  if (select email from public.profiles where id = '00000000-0000-4000-8000-000000000001') <> 'asha@students.test' then
    raise exception 'FAIL: email not normalised to lower case';
  end if;
  if exists (select 1 from public.market_roles where user_id = '00000000-0000-4000-8000-000000000003') then
    raise exception 'FAIL: outsider received a role';
  end if;
  if (select market_id from public.profiles where id = '00000000-0000-4000-8000-000000000003') is not null then
    raise exception 'FAIL: outsider was attached to a market';
  end if;
  if not exists (select 1 from public.market_roles where user_id = '00000000-0000-4000-8000-000000000004' and role = 'admin') then
    raise exception 'FAIL: invited admin did not get the admin role';
  end if;

  -- ── As student Asha ──
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  set local role authenticated;

  select count(*) into v_count from public.profiles;
  if v_count <> 1 then raise exception 'FAIL: student sees % profiles, expected 1', v_count; end if;

  select count(*) into v_count from public.market_roles;
  if v_count <> 1 then raise exception 'FAIL: student sees % roles, expected 1', v_count; end if;

  update public.profiles set full_name = 'Asha K', phone = '9876543210'
  where id = '00000000-0000-4000-8000-000000000001';

  update public.profiles set full_name = 'Hacked' where id = '00000000-0000-4000-8000-000000000002';
  if (select count(*) from public.profiles where full_name = 'Hacked') > 0 then
    raise exception 'FAIL: student edited another profile';
  end if;

  begin
    update public.profiles set market_id = null where id = '00000000-0000-4000-8000-000000000001';
    raise exception 'FAIL: student changed own market';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.market_roles (user_id, market_id, role)
    values ('00000000-0000-4000-8000-000000000001', v_market, 'admin');
    raise exception 'FAIL: student inserted a role';
  exception when insufficient_privilege then null;
  end;

  begin
    perform public.set_market_role('00000000-0000-4000-8000-000000000001', 'admin', true, 'self promotion');
    raise exception 'FAIL: student promoted self through RPC';
  exception when insufficient_privilege then null;
  end;

  begin
    update public.profiles set phone = '12345' where id = '00000000-0000-4000-8000-000000000001';
    raise exception 'FAIL: invalid phone accepted';
  exception when check_violation then null;
  end;

  select count(*) into v_count from public.audit_logs;
  if v_count <> 0 then raise exception 'FAIL: student can read audit logs'; end if;

  reset role;

  -- ── As admin ──
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
  set local role authenticated;

  select count(*) into v_count from public.profiles where market_id = v_market;
  if v_count < 3 then raise exception 'FAIL: admin sees only % market profiles', v_count; end if;

  if exists (select 1 from public.profiles where id = '00000000-0000-4000-8000-000000000003') then
    raise exception 'FAIL: admin sees a profile outside the market';
  end if;

  perform public.set_market_role('00000000-0000-4000-8000-000000000002', 'seller', true, 'pilot seller account');
  if not exists (select 1 from public.market_roles where user_id = '00000000-0000-4000-8000-000000000002' and role = 'seller') then
    raise exception 'FAIL: admin could not grant seller role';
  end if;
  if not exists (select 1 from public.audit_logs where action = 'role.grant' and entity_id = '00000000-0000-4000-8000-000000000002') then
    raise exception 'FAIL: role grant not audited';
  end if;

  begin
    perform public.set_market_role('00000000-0000-4000-8000-000000000002', 'seller', true, '');
    raise exception 'FAIL: grant without reason accepted';
  exception when invalid_parameter_value then null;
  end;

  begin
    perform public.set_market_role('00000000-0000-4000-8000-000000000004', 'admin', false, 'remove myself');
    raise exception 'FAIL: admin removed own admin role';
  exception when insufficient_privilege then null;
  end;

  reset role;

  -- ── Anonymous ──
  set local role anon;
  begin
    perform 1 from public.profiles;
    raise exception 'FAIL: anon can read profiles';
  exception when insufficient_privilege then null;
  end;
  reset role;
end $$;

select 'identity RLS: ok' as result;

rollback;
