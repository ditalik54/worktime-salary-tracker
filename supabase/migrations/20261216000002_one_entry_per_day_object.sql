-- =====================================================================
-- Several objects on the same day: one entry per day AND object.
-- Replaces the one-entry-per-day index; existing data already satisfies
-- the new (weaker) rule. Period totals already sum every entry of a day.
-- =====================================================================
create unique index if not exists work_entries_one_per_day_object on public.work_entries (user_id, work_date, work_object_id);
drop index if exists public.work_entries_one_per_day;
