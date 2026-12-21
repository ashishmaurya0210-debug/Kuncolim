-- Phase 2: identity, market roles and audit log (brief §16).

create type public.app_role as enum ('student', 'seller', 'admin');

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  market_id   uuid references public.markets (id),
  email       text not null,
  full_name   text check (full_name is null or length(trim(full_name)) between 1 and 80),
  phone       text check (phone is null or phone ~ '^[6-9][0-9]{9}$'),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.profiles is 'One row per Auth user. market_id is set from the college email domain or an admin invite.';

create index profiles_market_idx on public.profiles (market_id);

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

create table public.market_roles (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  market_id   uuid not null references public.markets (id),
  role        public.app_role not null,
  granted_by  uuid references public.profiles (id),
  created_at  timestamptz not null default now(),
  primary key (user_id, market_id, role)
);

create index market_roles_market_role_idx on public.market_roles (market_id, role);

create table public.audit_logs (
  id          bigint generated always as identity primary key,
  market_id   uuid references public.markets (id),
  actor_id    uuid references public.profiles (id),
  action      text not null,
  entity      text not null,
  entity_id   text,
  reason      text,
  data        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create index audit_logs_market_created_idx on public.audit_logs (market_id, created_at desc);

-- ── Role helpers (used by RLS). SECURITY DEFINER so policies do not recurse. ──

create or replace function public.has_market_role(p_market_id uuid, p_role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.market_roles r
    where r.user_id = (select auth.uid())
      and r.market_id = p_market_id
      and r.role = p_role
  );
$$;

revoke all on function public.has_market_role(uuid, public.app_role) from public;
grant execute on function public.has_market_role(uuid, public.app_role) to authenticated;

-- ── New user → profile (+ student role for an approved college domain). ──
-- Invited sellers/admins carry market_id and role in app_metadata, which only
-- the service role can set. Users with neither get a profile and no role.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_domain    text := lower(split_part(new.email, '@', 2));
  v_market_id uuid;
  v_role      public.app_role;
begin
  if new.raw_app_meta_data ? 'market_id' then
    v_market_id := (new.raw_app_meta_data ->> 'market_id')::uuid;
    v_role := (new.raw_app_meta_data ->> 'role')::public.app_role;
  else
    select m.id into v_market_id
    from public.markets m
    where m.active and v_domain = any (m.allowed_email_domains)
    order by m.created_at
    limit 1;
    if v_market_id is not null then
      v_role := 'student';
    end if;
  end if;

  insert into public.profiles (id, market_id, email, full_name)
  values (
    new.id,
    v_market_id,
    lower(new.email),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), '')
  );

  if v_market_id is not null and v_role is not null then
    insert into public.market_roles (user_id, market_id, role)
    values (new.id, v_market_id, v_role)
    on conflict do nothing;
  end if;

  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ── Admin command: grant or revoke a role in the admin's own market. ──

create or replace function public.set_market_role(
  p_user_id uuid,
  p_role public.app_role,
  p_grant boolean,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_market_id uuid;
begin
  select market_id into v_market_id from public.profiles where id = p_user_id;
  if v_market_id is null then
    raise exception 'User has no market' using errcode = 'P0002';
  end if;
  if not public.has_market_role(v_market_id, 'admin') then
    raise exception 'Only an admin of this market can change roles' using errcode = '42501';
  end if;
  if p_user_id = (select auth.uid()) and p_role = 'admin' and not p_grant then
    raise exception 'Admins cannot remove their own admin role' using errcode = '42501';
  end if;
  if coalesce(length(trim(p_reason)), 0) < 3 then
    raise exception 'A reason is required' using errcode = '22023';
  end if;

  if p_grant then
    insert into public.market_roles (user_id, market_id, role, granted_by)
    values (p_user_id, v_market_id, p_role, (select auth.uid()))
    on conflict do nothing;
  else
    delete from public.market_roles
    where user_id = p_user_id and market_id = v_market_id and role = p_role;
  end if;

  insert into public.audit_logs (market_id, actor_id, action, entity, entity_id, reason, data)
  values (v_market_id, (select auth.uid()),
          case when p_grant then 'role.grant' else 'role.revoke' end,
          'market_roles', p_user_id::text, p_reason,
          jsonb_build_object('role', p_role));
end;
$$;

revoke all on function public.set_market_role(uuid, public.app_role, boolean, text) from public;
grant execute on function public.set_market_role(uuid, public.app_role, boolean, text) to authenticated;

-- ── Row Level Security ──

alter table public.profiles enable row level security;
alter table public.market_roles enable row level security;
alter table public.audit_logs enable row level security;

create policy "Users read their own profile"
on public.profiles for select to authenticated
using (id = (select auth.uid()));

create policy "Admins read profiles in their market"
on public.profiles for select to authenticated
using (market_id is not null and public.has_market_role(market_id, 'admin'));

create policy "Users update their own profile"
on public.profiles for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

create policy "Users read their own roles"
on public.market_roles for select to authenticated
using (user_id = (select auth.uid()));

create policy "Admins read roles in their market"
on public.market_roles for select to authenticated
using (public.has_market_role(market_id, 'admin'));

create policy "Admins read audit logs in their market"
on public.audit_logs for select to authenticated
using (market_id is not null and public.has_market_role(market_id, 'admin'));

-- Column-level privileges: users may only edit their name and phone.
-- Roles and audit logs change only through SECURITY DEFINER functions.
revoke all on public.profiles, public.market_roles, public.audit_logs from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;
grant select on public.market_roles to authenticated;
grant select on public.audit_logs to authenticated;
