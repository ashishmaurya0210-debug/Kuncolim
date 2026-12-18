-- Development data only. Never run against production.

insert into public.markets (name, slug, timezone, allowed_email_domains, settings)
values (
  'NIT Goa',
  'nit-goa',
  'Asia/Kolkata',
  '{}', -- P1 pending: student email domain(s)
  jsonb_build_object(
    'max_sellers_per_category', 1,
    'booking_days', 2,
    'min_cutoff_gap_minutes', 30,
    'max_rollovers', 1,
    'max_active_orders_per_student', 5,
    'seller_decision_minutes', 30,
    'default_short_run_decision', 'move',
    'otp_max_attempts', 5,
    'no_show_wait_minutes', 30,
    'no_show_block_count', 2,
    'no_show_window_days', 30,
    'complaint_window_hours', 48
  )
)
on conflict (slug) do nothing;
