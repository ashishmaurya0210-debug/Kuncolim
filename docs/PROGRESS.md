# Progress

| Phase              | Status                                 | Notes                                                             |
| ------------------ | -------------------------------------- | ----------------------------------------------------------------- |
| 0 Planning         | ✅ Rewritten from brief v2.1 (21 Dec)  | Open decisions in `DECISIONS.md`                                  |
| 1 Foundation       | ✅ Verified locally in Workers runtime | Needs Cloudflare account connected to GitHub for a public preview |
| 2 Accounts & roles | ⏳ Next                                | Needs P1 (student email domain)                                   |
| 3–8                | ⏳                                     | See `ROADMAP.md`                                                  |

## Environments

| Environment | Supabase                                           | Hosting                                      |
| ----------- | -------------------------------------------------- | -------------------------------------------- |
| Development | `kuncolim-dev`, Mumbai, ref `pqjooclkavvvstvskyyg` | local `next dev`, `npm run preview`          |
| Production  | not created                                        | Cloudflare Workers `kuncolim` (not deployed) |

## Phase 1 — what exists

- Next.js 16, TypeScript strict, Tailwind 4, ESLint, Prettier. Cache Components off (OpenNext limitation).
- Cloudflare Workers via `@opennextjs/cloudflare` (`wrangler.jsonc`, `open-next.config.ts`, `public/_headers`). `npm run cf:build` and `npm run preview`.
- Theme switching: `/mart` yellow/green, `/food` red/white, DM Sans self-hosted. Header with wordmark, bag icon, market, cart, mode tabs. `/` redirects to `/mart`.
- Supabase clients; validated env; paise and IST helpers.
- Migrations on `kuncolim-dev`: `20261218170109_markets`, `20261221140311_market_pilot_dates` (launch_at, cod_only_until ≤ 15 days, v2.1 settings).
- `tests/db/markets_rls.sql` passes. Supabase security advisor: no issues.
- CI: format, lint, typecheck, unit tests (8), `next build`, `cf:build`.

## Verified on 21 Dec (local Workers runtime via `wrangler dev`)

`/` → 307 to `/mart`; `/mart`, `/food`, `/cart` 200 with market name from the database; `/api/health` 200 `{"status":"ok","database":"connected","market":{"name":"NIT Goa"}}`; unknown page 404.
