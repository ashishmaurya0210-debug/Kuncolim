# Progress

| Phase              | Status                      | Notes                                   |
| ------------------ | --------------------------- | --------------------------------------- |
| 0 Planning         | ✅ Merged (#1)              | Brief v2.1                              |
| 1 Foundation       | ✅ Merged (#1)              | Cloudflare Workers, themes, pilot dates |
| 2 Accounts & roles | ✅ Merged (#2)              | P1 resolved (D17)                       |
| 3 Catalogue        | ✅ Built, awaiting approval | PR #3                                   |
| 4 Runs & checkout  | ⏳ Next                     |                                         |
| 5–8                | ⏳                          | See `ROADMAP.md`                        |

## Phase 3 — what exists

- **Database**: sellers, seller memberships, departments with one active seller each (unique index), categories, menu tags, products, option groups/values, inventory (on hand / reserved / approved), saved items, cart items, `product-images` storage bucket. RPCs `cart_add` (one restaurant per cart, returns a conflict instead of mixing), `cart_set_quantity`, `admin_create_seller`, `set_last_workspace`. Student-format email check; only admins may hold two roles.
- **Student**: Mart (departments, seller card, search, filter rail, sort, 2–4 column grid), Food Court (categories, restaurant cards, menus with tag filter, dish page with sizes/extras), shared cart grouped by shop, saved items, View cart bar. Themes switch with no colour flash.
- **Seller**: shop open/closed, inventory search, barcode scan and lookup, one-tap in/out of stock, quantity editor, add/edit items.
- **Admin**: overview, sellers table, add shop (refuses a second seller in a department), invite seller or admin.
- **Accounts**: sign-up resend (60 s) and “Wrong email?”, last workspace on sign-in, Switch workspace on the profile for admins.

## Phase 3 — verification (21 Dec)

- `tests/db/catalogue_rls.sql`: pass (seller scope, hidden items, cart ownership, anon reads public catalogue only).
- Unit tests: 30 passed. Lint, typecheck, format, `next build`, `cf:build` pass.
- Browser (`tests/e2e/phase3_catalogue.py`) in the Workers runtime: **41/41** — brief tests 13, 14, 15, 16, 20, 21; out-of-stock visible to students (seller save 1.2 s, target < 5 s).

## Storefront redesign (22 Dec, same PR)

- New header: K-bag logo, NIT Goa + pickup point dropdown (Hostel Gate 1/2), search bar (Mart: current shop; Food: dishes and restaurants), Saved, Orders, Cart, initials. Phone: search on its own row.
- Wide Mart / Food Court tabs; department row with green underline; light-green shop card (run figures appear in Phase 4); Categories card; new product cards; Food Court circles and restaurant cards.
- Ads: `ads` table + `ad-images` bucket, admin screen `/admin/ads` (add with picture, on/off, delete, dates in India time, internal links only, audited). Sponsored column on laptops only.
- `/orders` page (empty until checkout).
- Checks (Workers runtime): `tests/e2e/storefront.py` 31/31, `phase3_catalogue.py` 41/41, `phase2_auth.py` 18/18 (updated for Phase 3 wording; open-redirect check now tries three forms). `tests/db/storefront_rls.sql` pass. 36 unit tests; lint, typecheck, format, `next build`, `cf:build`. Security advisor: no new findings.

## Phase 3 — known gaps

- Seller editor for sizes and extras not built (options are seeded); planned with Phase 5 seller tools.
- Invite emails need `SUPABASE_SECRET_KEY` on the server and SMTP.
- Admin screens for category, department and shop pictures and for pickup points are not built yet (data can be set in Supabase).
- Sponsored area is Phase 7; removing unavailable items from placed orders is Phase 5.

## Owner steps (current)

1. Supabase → Authentication → URL Configuration: add `http://localhost:3000/auth/callback` and, later, the Cloudflare URL.
2. Supabase → Authentication → SMTP: Brevo (sender on your own domain if possible).
3. Put `SUPABASE_SECRET_KEY` in `.env.local` and Cloudflare yourself. Never in chat or git.
4. Optional: `NEXT_PUBLIC_SUPPORT_EMAIL`.
5. Set your password with “Forgot password” for your admin email.
6. Supabase → Authentication: turn on leaked-password protection.

## Phase 2 — what exists

- **Database** (`kuncolim-dev`): `profiles`, `market_roles` (student/seller/admin), `audit_logs`; trigger creates a profile at sign-up and grants `student` only for an approved college domain; invited sellers/admins get their role from `app_metadata`; `set_market_role` (admin-only, reason required, audited); `is_student_email_allowed` (boolean pre-check). Helpers in schema `private`.
- **RLS**: users read/update only their own name and phone; admins read profiles, roles and audit logs in their own market; nobody inserts roles directly; anon reads nothing.
- **App**: sign up (college email only, verification link), sign in, sign out, forgot/reset password, `/auth/callback` (PKCE code and token-hash links), `/account` (name, phone, roles), header initials / Sign in, `/seller` and `/admin` protected by role on the server. `src/proxy.ts` refreshes sessions and sends signed-out users to `/login?next=…` (open redirects blocked).

## Phase 2 — verification (21 Dec)

- `tests/db/identity_rls.sql`: all checks pass (trigger roles, own-profile only, no market change, no self-promotion, phone check, admin scope, audit, anon blocked).
- Unit tests: 18 passed. Lint, typecheck, `next build`, `cf:build` pass.
- Browser (`tests/e2e/phase2_auth.py`) in the local **Workers runtime**: 16/16 passed.
- Supabase security advisor: one expected warning (`set_market_role` callable by signed-in users; it checks admin itself).

## Environments

| Environment | Supabase                                           | Hosting                                      |
| ----------- | -------------------------------------------------- | -------------------------------------------- |
| Development | `kuncolim-dev`, Mumbai, ref `pqjooclkavvvstvskyyg` | local `next dev`, `npm run preview`          |
| Production  | not created                                        | Cloudflare Workers `kuncolim` (not deployed) |
