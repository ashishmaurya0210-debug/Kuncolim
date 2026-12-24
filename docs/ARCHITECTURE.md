# Architecture — Kuncolim

## Shape (brief §15)

A **mobile-first modular monolith**: one Next.js application owns all business rules. Scheduled jobs and payment webhooks call the same rules.

```
Student / Seller / Admin (phone browser)
        │
        ▼
Next.js 16 on Cloudflare Workers (OpenNext adapter)
  Server Components · Server Actions · Route Handlers (webhooks, health)
        │                         │
        ▼                         ▼
Supabase                      Payment provider (interface)
  PostgreSQL + RLS              fake provider in development/pilot
  SQL functions (commands)      Razorpay later, once approved
  Auth · Storage · Cron
```

## Decisions

1. **Hosting: Cloudflare Workers** via `@opennextjs/cloudflare`. GitHub for source. Local dev uses `next dev`; `npm run preview` runs the real Workers runtime. The Worker is placed next to the database (`placement.region = "aws:ap-south-1"`), because each page makes several database calls; data shared by a layout and its page is read once per request (React `cache()`), and section `loading.tsx` screens make taps respond at once.
2. **Next.js Cache Components are off.** OpenNext does not fully support them on Cloudflare yet. Pages render per request.
3. **Commands that touch stock, money or order status run as PostgreSQL functions** with row locks, so concurrent requests and retries are safe.
4. **Scheduled work runs in Supabase Cron** (daily runs, cutoffs, expired holds, food deadlines, retries). Jobs scan for overdue records after an outage; the database deadline decides eligibility even if a worker runs late.
5. **Payments behind an interface** (`PaymentProvider`: createOrder, verifyPayment, refund, transfer, reverse, fetchStatus). `FakeProvider` simulates success, failure, duplicates, delays and crashes for tests. No live money until approved.
6. **Assignment is a replaceable function** `assignRun(market, seller, time, dropPoint)`. Pilot: the department's single seller, the student's chosen open run.
7. **Market and role never come from the browser.** Market comes from deployment config; roles from `market_roles`.

## Modules (`src/modules`)

| Module                     | Owns                                                                                                                        |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `markets`                  | market, settings, pilot clock                                                                                               |
| `auth`                     | sign-in, profiles, roles, seller memberships                                                                                |
| `catalogue`                | departments, sellers, categories, menu tags, products, options, inventory, barcode                                          |
| `runs`, `schedules`        | schedules, runs, drop points, progress                                                                                      |
| `cart`                     | shared cart, one-restaurant rule                                                                                            |
| `checkout`                 | quotes, coupons, grouping, reservations, order placement                                                                    |
| `payments`                 | provider interface, allocations, refunds, transfers, reversals, ledger, webhooks                                            |
| `fulfilment`               | run close and decisions, packing, pickup (code + PIN, COD), no-shows, requests, exceptions, behaviour record, pilot numbers |
| `policy`                   | versioned advance/cancellation policies, customer events, quality                                                           |
| `notifications`, `support` | messages, complaints                                                                                                        |
| `ads`                      | campaigns                                                                                                                   |
| `admin`                    | assignments, audit                                                                                                          |

Each module: `service.ts` (rules), `queries.ts` (reads), `actions.ts` (server actions), `schemas.ts` (Zod), `types.ts`.

## Folders

```
src/app/
  mart/ food/ cart/ checkout/ orders/      student
  seller/                                  seller workspace
  admin/                                   admin workspace
  api/health  api/webhooks/payments        route handlers
src/modules/…  src/components/…  src/lib/…
supabase/migrations  supabase/seed.sql
tests/unit  tests/db  tests/e2e
```

## Theming

`<html data-mode="mart|food">` switches CSS variables (header, active tab, actions, filters, progress). Routes under `/food` use Food Court; everything else Mart. DM Sans is self-hosted (`@fontsource-variable/dm-sans`).

## Environments

|             | Supabase                | Hosting                       |
| ----------- | ----------------------- | ----------------------------- |
| Development | `kuncolim-dev` (Mumbai) | local + Workers preview       |
| Production  | to create before launch | Cloudflare Workers `kuncolim` |

Secrets: `SUPABASE_SECRET_KEY` and, later, payment provider keys — set with `wrangler secret put`, never in git. The pickup PIN secret lives only in Supabase Vault (`kuncolim_pin_secret`).
