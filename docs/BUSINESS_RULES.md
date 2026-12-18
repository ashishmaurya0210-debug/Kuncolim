# Business Rules — Campus Cart v1

Values marked ⚙️ are stored in market settings and can be changed by the admin. Values marked ❓ are not yet decided; see `DECISIONS.md`.

## 1. Mental model

A delivery run is like a shared auto with a timetable: it leaves at the delivery time **if enough passengers booked before the cutoff**. Everyone sees the rule and the progress before booking. The system makes one decision per run, at cutoff.

## 2. Markets, categories and sellers

- R2.1 Everything belongs to a market. v1 has one market: NIT Goa.
- R2.2 Each category in a market has **at most one active seller** ⚙️ (`max_sellers_per_category = 1`). The database allows more for future markets.
- R2.3 A seller may serve more than one category.
- R2.4 Sellers are invited by the admin. There is no public seller sign-up in v1.
- R2.5 Medicine is not a category in v1.

## 3. Students

- R3.1 Sign-up requires an email whose domain is in the market's allowed list ❓ (e.g. `nitgoa.ac.in`). Checked on the server.
- R3.2 Email must be verified before ordering.
- R3.3 A phone number is required before the first order (needed at the drop point).

## 4. Run schedules and runs

- R4.1 A seller defines **run schedules**: days of week, cutoff time, delivery time, drop point, minimum value.
- R4.2 The system creates **runs** from schedules for today and tomorrow ⚙️ (`booking_days = 2`). Creation is idempotent: one run per schedule per date.
- R4.3 Cutoff must be at least 30 minutes ⚙️ before delivery.
- R4.4 A seller may cancel a future run only if it has no orders; otherwise admin must handle it.
- R4.5 A run accepts orders while `open` and the current time is before cutoff, **including after it reaches the minimum**.
- R4.6 Run total (`committed_value`) = sum of active suborder subtotals in that run. Cancelled and removed items do not count.
- R4.7 Students see each open run's total, minimum, cutoff and delivery time.

### Run statuses

`scheduled → open → (cutoff) → qualified | short`

- `qualified → confirmed → out_for_delivery → completed`
- `short → confirmed` (seller chose *deliver anyway*)
- `short → moved` (orders moved to the next run)
- `short → cancelled`
- `open → cancelled` (seller or admin cancels before cutoff; all orders follow R6.4)

## 5. Ordering

- R5.1 The cart may contain products from several sellers.
- R5.2 Checkout creates one **order** and one **suborder per seller**. Each suborder joins that seller's **next open run** (earliest cutoff in the future). The student sees which run each suborder joins before confirming.
- R5.3 If a seller has no open run, that seller's items cannot be checked out.
- R5.4 Prices and stock are re-read on the server. The order stores product name and unit price at the time of ordering.
- R5.5 Order placement is one database transaction: lock products and runs, reserve stock, create order and suborders, update run totals.
- R5.6 Each checkout has an idempotency key; a double tap creates one order.
- R5.7 At checkout the student chooses **"If the run falls short, move my order to the next run"** (default: yes). An order can be moved at most once ⚙️ (`max_rollovers = 1`).
- R5.8 Minimum order per student: none. The minimum applies to the run, not the student.
- R5.9 Maximum active orders per student: 5 ⚙️ (abuse limit).

## 6. Cancellation

- R6.1 A student can cancel a suborder free of charge until the run's cutoff.
- R6.2 After cutoff, students cannot cancel in the app; they raise a complaint.
- R6.3 Cancelling releases stock and reduces the run total.
- R6.4 If a seller or admin cancels a run, its suborders are moved to the next run if the student allowed it and the rollover limit is not reached; otherwise cancelled. Students are notified.

## 7. Cutoff processing

A background job runs every minute and processes every `open` run whose cutoff has passed. It is idempotent.

- R7.1 Lock the run. If `committed_value ≥ min_value` → `qualified`; else → `short`.
- R7.2 If the run has no orders → `cancelled` silently.
- R7.3 `qualified`: the seller gets the packing list and must tap **Confirm** before delivery. If not confirmed within 30 minutes ⚙️ (`seller_decision_minutes`), the admin is alerted.
- R7.4 `short`: the seller chooses **Deliver anyway** or **Move to next run** within 30 minutes ⚙️.
  - If the seller does not decide in time, the default is **Move to next run** ⚙️.
  - *Move*: each suborder whose student allowed rollover and whose rollover count is below the limit joins the seller's next open run; others are cancelled. Moved orders keep their original creation time.
  - If there is no next run within 2 days, those suborders are cancelled.
- R7.5 Students are notified of every outcome.

## 8. Stock

- R8.1 Each product uses one stock mode:
  - **Tracked**: a quantity. Ordering reserves (decrements) it; cancellation returns it. At zero, the product shows *Out of stock* automatically.
  - **Simple**: only *available / not available*.
- R8.2 Stock can never go below zero (database constraint).
- R8.3 Sellers change availability with a one-tap toggle, by scanning a barcode to open the product, or by searching.
- R8.4 Barcodes are unique per seller. Scanning an unknown barcode offers to create a product with it.
- R8.5 **Out of stock with open orders**: when a seller marks a product out of stock and open (pre-delivery) suborders contain it, the seller is warned with the count. On confirm, those items are marked *removed*, students are notified, run totals are recalculated, and any suborder left empty is cancelled.
- R8.6 While packing, a seller can mark individual items in a suborder as unavailable with the same effect.

## 9. Delivery and collection

- R9.1 Each run delivers to one drop point ❓ (e.g. main gate).
- R9.2 Each suborder has a 4-digit OTP, generated on the server and shown only to its student.
- R9.3 The seller enters the OTP to hand over. 5 wrong attempts ⚙️ lock that suborder; the admin can unlock with a reason.
- R9.4 On handover the seller records payment: **cash** or **UPI**, and the amount collected.
- R9.5 If the student does not come within 30 minutes ⚙️ of delivery time, the seller marks **no-show**.
- R9.6 Two no-shows within 30 days ⚙️ block the student from ordering until the admin reviews.
- R9.7 A student's phone number is visible to the seller only while that suborder is out for delivery.

### Suborder statuses

`placed → confirmed → out_for_delivery → delivered`

Other end states: `cancelled_by_student`, `cancelled_short_run`, `cancelled_by_seller`, `cancelled_empty`, `no_show`.

Payment status: `unpaid → paid` or `not_collected`.

## 10. Complaints and admin

- R10.1 A student can raise a complaint on any suborder within 48 hours ⚙️ of delivery or cancellation.
- R10.2 Every admin override (run decision, OTP unlock, unblock student) needs a reason and is audit-logged.

## 11. Not in v1 (do not implement)

Online payment, refunds, commission settlement, multiple sellers per category, allocation algorithms, substitutions, delivery to rooms, coupons, reviews.
