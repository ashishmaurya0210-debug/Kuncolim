-- Phase 5 (2/4): fulfilment schema — cancellation record, moves and reschedules, run decisions,
-- arrival and pickup, no-shows, seller requests, perishable products, test accounts.
-- BUSINESS_RULES R7–R9, R12; DECISIONS D29–D39. Writes happen only through functions (3/4, 4/4).

-- ── Suborders ──
alter table public.suborders
  add column free_cancel_until          timestamptz,
  add column cancel_kind                text check (cancel_kind in
                                          ('free', 'late', 'after_order_by', 'no_reschedule', 'after_reschedule', 'no_fault')),
  add column cancel_minutes_before_cutoff int,
  add column approved_at                timestamptz,
  add column changed_by_shop_at         timestamptz,
  add column seller_moved_into_run_id   uuid,
  add column seller_moved_at            timestamptz,
  add column student_reschedule_count   smallint not null default 0 check (student_reschedule_count between 0 and 1),
  add column rescheduled_at             timestamptz,
  add column rescheduled_from_run_id    uuid,
  add column reschedule_notice          text check (reschedule_notice in
                                          ('before_order_by', 'after_order_by', 'after_decision', 'after_arrival')),
  add column ready_at                   timestamptz,
  add column collected_at               timestamptz,
  add column cod_collected_paise        bigint check (cod_collected_paise >= 0),
  add column no_show_reported_at        timestamptz,
  add column no_show_note               text check (no_show_note is null or length(no_show_note) <= 300),
  add column no_show_verdict            text check (no_show_verdict in ('confirmed', 'rejected')),
  add column no_show_verdict_at         timestamptz,
  add column seller_failure             boolean not null default false,
  add foreign key (seller_moved_into_run_id, seller_id) references public.delivery_runs (id, seller_id),
  add foreign key (rescheduled_from_run_id, seller_id) references public.delivery_runs (id, seller_id);

-- Earlier cancellations were all free student cancellations before the order-by time (Phase 4 rule).
update public.suborders set cancel_kind = 'free' where status = 'cancelled' and cancel_kind is null;
-- Free-cancellation deadline for orders placed before this phase (R9.1 defaults: 30 min / 2 min).
update public.suborders s
set free_cancel_until = greatest(r.cutoff_at - interval '30 minutes',
                                 least(s.created_at + interval '2 minutes', r.cutoff_at))
from public.delivery_runs r
where r.id = s.run_id and s.free_cancel_until is null;

alter table public.suborders
  alter column free_cancel_until set not null,
  add check ((status = 'cancelled') = (cancel_kind is not null)),
  add check (status <> 'collected' or (collected_at is not null and cod_collected_paise is not null)),
  add check (student_reschedule_count = 0 or rescheduled_at is not null),
  add check (status <> 'no_show' or no_show_verdict = 'confirmed');

-- Free-cancellation deadline, set by the server when a suborder is placed (R9.1). Never changed later.
create or replace function private.suborder_set_free_cancel()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_cutoff  timestamptz;
  v_window  int;
  v_mistake int;
begin
  select r.cutoff_at,
         coalesce((m.settings ->> 'late_cancel_window_minutes')::int, 30),
         coalesce((m.settings ->> 'mistake_window_minutes')::int, 2)
  into v_cutoff, v_window, v_mistake
  from public.delivery_runs r join public.markets m on m.id = r.market_id
  where r.id = new.run_id;
  new.free_cancel_until := greatest(v_cutoff - make_interval(mins => v_window),
                                    least(now() + make_interval(mins => v_mistake), v_cutoff));
  return new;
end $$;
revoke execute on function private.suborder_set_free_cancel() from public, anon, authenticated;
create trigger suborders_free_cancel before insert on public.suborders
for each row execute function private.suborder_set_free_cancel();

-- ── Order items: approved quantity (committed at the run decision, R7.3) ──
alter table public.order_items
  add column approved_qty int not null default 0 check (approved_qty >= 0),
  add check (reserved_qty + approved_qty <= quantity);

-- ── Runs: closing snapshot and decision (R8.2) ──
alter table public.delivery_runs
  add column closed_at             timestamptz,
  add column total_at_cutoff_paise bigint check (total_at_cutoff_paise >= 0),
  add column must_go               boolean,
  add column decision              text check (decision in ('pack', 'deliver_anyway', 'move')),
  add column decided_at            timestamptz,
  add column decided_via           text check (decided_via in ('seller', 'admin')),
  add column completed_at          timestamptz;
create index delivery_runs_due_idx on public.delivery_runs (cutoff_at) where status = 'open';

-- Arrival of the seller at each pickup point of a run (R8.6, no-show evidence R8.8).
alter table public.run_drop_points add column arrived_at timestamptz;

-- ── Products: perishable (R7.6). Sellers set it with their other product fields. ──
alter table public.products add column perishable boolean not null default false;
grant insert (perishable) on public.products to authenticated;
grant update (perishable) on public.products to authenticated;

-- ── Profiles: test accounts are excluded from behaviour records and metrics (R12.1) ──
alter table public.profiles add column is_test boolean not null default false;

-- ── Availability now changes only through set_product_availability (R7.4 preview + removal) ──
revoke update (is_available) on public.inventory from authenticated;

-- ── Seller requests: cancel an order or a run, or report approved stock that can't be supplied ──
create table public.seller_requests (
  id            uuid primary key default gen_random_uuid(),
  market_id     uuid not null references public.markets (id),
  seller_id     uuid not null,
  kind          text not null check (kind in ('cancel_order', 'cancel_run', 'cant_supply')),
  run_id        uuid,
  suborder_id   uuid,
  order_item_id uuid references public.order_items (id),
  reason        text not null check (length(btrim(reason)) between 3 and 300),
  status        text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  requested_by  uuid references auth.users (id) on delete set null,
  requested_at  timestamptz not null default now(),
  decided_at    timestamptz,
  admin_note    text check (admin_note is null or length(admin_note) <= 300),
  check ((kind = 'cancel_run' and run_id is not null and suborder_id is null and order_item_id is null)
      or (kind = 'cancel_order' and suborder_id is not null and order_item_id is null)
      or (kind = 'cant_supply' and suborder_id is not null and order_item_id is not null)),
  foreign key (seller_id, market_id) references public.sellers (id, market_id),
  foreign key (run_id, seller_id) references public.delivery_runs (id, seller_id),
  foreign key (suborder_id, market_id) references public.suborders (id, market_id)
);
create unique index seller_requests_one_pending on public.seller_requests
  (kind, coalesce(suborder_id, run_id), coalesce(order_item_id, suborder_id, run_id)) where status = 'pending';
create index seller_requests_pending_idx on public.seller_requests (market_id, requested_at) where status = 'pending';

alter table public.seller_requests enable row level security;
grant select on public.seller_requests to authenticated;
create policy "Shop members and admins read requests" on public.seller_requests for select to authenticated
using (private.is_seller_member(seller_id) or private.is_market_admin(market_id));

-- ── New settings (admin-editable, R9.1, R7.6) ──
update public.markets
set settings = jsonb_build_object('late_cancel_window_minutes', 30, 'mistake_window_minutes', 2,
                                  'perishable_max_days', 1) || settings;
