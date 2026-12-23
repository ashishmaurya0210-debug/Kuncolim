-- Phase 5 (2b): keep one database link between suborders and runs (run_id). Two extra links
-- (moved-into and rescheduled-from) made API embeds of runs and suborders ambiguous (PGRST201).
-- The columns stay; runs they point to are protected from deletion by save_run_schedule (3/4).
alter table public.suborders drop constraint suborders_seller_moved_into_run_id_seller_id_fkey;
alter table public.suborders drop constraint suborders_rescheduled_from_run_id_seller_id_fkey;
