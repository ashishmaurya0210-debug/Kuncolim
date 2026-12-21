-- Admin adds a shop and (for Mart) its department in one transaction.
-- A department that already has an active shop raises unique_violation and nothing is saved.
create or replace function public.admin_create_seller(
  p_name text,
  p_kind public.seller_kind,
  p_department_id uuid,
  p_location_label text,
  p_distance_m int,
  p_illustration text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_market uuid;
  v_id uuid;
  v_base text;
begin
  select market_id into v_market from public.profiles where id = (select auth.uid());
  if v_market is null or not private.has_market_role(v_market, 'admin') then
    raise exception 'Only admins can add shops' using errcode = '42501';
  end if;
  if p_kind = 'mart' and p_department_id is null then
    raise exception 'A Mart shop needs a department' using errcode = '22023';
  end if;

  v_base := trim(both '-' from regexp_replace(lower(p_name), '[^a-z0-9]+', '-', 'g'));
  if v_base = '' then v_base := 'shop'; end if;
  v_base := left(v_base, 40);

  insert into public.sellers (market_id, kind, name, slug, location_label, distance_m, illustration, status)
  values (v_market, p_kind, trim(p_name),
          case when exists (select 1 from public.sellers where market_id = v_market and slug = v_base)
               then v_base || '-' || substr(md5(random()::text), 1, 4) else v_base end,
          nullif(trim(p_location_label), ''), p_distance_m, nullif(trim(p_illustration), ''), 'invited')
  returning id into v_id;

  if p_kind = 'mart' then
    insert into public.department_assignments (market_id, department_id, seller_id, created_by)
    values (v_market, p_department_id, v_id, (select auth.uid()));
  end if;

  insert into public.audit_logs (market_id, actor_id, action, entity, entity_id, reason, data)
  values (v_market, (select auth.uid()), 'seller.create', 'sellers', v_id::text, 'Added shop',
          jsonb_build_object('name', p_name, 'kind', p_kind, 'department_id', p_department_id));
  return v_id;
end;
$$;
revoke all on function public.admin_create_seller(text, public.seller_kind, uuid, text, int, text) from public, anon;
grant execute on function public.admin_create_seller(text, public.seller_kind, uuid, text, int, text) to authenticated;
