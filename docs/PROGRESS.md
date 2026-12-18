# Progress

| Phase              | Status                                  | Notes                                                                                                |
| ------------------ | --------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 0 Planning         | ✅ Approved                             | Pending decisions P1–P5 in `DECISIONS.md`                                                            |
| 1 Foundation       | 🟡 Built, waiting for Supabase + GitHub | Lint, typecheck, tests (7) and build pass. Database check needs a Supabase project and `.env.local`. |
| 2 Accounts & roles | ⏳ Not started                          |                                                                                                      |
| 3–9                | ⏳ Not started                          |                                                                                                      |

## Phase 1 — what exists

- Next.js 16 (App Router, Cache Components), TypeScript strict, Tailwind 4, ESLint, Prettier.
- `src/lib/env.ts` — validated environment variables (lazy, so CI builds without secrets).
- `src/lib/supabase/{server,client}.ts` — Supabase clients (RLS applies).
- `src/lib/money.ts`, `src/lib/time.ts` — paise and IST helpers, with tests.
- `supabase/migrations/20261218120000_markets.sql` — `markets` table with RLS; `supabase/seed.sql` adds NIT Goa.
- `GET /api/health` — reports whether the database is reachable and the market exists.
- Mobile layout shell, design tokens, home page, 404 page, web app manifest.
- GitHub Actions CI: format, lint, typecheck, tests, build.

## Phase 1 — remaining to close

1. Apply the migration and seed to the Supabase dev project.
2. Add `.env.local` (local) and the same variables in Vercel.
3. Confirm `/api/health` returns `ok` on a Vercel preview link opened on a phone.
