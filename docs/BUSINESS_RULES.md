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

- R7.1 Quantities: **available**, **reserved** (held by a pending/confirmed suborder), **approved** (committed by the seller). Never negative.
- R7.2 Reserve only available quantity in one transaction. Two students cannot claim the last unit.
- R7.3 Seller **approval** moves a reservation to approved without deducting twice.
- R7.4 Marking an item unavailable stops new sales. It removes the item from **unapproved** suborders (update totals, notify, refund any paid share, cancel a suborder that becomes empty). **Approved** quantities are protected; if the seller still cannot supply them, record a seller failure.
- R7.5 Sellers update stock by one-tap toggle, search or barcode scan. Never substitute silently.

## 8. Seller workflow and pickup (§09–10, §18)

- R8.1 Confirmed suborders appear to the seller as **awaiting approval**. Seller approves (commits stock) or, if eligible, reschedules (follows the student's fallback). Response timeout ⚙️ ❓ escalates to admin.
- R8.2 **At cutoff** the server recalculates the total:
  - at or above minimum → packing list for one-tap seller confirmation;
  - below minimum → seller chooses **Deliver anyway**, **Move** (opted-in suborders move once ⚙️ `max_rollovers`; opted-out are cancelled and refunded) or **Cancel** (refund everything paid; no student fault).
  - No valid next run → refund. Unresponsive seller → admin exception.
- R8.3 A move keeps money and stock tied to the original suborder, updates both run totals, never charges again, and rotates the PIN.
- R8.4 Food preparation starts only after **both** the 7-minute window and the run decision.
- R8.5 Packing list: group by item/variant for picking and by drop point + order code for packing; quantities, extras and COD due; **never PINs**.
- R8.6 **Pickup:** seller enters order code + PIN. Server checks seller, market, date, run, drop point, status and unused credential. Failed attempts limited ⚙️ (`pickup_pin_max_attempts`), then admin-controlled reset. On match, seller records the COD collected; handoff, COD receipt and PIN consumption commit together. Replay, wrong seller or cancelled order fail. Concurrent attempts produce one handoff.
- R8.7 PIN: server-generated, cryptographically random, 4 digits with leading zeros (e.g. `0382`), stored as HMAC with a server secret, visible only to the signed-in owner, excluded from logs, notifications, seller lists and receipt images. Expire stale credentials; rotate on rollover.
- R8.8 **No-show:** seller reports it; it counts against the student only after evidence review by admin. Admin can correct mistakes.

## 9. Cancellation (§09, §11–12)

- R9.1 **Mart (COD pilot):** student cancels free until the run cutoff.
- R9.2 **Food 7-minute window:** deadline = server-confirmed payment time + 420 s ⚙️ (`food_free_cancel_seconds`). A cancellation received **before** the deadline → full refund of the advance; restaurant gets ₹0. At or after → late policy.
- R9.3 **Late food cancellation / no-show:** restaurant keeps the advance **only when enabled** — disabled until legal review ❓. Whether students can cancel after 7 minutes at all is ❓.
- R9.4 **Seller cancellation, any time:** refund everything paid for that suborder, release stock, invalidate the PIN, no effect on customer quality.
- R9.5 Cancelling one suborder never affects the others.
- R9.6 Countdown is server-based and survives reloads.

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

- R12.1 Record outcomes from day one: collected orders, cancellations (who, why, when; free vs late), **verified** no-shows. Exclude test orders, duplicates and seller-side failures.
- R12.2 During the COD pilot no non-food advance is charged. Scoring formula, thresholds, starter-order count and baseline rate are ❓ and stay disabled until approved. Advance always 0–10%.
- R12.3 The non-food forfeiture fee stays **disabled** until timing and legal basis are resolved ❓.

## 13. Notifications (§19)

One message per event: confirmation, stock change, run decision, slot change, seller arrival, cancellation, refund status. Include seller, order code, timing and next action. Link to the signed-in order page; never include the PIN.

## 14. Access (§16, §18)

- Students see only their own orders and permitted catalogue data.
- Sellers see only their assigned suborders and the minimum pickup details; a different seller with the same code cannot open or verify it.
- Admin actions are market-scoped and audited.
- Nobody can promote their own role, change prices on an order, mark their own order delivered or claim a payment succeeded.

## 15. Out of scope for the pilot

Automatic seller allocation, round robin, redistribution, fairness algorithms, substitutions, shared group carts, additional campuses, medicine, live money movement during development.
