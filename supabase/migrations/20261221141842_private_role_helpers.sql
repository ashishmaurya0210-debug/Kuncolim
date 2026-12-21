-- Internal helpers live in a schema the API does not expose.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

alter function public.has_market_role(uuid, public.app_role) set schema private;
alter function public.handle_new_user() set schema private;

-- Supabase grants EXECUTE to anon/authenticated on new functions by default.
revoke execute on function private.has_market_role(uuid, public.app_role) from public, anon;
grant execute on function private.has_market_role(uuid, public.app_role) to authenticated;
revoke execute on function private.handle_new_user() from public, anon, authenticated;

-- Admin RPC: signed-in only; the function checks the admin role itself.
revoke execute on function public.set_market_role(uuid, public.app_role, boolean, text) from public, anon;
grant execute on function public.set_market_role(uuid, public.app_role, boolean, text) to authenticated;

-- set_market_role calls the helper by its new name.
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
  if not private.has_market_role(v_market_id, 'admin') then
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
