# Roadmap — Kuncolim v1

Each phase is built on its own branch, merged into `main` by pull request, and approved by the owner before the next starts.

| Phase                   | Branch               | Goal                                                  | Done when                                                                                                               |
| ----------------------- | -------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| 0 Planning              | `main`               | Agree rules, schema, architecture                     | Owner approves docs; pending decisions answered or defaulted                                                            |
| 1 Foundation            | `phase-1-foundation` | Empty app that runs and deploys                       | Preview link opens on a phone and reads from the database; CI green                                                     |
| 2 Accounts & roles      | `phase-2-auth`       | Right people see right screens                        | Tests prove students can't reach seller/admin data; outside email domains rejected                                      |
| 3 Sellers & catalogue   | `phase-3-catalogue`  | Students can see what's available; fast stock updates | Seller adds a product, student finds it; out-of-stock toggle under 5 s on a cheap phone; barcode scan opens the product |
| 4 Runs                  | `phase-4-runs`       | Timetable of deliveries                               | Tomorrow's runs appear automatically with correct times; job is safe to run twice                                       |
| 5 Cart & ordering       | `phase-5-ordering`   | Students place orders                                 | Many simultaneous buyers of the last item → exactly one order; cancel before cutoff restores stock and run total        |
| 6 Cutoff & delivery     | `phase-6-delivery`   | Runs get delivered                                    | A full day passes in tests: qualified run, short run (both decisions), out-of-stock removal, OTP handover, no-show      |
| 7 Notifications & admin | `phase-7-admin`      | Everyone informed; owner runs the day                 | Admin manages a full day without opening Supabase                                                                       |
| 8 Hardening             | `phase-8-hardening`  | Safe for real students                                | No critical/high issues; backup restore practised; tested on real Android phones                                        |
| 9 Pilot                 | `main`               | Prove the model                                       | 2–4 weeks of data on the four pilot metrics                                                                             |

## Pilot metrics

| Metric                                 | Healthy sign    |
| -------------------------------------- | --------------- |
| Runs that reach the minimum            | above 70%       |
| Runs delivered on time                 | above 90%       |
| Students ordering again within 2 weeks | above 40%       |
| Sellers wanting to continue            | at least 2 of 3 |

## After the pilot

Online prepayment, more sellers/categories, then the next college or cluster.
