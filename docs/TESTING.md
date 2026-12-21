# Testing

| Layer          | Where                  | How to run                                                                                                                                                                |
| -------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit           | `tests/unit/*.test.ts` | `npm test` (also in CI)                                                                                                                                                   |
| Database / RLS | `tests/db/*.sql`       | Paste into the Supabase SQL editor for `kuncolim-dev`. Each file runs in a transaction, raises on the first failure and rolls back.                                       |
| Browser        | `tests/e2e/*.py`       | Start the app (`npm run preview` or `npm run dev`), then `TEST_ACCOUNT_PASSWORD=… python3 tests/e2e/phase2_auth.py http://127.0.0.1:8787` (Python Playwright + Chromium). |

## Dev test accounts (kuncolim-dev only)

Created directly in Auth with confirmed email; the password is shared privately with the owner, never committed.

| Email                   | Role    |
| ----------------------- | ------- |
| `student@kuncolim.test` | student |
| `seller@kuncolim.test`  | seller  |
| `admin@kuncolim.test`   | admin   |

Delete these before any production data is created. Never create them in production.

## Acceptance tests

Brief §21 (01–12) and §22 (13–21). Mapping to phases is in `ROADMAP.md`.
