# Architecture — Campus Cart v1

## Shape

A **modular monolith**: one Next.js app, one Supabase project per environment.

```
Phone browser (student / seller / admin)
        │
        ▼
Next.js on Vercel ── Server Components, Server Actions, Route Handlers
        │                (validation with Zod, role checks)
        ▼
Supabase
  ├── PostgreSQL   tables, RLS, constraints
  │     └── SQL functions for critical transactions
  │          place_order · cancel_suborder · process_run_cutoffs
  │          create_runs_from_schedules · mark_out_of_stock
  ├── Auth         email + password, email verification
  ├── Storage      product images (public), private files (signed URLs)
  └── Cron         create runs (hourly) · process cutoffs (every minute)
```

## Key decisions

1. **Critical money/stock/run logic runs inside PostgreSQL functions.** Placing an order, cancelling, cutoff processing and out-of-stock handling must lock rows and run in one transaction. Doing this in the database avoids race conditions between serverless instances.
2. **Background jobs use Supabase Cron**, not frontend timers or Vercel cron. Each job is idempotent.
3. **Business logic outside SQL lives in `src/modules/<domain>`**, not in React components or route handlers.
4. **Run assignment is a separate module** (`src/modules/assignment`). In v1 it returns the category seller's next open run. A future multi-seller algorithm replaces only this module.
5. **Environments**: separate Supabase projects for development and production.

## Folder structure

```
campus-cart/
├── CLAUDE.md
├── docs/
├── supabase/
│   ├── migrations/          # SQL migrations (schema, RLS, functions, cron)
│   └── seed.sql             # demo data for development only
├── src/
│   ├── app/
│   │   ├── (public)/        # landing, login, sign-up
│   │   ├── (student)/       # shop, runs, cart, orders
│   │   ├── seller/          # dashboard, products, stock, runs, handover
│   │   ├── admin/           # runs, orders, sellers, settings, reports
│   │   └── api/             # route handlers (webhooks later)
│   ├── modules/
│   │   ├── auth/
│   │   ├── markets/
│   │   ├── catalogue/       # categories, products, stock, barcode
│   │   ├── runs/            # schedules, runs, cutoff
│   │   ├── assignment/      # which run a suborder joins
│   │   ├── orders/          # cart, checkout, suborders, OTP
│   │   ├── notifications/
│   │   └── admin/
│   ├── components/          # shared UI
│   └── lib/                 # supabase clients, money, time, validation
└── tests/
    ├── unit/
    ├── db/                  # RLS and SQL function tests
    └── e2e/
```

Each module has: `service.ts` (logic), `queries.ts` (data access), `schemas.ts` (Zod), `types.ts`.

## Security

- RLS on every table. Students see their own orders; sellers see suborders of their runs; admins see their market.
- Roles live in `user_roles`, never in user-editable metadata.
- The Supabase secret key is used only on the server, only where RLS must be bypassed by a trusted function.
- Rate limits on sign-up, login, password reset, OTP entry and checkout.

## Notifications

v1: in-app notifications table, plus email for important events. Delivery is done by a worker that reads pending notifications, so failures do not block orders.

## Barcode scanning

In-browser camera scanning (no app install). Use the native `BarcodeDetector` API where available, with a JavaScript fallback library chosen in Phase 3.

## Growth hooks (built now, used later)

- `market_id` on every market-scoped table.
- Database allows several sellers per category; v1 limits to one through a setting.
- Assignment module behind an interface.
- Drop points are data.
