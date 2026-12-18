# Decisions

## Confirmed by the owner

| #   | Decision                                                               |
| --- | ---------------------------------------------------------------------- |
| D1  | First market is NIT Goa; sellers from Cuncolim market (~1 km).         |
| D2  | v1 is college-only. City/cluster design waits until after the pilot.   |
| D3  | One seller per category. Orders for a category go only to that seller. |
| D4  | Sellers deliver themselves; no delivery partners.                      |
| D5  | Minimum applies to the collective run, not to each student.            |
| D6  | Sellers can update stock quickly: toggle, barcode scan or search.      |
| D7  | No ordering through WhatsApp groups (privacy).                         |
| D8  | Categories are data, not git branches.                                 |

## Defaults chosen (owner may change)

| #   | Default                                                                      | Reason                                                     |
| --- | ---------------------------------------------------------------------------- | ---------------------------------------------------------- |
| A1  | Medicine excluded from v1                                                    | Online medicine sales are regulated                        |
| A2  | Students pay the seller at collection (cash/UPI); online payment after pilot | No refunds, no holding money, no payment-aggregator issues |
| A3  | Fixed weekly run schedules set by each seller                                | Predictable for students; one decision per run             |
| A4  | One drop point per run; students collect with OTP                            | One stop per trip for the seller                           |
| A5  | Short run with no seller decision in 30 min → move to next run               | Avoids silent cancellations                                |
| A6  | Max 1 rollover per order                                                     | Prevents endless waiting                                   |
| A7  | Two no-shows in 30 days → blocked until admin review                         | Protects sellers under pay-at-collection                   |
| A8  | Food uses fixed pre-order runs                                               | Freshness                                                  |
| A9  | Critical logic in PostgreSQL functions; jobs via Supabase Cron               | Correctness under concurrency                              |

## Pending (owner to answer)

| #   | Question                                                                                    | Needed by                            |
| --- | ------------------------------------------------------------------------------------------- | ------------------------------------ |
| P1  | Allowed student email domain(s) for NIT Goa                                                 | Phase 2                              |
| P2  | Drop point names/locations; is gate entry for sellers allowed?                              | Phase 4                              |
| P3  | Each shop's run times and minimum value                                                     | Phase 4 (can start with test values) |
| P4  | How Kuncolim earns: seller commission, fixed monthly fee, student fee, or none during pilot | Before pilot                         |
| P5  | Written permission from the college                                                         | Before pilot                         |
