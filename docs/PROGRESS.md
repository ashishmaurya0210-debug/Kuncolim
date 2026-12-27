# Progress

| Phase              | Status          | Notes                                   |
| ------------------ | --------------- | --------------------------------------- |
| 0 Planning         | ✅ Merged (#1)  | Brief v2.1                              |
| 1 Foundation       | ✅ Merged (#1)  | Cloudflare Workers, themes, pilot dates |
| 2 Accounts & roles | ✅ Merged (#2)  | P1 resolved (D17)                       |
| 3 Catalogue        | ✅ Merged (#3)  | Includes the 22 Dec storefront redesign |
| 4 Runs & checkout  | ✅ Merged (#9)  | Mart COD checkout; food waits for P6    |
| 5 Fulfilment       | ✅ Merged (#10) | Decisions, reschedule, PIN pickup       |
| 6–8                | ⏳              | See `ROADMAP.md`                        |

## After Phase 5

- **Closed shop takes no new cart items** (R3.4, D40): `cart_add` refuses a closed shop's products and `cart_set_quantity` refuses increases (lowering and removing still work). Cards and the dish page say _Shop closed_ instead of Add; the cart marks the shop closed and disables +. Migration `20261224035129_cart_closed_shop` (applied to `kuncolim-dev`). Tests: `tests/db/cart_closed_shop.sql` passes, `catalogue_rls.sql` still passes, `tests/e2e/closed_shop.py` 11/11.
- **Seller Orders page order** (24 Dec): today's and upcoming deliveries come first (soonest first); finished and cancelled deliveries are folded away. Grouping in `groupSellerRuns` with unit tests.
- **Seller Orders: today and upcoming, History, newest first** (D41, owner 24 Dec): _Orders_ shows only today's and upcoming deliveries (orders placed after today's order-by time belong to tomorrow's delivery, so upcoming stays). Earlier days moved to **History** (`/seller/orders/history`, a switch at the top): a week per page, newest day first, each delivery with its outcome (completed, moved, cancelled, or _not collected / not decided — the admin resolves it_), counts, cash taken and every order with its items; cancelled orders folded. If earlier orders were never handed over, a note on Orders links to History (this replaces the _Not collected_ list). Every order list is **newest first** — by when the order joined the delivery (placed, moved in by the shop, or rescheduled), ties by code (`newestFirst`). A delivery waiting for a decision now lists its orders and items under the decision buttons, with a link to the packing list. An earlier day's delivery page shows its outcome and a note instead of "pack and deliver"; it still shows the packing steps (only _Ask to cancel_ matters there). Tests: unit (grouping, newest first, History summary, `addDays`), `tests/e2e/seller_orders.py`.
- **Speed pass** (24 Dec): the Worker runs next to the Mumbai database (`placement.region = "aws:ap-south-1"` in `wrangler.jsonc`). Shared lookups (signed-in user, market, cart, pickup points, saved items, departments, the seller's shop) run once per request with React `cache()` and are fetched together; the cart is read by the signed-in id at the same time as the profile; the market row is kept for 5 minutes per server instance. Pages close a due delivery on load only when one of theirs is actually due (Pickup and Exceptions rely on the minute job). Loading screens (`loading.tsx`) on department, Food Court, saved, cart, checkout, orders, seller Orders/Pickup/Schedule and admin pages — not on pages that redirect (`/`, `/mart`, `/seller`, Inventory barcode lookup, login), so their redirects stay on the server. Measured signed in from a US test machine (each database trip ≈ 0.3 s there): Groceries 16 → 10 database calls, 3.6–5.2 s → 1.2–1.8 s; cart 10 → 5, 2.0–2.9 s → 0.8–0.95 s; order page 11 → 6, 1.1–4.8 s → 0.9–1.1 s; seller Orders 14 → 7, 1.9–3.7 s → 1.4 s; Exceptions 16 → 9. A tap now shows the loading screen in about 0.1 s. Live after deploy (#13, signed out, from the US, median time to first byte): Groceries 2.54 → 0.61 s, Food Court 2.83 → 0.61 s, sign-in 1.88 → 0.70 s; Cloudflare reports `cf-placement: remote-BOM`. The header's Mart tab and logo now link straight to Mart's opening department (`martHomePath()`, the same rule as the `/mart` redirect), so a tap skips one server trip and shows the loading screen at once (0.60 s on the live site before; 0.07 s on the local build, like the other tabs). Not done: caching catalogue data across requests (needs a Cloudflare storage service — ask first).

- **Dashboard update** (25 Dec, owner's request, trial version): plainer seller and admin screens from our review and the outside dashboard review, plus its real bug fixes — pickup matched by point id, PIN hidden and cleared on a new code, a blank quantity no longer saved as 0, the shop switch shows failures, ad labels follow their dates, order options shown, Move preview and Back fixed. Admin: five menu groups, a **Today** page (needs action first, every shop's deliveries today, shops without an owner), **Needs action** ordered by urgency. No database change. The original is kept on branch `dashboard-original` (commit `67cafd5`); `docs/DASHBOARD_ORIGINAL.md` describes it and how to go back. The owner gives the final dashboard plan on 26 Dec. Tests: unit 97; `tests/e2e/dashboard_update.py`; the other browser tests updated for the new wording.
- **Mart delivery cards** (27 Dec, owner's request): the big green card is split in two. A slim card above the categories shows how much more the next delivery needs to reach its minimum ("₹X / ₹Y", its time and order-by time, or Minimum reached / Closed today) with a link to all times. The green card now lists up to four delivery times for the student's pickup point, each with its order-by time and its own progress; it sits under the Categories card on laptops and after the items on phones. No database change (same delivery query, now listing every open delivery). Tests: unit 102 (`deliverySlots`); new `tests/e2e/mart_delivery_cards.py`; storefront and Phase 4 tests point at the new cards.

## Phase 5 — what exists

- **Database** (5 migrations, `20261223162518` … `20261223171911`):
  - **Run close and decision.** pg_cron `kuncolim-close-runs` (every minute) closes runs at the order-by time with a total snapshot; pages also close due runs when they load. `decide_run`: _Confirm and pack_ at or above the minimum or when the run must go (food, or it holds an order the shop moved in); below it _Deliver anyway_ or _Move_ with a preview. Orders are approved at the decision. Move sends consenting orders once (`max_rollovers`) to the next eligible run with a new PIN and cancels the rest no-fault; it is refused when a consenting order has nowhere to go. Admins can record the shop's decision with a reason (audited).
  - **Student actions.** The free-cancellation deadline is stored when the order is placed (30 min before the order-by time, or 2 min after placing if later; never after the order-by time). `get_my_order_options`; `student_cancel_suborder` records the kind (free, late, after order-by, no reschedule possible, after reschedule, no fault) and asks again if the kind changed since the screen opened; `reschedule_suborder` (once per Mart order; perishables to the next day only; same items, prices and stock; new PIN; notice stage recorded). Shop-changed orders cancel no-fault.
  - **Pickup.** `seller_mark_arrived` per gate; `check_pickup` / `complete_pickup`: code + PIN, valid until midnight IST of the delivery day, 5 wrong tries lock it until an admin reset, the exact cash is confirmed, one handoff only, approved stock leaves the shelf at handoff.
  - **No-shows**: `report_no_show` (after the window, only at a gate where the shop arrived); `admin_resolve_no_show` (verify, or reject = closed no-fault; corrections later).
  - **Requests**: `seller_request` (cancel an order, cancel a whole delivery, can't supply an accepted item) → `admin_decide_request`.
  - **Unavailability**: `set_product_availability` previews, then removes the item from unapproved orders at a revised price and cancels emptied orders no-fault; accepted orders keep their stock. Direct `inventory.is_available` writes are revoked. `set_product_perishable`.
  - **Admin**: `admin_cancel_suborder`, `admin_reset_pickup_pin`, `admin_save_market_settings` (7 settings with ranges), `admin_locked_pins`, `admin_student_behaviour`, `admin_pilot_metrics`. `admin_save_drop_point` refuses to switch off a pickup point that open orders use.
  - New: `seller_requests`; order cancel kind, deadlines, approval, reschedule, arrival and no-show columns; run snapshot and decision columns; `run_drop_points.arrived_at`; `products.perishable`; `profiles.is_test` (test accounts left out of records and numbers); `order_items.approved_qty`.
- **Student**: order page shows "free until", a factual warning before any recorded cancellation, **Can't collect** (send a friend with code and PIN, reschedule once, cancel), notes when the shop moved the order, the student rescheduled it or an item was removed, and that the PIN works until midnight on the delivery day. Checkout fallback: "Move my order once to the shop's next delivery" / "Cancel this part (not counted against me)", with terms taken from the settings.
- **Seller**: Orders — decide closed deliveries (one tap at the minimum; Deliver anyway or Move with a preview below it); packing list per delivery (pick list, one bag per order grouped by gate, cash per gate); requests to cancel an order or a delivery, or report an accepted item can't be supplied. **Pickup** tab: Arrived per gate, code + PIN desk, cash to take, handover, no-show reports after the window, refresh every 30 s. Out-of-stock shows which open orders would change first. Perishable checkbox on Mart items.
- **Admin**: **Exceptions** (deliveries waiting for a decision, seller requests, no-show reports, locked PINs, uncollected orders), **Student records** (counts only, no score; test accounts excluded; sellers never see it), **Pilot numbers**, **Settings** (all 7 market settings).

## Phase 5 — verification (23–24 Dec)

- `tests/db/fulfilment.sql`: **13 sections pass** — free deadline and late warning; Can't collect by stage; one reschedule then only a recorded cancellation; perishables next day only; decisions (Move with and without consent, must-go, Move blocked, admin with reason); pickup (arrival first, wrong PIN, PIN with a leading zero, exact cash, replay refused, stock); lock after 5 tries and admin reset, another shop's code, rescheduled and expired codes; no-shows; seller requests; unavailability preview and protection; settings, pickup points, behaviour record and metrics; closing on demand. `orders_rls.sql` and `catalogue_rls.sql` updated and pass.
- No `private` function is callable by clients and no public function by signed-out visitors (checked in `pg_proc`). Security advisor: no new kinds of finding.
- Unit tests: **79** passed.
- Browser, Workers runtime: `phase5_fulfilment.py` **44/44** — late warning, Can't collect → reschedule once (new PIN) → only a recorded cancellation; out-of-stock preview backed out of; runs close at the order-by time; admin records a Move (consenting order moves and is cancelled no-fault, the other is cancelled no-fault); Confirm and pack; packing list; Arrived first, wrong PIN counted, **₹10 order collected with PIN**, two phones hand over at once → one handoff (brief test 08); Exceptions, Student records without test accounts, Pilot numbers, settings; `phase4_checkout.py` **44/44**, `phase3_catalogue.py` **41/41**, `storefront.py` **35/35**, `phase2_auth.py` **18/18** (wording updated: fallback labels, seller Orders heading; switching off a pickup point that open orders use is now refused).
- Lint, typecheck, format, `next build`, `cf:build` pass.

## Phase 5 — known gaps

- Food rules: the owner is sending changes; food ordering stays Phase 6. The old `cancel_suborder(uuid, text)` (free or no-fault only) and `admin_set_delivery_settings` remain so the live Phase 4 site keeps working until this is deployed; both are dropped in Phase 6.
- No admin item editor yet: admins can set _perishable_ through `set_product_perishable`, sellers through the item form.
- Students are not notified by email or push when the shop moves an order or removes an item; it shows on the order page.
- The behaviour record is observation only during the pilot (no score, no limits), as decided.

## Phase 4 — what exists

- **Database** (4 migrations): `run_schedules`, `run_schedule_drop_points`, `delivery_runs`, `run_drop_points`, `orders`, `suborders`, `order_items`, `suborder_events`, `pickup_credentials`.
  - `save_run_schedule` (seller of the shop or admin; preview first; runs that already have orders keep their times; audited) and runs generated for today + booking window (`ensure_runs`, daily pg_cron job at 00:05 IST and on demand).
  - `place_order` (one request id per checkout, so retries never double-order; prices and stock re-checked; tracked stock reserved under a row lock; one sub-order per shop with its own slot, pickup point, fallback, code `KN###-n`; advance ₹0, COD = net), `cancel_suborder` (free until the run's order-by time; releases stock and lowers the run total), `get_my_pin` (owner only).
  - PINs are never stored: derived as HMAC of a Vault secret, so they can't appear in logs, seller lists or receipt images.
  - Admin-only, audited: `admin_save_drop_point`, `admin_set_delivery_settings`, `get_delivery_settings`.
  - Grants tightened: Supabase's default full table grants removed from the storefront and Phase 4 tables (and default privileges changed so new tables start with none).
- **Student**: live run card on Mart and restaurant cards (next drop, order-by, ₹ progress to the minimum for the chosen gate); cart → **Checkout** with one section per Mart shop (slot, pickup point, fallback — must be chosen, amounts, cancellation terms), food stays in the cart; `/orders` list and order page with one receipt per shop, tap-to-show PIN, cancel before order-by, receipt download as PNG (no PIN).
- **Seller**: Orders tab (default) — runs with progress, cash due, each order's code, items, gate and fallback, cancelled orders folded away, no PIN; Schedule tab — edit days, times, minimum, gates, on/off, add schedules, upcoming runs.
- **Admin**: Schedules (any shop, with runs and orders), Pickup points (add, rename, on/off), Settings (booking window, order-by gap). Everything a seller can set, an admin can set too (D24).
- Demo schedules: `supabase/seed_schedules.sql` (both gates, e.g. Kirana Store order by 3 PM, deliver 5–6 PM, ₹1,000 minimum).

## Phase 4 — verification (23 Dec)

- `tests/db/orders_rls.sql`: pass — price check, idempotent retry, one slot per shop, other shop's slot refused, stock reserved/released, run total up/down, PIN only for the owner (not other students, sellers, admins), no direct writes, seller/admin schedule rights, order-by gap, last-unit oversell refused; admin settings and pickup points (non-admins refused, ranges, duplicates, audit, longer window creates runs). `tests/db/storefront_rls.sql` pass (pickup points now only through the audited function).
- Unit tests: **63** passed (run labels in IST, default slot/gate, receipt has no PIN, schedule form).
- Browser `tests/e2e/phase4_checkout.py` in the **Workers runtime: 44/44** — brief tests **01** (four students, total +₹280; a cancellation −₹70), **07** (two students tap Place order together for the last tracked unit: one order, the other sees "Only 0 left"), **17** (two shops, independent slots, separate codes and receipts; receipt image checked for the PIN by recording every canvas string), PIN hidden until tapped and never on seller pages, seller and admin schedule edits with confirm step, pickup point rename/off, settings. The test cancels its orders and restores stock, gates, minimums and settings.
- Regression: `storefront.py` 35/35, `phase3_catalogue.py` 41/41, `phase2_auth.py` 18/18 (updated: sellers now land on Orders; run card shows the gate).
- Lint, typecheck, format, `next build`, `cf:build` pass. Security advisor: no new findings (warnings are the intended signed-in functions, each checking permissions inside).

## Phase 4 — known gaps

- Food Court checkout needs the online advance and the 7-minute window (Phase 6). Food stays in the cart meanwhile.
- What happens at cutoff (deliver anyway / move / cancel), seller approval and pickup PIN verification are Phase 5. Students' fallback choice is stored now.
- Coupons are not in checkout yet (discount is always ₹0).
- A switched-off pickup point stays on a schedule until the shop or an admin saves that schedule again; it is never offered to students.

## Phase 3 — what exists

- **Database**: sellers, seller memberships, departments with one active seller each (unique index), categories, menu tags, products, option groups/values, inventory (on hand / reserved / approved), saved items, cart items, `product-images` storage bucket. RPCs `cart_add` (one restaurant per cart, returns a conflict instead of mixing), `cart_set_quantity`, `admin_create_seller`, `set_last_workspace`. Student-format email check; only admins may hold two roles.
- **Student**: Mart (departments, seller card, search, filter rail, sort, 2–4 column grid), Food Court (categories, restaurant cards, menus with tag filter, dish page with sizes/extras), shared cart grouped by shop, saved items, View cart bar. Themes switch with no colour flash.
- **Seller**: shop open/closed, inventory search, barcode scan and lookup, one-tap in/out of stock, quantity editor, add/edit items.
- **Admin**: overview, sellers table, add shop (refuses a second seller in a department), invite seller or admin.
- **Accounts**: sign-up resend (60 s) and “Wrong email?”, last workspace on sign-in, Switch workspace on the profile for admins.

## Phase 3 — verification (21 Dec)

- `tests/db/catalogue_rls.sql`: pass (seller scope, hidden items, cart ownership, anon reads public catalogue only).
- Unit tests: 30 passed. Lint, typecheck, format, `next build`, `cf:build` pass.
- Browser (`tests/e2e/phase3_catalogue.py`) in the Workers runtime: **41/41** — brief tests 13, 14, 15, 16, 20, 21; out-of-stock visible to students (seller save 1.2 s, target < 5 s).

## Storefront redesign (22 Dec, same PR)

- New header: K-bag logo, NIT Goa + pickup point dropdown (Hostel Gate 1/2), search bar (Mart: current shop; Food: dishes and restaurants), Saved, Orders, Cart, initials. Phone: search on its own row.
- Wide Mart / Food Court tabs; department row with green underline; light-green shop card (run figures appear in Phase 4); Categories card; new product cards; Food Court circles and restaurant cards.
- Ads: `ads` table + `ad-images` bucket, admin screen `/admin/ads` (add with picture, on/off, delete, dates in India time, internal links only, audited). Sponsored column on laptops only.
- `/orders` page (empty until checkout).
- Checks (Workers runtime): `tests/e2e/storefront.py` 31/31, `phase3_catalogue.py` 41/41, `phase2_auth.py` 18/18 (updated for Phase 3 wording; open-redirect check now tries three forms). `tests/db/storefront_rls.sql` pass. 36 unit tests; lint, typecheck, format, `next build`, `cf:build`. Security advisor: no new findings.

## Phase 3 — known gaps

- Seller editor for sizes and extras not built (options are seeded); planned with Phase 5 seller tools.
- Invite emails need `SUPABASE_SECRET_KEY` on the server and SMTP.
- Admin screens for category, department and shop pictures are not built yet (pickup points: done in Phase 4).
- Sponsored area is Phase 7; removing unavailable items from placed orders is Phase 5.

## Owner steps (current)

1. Put `SUPABASE_SECRET_KEY` in `.env.local` and Cloudflare yourself (needed for shop-owner invites). Never in chat or git.
2. Supabase → Authentication: turn on leaked-password protection.
3. Test a shop-owner invite once the key is in Cloudflare.
4. Optional: `NEXT_PUBLIC_SUPPORT_EMAIL`.
5. Disconnect the old Vercel projects from the repository.

## Phase 2 — what exists

- **Database** (`kuncolim-dev`): `profiles`, `market_roles` (student/seller/admin), `audit_logs`; trigger creates a profile at sign-up and grants `student` only for an approved college domain; invited sellers/admins get their role from `app_metadata`; `set_market_role` (admin-only, reason required, audited); `is_student_email_allowed` (boolean pre-check). Helpers in schema `private`.
- **RLS**: users read/update only their own name and phone; admins read profiles, roles and audit logs in their own market; nobody inserts roles directly; anon reads nothing.
- **App**: sign up (college email only, verification link), sign in, sign out, forgot/reset password, `/auth/callback` (PKCE code and token-hash links), `/account` (name, phone, roles), header initials / Sign in, `/seller` and `/admin` protected by role on the server. `src/proxy.ts` refreshes sessions and sends signed-out users to `/login?next=…` (open redirects blocked).

## Phase 2 — verification (21 Dec)

- `tests/db/identity_rls.sql`: all checks pass (trigger roles, own-profile only, no market change, no self-promotion, phone check, admin scope, audit, anon blocked).
- Unit tests: 18 passed. Lint, typecheck, `next build`, `cf:build` pass.
- Browser (`tests/e2e/phase2_auth.py`) in the local **Workers runtime**: 16/16 passed.
- Supabase security advisor: one expected warning (`set_market_role` callable by signed-in users; it checks admin itself).

## Environments

| Environment | Supabase                                           | Hosting                                                                                                               |
| ----------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Development | `kuncolim-dev`, Mumbai, ref `pqjooclkavvvstvskyyg` | local `next dev`, `npm run preview`; Cloudflare Workers `kuncolim` (`kuncolim.ashish123.workers.dev`, deploys `main`) |
| Production  | not created                                        | not created                                                                                                           |
