# Kuncolim

**Everything You Need, Right at Your Campus.**

Kuncolim lets students at a remote college order from nearby shops. Small orders from many students are combined into one **delivery run**. When a run reaches the seller's minimum, the seller delivers everything to a campus drop point in one trip.

First market: **NIT Goa**, served by shops in Cuncolim market (about 1 km away).

## Status

Phase 0: Planning. See [`docs/PROGRESS.md`](docs/PROGRESS.md).

## Documents

| File                                               | What it covers                                    |
| -------------------------------------------------- | ------------------------------------------------- |
| [`CLAUDE.md`](CLAUDE.md)                           | Working rules for Claude Code                     |
| [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md)     | Scope, roles, features for v1                     |
| [`docs/BUSINESS_RULES.md`](docs/BUSINESS_RULES.md) | Runs, cutoffs, cancellations, stock, no-shows     |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)     | Stack, modules, folder structure, background jobs |
| [`docs/DATABASE.md`](docs/DATABASE.md)             | Tables, constraints, ER diagram                   |
| [`docs/ROADMAP.md`](docs/ROADMAP.md)               | Phases and "Done when" checks                     |
| [`docs/DECISIONS.md`](docs/DECISIONS.md)           | Decisions made and still pending                  |
| [`docs/PROGRESS.md`](docs/PROGRESS.md)             | What is finished                                  |

## Tech stack

Next.js (App Router) · TypeScript · Tailwind CSS · Supabase (PostgreSQL, Auth, Storage, Cron) · Vercel · GitHub Actions
