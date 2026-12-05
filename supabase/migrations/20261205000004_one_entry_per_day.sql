-- =====================================================================
-- One work entry per day: the same day cannot be entered twice.
-- (Checked before applying: no user has two entries on one day.)
-- =====================================================================
create unique index if not exists work_entries_one_per_day on public.work_entries (user_id, work_date);
