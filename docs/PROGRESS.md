# Progress

| Phase              | Status                      | Notes                                                |
| ------------------ | --------------------------- | ---------------------------------------------------- |
| 0 Planning         | ✅ Merged (#1)              | Brief v2.1                                           |
| 1 Foundation       | ✅ Merged (#1)              | Cloudflare Workers, themes, pilot dates              |
| 2 Accounts & roles | ✅ Built, awaiting approval | Needs P1 (student email domain) before real sign-ups |
| 3 Catalogue        | ⏳ Next                     |                                                      |
| 4–8                | ⏳                          | See `ROADMAP.md`                                     |

## Phase 2 — what exists

- **Database** (`kuncolim-dev`): `profiles`, `market_roles` (student/seller/admin), `audit_logs`; trigger creates a profile at sign-up and grants `student` only for an approved college domain; invited sellers/admins get their role from `app_metadata`; `set_market_role` (admin-only, reason required, audited); `is_student_email_allowed` (boolean pre-check). Helpers in schema `private`.
- **RLS**: users read/update only their own name and phone; admins read profiles, roles and audit logs in their own market; nobody inserts roles directly; anon reads nothing.
- **App**: sign up (college email only, verification link), sign in, sign out, forgot/reset password, `/auth/callback` (PKCE code and token-hash links), `/account` (name, phone, roles), header initials / Sign in, `/seller` and `/admin` protected by role on the server. `src/proxy.ts` refreshes sessions and sends signed-out users to `/login?next=…` (open redirects blocked).

## Phase 2 — verification (21 Dec)

- `tests/db/identity_rls.sql`: all checks pass (trigger roles, own-profile only, no market change, no self-promotion, phone check, admin scope, audit, anon blocked).
- Unit tests: 18 passed. Lint, typecheck, `next build`, `cf:build` pass.
- Browser (`tests/e2e/phase2_auth.py`) in the local **Workers runtime**: 16/16 passed.
- Supabase security advisor: one expected warning (`set_market_role` callable by signed-in users; it checks admin itself).

## Owner steps for Phase 2

1. Send the NIT Goa student email domain (P1) so student sign-up can be enabled.
2. Supabase → Authentication → URL Configuration: set Site URL to the Cloudflare URL and add `<site>/auth/callback` to Redirect URLs (and `http://localhost:3000/auth/callback` for local dev).
3. Before real users: set up custom SMTP in Supabase (the built-in sender only emails project team members, a few per hour).

## Environments

| Environment | Supabase                                           | Hosting                                      |
| ----------- | -------------------------------------------------- | -------------------------------------------- |
| Development | `kuncolim-dev`, Mumbai, ref `pqjooclkavvvstvskyyg` | local `next dev`, `npm run preview`          |
| Production  | not created                                        | Cloudflare Workers `kuncolim` (not deployed) |
