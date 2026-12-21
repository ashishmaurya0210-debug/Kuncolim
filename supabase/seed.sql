-- Development data only. Never run against production.
-- Catalogue, sellers, restaurants and runs are added in later phases
-- (brief §24: one campus, four Mart shops, three restaurants, several runs).

insert into public.markets (name, slug, timezone, allowed_email_domains, settings)
values (
  'NIT Goa',
  'nit-goa',
  'Asia/Kolkata',
  '{}', -- P1 pending: student email domain(s)
  jsonb_build_object(
    'max_mart_sellers_per_department', 1,
    'booking_days', 2,
    'min_cutoff_gap_minutes', 30,
    'max_rollovers', 1,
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
