# Requirements — Kuncolim v1

## Goal of v1

Prove that collective delivery runs work at NIT Goa. Success means students order repeatedly, most runs reach their minimum, and sellers keep delivering.

## In scope

- One market: NIT Goa.
- One seller per category. Initial categories: **Groceries**, **Food**, **Stationery** (final list is data, set by admin).
- Seller-delivered runs to campus drop points.
- Pay at collection (cash or UPI to the seller), recorded in the app.
- Mobile-first web app (installable PWA).

## Out of scope for v1

- Medicine (regulatory review needed first).
- Online prepayment, refunds through a payment gateway, commission settlement.
- Several sellers in one category, round robin, redistribution, substitutions, price comparison.
- Delivery to rooms, delivery partners, live map tracking.
- Coupons, reviews, recommendations, native apps.

## Roles

### Student

- Sign up with an approved college email domain, verify, log in, reset password.
- Manage profile and phone number.
- Browse categories, search products.
- See open runs with progress ("₹1,450 of ₹2,000 · closes 3:00 PM").
- Cart across categories; checkout splits into one suborder per seller.
- Choose whether a short run may move the order to the next run.
- Cancel free until cutoff.
- See order code and OTP per suborder; track status; order history.
- Raise a complaint on a suborder.
- Get notifications: run closing soon, run confirmed, run moved/cancelled, item removed, ready at drop point.

### Seller (invited by admin)

- Shop profile and open/closed switch.
- Products: add, edit, deactivate; photo; price; barcode.
- Stock: one-tap in/out of stock, barcode scan to find a product, quick search, quantity mode or simple mode.
- Run schedules: days of week, cutoff time, delivery time, drop point, minimum value.
- Runs: see live total, orders and packing list; at cutoff confirm, deliver anyway, or move to next run.
- Mark items out of stock while packing.
- At the drop point: verify OTP, mark paid (cash/UPI), mark no-show.
- See sales history.

### Admin

- Manage market settings (email domains, limits, deadlines).
- Invite sellers, assign each to a category, suspend sellers.
- Manage categories and drop points.
- See today's runs and all orders; override run decisions with a reason.
- Handle complaints; review blocked students.
- Export packing lists; simple reports (orders, runs qualified, repeat students, no-shows).
- Audit log of sensitive actions.

## Quality targets

- Works from 360 px width; touch targets at least 44 px.
- Loading, empty, error and success states on every screen.
- WCAG 2.1 AA basics: contrast, labels, keyboard use.
- Usable on a cheap Android phone on a slow connection.
- A seller can mark an item out of stock in under 5 seconds.
