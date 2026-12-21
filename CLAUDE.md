# CLAUDE.md — Working rules for Kuncolim

Read this file, `docs/BUSINESS_RULES.md` and the relevant section of `docs/brief/Kuncolim_Project_Brief_v2.1.pdf` before every task. The brief is the final specification.

## What this product is

A mobile-first marketplace for NIT Goa. **Mart** (Groceries, Fruit, Stationery, Healthcare — one seller each) and **Food Court** (several restaurants, one per cart) share one cart. Each seller combines campus orders into scheduled **delivery runs** with a minimum. Students collect at a drop point with an order code and a private 4-digit PIN. Mart is COD during the pilot; food needs an online advance with a 7-minute free cancellation window.

## How to work

1. One phase at a time (`docs/ROADMAP.md`). Stop at the end of each phase and wait for "approved".
2. Before starting a phase, explain to the owner what you will do and the task list, answer their questions, and only then build. Show scope, files, migrations, risks.
3. At the end, report what was built, how to run it, real test output, known gaps and owner steps.
4. A phase is done only when its "Done when" checks pass, plus format, lint, typecheck, tests, `next build` and `cf:build`.
5. Never invent a business rule. Open decisions (`docs/DECISIONS.md`) stay configurable; example values (10% advance, ₹50 coupon) are test data only.
6. Check the installed docs before using an API: `node_modules/next/dist/docs/`, `@opennextjs/cloudflare`, Supabase docs.
7. No new libraries, services or features outside the current phase without asking.
8. Update `docs/PROGRESS.md` at the end of every phase.

## Non-negotiable rules

- Money is integer **paise**. Advance + COD = net on every suborder.
- Times are `timestamptz` (UTC); display in Asia/Kolkata. Deadlines are measured by the server.
- Every schema change is a migration in `supabase/migrations`, applied to `kuncolim-dev` and committed with the version Supabase recorded.
- RLS on every exposed table, with tests. Market and role never come from the browser.
- Stock, run totals, order status and money change only in PostgreSQL functions with row locks.
- Jobs, webhooks and retries are idempotent: a repeat never repeats a financial effect.
- **No live money.** Use the fake payment provider until the owner approves live payments.
- PINs never appear in logs, notifications, seller lists or receipt images.
- Departments, sellers, categories, drop points, coupons and markets are data, never hard-coded.
- No secrets in git. `.env.example` and `.dev.vars.example` hold names only.
- No placeholder data in finished screens. Demo data lives only in `supabase/seed.sql`, with fictional shop names.

## Git workflow

- `main` is always deployable. Cloudflare deploys from `main`.
- One short-lived branch per phase or feature; pull request into `main`; CI must pass.
- Never create branches per category or department.
- Commit messages: `type(scope): summary`.

## Commands

```
npm run dev          # Next.js dev server
npm run lint
npm run typecheck
npm test             # Vitest unit tests
npm run build        # next build
npm run cf:build     # OpenNext build for Cloudflare Workers
npm run preview      # build + run in the local Workers runtime
npm run deploy       # build + deploy to Cloudflare
```

## Folder map

See `docs/ARCHITECTURE.md`.
