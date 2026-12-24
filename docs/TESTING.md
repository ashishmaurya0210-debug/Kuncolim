# Testing

| Layer          | Where                  | How to run                                                                                                                                                                                                                                                                                                          |
| -------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit           | `tests/unit/*.test.ts` | `npm test` (also in CI)                                                                                                                                                                                                                                                                                             |
| Database / RLS | `tests/db/*.sql`       | Paste into the Supabase SQL editor for `kuncolim-dev`. Each file raises on the first failure and rolls back (newer files end with a deliberate `ROLLBACK_OK …` error, which means pass).                                                                                                                            |
| Browser        | `tests/e2e/*.py`       | Start the app (`npm run preview` or `npm run dev`), then `TEST_ACCOUNT_PASSWORD=… python3 tests/e2e/phase3_catalogue.py http://127.0.0.1:8787`, and the same for `storefront.py`, `phase2_auth.py`, `phase4_checkout.py`, `phase5_fulfilment.py` (Python Playwright + Pillow; optional `CHROME_PATH`, `SHOTS_DIR`). |

## Dev test accounts (kuncolim-dev only)

Created directly in Auth with confirmed email; the password is shared privately with the owner, never committed.

| Email                                                | Role                                                |
| ---------------------------------------------------- | --------------------------------------------------- |
| `student@kuncolim.test`                              | student                                             |
| `seller@kuncolim.test`                               | seller                                              |
| `admin@kuncolim.test`                                | admin + student                                     |
| `student2@kuncolim.test`, `student3@…`, `student4@…` | student (Phase 4 multi-student tests)               |
| `24eee1007@nitgoa.ac.in`                             | student (owner's separate real-format test account) |

Catalogue demo data: `supabase/seed_catalogue.sql` (fictional shops; also marks fresh items perishable); demo delivery schedules: `supabase/seed_schedules.sql`. `supabase/seed.sql` marks every `@kuncolim.test` profile `is_test`, so test accounts never appear in Student records or Pilot numbers.

- `tests/e2e/phase4_checkout.py` places real orders and cancels them all at the end, restoring stock, schedules, gates and settings.
- `tests/e2e/phase5_fulfilment.py` (about 20 minutes) uses its own pickup point, _Test gate (browser tests)_, switched on for the run and off at the end, and adds two one-day Kirana Store schedules served only there (minimum ₹999 for the Move, ₹10 for the pickup). Other students' checkout defaults to their own gate, so real orders don't land on the test deliveries. It waits for both order-by times, then cancels what is left, restores stock and switches the schedules off (each run leaves two _Off_ schedules on Kirana Store; delete them whenever you like). Run it after 00:05 IST and before about 22:30 IST, because a test delivery must end before midnight.
- `tests/db/fulfilment.sql` moves run times inside its own transaction to simulate the clock, and rolls everything back.
- `tests/db/cart_closed_shop.sql` closes Kirana Store inside its own transaction; `tests/e2e/closed_shop.py` closes it for about a minute through the seller's Shop open switch and always reopens it. Don't run it at the same time as another test that orders from Kirana.
- `tests/e2e/seller_orders.py` is read-only: as the seller test account it checks that Orders shows only today and later, History only earlier days (newest first), and that order lists are newest first. Pages carry `data-run-date` and `data-arrived-at` attributes for these checks.

Pages stream in after an instant loading screen, so a browser check must wait for what it expects (`visible()` helper or `expect(...).to_be_visible()`), not read it once right after navigating. After a link click the address changes as soon as the loading screen shows, and "network idle" returns at once, so before reading a whole page (and before any "never shows X" check) wait for the loading screen to go (`settled()` in the Phase 5 test).

Browser tests that need an item in stock pick the first available one from a short list, because the shop owner may have marked some out of stock. A test only switches back on an item it switched off itself.

Between browser runs, clear the test users' `cart_items` and `last_workspace`, and set Cola and Classic Salted Chips back to available.

Delete these before any production data is created. Never create them in production.

## Acceptance tests

Brief §21 (01–12) and §22 (13–21). Mapping to phases is in `ROADMAP.md`.
