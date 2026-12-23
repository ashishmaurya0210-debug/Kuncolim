# Decisions

## Confirmed (brief v2.1, final configuration — 21 Dec 2026)

| #   | Decision                                                                                                                                                                           |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Product name **Kuncolim** (was Campus Cart). First market NIT Goa; shops in Cuncolim market.                                                                                       |
| D2  | Mart departments Groceries, Fruit, Stationery, Healthcare (non-medicine), one active seller each. Food Court with several restaurants, one restaurant per cart. Medicine excluded. |
| D3  | Shared cart; per-seller slot, drop point, fallback, receipt, order code and PIN.                                                                                                   |
| D4  | Sellers deliver their own runs to fixed drop points; no fleet. Collective minimum per run.                                                                                         |
| D5  | Mart 100% COD during the pilot window (≤ 15 days); food mandatory advance + COD from day one.                                                                                      |
| D6  | 7-minute free food cancellation; automatic transfer at the deadline (sandbox only until approved).                                                                                 |
| D7  | Platform coupons; no coins. Refunds to the original payment method; no wallet.                                                                                                     |
| D8  | Seller approval of orders commits stock.                                                                                                                                           |
| D9  | Mart theme yellow/green, Food Court red/white, DM Sans. Optional Sponsored ad area.                                                                                                |
| D10 | Hosting on **Cloudflare Workers** (replaces Vercel). Supabase for data, auth, storage, cron.                                                                                       |
| D11 | Fake payment provider during development; no live money.                                                                                                                           |
| D12 | Categories, departments, sellers, drop points and markets are data, never git branches.                                                                                            |
| D13 | Every screen works on phone and laptop.                                                                                                                                            |
| D14 | Only admins may hold more than one role (admin + student). Admins switch workspace from their profile page.                                                                        |
| D15 | Kuncolim reopens the workspace a person used last (student, seller or admin).                                                                                                      |
| D16 | Sellers and admins join by invite only. Public sign-up is for students only.                                                                                                       |
| D17 | Student sign-up accepts only student-format `nitgoa.ac.in` addresses (e.g. `24eee1007@nitgoa.ac.in`, case-insensitive). Faculty-style addresses are refused. Resolves P1.          |
| D18 | Verification and invite emails go through Brevo SMTP (free tier, 300/day), configured in Supabase Auth.                                                                            |
| D19 | The owner has one account (admin + student roles).                                                                                                                                 |
| D20 | Storefront follows the owner's 22 Dec design: K-bag logo (black/yellow on Mart, white/red on Food Court), search in the header, pickup selector, categories card, wide layout.     |
| D21 | Pickup points shown in the header are data: Hostel Gate 1 and Hostel Gate 2 for NIT Goa. The choice is remembered on the device.                                                   |
| D22 | Ads: admins add them on /admin/ads and turn them on or off. A "Sponsored" column shows on the right of Mart or Food Court, laptops only, and only while an ad is on.               |
| D23 | Category, department and shop pictures are admin-managed slots; until filled, the item illustration or a plain tile shows.                                                         |
| D24 | Admins can edit everything sellers can: schedules of any shop, pickup points and delivery settings (owner, 23 Dec).                                                                |
| D25 | Phase 4 places the Mart part of the cart (COD). Food stays in the cart until online payment (Phase 6).                                                                             |
| D26 | Booking window: today + 2 days (setting `booking_days`, admin-editable). Sellers set their own schedules; both gates are the default.                                              |
| D27 | Fallback (move or cancel if a run can't go) has no default: the student must choose at checkout (rules give none).                                                                 |
| D28 | Dev test student `24eee1007@nitgoa.ac.in` kept as a separate account; extra test students student2–4@kuncolim.test.                                                                |

## Engineering choices

| #   | Choice                                  | Reason                                                          |
| --- | --------------------------------------- | --------------------------------------------------------------- |
| E1  | Next.js Cache Components off            | Not fully supported by OpenNext on Cloudflare                   |
| E2  | Commands as PostgreSQL functions        | Locks and transactions for stock and money                      |
| E3  | PIN stored as HMAC with server secret   | Brief §10 safeguards                                            |
| E4  | Pilot window stored on `markets`        | Constraint enforces ≤ 15 days                                   |
| E5  | `src/proxy.ts` (Node runtime)           | OpenNext calls it experimental; verified in the Workers runtime |
| E6  | Single-role trigger on `market_roles`   | Enforces D14 in the database                                    |
| E7  | Security-definer helpers in `private`   | Not exposed through the API                                     |
| E8  | PIN = HMAC(Vault secret, sub-order:ver) | Never stored; rotate by bumping version                         |
| E9  | No default table grants for clients     | Each migration grants only what it uses                         |

## Open (brief §23) — kept as settings; example values only in tests

| #         | Question                                                                                                                   |
| --------- | -------------------------------------------------------------------------------------------------------------------------- |
| P1        | ~~NIT Goa student email domain~~ — resolved by D17                                                                         |
| P2        | Drop points (gates) and seller gate access                                                                                 |
| P3        | Each shop's runs: cutoff, delivery window, minimum                                                                         |
| P-FOOD    | Food advance rate, rounding, minimum amount; whether food uses the quality matrix                                          |
| P-NONFOOD | Launch time, COD-only end, first-order count, initial rate, scoring inputs, thresholds                                     |
| P-LATE    | Can students cancel food after 7 min? No-show evidence and disputes                                                        |
| P-FORFEIT | Free-until-cutoff vs later non-refundable non-food advance (fee disabled until resolved)                                   |
| P-RUN     | Food cutoff buffer, seller response timeout, rollover limit, perishable handling                                           |
| P-COUPON  | Funding, eligible sellers, budget, reuse, multi-seller allocation, fees, progress basis                                    |
| P-PAY     | Provider onboarding (Razorpay Route turnover eligibility), account type, minimums, settlement window, fees, refund reserve |
| P-LEGAL   | Indian counsel review of cancellation charges (Consumer Protection (E-Commerce) Rules 2020, rule 4(8))                     |
| P-REV     | How Kuncolim earns (commission, fee, ads)                                                                                  |
