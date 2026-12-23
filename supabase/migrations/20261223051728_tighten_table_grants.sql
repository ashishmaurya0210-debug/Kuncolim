-- Phase 4 follow-up: remove Supabase's default full grants on tables created in the
-- storefront and Phase 4 migrations, then grant only what the app uses. Row security
-- already hides rows; this is the second layer the earlier phases have.

-- Delivery schedules and runs
revoke all on public.run_schedules, public.run_schedule_drop_points,
              public.delivery_runs, public.run_drop_points from anon, authenticated;
grant select on public.run_schedules, public.run_schedule_drop_points to authenticated;
grant select on public.delivery_runs, public.run_drop_points to anon, authenticated;

-- Orders (writes only through place_order / cancel_suborder)
revoke all on public.orders, public.suborders, public.order_items, public.suborder_events,
              public.pickup_credentials from anon, authenticated;
grant select on public.orders, public.suborders, public.order_items, public.suborder_events to authenticated;

-- Pickup points (as intended in the storefront migration)
revoke all on public.drop_points from anon, authenticated;
grant select on public.drop_points to anon, authenticated;
grant insert (market_id, name, sort_order, active) on public.drop_points to authenticated;
grant update (name, sort_order, active) on public.drop_points to authenticated;

-- Ads (as intended in the storefront migration)
revoke all on public.ads from anon, authenticated;
grant select (id, market_id, placement, title, subtitle, cta_label, link_path, image_url,
  active, starts_at, ends_at, sort_order) on public.ads to anon, authenticated;
grant select (created_by, created_at, updated_at) on public.ads to authenticated;
grant insert (market_id, placement, title, subtitle, cta_label, link_path, image_url, active,
  starts_at, ends_at, sort_order) on public.ads to authenticated;
grant update (placement, title, subtitle, cta_label, link_path, image_url, active, starts_at,
  ends_at, sort_order) on public.ads to authenticated;
grant delete on public.ads to authenticated;

-- Sequences are used only inside security-definer functions.
revoke all on sequence public.order_number_seq, public.suborder_events_id_seq,
                       public.audit_logs_id_seq from anon, authenticated;

-- New tables and sequences made by migrations start with no client grants;
-- each migration grants what it needs.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
