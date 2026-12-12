-- =====================================================================
-- data_fingerprint(): one short text that changes whenever any of the
-- signed-in user's data changes. The website asks for it every 2 s and
-- offers "Є нові дані · Оновити" when another device changed something.
-- Read-only, runs with the caller's rights (RLS applies). Additive.
-- =====================================================================
create or replace function public.data_fingerprint()
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select md5(concat_ws('|',
    (select count(*) || ':' || coalesce(sum(hours), 0) || ':' || coalesce(max(updated_at)::text, '') from public.work_entries where user_id = (select auth.uid())),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.work_objects where user_id = (select auth.uid())),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.pay_periods where user_id = (select auth.uid())),
    (select count(*) || ':' || coalesce(sum(amount), 0) || ':' || coalesce(max(created_at)::text, '') from public.salary_payments where user_id = (select auth.uid())),
    (select count(*) || ':' || coalesce(sum(amount), 0) || ':' || coalesce(max(created_at)::text, '') from public.holiday_withdrawals where user_id = (select auth.uid())),
    (select count(*) || ':' || coalesce(sum(amount), 0) || ':' || coalesce(max(updated_at)::text, '') from public.sick_days where user_id = (select auth.uid())),
    (select coalesce(max(updated_at)::text, '') from public.user_settings where user_id = (select auth.uid())),
    (select coalesce(max(updated_at)::text, '') from public.profiles where id = (select auth.uid()))
  ));
$$;

revoke all on function public.data_fingerprint() from public, anon;
grant execute on function public.data_fingerprint() to authenticated;
