-- Signed-out shoppers must be able to browse. Policies evaluated for anon may only
-- call helpers anon can execute.
grant usage on schema private to anon;

drop policy "Assignments are public" on public.department_assignments;
create policy "Active assignments are public" on public.department_assignments
for select to anon, authenticated using (active);
create policy "Admins see all assignments" on public.department_assignments
for select to authenticated using (private.is_market_admin(market_id));
