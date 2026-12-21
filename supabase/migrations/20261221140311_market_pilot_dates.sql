-- Brief v2.1 §11: the pilot phase belongs to the market.
-- Mart is 100% COD from launch until cod_only_until (at most 15 days).
alter table public.markets
  add column launch_at      timestamptz,
  add column cod_only_until timestamptz,
  add constraint markets_cod_only_window check (
    cod_only_until is null
    or (launch_at is not null
        and cod_only_until >= launch_at
        and cod_only_until <= launch_at + interval '15 days')
  );

comment on column public.markets.launch_at is 'When the market opens for orders. Null = not launched.';
comment on column public.markets.cod_only_until is 'End of the COD-only pilot for non-food (max 15 days after launch).';

-- Public may read the launch window (shown on checkout terms).
grant select (launch_at, cod_only_until) on public.markets to anon, authenticated;

-- Replace v1 settings keys with the v2.1 operating settings. Open decisions stay null.
update public.markets
set settings = jsonb_build_object(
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
where slug = 'nit-goa';
