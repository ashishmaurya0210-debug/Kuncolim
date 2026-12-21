# Kuncolim

**Everything you need, right at your campus.**

NIT Goa students place individual orders from Cuncolim market. Each shop combines them into a scheduled delivery run, so even a ₹10 purchase travels with the rest of the run. Students collect at a campus drop point with an order code and a private PIN.

- **Mart** — Groceries, Fruit, Stationery, Healthcare (non-medicine)
- **Food Court** — several restaurants, one per cart
- One shared cart, one receipt per shop

Specification: [`docs/brief/Kuncolim_Project_Brief_v2.1.pdf`](docs/brief/Kuncolim_Project_Brief_v2.1.pdf)

## Documents

| File                                               | Covers                                          |
| -------------------------------------------------- | ----------------------------------------------- |
| [`CLAUDE.md`](CLAUDE.md)                           | Working rules for Claude Code                   |
| [`docs/BUSINESS_RULES.md`](docs/BUSINESS_RULES.md) | Runs, checkout, payments, pickup, cancellations |
| [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md)     | Roles, screens, quality targets                 |
| [`docs/DATABASE.md`](docs/DATABASE.md)             | Target schema                                   |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)     | Stack, modules, hosting                         |
| [`docs/ROADMAP.md`](docs/ROADMAP.md)               | Phases and done-when checks                     |
| [`docs/DECISIONS.md`](docs/DECISIONS.md)           | Confirmed and open decisions                    |
| [`docs/PROGRESS.md`](docs/PROGRESS.md)             | Status                                          |

## Stack

Next.js 16 · TypeScript · Tailwind CSS 4 · Supabase (PostgreSQL, Auth, Storage, Cron) · Cloudflare Workers (OpenNext) · GitHub Actions

## Local setup

```bash
npm install
cp .env.example .env.local        # fill in Supabase URL + publishable key
cp .dev.vars.example .dev.vars
npm run dev                       # http://localhost:3000
npm run preview                   # production build in the Workers runtime
```

Checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run cf:build`.
