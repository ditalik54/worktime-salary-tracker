-- =====================================================================
-- Holiday pay fund (Sweden): money taken out of the fund.
-- Fund balance = sum of pay_periods.holiday_pay − sum of withdrawals,
-- per country and currency. Additive: nothing existing changes.
-- =====================================================================
create table if not exists public.holiday_withdrawals (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  country    text not null default 'SE' check (country ~ '^[A-Z]{2}$'),
  currency   text not null default 'SEK' check (currency ~ '^[A-Z]{3}$'),
  amount     numeric(12, 2) not null check (amount > 0),
  taken_on   date not null default current_date,
  comment    text check (comment is null or char_length(comment) <= 500),
  created_at timestamptz not null default now()
);

create index if not exists holiday_withdrawals_user_idx on public.holiday_withdrawals (user_id, taken_on desc);

alter table public.holiday_withdrawals enable row level security;

drop policy if exists holiday_withdrawals_select_own on public.holiday_withdrawals;
drop policy if exists holiday_withdrawals_insert_own on public.holiday_withdrawals;
drop policy if exists holiday_withdrawals_update_own on public.holiday_withdrawals;
drop policy if exists holiday_withdrawals_delete_own on public.holiday_withdrawals;
create policy holiday_withdrawals_select_own on public.holiday_withdrawals for select to authenticated using ((select auth.uid()) = user_id);
create policy holiday_withdrawals_insert_own on public.holiday_withdrawals for insert to authenticated with check ((select auth.uid()) = user_id);
create policy holiday_withdrawals_update_own on public.holiday_withdrawals for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy holiday_withdrawals_delete_own on public.holiday_withdrawals for delete to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.holiday_withdrawals to authenticated;
