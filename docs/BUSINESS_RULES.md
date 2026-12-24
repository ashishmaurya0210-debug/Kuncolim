# Business Rules — Kuncolim pilot (brief v2.1, 20 Dec 2026)

Source of truth: `docs/brief/Kuncolim_Project_Brief_v2.1.pdf`. Section numbers (§) refer to it.

Legend: ⚙️ = value lives in market settings or a policy version. ❓ = open decision (see `DECISIONS.md`); build it as a setting, use example values only in tests and seed data.

---

## 1. Market and pilot

- R1.1 One market at launch: **NIT Goa**, served by shops in Cuncolim market (~1 km).
- R1.2 Every market-owned record carries `market_id`. Never trust a market or role sent by the browser.
- R1.3 A market has `launch_at` and `cod_only_until` (at most 15 days after launch). These are the **pilot clock**.
- R1.4 A student's order history is a separate clock (R9). A student joining after the pilot starts with an empty history.

## 2. Catalogue

### Mart (§03–04)

- R2.1 Four departments: **Groceries** (includes bread and dairy), **Fruit**, **Stationery**, **Healthcare** (everyday non-medicine essentials only).
- R2.2 Each department has **exactly one active seller** in the pilot ⚙️. Admin must be blocked from adding a second active seller to a department. The schema allows more later.
- R2.3 A department selects a seller; a **category** (subcategory) filters that seller's products. Sidebar starts on **Popular**; **All items** shows the whole department.
- R2.4 Product card: photo, name, pack size, price, save control, Add / quantity stepper. Search works within the selected department. Sort by price or name.
- R2.5 Medicine is never sold.

### Food Court (§05)

- R2.6 Several restaurants. Food categories (Pizza, Burgers, Biryani, Veg, Non-veg…) are **tags** on dishes.
- R2.7 **Category first:** choosing a category shows only restaurants with a matching dish; opening one shows only matching dishes until the student picks **Full menu** or changes the filter. Back returns to the filtered restaurant list.
- R2.8 **Restaurant first:** opening a restaurant from All shows the full menu.
- R2.9 Restaurant card: name, image, location, rating, next delivery, cutoff, run progress, offers. Sort by rating, distance or earliest delivery.
- R2.10 Dishes can have sizes and extras; price updates before adding. Show dietary tags.

### Ads (§07)

- R2.11 Optional **Sponsored** column on the far right on desktop; compact block below the catalogue at ≤ 820 px.
- R2.12 No active campaign → the column is removed and the grid expands. No blank or fake ad.
- R2.13 Ads are labelled Sponsored, have a close control, and may only open an item or offer. They never add to cart, change an order or start a payment. Paid placement never changes product ranking.
- R2.14 Admin manages campaigns per market (creative, destination, start/end, screens, status). Expired or invalid creative is disabled automatically. Changes are audited.

## 3. Cart (§05–06)

- R3.1 One shared cart across Mart and Food Court. Switching mode keeps the cart and pickup point.
- R3.2 Items from **several Mart sellers** are allowed.
- R3.3 Food from **at most one restaurant**. Adding a dish from another restaurant asks: _Keep_ (nothing changes) or _Replace_ (remove only the old restaurant's food; Mart items stay). Enforced on the server.
- R3.4 A **closed shop** takes no new items: students can't add its products or raise their quantities, but can lower or remove them. Its items stay in the cart, marked as closed, and can be ordered when it opens again; checkout refuses closed shops. Enforced on the server (owner, 24 Dec 2026).

## 4. Delivery runs (§09)

- R4.1 A **run** belongs to one seller and one scheduled slot: order cutoff, delivery window, minimum (paise), status.
- R4.2 Sellers define **run schedules**: days, cutoff, delivery window, minimum and **supported drop points** (one or more). Runs are generated for the booking window ⚙️ (`booking_days`). One run per schedule occurrence (unique).
- R4.3 Editing a schedule previews affected future runs and never changes runs that already have orders.
- R4.4 **Run progress** = sum of active, confirmed item values per suborder **before platform-funded coupons**. Unpaid holds and cancelled items do not count. Show actual total; cap the bar at 100%.
- R4.5 A run keeps accepting orders after reaching the minimum, until cutoff.
- R4.6 Food: a run cutoff must never shorten a paid food order's 7-minute window. A food suborder may join a run only if `payment confirmation + 7 min` can complete before that run's cutoff ⚙️ (`food_cutoff_buffer_minutes` ❓); otherwise offer a later run.

## 5. Checkout (§06, §08)

- R5.1 Server validates market, prices, stock, slots and coupon. Group items by seller.
- R5.2 Each seller section shows its own **slot** (default: next open run; student may pick another open run), **drop point** (must be supported by that run) and **fallback** if the run cannot proceed: _Move to next run_ or _Cancel and refund_. Changing one seller's slot leaves others unchanged; reprice and recheck before accepting.
- R5.3 Show, per seller: gross, coupon discount, net, **pay now** (advance) and **due at pickup** (COD), and the seller's cancellation terms. Advance + COD = net, always.
- R5.4 Stock is reserved atomically for the whole cart (R7). A checkout request ID makes retries safe.
- R5.5 **COD-only cart** (no advance due) → confirm immediately.
- R5.6 **Cart with an advance** → _payment pending_. On verified payment, confirm **all** suborders at once. If payment fails or the hold expires ⚙️ (`payment_hold_minutes`), release stock, keep the cart, let the student retry. Never partially place a cart. A late successful payment after expiry goes to reconciliation and is refunded.
- R5.7 On confirmation each suborder gets a **public order code** (e.g. `KN330-1`) and a **private 4-digit PIN** (R8). A separate receipt per seller.
- R5.8 Only confirmed suborders count toward run progress.

## 6. Payments and advances (§11–14)

| Category               | Up to `cod_only_until`                             | After the pilot                                                      |
| ---------------------- | -------------------------------------------------- | -------------------------------------------------------------------- |
| Mart (all departments) | 100% COD, no advance                               | Advance 0–10% from the customer quality policy ❓; balance at pickup |
| Food                   | **Mandatory online advance** ❓ rate + COD balance | Same two-part payment                                                |

- R6.1 Advance is calculated on the **net** (after coupon). Rate, rounding and minimum are policy settings ❓. Example only: 10%.
- R6.2 A tiny non-food advance below the provider minimum is waived ⚙️. A mandatory food advance is **never** silently switched to COD.
- R6.3 The exact policy version shown at checkout is saved on the order; later policy changes never alter an existing order.
- R6.4 Payments go through a replaceable **payment provider interface**. Development and pilot testing use a **fake provider**. No live money until DECISIONS P-PAY items are approved.
- R6.5 Refunds always go to the original payment method, per affected allocation. No Kuncolim wallet. No coins.

## 7. Stock (§10)

- R7.1 Quantities: **available**, **reserved** (held by a placed, not yet approved suborder), **approved** (committed at the run decision). Never negative.
- R7.2 Reserve only available quantity in one transaction. Two students cannot claim the last unit.
- R7.3 The **run decision** approves every remaining active suborder of the run at once (no per-order approval before the order-by time). Approval moves the reservation to approved without deducting twice. Collection deducts approved units from stock on hand.
- R7.4 Marking a product unavailable stops new sales. The seller first sees the open orders affected. On confirming, the product is removed from **unapproved** suborders at a revised price, totals and run progress update, and a suborder left empty is cancelled with no fault (refund any paid share). **Approved** quantities are protected: a seller who cannot supply them reports it, and an admin resolves it (item removed at a revised price, or the order cancelled) as a **seller failure**.
- R7.5 Sellers update stock by one-tap toggle, search or barcode scan. Never substitute a different product without the student's consent. Handing over fresher units of the **same** product at the same price is not a substitution.
- R7.6 Products can be marked **perishable** (data, editable by the seller and admin). Perishable orders can only be rescheduled by a student to the next day's delivery ⚙️ (`perishable_max_days` = 1).

## 8. Run decisions, seller workflow and pickup (§09–10, §18)

- R8.1 **Next eligible run** (used by seller moves and student reschedules): the earliest later run of the same shop that serves the order's pickup point, is still before its own order-by time, and already exists in the booking window. With a 0-day booking window there is none.
- R8.2 **At the order-by time** the server closes the run (checked every minute) and saves the active total; the snapshot is kept for audit even if orders later move. Orders can no longer be placed or cancelled the ordinary way.
  - A run **must go** if it is a food run or holds an active order that the **shop moved into it**. A must-go run, or a run at or above its minimum, gets one-tap **Confirm and pack**.
  - Below the minimum the seller chooses **Deliver anyway** or **Move**. The platform never decides. An undecided run appears on the admin **Exceptions** page; an admin may record the seller's decision after contacting the seller, with a reason (audited).
  - A student's own reschedule never makes a run must-go.
- R8.3 **Seller move** (minimum missed): orders whose student consented at checkout ("move my order") and that the shop has not moved before go once ⚙️ (`max_rollovers` = 1) to the next eligible run, keeping items, prices and stock, with a new PIN; both run totals update. All other orders in the run (no consent, or already moved once by the shop) are cancelled with no fault ("minimum not reached"); checkout states this outcome. **Move is unavailable** if a consenting order not yet moved by the shop has no eligible run — the whole run is then delivered. A seller move never uses the student's own reschedule and never affects customer quality. The student may cancel a shop-moved order without fault until the new run's order-by time.
- R8.4 Food preparation starts only after **both** the 7-minute window and the run decision. Food orders are never moved or rescheduled (food rules: see §9, awaiting the owner's update).
- R8.5 Packing list: group by item/variant for picking and by pickup point + order code for packing; quantities, extras and COD due; orders carried over from an earlier run are marked; **never PINs**.
- R8.6 **Pickup:** the seller marks **Arrived** at each pickup point, then enters order code + PIN. The server checks seller, market, delivery date, run, status and an unused credential. The PIN works until midnight (Asia/Kolkata) of the delivery day. Failed attempts are limited ⚙️ (`pickup_pin_max_attempts` = 5), then the order is locked until an admin resets it (audited). On a match the seller sees the exact cash due and confirms it was received; handoff, cash receipt and PIN use commit together. Replay, wrong seller, cancelled, expired or rescheduled codes fail. Concurrent attempts produce one handoff.
- R8.7 PIN: 4 digits with leading zeros (e.g. `0382`), derived on the server from a secret (never stored), visible only to the signed-in owner, excluded from logs, notifications, seller lists and receipt images. A new PIN is issued on every move or reschedule; the old one stops working at once.
- R8.8 **No-show:** a seller can report it only after the delivery window ends and only if the seller marked Arrived at that pickup point. It counts against the student only after an admin verifies it; the admin sees the arrival time. A rejected report closes the order with no fault — a late or absent shop is never attributed to the student. Admins can correct mistakes.
- R8.9 **Seller cancellation:** sellers request cancellation of an order or a whole run with a reason; an admin approves or rejects it. Approved → refund everything paid, release stock, invalidate the PIN, record a seller failure, no effect on customer quality.

## 9. Cancellation and rescheduling (§09, §11–12)

**Mart (COD pilot)**

- R9.1 Each Mart suborder gets a **free-cancellation deadline** when placed: 30 minutes ⚙️ (`late_cancel_window_minutes`) before its run's order-by time, or 2 minutes ⚙️ (`mistake_window_minutes`) after placing if that is later — never after the order-by time. Later setting changes do not alter existing orders.
- R9.2 Before the deadline: cancel free. From the deadline to the order-by time: cancel after a factual warning, recorded as **late**. After the order-by time: no ordinary cancellation.
- R9.3 **Can't collect** is available from the free-cancellation deadline until the delivery window ends, while the order is not collected. Options: **send a friend** (with the order code and PIN), **reschedule once**, or **cancel** — recorded as late before the order-by time, as **after order-by** after it, or as **no reschedule possible** when no eligible run exists or the perishable rule blocks it.
- R9.4 **Student reschedule:** once per Mart suborder, to the next eligible run (perishables: next day only). It keeps items, prices, discounts and stock (reserved or approved), issues a new PIN, updates both runs' live totals (the original run's snapshot stays), updates packing and gate lists, and records who, when, why and how late the notice was (before the order-by time, after the run decision, after the shop arrived). It is tracked separately from seller moves. Duplicate requests and conflicting pickups are blocked.
- R9.5 After a student reschedule the order has **no cancel option**. Can't collect then offers send a friend, or an explicitly confirmed cancellation recorded as **cancelled after reschedule** (negative), whatever the new run's deadlines.
- R9.6 **No fault** (never on the student's record): admin-approved seller cancellation, product unavailability, minimum not reached, a shop-moved order cancelled before its new order-by time, cancelling after the shop changed the order, schedule or pickup point changes, a rejected no-show report, platform or payment failure, admin-approved exceptions. Only the system or an admin can mark an event no-fault.
- R9.7 Cancelling one suborder never affects the others. Late cancellations of several parts of one checkout count once in the student's record.
- R9.8 Deadlines are measured by the server; countdowns survive reloads.

**Food (awaiting the owner's update, 23 Dec)**

- R9.9 7-minute window: deadline = server-confirmed payment time + 420 s ⚙️ (`food_free_cancel_seconds`). Cancelling before it → full refund of the advance; restaurant gets ₹0.
- R9.10 No ordinary cancellation after the window; food is never rescheduled or moved; admin-approved seller cancellation → full refund at any time.
- R9.11 What happens to the advance on a food no-show is open for Phase 6 ❓.

## 10. Seller transfer of the food advance (§12–13, §17)

- R10.1 The advance is held by the provider during the 7-minute window; no seller transfer during it.
- R10.2 At the deadline, if no eligible cancellation was accepted, create **one** transfer instruction to the restaurant (sandbox/fake provider). Transfer instruction ≠ bank credit; track separately.
- R10.3 Cancellation and transfer decisions are **serialized** on the same payment allocation. A timely accepted cancellation blocks release. Never issue both for one outcome.
- R10.4 Seller cancels after a transfer → refund the student in full; reverse the transfer separately. If reversal is not possible (insufficient seller balance) → admin recovery, funded from a refund reserve.
- R10.5 Capture, refund, transfer, reversal and fulfilment statuses are tracked separately. A delivered order can still await settlement.

## 11. Coupons (§06, §14)

- R11.1 Platform-issued and platform-funded (pilot assumption ❓). No coins.
- R11.2 Checked on the server: dates, eligible categories/sellers, per-user limit, total budget. Concurrent redemptions cannot exceed limits.
- R11.3 A shared discount is allocated deterministically across eligible suborders (proportional to eligible value; remainder paise to the largest line). Allocations do not change when another seller cancels.
- R11.4 Coupons never convert to cash. A cancelled suborder refunds only money actually paid; coupon use may be restored per policy.
- R11.5 Seller gross = advance + COD + platform contribution. Example: ₹45 + ₹405 + ₹50 = ₹500.

## 12. Customer quality (§11)

- R12.1 Record outcomes from the first order: collected in the original slot, rescheduled then collected, free / late / after-order-by / no-reschedule-possible / after-reschedule cancellations, verified no-shows, no-fault events, and each reschedule's notice stage. Test accounts are excluded. Seller-side and platform failures are never attributed to the student.
- R12.2 The 15-day pilot is **observation only**: no financial penalty, no behaviour-based advance, no account restriction, no automatic score. Warnings are factual and say the record has no effect during the pilot. Sellers never see student records.
- R12.3 Pilot records are used for calibration and analysis only, never to penalise retrospectively.
- R12.4 After the pilot review: design the score from real data (recent window: last 30 days, at most 20 suborders; lifetime totals shown to admins as context only) and decide any consequence after legal review. Nothing switches on automatically. Proposed direction: collected in the original slot positive; rescheduled then collected neutral; free cancellation none; late cancellation or no reschedule possible mildly negative; cancelled after the order-by time or after a reschedule negative; verified no-show strongly negative; seller moves and seller or platform failures none.
- R12.5 During the COD pilot no non-food advance is charged; advance always 0–10% (P-NONFOOD). The non-food forfeiture fee stays **disabled** until timing and legal basis are resolved ❓.

## 13. Notifications (§19)

One message per event: confirmation, stock change, run decision, slot change, seller arrival, cancellation, refund status. Include seller, order code, timing and next action. Link to the signed-in order page; never include the PIN.

## 14. Access (§16, §18)

- Students see only their own orders and permitted catalogue data.
- Sellers see only their assigned suborders and the minimum pickup details; a different seller with the same code cannot open or verify it. Sellers never see student behaviour records.
- Admin actions are market-scoped and audited.
- Nobody can promote their own role, change prices on an order, mark their own order delivered or claim a payment succeeded.

## 15. Out of scope for the pilot

Automatic seller allocation, round robin, redistribution, fairness algorithms, substitutions, shared group carts, additional campuses, medicine, live money movement during development.
