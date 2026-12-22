# Requirements — Kuncolim pilot

Final specification: `docs/brief/Kuncolim_Project_Brief_v2.1.pdf` (20 Dec 2026). Rules: `BUSINESS_RULES.md`.

## Goal

NIT Goa students place individual orders; each shop combines them into a scheduled delivery so even a ₹10 purchase travels with the rest of the run.

## Scope

| Area       | Pilot                                                                                           |
| ---------- | ----------------------------------------------------------------------------------------------- |
| Market     | One campus (NIT Goa).                                                                           |
| Mart       | Groceries, Fruit, Stationery, Healthcare (non-medicine). One active seller each.                |
| Food Court | Several restaurants. One restaurant per cart.                                                   |
| Delivery   | Sellers deliver their own runs to fixed drop points. No fleet.                                  |
| Payment    | Mart COD-only for the pilot window; food mandatory advance + COD. Fake provider until approved. |
| Collection | Order code + private 4-digit PIN at the drop point.                                             |

## Roles

Students sign up with a student-format `nitgoa.ac.in` email. Sellers and admins are invited. Only admins can also hold the student role; they switch workspace from their profile, and Kuncolim reopens the last workspace used. Every screen works on phone and laptop.

### Student

Sign in, browse Mart and Food Court, see run progress, save items, shared cart, pick slot / drop point / fallback per seller, apply a coupon, pay the advance, receive per-seller receipts, track, cancel, collect with PIN, report a problem.

### Seller

Today's runs, schedule (cutoff, delivery window, minimum, gates), inventory (search, barcode, toggle, quantities: free/reserved/approved), approve orders, cutoff decision, packing list, verify pickup and record COD, order and money history, report a mismatch.

### Admin

Market setup (roles, seller assignments, drop points, pilot dates, coupons, ads), exceptions queue (missed cutoffs, unanswered decisions, stock failures, disputed pickups), money and support (complaints, refunds, transfers, reversals, unmatched provider events), audit history.

## Screens (student)

- Header: wordmark + bag icon, pickup selector, search, saved, orders, profile initials, cart.
- Mart / Food Court tabs switch the whole theme (yellow/green ↔ red/white). Cart and pickup point persist.
- Mart: department row, run card (seller, next drop, cutoff, progress), left filter rail, two-column grid, sort.
- Food Court: swipeable category row, restaurant cards, menu with options and extras.
- Cart / checkout: seller sections with slot, drop point, fallback; coupon; bill breakdown; place order; success with per-seller receipts.
- Orders: receipts, PIN (private), status timeline, cancel, report problem. Receipt image without PIN.
- View cart bar fixed at the bottom on phones when the cart has items.
- Sponsored column/area (R2.11–R2.14).

## Quality targets

- Designed at 390 × 844; works at 320, 360, 390, 430 px and desktop. Only the food category row scrolls sideways.
- DM Sans, white cards, rounded controls. Labels stay readable in both themes.
- Touch targets ≥ 44 px, keyboard accessible, WCAG 2.1 AA contrast.
- Every screen has loading, empty, error and success states.

## Acceptance tests

Brief §21 (01–12, rules and money) and §22 (13–21, interface). All must pass before the pilot; payment tests run against the fake provider.

## Not in the pilot

See `BUSINESS_RULES.md` §15.
