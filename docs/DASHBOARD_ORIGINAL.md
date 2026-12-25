# Original seller and admin dashboards (before the 25 Dec 2026 update)

On 25 Dec 2026 the owner asked for a dashboard update (based on an outside dashboard review and our own review) and asked to **keep the original version so we can return to it** if the update isn't right. The owner decides the final dashboard plan after trying the update.

## Where the original is saved

- **GitHub branch `dashboard-original`** → commit `67cafd5` (25 Dec 2026): the whole app exactly as it was. Browse it at `https://github.com/ashishmaurya0210-debug/Kuncolim/tree/dashboard-original`.
- The same commit stays in `main`'s history for good (`main` is never rewritten).
- Zips sent to the owner on 25 Dec: `kuncolim-seller-dashboard.zip` (30 files) and `kuncolim-admin-dashboard.zip` (24 files).
- The update changes **no database tables, functions, rules or data**, so going back is code only.

## How to go back

**Undo the whole update** (simplest): revert the update's pull request on `main` — `git revert <the update's squash commit>` → pull request → owner approval → merge. Cloudflare deploys the original screens again.

**Keep some changes, undo others**: restore chosen files from the branch, for example

```
git checkout dashboard-original -- src/app/seller src/app/admin
git checkout dashboard-original -- src/components/schedule src/components/fulfilment/decision-panel.tsx
```

then run the checks (`npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run cf:build`, browser tests), open a pull request and merge with the owner's approval. The browser tests on the branch match the original wording, so restore `tests/e2e` from the branch together with the screens.

## What the 25 Dec update changes

Kept as they were: every rule, every database function, the order items shown on each order (not folded), the seller tabs, the admin pages' addresses (`/admin/exceptions`, `/admin/sellers`, … still work).

**Seller**

- Shop switch → **Taking orders: On / Off** with one line saying what it does. It changes only after the save succeeds, is disabled while saving and shows an error with _Try again_ (the original flipped at once and hid failures).
- **How Kuncolim works for your shop**: a three-step card on Orders until the seller taps _Got it_ (remembered on that phone); a link brings it back. The original intro paragraph is gone.
- The decision card says ordering has closed, how far the total is from the minimum (“₹X short”) and what each button does (_Confirm and pack_, _Deliver anyway_, _Move_). Move's preview no longer shows “Checking…” next to an error, and _Back_ is always there.
- Plain words: “deliveries” instead of “runs”; “₹X of your ₹Y minimum · ₹Z to go / short”; delivery status (“Ordering closed — waiting for your decision”, “Accepted — pack and deliver”); each order shows the student's choice (“If the minimum isn't reached: move to your next delivery / cancel”) and the item options; “Pickup point switched off” instead of a blank name.
- Orders refreshes itself every minute and when the seller comes back to the tab.
- Items tab is **Stock** for Mart shops and **Menu** for restaurants. Counted items show “N available · M in orders” (was Free · Reserved · Approved; “Not counted” removed). A blank quantity is refused (“Enter how many are in the shop”) instead of being saved as 0.
- Schedule: plain intro, “Minimum order total for the delivery (₹)”, switched-off schedules folded under “Switched off (N)”.
- Pickup desk: orders are matched to the pickup point by its id (was by name); the PIN box hides what is typed and is cleared when the code changes; a late answer for an old code is ignored.

**Admin**

- Menu: five groups — **Today** (Today, Needs action), **Shops** (Shops and owners, Delivery schedules, Pickup points), **Students** (Student records, Pilot numbers), **Ads**, **Settings** — with page tabs inside a group.
- **Today** (`/admin`, was Overview): what needs action, most urgent first, with counts and a link to each list; every shop's deliveries today (status, orders, ₹ of the minimum, ₹ short); setup warnings (shops with no owner account), the shop counts and the department list.
- **Needs action** (was Exceptions): sections in order of urgency (Locked PINs, Deliveries waiting for the shop's decision, Seller requests, No-show reports, Orders not handed over), each with one line on what to do; buttons say whose fault it is (“counts against the shop”, “Close order (no penalty for the student)”, “Reject (not the student's fault)”).
- **Shops and owners** (was Sellers): “No owner account” marked, with a note on why it matters.
- **Student records**: cards on phones (four key numbers, the rest on tap); the table stays on laptops.
- **Pilot numbers**: one line per group on what it tells you. **Settings**: the seven settings under four headings (Ordering, Cancelling, Moving and rescheduling, Pickup).
- **Ads**: the label follows the dates too — Off, Scheduled, Live or Ended (was Showing whenever the switch was on).

**Files the update adds** (a partial restore leaves them unused; that's harmless): `src/app/seller/orders/how-it-works.tsx`, `src/components/refresh-on-return.tsx`, `src/modules/ads/logic.ts`, `tests/e2e/dashboard_update.py`.

## The original idea

From brief v2.1 §18 ("Seller and admin screens") and the owner's decisions:

- **Seller workspace** — today's runs, schedule, inventory, packing list, at the gate (code + PIN + cash), order history. Sellers decide each delivery after its order-by time; students' choices are respected; PINs are never shown to sellers.
- **Admin workspace** — market setup (roles, shops, pickup points, pilot dates, coupons, ads), exceptions (missed cut-offs, unanswered decisions, stock problems, disputed pickups), money and support (Phase 6–7).
- Owner decisions kept: admins can set everything a seller can (D24); a closed shop takes no new cart items (D40); seller Orders shows today and upcoming, earlier days are under History, newest orders first (D41).

## The original seller dashboard (exact)

**Every page:** shop name, department (for example "Mart · Groceries") and a switch labelled **Shop open / Shop closed**. **Tabs:** Orders · Pickup · Schedule · Inventory. Signing in opens Orders.

**Orders — "Today and upcoming"**

- Heading "Orders" with: "After each order-by time, decide the delivery. Then open its packing list. Students show their order code and private PIN at pickup."
- Switch: **Today and upcoming | History**.
- Note when earlier orders were never handed over: "N orders from earlier days weren't collected. The admin resolves them. See History".
- **Decide this delivery** cards (after the order-by time): "N orders · ₹X of your ₹Y minimum", then **Confirm and pack** (at the minimum) or **Deliver anyway** / **Move** (below it; Move shows a preview first); "Packing list and orders →"; the delivery's orders with their items.
- **Deliveries**: for each — "Today 5–6 PM", "Taking orders until 3 PM", pickup points, "N open orders · ₹X of ₹Y", progress bar, cash due, "Packing list and orders →", orders newest first, "N cancelled or finished orders" folded.
- Each order row: code, status, pickup point · "agreed to move if the minimum is missed" / "cancel if the minimum is missed", items "1 × Name · pack size ₹price", "Collect in cash: ₹X", a label when moved or rescheduled.
- **Finished and cancelled (N)** folded; **Your requests** with answers.

**Orders — "History"**: "Deliveries from earlier days and what happened to each order."; a week per page (Older / Newer); day headings ("Yesterday · Thu, 24 Dec"); each delivery: outcome (Completed / Moved / Cancelled / "Not collected — the admin resolves it" / "Not decided — the admin resolves it"), counts, "₹X taken in cash", "Delivery details →", orders with items ("Not handed over", "₹X was due in cash"), "N cancelled orders" folded.

**Delivery page**: "← All deliveries" (or "← History" for an earlier day); time and status line; decision panel when waiting; **1. Pick these items**; **2. Pack one bag per order** (grouped by pickup point, cash per order); **Go to pickup — hand over with code and PIN**; requests **Can't supply**, **Ask to cancel this order**, **Ask to cancel the whole delivery**; for an earlier day an outcome line and "The delivery day has passed…" note.

**Pickup**: "Nothing to hand over today — Deliveries appear here once you confirm them on the Orders tab."; choose delivery and pickup point; **I have arrived at [point]**; **Hand over an order** (order code, PIN shown as digits, Check → items and exact cash → "Cash ₹X received — hand over"); 5 wrong PINs lock the order; **Report no-show**; "Everyone here has collected."; refreshes every 30 seconds.

**Schedule**: "Delivery schedule — Campus orders are combined into runs on these days. Students can book up to 2 days ahead. Runs that already have orders keep their times when you edit."; every schedule listed (days, time, "Order by 3 PM · minimum ₹1,000", pickup points or "1 switched-off point", "Off", Edit), switched-off schedules mixed in; **+ Add schedule** (days, order by, delivery from/until, run minimum, pickup points, on/off; confirm step); **Upcoming runs**.

**Inventory**: search "Name or barcode", **Scan**, **+ Add item**; each item: photo or icon, name, "pack · ₹price · category", "Not counted" or "Free N · Reserved N · Approved N", In stock / Out of stock switch ("Mark X out of stock" preview dialog with "Keep in stock"), "Units in shop" editor. Item form: name, price, pack size, description, category or new category, veg / non-veg (restaurants), photo or icon, barcode and Scan, stock tracking ("Just in stock / out of stock — Easiest. You switch it off when you run out." or "Count units — Kuncolim counts down as students order and stops at zero." with units in shop), perishable, Show under Popular, Visible to students.

## The original admin dashboard (exact)

**Menu (9):** Overview · Exceptions · Sellers · Schedules · Pickup points · Student records · Pilot numbers · Settings · Ads — a side menu on laptops, one scrolling strip on phones.

- **Overview**: four counts (Active Mart shops, Active restaurants, Awaiting invite, Items listed), "Mart departments" (department → shop), "Manage sellers and invites →".
- **Exceptions**: "Everything that needs the Kuncolim team. Each decision needs a short note and is recorded in the audit log." Sections in this order: **Deliveries waiting for the shop's decision** ("Contact the shop first, then record their decision.", Deliver anyway / Move); **Seller requests**; **No-show reports to check**; **Locked PINs**; **Not collected and not reported after the window** ("Close this order without fault? Add a reason.", "Caused by the shop (record a seller failure)", "Cancel (no fault)").
- **Sellers**: "Shops (N)" table (shop, type, status, owner login or "Not invited", items); **Add a shop** (name, type, department with "taken by …", location, distance, icon); **Invite a seller or admin** (email, role, shop); current admins.
- **Schedules**: "Delivery schedules — Edit any shop's runs. Changes are recorded in the audit log."; a chip per shop; that shop's schedule editor; "Runs and orders".
- **Pickup points**: "Where students collect orders. A switched-off point disappears from the header and checkout; shops then need to untick it in their schedules."; rename, On/Off per point; add a new one.
- **Student records**: "Observation only during the pilot: no score, no penalty, no restriction. Used to calibrate rules after the pilot review. Shops never see this page."; All time / Last 30 days; a 13-column table (parts ordered, collected in original slot, collected after reschedule, rescheduled, free cancels, late cancels, after order-by, no reschedule possible, after reschedule, no-fault, verified no-shows, last order).
- **Pilot numbers**: "Real students only (test accounts excluded). Updated HH:MM."; sections Orders · Cancellations · Rescheduling and moves · No-shows · Deliveries and shop burden.
- **Settings**: "Applies to every shop and student. Changes are recorded in the audit log."; seven settings in one list (booking window; minimum gap between order-by and delivery; when free cancellation ends; always-free minutes after ordering; perishable reschedule limit; wrong PIN tries; times a shop may move an order).
- **Ads**: "A 'Sponsored' column appears on the right of Mart or Food Court on laptops while an ad is showing…"; "Your ads (N)" with Showing / Off (from the on/off switch only) and actions; **Add an ad** (placement, title, line, button text, link, picture, show from / until, show now).

## Files that make up the dashboards

Seller: `src/app/seller/**` and the shared `src/components/{access-denied,barcode-scanner,empty-state,form,page-skeleton}.tsx`, `src/components/fulfilment/decision-panel.tsx`, `src/components/schedule/{run-list,schedule-editor}.tsx`, `src/components/shop/product-visual.tsx`.
Admin: `src/app/admin/**` and the shared `access-denied`, `form`, `page-skeleton`, `decision-panel`, `run-list`, `schedule-editor`.
