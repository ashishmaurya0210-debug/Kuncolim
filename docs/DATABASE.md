# Database — Kuncolim v1

PostgreSQL on Supabase. Money in paise (`bigint`), times in `timestamptz`, ids `uuid`.

## Tables

### Identity and market

| Table           | Key columns                                                                    | Notes                                       |
| --------------- | ------------------------------------------------------------------------------ | ------------------------------------------- |
| `markets`       | id, name, slug, timezone, allowed_email_domains text[], settings jsonb, active | settings hold ⚙️ values from BUSINESS_RULES |
| `profiles`      | id (= auth.users.id), market_id, full_name, phone, created_at                  |                                             |
| `user_roles`    | user_id, market_id, role (`student`/`seller`/`admin`)                          | unique (user_id, market_id, role)           |
| `student_flags` | user_id, no_show_count_30d, blocked_at, blocked_reason                         | maintained by functions                     |

### Catalogue

| Table                 | Key columns                                                                                                                                                   | Notes                                            |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `sellers`             | id, market_id, owner_user_id, shop_name, phone, address, fssai_number, status (`invited`/`active`/`suspended`), is_open                                       |                                                  |
| `categories`          | id, market_id, name, slug, sort_order, active                                                                                                                 | unique (market_id, slug)                         |
| `seller_categories`   | seller_id, category_id, market_id, active                                                                                                                     | trigger enforces `max_sellers_per_category`      |
| `products`            | id, seller_id, category_id, name, description, barcode, image_path, price_paise, unit_label, stock_mode (`tracked`/`simple`), stock_qty, is_available, active | check stock_qty ≥ 0; unique (seller_id, barcode) |
| `inventory_movements` | id, product_id, delta, reason, suborder_id, actor_id, created_at                                                                                              | audit trail for stock                            |

### Runs

| Table           | Key columns                                                                                                                                                              | Notes                                               |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| `drop_points`   | id, market_id, name, description, active                                                                                                                                 |                                                     |
| `run_schedules` | id, seller_id, drop_point_id, days_of_week int[], cutoff_time, delivery_time, min_value_paise, active                                                                    |                                                     |
| `delivery_runs` | id, market_id, seller_id, schedule_id, run_date, drop_point_id, cutoff_at, delivery_at, min_value_paise, committed_value_paise, status, decision, decided_by, decided_at | unique (schedule_id, run_date); check committed ≥ 0 |

### Orders

| Table          | Key columns                                                                                                                                                           | Notes                                      |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `carts`        | user_id (pk), updated_at                                                                                                                                              |                                            |
| `cart_items`   | user_id, product_id, quantity                                                                                                                                         | unique (user_id, product_id); quantity > 0 |
| `orders`       | id, market_id, student_id, order_number, idempotency_key, allow_rollover, total_paise, created_at                                                                     | unique (student_id, idempotency_key)       |
| `suborders`    | id, order_id, seller_id, run_id, status, subtotal_paise, otp_hash, otp_attempts, rollover_count, payment_status, payment_method, amount_collected_paise, delivered_at |                                            |
| `order_items`  | id, suborder_id, product_id, product_name, unit_price_paise, quantity, line_total_paise, status (`active`/`removed`)                                                  | snapshot of name and price                 |
| `order_events` | id, suborder_id, from_status, to_status, actor_id, reason, created_at                                                                                                 | full history                               |

### Operations

| Table           | Key columns                                                           | Notes                     |
| --------------- | --------------------------------------------------------------------- | ------------------------- |
| `notifications` | id, user_id, type, title, body, data jsonb, read_at, email_status     |                           |
| `complaints`    | id, suborder_id, student_id, message, status, resolution, resolved_by |                           |
| `audit_logs`    | id, actor_id, action, entity, entity_id, data jsonb, created_at       |                           |
| `job_locks`     | job_name, run_key, finished_at                                        | idempotency for cron jobs |

## Key constraints

- `products.stock_qty >= 0` and `delivery_runs.committed_value_paise >= 0`.
- One run per schedule per date.
- One active seller per category per market while the setting is 1 (trigger).
- Products, runs and sellers are deactivated, never deleted, once referenced by orders.

## Critical SQL functions

| Function                                                     | Purpose                                                                                                        |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `place_order(idempotency_key, drop choices, allow_rollover)` | Reads cart, locks products and runs, reserves stock, creates order, suborders, items, OTPs, updates run totals |
| `cancel_suborder(suborder_id)`                               | Before cutoff only; releases stock, updates run total                                                          |
| `create_runs_from_schedules()`                               | Idempotent; creates runs for the booking window                                                                |
| `process_run_cutoffs()`                                      | Idempotent; sets `qualified`/`short`/`cancelled`                                                               |
| `decide_short_run(run_id, decision)`                         | Deliver anyway or move to next run                                                                             |
| `mark_product_unavailable(product_id)`                       | Removes item from open suborders, recalculates totals, notifies                                                |
| `verify_handover(suborder_id, otp, payment)`                 | OTP check with attempt limit; records payment                                                                  |

## ER diagram

```mermaid
erDiagram
  markets ||--o{ profiles : has
  markets ||--o{ categories : has
  markets ||--o{ sellers : has
  markets ||--o{ drop_points : has
  profiles ||--o{ user_roles : has
  sellers ||--o{ seller_categories : serves
  categories ||--o{ seller_categories : "served by"
  sellers ||--o{ products : sells
  categories ||--o{ products : groups
  products ||--o{ inventory_movements : logs
  sellers ||--o{ run_schedules : defines
  drop_points ||--o{ run_schedules : "delivers to"
  run_schedules ||--o{ delivery_runs : creates
  sellers ||--o{ delivery_runs : runs
  profiles ||--o{ orders : places
  orders ||--|{ suborders : "split into"
  delivery_runs ||--o{ suborders : contains
  suborders ||--|{ order_items : contains
  products ||--o{ order_items : "snapshot of"
  suborders ||--o{ order_events : history
  suborders ||--o{ complaints : about
  profiles ||--o{ notifications : receives
```
