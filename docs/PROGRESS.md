# Progress

| Phase              | Status                              | Notes                                                            |
| ------------------ | ----------------------------------- | ---------------------------------------------------------------- |
| 0 Planning         | ✅ Approved                         | Pending decisions P1–P5 in `DECISIONS.md`                        |
| 1 Foundation       | 🟡 Database connected, needs Vercel | Last check: `/api/health` on a Vercel preview, opened on a phone |
| 2 Accounts & roles | ⏳ Not started                      |                                                                  |
| 3–9                | ⏳ Not started                      |                                                                  |

## Environments

| Environment | Supabase project | Region                | Ref                    |
| ----------- | ---------------- | --------------------- | ---------------------- |
| Development | `kuncolim-dev`   | Mumbai (`ap-south-1`) | `pqjooclkavvvstvskyyg` |
| Production  | not created yet  |                       |                        |

## Phase 1 — what exists

- Next.js 16 (App Router, Cache Components), TypeScript strict, Tailwind 4, ESLint, Prettier.
- `src/lib/env.ts` — validated environment variables (lazy, so CI builds without secrets).
- `src/lib/supabase/{server,client}.ts` — Supabase clients (RLS applies).
- `src/lib/money.ts`, `src/lib/time.ts` — paise and IST helpers, with tests.
- `supabase/migrations/20261218170109_markets.sql` — `markets` table with RLS. Applied to `kuncolim-dev`; NIT Goa seeded.
- `tests/db/markets_rls.sql` — passes on `kuncolim-dev`: anon reads only safe columns and cannot write.
- Supabase security advisor: no issues.
- `GET /api/health` — reports whether the database is reachable and the market exists.
- Mobile layout shell, design tokens, home page, 404 page, web app manifest.
- GitHub Actions CI: format, lint, typecheck, tests, build — passing.

## Phase 1 — remaining to close

1. Import the repo into Vercel and add the environment variables.
2. Open `/api/health` on the Vercel preview from a phone; expect `"status":"ok"` and NIT Goa.
