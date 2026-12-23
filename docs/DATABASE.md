# Database — Kuncolim (Supabase PostgreSQL)

Conventions: `uuid` ids, money in **paise** (`bigint`, check ≥ 0), `timestamptz` stored in UTC and shown in Asia/Kolkata, `market_id` on every market-owned table with composite foreign keys so a child can never point at another market's parent. RLS on every exposed table. Rows referenced by orders or money are deactivated, never deleted.

Migrations land phase by phase; this document is the target schema (brief §16).

## Identity

| Table                | Purpose / key columns                                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------------------- |
| `markets` ✅         | name, slug, timezone, allowed_email_domains, settings (jsonb ⚙️), active, **launch_at, cod_only_until** |
| `profiles`           | id = auth.users.id, market_id, full_name, phone                                                         |
| `market_roles`       | user_id, market_id, role (`student`/`seller`/`admin`); unique (user, market, role)                      |
| `seller_memberships` | user_id, seller_id, market_id, role (`owner`/`staff`)                                                   |

## Catalogue

| Table                                 | Purpose / key columns                                                                                                                                            |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sellers`                             | market_id, kind (`mart`/`restaurant`), name, slug, image, location, rating, distance_m, phone, fssai_number, status, is_open                                     |
| `departments`                         | market_id, name (Groceries, Fruit, Stationery, Healthcare), slug, sort                                                                                           |
| `pilot_assignments`                   | market_id, department_id, seller_id, active — **partial unique (department) where active** enforces one active Mart seller                                       |
| `categories`                          | market_id, seller_id or department_id, name, slug, sort (Mart sidebar subcategories)                                                                             |
| `menu_tags`                           | market_id, name, slug, illustration, image_url (Pizza, Burgers, Veg…)                                                                                            |
| `products`                            | market_id, seller_id, category_id, name, description, pack_size, image_path, price_paise, barcode (unique per seller), is_popular, dietary (veg/non-veg), active |
| `product_menu_tags`                   | product_id, menu_tag_id                                                                                                                                          |
| `item_options` / `item_option_values` | sizes and extras with price deltas, min/max selections                                                                                                           |
| `inventory`                           | product_id, stock_mode (`tracked`/`simple`), on_hand, reserved, approved, is_available — checks keep every quantity ≥ 0 and reserved+approved ≤ on_hand          |
| `stock_reservations`                  | suborder_item_id, product_id, quantity, status (`held`/`approved`/`released`/`consumed`), expires_at                                                             |
| `saved_items`                         | user_id, product_id                                                                                                                                              |

## Scheduling

| Table                      | Purpose / key columns                                                                                                                                                                      |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `drop_points`              | market_id, name, sort_order, active — **built** (Hostel Gate 1, Hostel Gate 2); shown in the header pickup selector                                                                        |
| `run_schedules`            | seller_id, days_of_week (ISO 1=Mon), cutoff_time, delivery_start, delivery_end, min_value_paise, active — **built**; edited only through `save_run_schedule`                               |
| `run_schedule_drop_points` | schedule_id, drop_point_id                                                                                                                                                                 |
| `delivery_runs`            | market_id, seller_id, schedule_id, run_date (unique with schedule), cutoff_at, delivery_start_at, delivery_end_at, min_value_paise, confirmed_value_paise, status, decision, decided_by/at |
| `run_drop_points`          | run_id, drop_point_id                                                                                                                                                                      |

## Purchases

| Table                 | Purpose / key columns                                                                                                                                                                                |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `carts`, `cart_items` | user, product, quantity, selected option values, restaurant constraint                                                                                                                               |
| `orders`              | market_id, student_id, order_number, checkout_request_id (unique per student), status summary, totals, policy_version_id, coupon_id                                                                  |
| `suborders`           | order_id, seller_id, run_id, drop_point_id, fallback (`move`/`cancel`), code (`KN330-1`, unique), status, gross/discount/net/advance/cod paise, rollover_count, approved_at, food_cancel_deadline_at |
| `order_items`         | suborder_id, product_id, name/price snapshot, options snapshot, quantity, line totals, status (`active`/`removed`)                                                                                   |
| `suborder_events`     | status history with actor and reason                                                                                                                                                                 |

## Payments and money

| Table                 | Purpose / key columns                                                                   |
| --------------------- | --------------------------------------------------------------------------------------- |
| `payment_attempts`    | order_id, provider, provider_order_id, provider_payment_id, amount, status, captured_at |
| `payment_allocations` | payment_attempt_id, suborder_id, amount, captured / refunded / transferred amounts      |
| `refunds`             | allocation_id, amount, reason, provider_refund_id, status, idempotency key              |
| `seller_transfers`    | allocation_id, seller_id, amount, provider_transfer_id, status, idempotency key         |
| `reversals`           | transfer_id, amount, status                                                             |
| `ledger_entries`      | double-entry style record of every money movement, linked to suborder and source event  |
| `webhook_events`      | provider, event_id (unique), type, payload hash, processed_at                           |

## Policy and offers

| Table                | Purpose / key columns                                                                                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `policy_versions`    | market_id, kind (`food_advance`/`nonfood_advance`/`cancellation`), parameters jsonb, effective_from; immutable                                                      |
| `customer_events`    | user_id, suborder_id, kind (collected, free_cancel, late_cancel, verified_no_show), excluded flag                                                                   |
| `quality_snapshots`  | user_id, computed score, inputs, policy_version_id                                                                                                                  |
| `coupons`            | market_id, code, kind, value, max_discount, eligible categories/sellers, starts/ends, per-user limit, budget, funded_by                                             |
| `coupon_redemptions` | coupon_id, order_id, user_id, allocations per suborder, status                                                                                                      |
| `ads`                | **built**: market_id, placement (`mart`/`food`), title, subtitle, cta_label, link_path (internal only), image_url, active, starts/ends — admin-only writes, audited |

## Operations

| Table                | Purpose / key columns                                                                                 |
| -------------------- | ----------------------------------------------------------------------------------------------------- |
| `pickup_credentials` | suborder_id, pin_hmac, status (`active`/`consumed`/`revoked`), expires_at, failed_attempts            |
| `pickup_attempts`    | credential_id, seller user, success, created_at (no PIN stored)                                       |
| `notifications`      | user_id, type, title, body, data, read_at                                                             |
| `complaints`         | suborder_id, user_id, message, status, resolution                                                     |
| `audit_logs`         | actor, market, action, entity, before/after, reason                                                   |
| `jobs`               | kind, unique key, run_at, status, attempts, last_error — durable work (deadlines, transfers, refunds) |

## Built in Phase 4

- Tables: `run_schedules`, `run_schedule_drop_points`, `delivery_runs` (status `open`/`cancelled`/`completed`; Phase 5 adds the decision states), `run_drop_points`, `orders`, `suborders`, `order_items` (with `reserved_qty`), `suborder_events`, `pickup_credentials` (version, status, failed attempts; no client access). Stock is reserved on `inventory.reserved` per order item (`stock_reservations` not needed yet).
- Functions: `save_run_schedule`, `place_order`, `cancel_suborder`, `get_my_pin`, `admin_save_drop_point`, `admin_set_delivery_settings`, `get_delivery_settings`; private `ensure_runs`, `ensure_runs_all` (pg_cron `kuncolim-ensure-runs`, 18:35 UTC = 00:05 IST), `pickup_pin`, `can_see_suborder`.
- Grants: clients get only SELECT on these tables (runs and run gates also for anon); every write goes through the functions above.

## Built in Phase 5

- Run statuses `open` → `awaiting_decision` (closed at the order-by time, total snapshotted) → `confirmed` / `moved` / `cancelled` → `completed`. pg_cron `kuncolim-close-runs` runs `private.close_due_runs_all()` every minute; `close_due_runs_now()` does the same on demand.
- Columns: `suborders` (free_cancel_until, cancel_kind, cancel_reason, approved_at, changed_by_shop_at, seller_moved_into_run_id, student_reschedule_count, reschedule_notice, ready_at, collected_at, cod_collected_paise, no-show report and verdict, seller_failure), `order_items.approved_qty`, `delivery_runs` (snapshot, decision, decided via/by/at, closed_at), `run_drop_points.arrived_at`, `products.perishable`, `profiles.is_test`. Table `seller_requests` (kind, target, reason, status, decided by/at, note).
- Functions (all `security definer`, `search_path = ''`, permission checks inside, row locks in a fixed order: the order's run, later runs, sub-orders, then PIN credentials and stock):
  - student: `get_my_order_options`, `student_cancel_suborder`, `reschedule_suborder`;
  - seller: `decide_run`, `seller_mark_arrived`, `check_pickup`, `complete_pickup`, `report_no_show`, `seller_request`, `set_product_availability`, `set_product_perishable`;
  - admin: `decide_run` (with a reason), `admin_decide_request`, `admin_resolve_no_show`, `admin_reset_pickup_pin`, `admin_cancel_suborder`, `admin_save_market_settings`, `admin_locked_pins`, `admin_student_behaviour`, `admin_pilot_metrics`;
  - private helpers: `close_run`, `next_eligible_run`, `cancel_suborder_core`, `recalc_suborder`, `release_stock`, `rotate_pin`, `revoke_pin`, `settle_order`, `settle_run`, `pickup_attempt`, `student_options`, `market_today`.
- Pickup functions return a status (`ok`, `wrong_pin`, `locked`, `not_arrived`, `expired`, `already_collected`, …) instead of raising, so failed tries are kept. A PIN rotates by bumping the credential version (reschedule, shop move, admin reset).
- Deprecated, kept for the live Phase 4 site until this deploy: `cancel_suborder(uuid, text)` (free or no-fault only) and `admin_set_delivery_settings`. Drop in Phase 6.

## Server commands (SQL functions, transactional)

`quote_cart`, `place_order`, `confirm_payment`, `expire_holds`, `approve_suborder`, `cancel_suborder`, `mark_unavailable`, `create_runs`, `process_cutoffs`, `decide_run`, `process_food_deadlines`, `verify_pickup`, `record_webhook_event`.

## Integrity checks (brief §16)

Unique keys per schedule occurrence, provider event and logical money operation; no negative stock; no duplicate collection; no cross-market references; advance + COD = net on every suborder.
