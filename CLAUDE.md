# CLAUDE.md — Working rules for Campus Cart

Read this file and `docs/BUSINESS_RULES.md` before every task.

## What this product is

A college marketplace. Students order from local shops. Orders are grouped into **delivery runs** per seller. A run is delivered only if its total reaches the seller's minimum, or if the seller chooses to deliver anyway. Sellers deliver to a campus **drop point**. Students collect with an OTP and pay the seller at collection.

v1 serves **one market (NIT Goa)** with **one seller per category**.

## How to work

1. Work on **one phase at a time** (see `docs/ROADMAP.md`). Stop at the end of each phase and wait for "approved".
2. At the start of a phase, show a short plan: scope, files, migrations, risks.
3. At the end of a phase, report what was built, how to run it, real test output, known gaps and manual steps for the owner.
4. A phase is done only when its "Done when" checks pass, plus type-check, lint, tests and production build.
5. Never invent a business rule. If `BUSINESS_RULES.md` does not cover a case, ask, then record the answer in `docs/DECISIONS.md`.
6. Check official docs for Next.js, Supabase and any library before using its API.
7. Do not add libraries, services or features outside the current phase without asking.
8. Update `docs/PROGRESS.md` at the end of every phase.

## Non-negotiable rules

- Money is stored as integers in **paise**. Never floats.
- All times are `timestamptz`. Display in `Asia/Kolkata`.
- Every schema change is a migration in `supabase/migrations`. Never edit the database by hand.
- Row Level Security on every exposed table, with tests.
- Check roles on the server for every action. Hiding a button is not security.
- Stock, run totals and order placement change only inside database transactions with row locks.
- Background jobs must be safe to run twice.
- Never trust prices or totals from the browser.
- Categories, drop points, sellers and markets are **data**, never hard-coded.
- No secrets in git. Keep `.env.example` updated with names only.
- No placeholder data in finished screens. Demo data lives only in `supabase/seed.sql`.

## Git workflow

- `main` is always deployable. Vercel production deploys from `main`.
- One short-lived branch per phase or feature: `phase-1-foundation`, `feat/barcode-scan`, `fix/run-total`.
- Open a pull request into `main`. CI must pass. Merge, then delete the branch.
- **Do not create branches per category.** Categories are rows in the `categories` table; adding one needs no code change.
- Commit messages: `type(scope): summary`, e.g. `feat(runs): create daily runs from schedules`.

## Commands (filled in during Phase 1)

```
npm run dev         # local dev server
npm run lint
npm run typecheck
npm run test        # Vitest
npm run test:e2e    # Playwright
npm run build
```

## Folder map

See `docs/ARCHITECTURE.md`.
