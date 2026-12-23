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
- `tests/e2e/phase5_fulfilment.py` (about 15 minutes) adds two one-day test schedules — Kirana Store, minimum ₹10, and Paper Point, minimum ₹999, today only, Hostel Gate 1 only — places test orders on them, waits for the order-by time, decides, moves, hands over with code and PIN, then cancels what is left, restores stock and switches the two schedules off (they stay listed as _Off_). It refuses to start when the test delivery would end after midnight IST, so run it after 00:05 IST and before 22:50 IST. It never touches real students' orders.
- `tests/db/fulfilment.sql` moves run times inside its own transaction to simulate the clock, and rolls everything back.

Between browser runs, clear the test users' `cart_items` and `last_workspace`, and set Cola and Classic Salted Chips back to available.

Delete these before any production data is created. Never create them in production.

## Acceptance tests

Brief §21 (01–12) and §22 (13–21). Mapping to phases is in `ROADMAP.md`.
