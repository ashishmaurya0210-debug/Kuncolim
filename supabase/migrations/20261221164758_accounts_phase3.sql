-- Phase 3 account rules (owner decisions, 21 Dec 2026).

-- 1. Student sign-up: approved domain AND student-format local part (e.g. 24eee1007).
alter table public.markets
  add column student_email_pattern text
    check (student_email_pattern is null or length(student_email_pattern) between 1 and 200);

comment on column public.markets.student_email_pattern is
  'Regex for the part before @ that identifies a student (case-insensitive). Null = any local part.';

update public.markets
set allowed_email_domains = array['nitgoa.ac.in'],
    student_email_pattern = '^[0-9]{2}[a-z]+[0-9]+$'
where slug = 'nit-goa';

create or replace function private.is_student_email(p_market_id uuid, p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.markets m
    where m.id = p_market_id
      and m.active
      and lower(split_part(trim(p_email), '@', 2)) = any (m.allowed_email_domains)
      and (m.student_email_pattern is null
           or lower(split_part(trim(p_email), '@', 1)) ~ m.student_email_pattern)
  );
$$;
revoke execute on function private.is_student_email(uuid, text) from public, anon, authenticated;

create or replace function public.is_student_email_allowed(p_market_slug text, p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select private.is_student_email(m.id, p_email) from public.markets m where m.slug = p_market_slug),
    false);
$$;
revoke all on function public.is_student_email_allowed(text, text) from public;
grant execute on function public.is_student_email_allowed(text, text) to anon, authenticated;

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_market_id uuid;
  v_role      public.app_role;
begin
  if new.raw_app_meta_data ? 'market_id' then
    v_market_id := (new.raw_app_meta_data ->> 'market_id')::uuid;
    v_role := (new.raw_app_meta_data ->> 'role')::public.app_role;
  else
    select m.id into v_market_id
    from public.markets m
    where private.is_student_email(m.id, new.email)
    order by m.created_at
    limit 1;
    if v_market_id is not null then
      v_role := 'student';
    end if;
  end if;

  insert into public.profiles (id, market_id, email, full_name)
  values (new.id, v_market_id, lower(new.email),
          nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''));

  if v_market_id is not null and v_role is not null then
    insert into public.market_roles (user_id, market_id, role)
    values (new.id, v_market_id, v_role)
    on conflict do nothing;
  end if;

  return new;
end;
$$;
revoke execute on function private.handle_new_user() from public, anon, authenticated;

-- 2. Only admins may hold more than one role in a market.
create or replace function private.enforce_single_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role <> 'admin' and exists (
       select 1 from public.market_roles r
       where r.user_id = new.user_id and r.market_id = new.market_id and r.role <> new.role)
     and not exists (
       select 1 from public.market_roles r
       where r.user_id = new.user_id and r.market_id = new.market_id and r.role = 'admin')
  then
    raise exception 'Only admins can hold more than one role' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function private.enforce_single_role() from public, anon, authenticated;

create trigger market_roles_single_role
before insert on public.market_roles
for each row execute function private.enforce_single_role();

-- 3. Remember the workspace a person used last.
alter table public.profiles
  add column last_workspace public.app_role;

create or replace function public.set_last_workspace(p_workspace public.app_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.market_roles r
    join public.profiles p on p.id = r.user_id and p.market_id = r.market_id
    where r.user_id = (select auth.uid()) and r.role = p_workspace)
  then
    raise exception 'You do not have this workspace' using errcode = '42501';
  end if;
  update public.profiles set last_workspace = p_workspace where id = (select auth.uid());
end;
$$;
revoke all on function public.set_last_workspace(public.app_role) from public, anon;
grant execute on function public.set_last_workspace(public.app_role) to authenticated;
