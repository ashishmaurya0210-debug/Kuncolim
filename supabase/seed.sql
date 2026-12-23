-- Development data only. Never run against production.
-- Catalogue: see supabase/seed_catalogue.sql (fictional shops; prices are test data).

insert into public.markets (name, slug, timezone, allowed_email_domains, settings)
values (
  'NIT Goa',
  'nit-goa',
  'Asia/Kolkata',
  array['nitgoa.ac.in'],
  jsonb_build_object(
    'max_mart_sellers_per_department', 1,
    'booking_days', 2,
    'min_cutoff_gap_minutes', 30,
    'max_rollovers', 1,
    'late_cancel_window_minutes', 30,
    'mistake_window_minutes', 2,
    'perishable_max_days', 1,
    'seller_decision_minutes', null,
    'payment_hold_minutes', 15,
    'food_free_cancel_seconds', 420,
    'food_advance_bps', null,
    'food_advance_min_paise', null,
    'food_cutoff_buffer_minutes', null,
    'pickup_pin_max_attempts', 5,
    'complaint_window_hours', 48
  )
)
on conflict (slug) do nothing;

-- Pickup points shown in the header (admins can add more).
insert into public.drop_points (market_id, name, sort_order)
select id, v.name, v.ord from public.markets m, (values ('Hostel Gate 1', 1), ('Hostel Gate 2', 2)) v(name, ord)
where m.slug = 'nit-goa' on conflict (market_id, name) do nothing;

-- Dev test accounts (created in Auth; see docs/TESTING.md) are left out of behaviour records
-- and pilot metrics (R12.1).
update public.profiles set is_test = true where email like '%@kuncolim.test';
