-- Phase 5 (1/4): run statuses for the decision at the order-by time (BUSINESS_RULES R8.2).
-- Added on their own because new enum values cannot be used in the transaction that adds them.
alter type public.run_status add value if not exists 'awaiting_decision';
alter type public.run_status add value if not exists 'confirmed';
alter type public.run_status add value if not exists 'moved';
