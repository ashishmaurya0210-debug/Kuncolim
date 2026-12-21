-- Sign-up pre-check: is this email's domain accepted by the market?
-- Returns only a boolean, so the allowed-domain list itself stays private.
create or replace function public.is_student_email_allowed(p_market_slug text, p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.markets m
    where m.slug = p_market_slug
      and m.active
      and lower(split_part(trim(p_email), '@', 2)) = any (m.allowed_email_domains)
  );
$$;

revoke all on function public.is_student_email_allowed(text, text) from public;
grant execute on function public.is_student_email_allowed(text, text) to anon, authenticated;
