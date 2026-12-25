# Kuncolim — roadmap from start to launch

_Last updated 25 Dec 2026._ One place to see what Kuncolim is, what is built, what comes next and how it goes live.

More detail: `docs/brief/Kuncolim_Project_Brief_v2.1.pdf` (the final specification) · `BUSINESS_RULES.md` (every rule) · `DECISIONS.md` (decisions and open questions) · `PROGRESS.md` (test results per phase) · `DEPLOY.md` (step-by-step setup of emails and hosting) · `TESTING.md` (how the tests run).

## 1. What Kuncolim is

A mobile-first marketplace for NIT Goa students, selling from shops in Cuncolim market.

- **Mart**: Groceries, Fruit, Stationery, Healthcare (no medicines). One shop per department.
- **Food Court**: several restaurants; one restaurant per cart.
- Mart and Food Court share one cart. Each shop combines campus orders into **scheduled deliveries** with a minimum order value, so even a ₹10 item travels with everyone else's order.
- Students collect at a pickup point (Hostel Gate 1 or 2) with an **order code** and a private **4-digit PIN**.
- Payment in the pilot: **Mart is cash on pickup**. **Food needs a small online advance** with a **7-minute free cancellation** (Phase 6). No live money until the owner approves it.

## 2. How we build

1. One phase at a time. Before each phase, the plan and its tasks are explained and questions answered; then it is built.
2. Every change: its own branch → pull request → automatic checks (format, lint, typecheck, unit tests, `next build`, `cf:build`) → browser tests in the Cloudflare runtime → **owner approval** → merge into `main`.
3. Merging into `main` deploys the live site automatically.
4. Every database change is a migration in `supabase/migrations`, applied to `kuncolim-dev` and committed.
5. Undecided rules stay as settings; no business rule is invented. Demo data uses fictional shop names.
6. No secrets in git or chat. No live money. PINs never appear in logs, seller screens or receipt images.

## 3. Status at a glance

| Phase  | What                            | Status                                       | Pull requests  | Merged    | Done when                                                          |
| ------ | ------------------------------- | -------------------------------------------- | -------------- | --------- | ------------------------------------------------------------------ |
| 0      | Planning (docs from brief v2.1) | ✅ Done                                      | #1             | 21 Dec    | Owner confirms                                                     |
| 1      | Foundation                      | ✅ Done                                      | #1             | 21 Dec    | `/api/health` ok in the Workers runtime; CI green                  |
| 2      | Accounts and roles              | ✅ Done                                      | #2, #5, #6     | 21–22 Dec | Students can't reach seller/admin data; shops can't see each other |
| 3      | Catalogue, cart, storefront     | ✅ Done                                      | #3, #4, #7, #8 | 22–23 Dec | Brief tests 13–15, 20, 21                                          |
| 4      | Delivery runs and cash checkout | ✅ Done                                      | #9             | 23 Dec    | ₹10 grocery order placed; tests 01, 07, 16, 17                     |
| 5      | Fulfilment (decisions, pickup)  | ✅ Done                                      | #10            | 23 Dec    | ₹10 order collected with PIN; tests 03, 08                         |
| —      | Improvements after Phase 5      | ✅ Done                                      | #11–#15        | 24 Dec    | Owner approved each                                                |
| 6      | Money (practice payments)       | ⏳ Next — waiting for owner decisions (§8.9) | —              | —         | Tests 02, 05, 06, 09, 10, 12, 19                                   |
| 7      | Admin, policy, ads              | Planned                                      | —              | —         | Tests 04, 11, 18; an admin runs a full day without SQL             |
| 8      | Final check                     | Planned                                      | —              | —         | Report of passed / failed / unverified for all 21 tests            |
| Launch | Real launch with students       | Owner steps (§11)                            | —              | —         | §11 checklist complete                                             |

**Everything still to build, as one checklist: §13.**

## 4. Where it runs

| Part                                      | Where                                                                                                                                 |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Code                                      | GitHub `ashishmaurya0210-debug/Kuncolim`. `main` is always deployable.                                                                |
| App                                       | Next.js 16, TypeScript, Tailwind 4 on **Cloudflare Workers** (OpenNext adapter). The Worker runs in **Mumbai**, next to the database. |
| Database, sign-in, files, timed jobs      | **Supabase** project `kuncolim-dev` (Mumbai, ref `pqjooclkavvvstvskyyg`).                                                             |
| Emails (sign-up, password reset, invites) | **Brevo** SMTP, sent by Supabase Auth. Templates in `supabase/templates/`.                                                            |
| Live site                                 | https://kuncolim.ashish123.workers.dev — uses the development database.                                                               |
| Production                                | Not created yet (§11).                                                                                                                |

**How a change goes live**

1. Branch → pull request → the GitHub check `check` passes. (Cloudflare's "Workers Builds" check fails on every pull-request branch because of a Cloudflare preview-build setting; it does not affect `main`.)
2. The owner says "merge" → squash-merge into `main`.
3. Cloudflare Workers Builds builds `main` (`npx opennextjs-cloudflare build`) and deploys it (`npx opennextjs-cloudflare deploy`) in about a minute. Each deploy reports a Version ID.
4. Database migrations are applied to `kuncolim-dev` before the merge, so the live site never runs ahead of its database.

**Timed jobs (Supabase Cron)**

- `kuncolim-close-runs` — every minute: closes deliveries at their order-by time.
- `kuncolim-ensure-runs` — daily at 00:05 IST: creates deliveries for today and the booking window.
- Phase 6 adds: release unpaid holds, send the advance to the restaurant after 7 minutes, retry unfinished money steps.

**Secrets** (never in git or chat): `SUPABASE_SECRET_KEY` (a Cloudflare secret, needed for invites). The pickup PIN secret lives only in Supabase Vault. Payment provider keys come later, after approval.

## 5. What is built, by phase

### Phase 0 · Planning (21 Dec, #1)

- Docs from brief v2.1: requirements, business rules, decisions, architecture, database, testing, roadmap.

### Phase 1 · Foundation (21 Dec, #1)

- Next.js app with TypeScript, Tailwind, ESLint, Prettier, Vitest and a GitHub CI check.
- Hosting on Cloudflare Workers through OpenNext; `/api/health`.
- Supabase clients and the first tables: markets, market settings, pilot dates.
- Mart (yellow/green) and Food Court (red/white) themes, DM Sans font, phone-first layout.

### Phase 2 · Accounts and roles (21–22 Dec, #2, #5, #6)

- Sign up only with a student-format NIT Goa email (for example `24eee1007@nitgoa.ac.in`), email verification, sign in, sign out, forgot / reset password.
- Roles: student, seller, admin. Sellers and admins are invited. Only admins may also be students; they switch workspace from their profile, and the last workspace reopens.
- Account page (name, phone, roles). Seller and admin pages are checked on the server.
- Row-level security on every table; role changes are audited.
- Email fixes: clear sending errors, expired links handled, a new confirmation link for unconfirmed accounts.

### Phase 3 · Catalogue, cart and storefront (22–23 Dec, #3, #4, #7, #8)

- Shops, departments (one shop each), categories, menu tags, products, sizes and extras, stock (on hand / reserved / approved), photos.
- Demo data: 4 Mart shops and 3 restaurants (fictional names).
- Student: Mart (department row, shop card, categories, search, filters, sort, product grid); Food Court (category circles, restaurant cards, menu with tag filter, dish page with sizes and extras); one shared cart (one restaurant per cart); saved items; View cart bar on phones.
- Storefront design (22 Dec): K-bag logo, NIT Goa with a pickup point dropdown, search bar, Saved / Orders / Cart / initials, Mart / Food Court tabs on shopping pages only, ads column on laptops, phone header on one row.
- Seller: shop open / closed, inventory (search, barcode scan, in / out of stock, quantities, add and edit items with a photo).
- Admin: overview, sellers, add a shop (one per department), invite a seller or admin, ads (add with a picture, on/off, dates, delete).

### Phase 4 · Delivery runs and cash checkout (23 Dec, #9)

- Delivery schedules per shop (days, order-by time, delivery window, minimum, pickup points); deliveries are created daily for the booking window.
- Live delivery card on Mart and restaurant pages: next delivery, order-by time, progress to the minimum for the chosen gate.
- Mart checkout (cash on pickup): one section per shop with delivery time, pickup point, the choice if the minimum is missed (move once or cancel), amounts and cancellation terms. Food stays in the cart until Phase 6.
- Orders: one code per shop part (`KN###-n`), private PIN (tap to show; worked out from a secret, never stored), a receipt per shop with image download (no PIN), cancel before the free deadline.
- Stock is held at checkout; if two students race for the last unit, only one gets it.
- Seller: Orders and Schedule tabs. Admin: Schedules (any shop), Pickup points (add, rename, on/off), Settings.

### Phase 5 · Fulfilment (23 Dec, #10)

- Deliveries close at their order-by time (checked every minute).
- Shop decision: **Confirm and pack** at or above the minimum; below it **Deliver anyway** or **Move** (with a preview). An admin can record the decision with a reason.
- Student: free cancellation until 30 minutes before the order-by time (always free for 2 minutes after ordering); a warning before a recorded cancellation; **Can't collect** (send a friend, reschedule once, or cancel).
- Packing list; "I have arrived"; handover with code + PIN and the exact cash; 5 wrong PINs lock the order; one handover only; no-show reports checked by the admin.
- Seller requests (cancel an order, cancel a delivery, can't supply an item); out-of-stock shows the affected orders first; perishable items.
- Admin: Exceptions, Student records, Pilot numbers, Settings (7 settings).

### After Phase 5 (24 Dec, #11–#15)

- **#11** A closed shop takes no new cart items.
- **#12** Seller Orders: live deliveries first; uncollected ones kept visible.
- **#13** Speed: the Worker runs in Mumbai, fewer database calls, instant loading screens. Live pages went from 2.5–2.8 s to about 0.6 s.
- **#14** The Mart tab links straight to the first department (a tap responds in under 0.1 s).
- **#15** Seller Orders shows today and upcoming; History for earlier days; newest orders first; a delivery waiting for a decision lists its orders and items.

## 6. What each role can do today

### Student

- Sign up and sign in with the college email; choose a pickup point.
- Browse Mart and Food Court; search, filter, sort; save items.
- One cart for Mart shops plus one restaurant. Food can be added; ordering food opens in Phase 6.
- Check out Mart orders, paying cash on pickup. For each shop: delivery time, pickup point, and what happens if the minimum is missed.
- Orders: a receipt per shop, private PIN, "free until" time, cancel, **Can't collect** (send a friend, reschedule once, cancel), receipt image (no PIN), notes when a shop moved the order or removed an item.
- Account: name and phone.

### Seller

**On every page:** the shop's name and a **Shop open / Shop closed** switch (closed: students can't add its items to the cart). **Tabs:** Orders · Pickup · Schedule · Inventory. A seller lands on Orders after signing in.

**Orders — "Today and upcoming"**

- A note if orders from earlier days were never handed over, with a link to History.
- **Decide this delivery** (after the order-by time): **Confirm and pack** at the minimum; below it **Deliver anyway** or **Move** (shows what will happen first). Below the buttons: every order with its items, and a link to the packing list.
- **Deliveries** (today and coming days): time, pickup points, progress bar to the minimum, number of orders, cash due.
- Each order, **newest first**: code, pickup point, the student's choice if the minimum is missed (move or cancel), items with quantities and prices, cash to collect, a label if it was moved or rescheduled. Cancelled orders are folded away.
- Finished and cancelled deliveries, folded away.
- **Your requests** to the Kuncolim team and their answers.

**Orders — "History"**

- Earlier days, newest first, one week per page (Older / Newer).
- Each delivery: what happened (Completed, Moved, Cancelled, Not collected, Not decided), counts, cash taken; every order with its items. Orders never handed over show "Not handed over". Cancelled orders are folded away.

**Delivery page** (open a delivery)

- The decision buttons, if a decision is waiting.
- **1. Pick these items** (total per item) and **2. Pack one bag per order** (grouped by pickup point, with the cash to collect).
- **Go to pickup**, on the delivery day.
- Requests decided by the admin: **Can't supply** (an item), **Ask to cancel this order**, **Ask to cancel the whole delivery**.
- For an earlier day: what happened, and a link back to History.

**Pickup**

- Choose the delivery and the pickup point.
- **I have arrived at [gate]** → the students' orders show "Ready".
- **Hand over an order**: enter the order code and PIN → see the items and the exact cash → "Cash ₹X received — hand over". Wrong PINs are limited (5 tries).
- **Report no-show** (the admin checks every report before it counts).
- The seller never sees a PIN.

**Schedule**

- Each schedule: days, order-by time, delivery from–until, minimum (₹), pickup points, on/off.
- Add or edit schedules. Deliveries that already have orders keep their promised times.
- A list of upcoming deliveries.

**Inventory**

- Search by name or barcode, or **Scan** with the phone camera. An unknown barcode offers to add the item.
- Each item: photo, price, an in stock / out of stock switch (it first shows which open orders would be affected), units in shop (can't go below what's already reserved), and free / reserved / approved counts.
- **Add or edit an item**: name, price, pack size, category (or a new one), veg / non-veg, photo (under 2 MB) or an icon, barcode, and stock tracking (count units, or just in / out of stock).

### Admin

- **Overview**.
- **Exceptions**: deliveries waiting for a decision (record one with a reason), seller requests, no-show reports, locked PINs (reset), uncollected orders.
- **Sellers**: all shops, add a shop, invite a seller or an admin.
- **Schedules**: any shop's schedules and deliveries, with their orders.
- **Pickup points**: add, rename, switch off (refused while open orders use it).
- **Student records**: counts per student (no score; test accounts left out; sellers never see it).
- **Pilot numbers**.
- **Settings**: booking window (days); minimum gap between order-by and delivery; when free cancellation ends before the order-by time; always-free minutes after ordering; how many days later a perishable order can be rescheduled; wrong PIN tries before a lock; how many times a shop may move an order.
- **Ads**: add with a picture, on/off, dates, delete.
- Switch to the student workspace from the profile.

## 7. Brief acceptance tests (01–21)

| Test | What                                           | Status                                               |
| ---- | ---------------------------------------------- | ---------------------------------------------------- |
| 01   | Collective threshold                           | ✅ Phase 4                                           |
| 02   | Mixed cart with the food advance               | Phase 6                                              |
| 03   | Minimum missed (deliver anyway, move, cancel)  | ✅ Phase 5                                           |
| 04   | Pilot boundary (Mart cash-only until set date) | Phase 7                                              |
| 05   | Food 7-minute deadline                         | Phase 6                                              |
| 06   | Seller cancellation refunds                    | Phase 6                                              |
| 07   | Inventory race for the last unit               | ✅ Phase 4                                           |
| 08   | Pickup with PIN                                | ✅ Phase 5                                           |
| 09   | Payment retry cases                            | Phase 6                                              |
| 10   | Coupons                                        | Phase 6                                              |
| 11   | Data isolation                                 | Phase 7 (access rules tested in every phase since 2) |
| 12   | Delivery timing with food                      | Phase 6                                              |
| 13   | Mart filters                                   | ✅ Phase 3                                           |
| 14   | Food: category first                           | ✅ Phase 3                                           |
| 15   | Food: restaurant first                         | ✅ Phase 3                                           |
| 16   | Switch restaurant                              | ✅ Phase 4                                           |
| 17   | Independent slots and receipts                 | ✅ Phase 4                                           |
| 18   | Ad visibility                                  | Phase 7                                              |
| 19   | Cancel food within 7 minutes                   | Phase 6                                              |
| 20   | Mode colours                                   | ✅ Phase 3                                           |
| 21   | Small screens                                  | ✅ Phase 3                                           |

## 8. Next — Phase 6: money (practice payments)

Students pay the food advance online; no real money moves (a practice payment company stands in for Razorpay). Items marked ❓ need the owner's decision.

**The idea** (one ₹500 food order with a 10% advance; 10% is only an example)

1. The student pays ₹50 online and the order is confirmed.
2. Within 7 minutes they can cancel free: the ₹50 goes back to the same UPI or card.
3. At 7 minutes, if not cancelled, the ₹50 is sent to the restaurant.
4. At pickup, the student pays the remaining ₹450 in cash.
5. If the restaurant cancels, at any time, the student gets all ₹50 back.

### 8.1 Student: checkout and paying

- 1.1 Checkout shows, per shop: total, pay now, pay at pickup. Mart stays 100% cash in the pilot; only food has a pay-now part.
- 1.2 Advance = % of the food bill after any coupon, with rounding and a minimum ❓.
- 1.3 The terms shown at checkout are saved on the order; later setting changes never affect it.
- 1.4 "Place order and pay ₹50" → a practice payment page marked "Test payment — no money moves", with Pay and Fail.
- 1.5 Items are held for 15 minutes while paying. A failed or timed-out payment releases them; the cart is kept so the student can retry.
- 1.6 If the cart has food, the Mart parts also wait for the payment: the whole cart is placed together or not at all, with separate codes and PINs per shop.
- 1.7 A payment that arrives after the 15 minutes is refunded automatically.
- 1.8 Food joins a delivery only if its 7 minutes end before that delivery's order-by time, plus any extra buffer ❓; otherwise the next delivery is offered.
- 1.9 Until the advance % is set, food ordering shows "not open yet". It is never switched to cash-only.

### 8.2 Student: after paying

- 2.1 The order page shows a 7-minute countdown kept by the server; reloading doesn't reset it.
- 2.2 Cancel within 7 minutes → full refund, shown as "Refund initiated" then "Refunded". Only the food receipt changes; Mart parts carry on.
- 2.3 After 7 minutes there is no cancel button (current rule) ❓. The brief suggested allowing a late cancel where the restaurant keeps the advance.
- 2.4 If the student doesn't collect, the restaurant keeps the advance ❓.
- 2.5 Restaurant cancels, or a food delivery is cancelled for any shop-side reason → full refund, no mark on the student's record.
- 2.6 Receipts show the advance paid, the cash due at pickup and the refund status.

### 8.3 Restaurant (seller)

- 3.1 A food order goes to preparation only after both the 7 minutes and the delivery decision.
- 3.2 Each food order shows "₹50 paid online" (sent to you / waiting / refunded) and "Collect ₹450".
- 3.3 History shows cash collected, online advances, transfers and refunds separately.
- 3.4 An approved "Ask to cancel" refunds the student automatically, and takes the advance back from the restaurant if it was already sent.

### 8.4 Admin

- 4.1 Settings: advance %, rounding and minimum; payment hold (15 minutes); free-cancel time (7 minutes); food buffer.
- 4.2 A new **Money** page: every payment, refund, transfer and take-back, with problems at the top.
- 4.3 Exceptions also lists failed refunds, take-backs that failed (restaurant has no balance) and payment messages that match no order. Each fix needs a reason and is logged.

### 8.5 Coupons

- 5.1 The admin creates coupons: code, ₹ off or % off (with a maximum), start and end dates, which shops or categories, uses per student, total budget, on/off.
- 5.2 Kuncolim pays for the discount, not the shop ❓. The shop still gets the full price.
- 5.3 The student enters the code at checkout; the discount is split across the eligible shops in a fixed way.
- 5.4 The advance is worked out after the discount: ₹500 food with a ₹50 coupon → ₹45 online + ₹405 cash; the restaurant is credited ₹500.
- 5.5 Two students taking the last use at the same moment → only one gets it.
- 5.6 Cancelling one shop's part leaves the others' discount alone; a coupon never becomes cash. A cancellation gives the coupon use back ❓.
- 5.7 A delivery's minimum counts the price before the coupon.

### 8.6 Built-in safety (no decision needed)

- 6.1 Money only moves inside the database, with locks — never from the browser.
- 6.2 Every money step has a unique key: a double tap, repeated message or retried job never pays or refunds twice.
- 6.3 Payment messages are checked with a signature and stored once.
- 6.4 A cancellation and the 7-minute transfer are decided one at a time: both can never happen for the same order.
- 6.5 Unfinished money steps go on a work list that retries; after a crash, the system checks with the provider before retrying.
- 6.6 Every money movement gets an accounts line, and online + cash always equals the bill.
- 6.7 Every-minute jobs release expired holds and send 7-minute transfers. The exact deadline decides who gets a free cancel, even if a job runs late.

### 8.7 Not in Phase 6

- Real money (needs Razorpay onboarding and a legal review of the cancellation terms).
- An online advance for Mart.
- A wallet or coins (never).
- Messages to students (Phase 7).

### 8.8 How it is proved (brief tests)

- **02** A ₹720 mixed cart charges ₹50 online; cancelling the food in time refunds ₹50 and leaves ₹220 cash for the two Mart parts.
- **05** Cancel at 6:59 → no transfer; at 7:00 or 7:01 → exactly one.
- **06** The restaurant cancels before and after 7 minutes → full refund; a failed take-back becomes an admin item.
- **09** Failed payment, duplicate message, late success, missing message, failed refund, crash after sending.
- **10** ₹45 + ₹405 + ₹50 = ₹500; an expired code; two redemptions at once; one shop cancelled.
- **12** A food payment just before the order-by time, and an interrupted job: the 7 minutes are always kept.
- **19** Cancel food within 7 minutes → only the food receipt shows the refund.

Build order: **Part A** (8.1–8.4 and 8.6, food payment), then **Part B** (8.5, coupons), each as its own pull request for approval. Four database changes; no new services or libraries. Also removed: two old database functions left from Phase 4.

### 8.9 Decisions needed before Phase 6 (❓)

| #   | Question                                                                        | If undecided                                   |
| --- | ------------------------------------------------------------------------------- | ---------------------------------------------- |
| a   | Advance: what %, rounded how, any minimum amount?                               | Settings; food stays closed until they are set |
| b   | Can a student cancel food after 7 minutes (8.2 item 2.3)?                       | No (current rule R9.10)                        |
| c   | Food no-show: does the restaurant keep the advance (8.2 item 2.4)?              | Brief's suggestion: the restaurant keeps it    |
| d   | Extra buffer before the order-by time for food (8.1 item 1.8)?                  | Setting (`food_cutoff_buffer_minutes`)         |
| e   | Coupons paid by Kuncolim? Does a cancellation give the use back (8.5 5.2, 5.6)? | Brief's example: paid by Kuncolim              |
| f   | Are the owner's planned food rule changes still coming?                         | Build with the current food rules              |

## 9. Phase 7 — admin, policy and ads

- **Shop assignments**: the admin chooses which shop serves each department.
- **Roles**: the admin changes a person's role, with a reason, audited. (Today the admin can only invite.)
- **Pilot dates**: the admin sets the launch time and the date until which Mart stays cash-only.
- **Audit history**: the admin sees every recorded change — who, what, when and why. (Changes are recorded today, but there is no screen.)
- **Policy versions**: the exact terms (advance, cancellation) saved with each order.
- **Student record**: order outcomes (observation only in the pilot: no score, no limits).
- **Messages to students**: order confirmed, stock change, delivery decision, time change, seller arrived, cancellation, refund.
- **Order status timeline** on the student's order page: placed → accepted by the shop → ready at the pickup point → collected (or cancelled, with the refund status).
- **Complaints**: students **Report a problem** from the order page; sellers report a money mismatch; the admin sees each complaint with the order's payment history and records the outcome.
- **Ad campaigns**: closing an ad collapses its space; a profile setting brings ads back.
- Proposed for Phase 7 as well (not yet in any phase):
  - a seller editor for dish sizes and extras (today they are seeded);
  - admin pictures for categories, departments and shops;
  - admin editing of any shop's items and stock (everything a seller can set, an admin can set — D24).
- Brief tests **04** (Mart stays cash-only until the set date; earlier orders keep their terms), **11** (no one can read or change another student's, shop's or market's orders; no PINs or keys in seller responses or logs), **18** (ads).
- Done when an admin can run a full day without SQL.

## 10. Phase 8 — final check

- All 21 brief acceptance tests, run again together.
- Permission tests for every role.
- A full check in the Cloudflare runtime.
- Guides for sellers and admins.
- A report: passed / failed / not verified.

## 11. Going live (real launch)

### Already set up (development)

- Cloudflare Workers project `kuncolim`, deploying `main` automatically.
- Supabase `kuncolim-dev` with all 20 migrations, timed jobs and the PIN secret.
- Brevo SMTP for sign-up, password-reset and invite emails, with Kuncolim templates.

### Owner steps before launch (cannot be built)

- College permission.
- Shop agreements and FSSAI registration.
- Razorpay onboarding: account type, minimum amounts, settlement time, fees, refund reserve.
- Legal review of the cancellation terms (Consumer Protection (E-Commerce) Rules 2020, rule 4(8)).
- All decisions in `DECISIONS.md` (P-FOOD, P-NONFOOD, P-LATE, P-FORFEIT, P-RUN, P-COUPON, P-PAY, P-LEGAL, P-REV).

### Technical steps before launch

1. Create a **production** Supabase project; apply every migration; set market settings, pilot dates (`launch_at`, `cod_only_until`) and the Vault PIN secret.
2. Point the Cloudflare build variables at production (Supabase URL, publishable key, site URL) and add `SUPABASE_SECRET_KEY` as a secret.
3. A custom domain (for example `kuncolim.in`); update Supabase Auth's Site URL and redirect URLs.
4. Brevo: send from an authenticated domain address (not Gmail), and raise Supabase's email rate limit.
5. Supabase Auth: turn on leaked-password protection.
6. Real shops and their seller accounts; no demo data (demo data lives only in `supabase/seed.sql`).
7. Live payments only after the owner approves them (P-PAY, P-LEGAL): Razorpay keys as secrets, a test-mode run first.
8. Launch-day checks (`DEPLOY.md` §D): phone and laptop browsing, password reset, student sign-up, shop-owner invite, Brevo delivery logs.

## 12. Open items (as of 25 Dec)

**Owner steps pending**

- Add `SUPABASE_SECRET_KEY` in Cloudflare (needed for shop-owner invites), then test an invite.
- Supabase → Authentication: turn on leaked-password protection.
- Disconnect the old Vercel projects from the repository.
- Optional: `NEXT_PUBLIC_SUPPORT_EMAIL`; fix the Cloudflare preview-build setting.
- Only **Kirana Store** has a seller account. The other six shops (Fresh Basket, Paper Point, Daily Care, Crust & Co., Zaika Kitchen, Bun Street) have none, so nobody can decide their deliveries except an admin (Exceptions).

**Dashboard update (25 Dec, trial)**

- The plainer seller and admin dashboards are a trial. The owner gives the final dashboard plan on 26 Dec; the original stays on branch `dashboard-original` and `docs/DASHBOARD_ORIGINAL.md` says how to go back.

**Questions still open from Phase 5**

- Should Deliver anyway / Confirm and pack still be allowed after the delivery time? (Suggested: only Move.)
- Mark the owner's two real accounts as test accounts?
- Delete the switched-off test schedules left by the browser tests?

**Known gaps**

- No seller editor for sizes and extras (they are seeded) — proposed for Phase 7.
- No admin screens for category, department or shop pictures — proposed for Phase 7.
- An earlier day's delivery page still shows the packing steps (only "Ask to cancel" matters there).
- Students aren't messaged when a shop moves an order or removes an item; it shows on the order page (messages are Phase 7).
- Catalogue data isn't cached across requests (would need a Cloudflare storage service — ask first).

## 13. Everything still to build (checklist)

Ticked as each part is merged. Phases go in order, and the owner approves every pull request.

**Phase 6 — money (practice payments)** (§8)

- [ ] Food advance at checkout and the practice payment page
- [ ] 15-minute payment hold, retry, automatic refund of a late payment
- [ ] A cart with food is placed together, after the payment
- [ ] 7-minute countdown and free cancel with refund
- [ ] Advance sent to the restaurant at 7 minutes; taken back when the shop cancels later; admin recovery when a take-back fails
- [ ] Money records: accounts lines, verified payment messages, retry work list, every-minute jobs
- [ ] Restaurant screens: "paid online" and "collect in cash" per order; money in History
- [ ] Admin: Money page, money items in Exceptions, food settings
- [ ] Coupons: admin page, code at checkout, split across shops, limits and budget
- [ ] Remove the two old Phase 4 database functions
- [ ] Brief tests 02, 05, 06, 09, 10, 12, 19

**Phase 7 — admin, policy and ads** (§9)

- [ ] Shop assignments screen
- [ ] Roles screen
- [ ] Pilot dates screen
- [ ] Audit history screen
- [ ] Policy versions
- [ ] Student record of order outcomes
- [ ] Messages to students
- [ ] Order status timeline for students
- [ ] Complaints: student "Report a problem", seller money mismatch, admin handling
- [ ] Ad campaigns: close, collapse, restore from the profile
- [ ] Proposed: sizes and extras editor; admin pictures; admin editing of any shop's items and stock
- [ ] Brief tests 04, 11, 18; an admin runs a full day without SQL

**Phase 8 — final check** (§10)

- [ ] All 21 brief tests together
- [ ] Permission tests for every role
- [ ] Full check in the Cloudflare runtime
- [ ] Seller and admin guides
- [ ] Final report: passed / failed / not verified

**Before launch** (§11)

- [ ] Owner: college permission, shop agreements and FSSAI, Razorpay onboarding, legal review, open decisions
- [ ] Production Supabase project, production build settings, custom domain, Brevo domain sender, leaked-password protection
- [ ] A seller account for every real shop; no demo data
- [ ] Live payments, only after approval (test mode first)
- [ ] Launch-day checks

**After the pilot** (not planned yet)

- Mart online advance based on the student's record (P-NONFOOD)
- More markets and cities
- How Kuncolim earns (P-REV)
- Caching catalogue data if traffic grows
