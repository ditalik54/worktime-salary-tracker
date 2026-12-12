-- =====================================================================
-- Sick leave (used for Poland): one row per sick day with the amount
-- the user enters for that day. The sum is added to the period payout
-- (actual_total) as entered: no tax is calculated on it here.
-- Additive: existing data and totals stay the same until sick days exist.
-- =====================================================================
create table if not exists public.sick_days (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  sick_date  date not null,
  amount     numeric(12, 2) not null check (amount >= 0 and amount <= 100000),
  comment    text check (comment is null or char_length(comment) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists sick_days_one_per_day on public.sick_days (user_id, sick_date);

alter table public.sick_days enable row level security;

drop policy if exists sick_days_select_own on public.sick_days;
drop policy if exists sick_days_insert_own on public.sick_days;
drop policy if exists sick_days_update_own on public.sick_days;
drop policy if exists sick_days_delete_own on public.sick_days;
create policy sick_days_select_own on public.sick_days for select to authenticated using ((select auth.uid()) = user_id);
create policy sick_days_insert_own on public.sick_days for insert to authenticated with check ((select auth.uid()) = user_id);
create policy sick_days_update_own on public.sick_days for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy sick_days_delete_own on public.sick_days for delete to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.sick_days to authenticated;

alter table public.pay_periods
  add column if not exists sick_days numeric(5, 0)  not null default 0,
  add column if not exists sick_pay  numeric(12, 2) not null default 0;

comment on column public.pay_periods.sick_pay is 'Sum of sick_days.amount in the period, added to actual_total as entered';

create or replace function public.compute_pay_period()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_hours numeric;
  v_gross numeric;
  v_paid  numeric;
  v_rate  numeric;
  v_black numeric;
  v_sick_days numeric;
  v_sick_pay  numeric;
begin
  if tg_op = 'UPDATE' then
    if old.is_finalized and new.is_finalized and (
         new.hourly_rate_snapshot    is distinct from old.hourly_rate_snapshot
      or new.tax_percentage_snapshot is distinct from old.tax_percentage_snapshot
      or new.period_start            is distinct from old.period_start
      or new.period_end              is distinct from old.period_end
      or new.currency                is distinct from old.currency
      or new.work_country            is distinct from old.work_country
      or new.tax_residence           is distinct from old.tax_residence
      or new.contract_type           is distinct from old.contract_type
      or new.tax_year                is distinct from old.tax_year
      or new.tax_params              is distinct from old.tax_params
      -- the rule version may be set once (first calculation), never replaced
      or (old.tax_rule_version is not null and new.tax_rule_version is distinct from old.tax_rule_version)
      or new.pay_basis               is distinct from old.pay_basis
      or new.monthly_salary_snapshot is distinct from old.monthly_salary_snapshot) then
      raise exception 'Finalized pay period % cannot be changed. Re-open it first.', old.id
        using errcode = 'check_violation';
    end if;
    if new.user_id is distinct from old.user_id then
      raise exception 'user_id cannot be changed' using errcode = 'check_violation';
    end if;
  end if;

  if new.is_finalized and new.finalized_at is null then
    new.finalized_at := now();
  elsif not new.is_finalized then
    new.finalized_at := null;
  end if;

  select coalesce(sum(e.hours), 0),
         coalesce(sum(e.hours * coalesce(e.hourly_rate, new.hourly_rate_snapshot)), 0)
    into v_hours, v_gross
  from public.work_entries e
  where e.user_id = new.user_id
    and e.work_date between new.period_start and new.period_end;

  select count(*), coalesce(sum(s.amount), 0)
    into v_sick_days, v_sick_pay
  from public.sick_days s
  where s.user_id = new.user_id
    and s.sick_date between new.period_start and new.period_end;

  select coalesce(sum(p.amount), 0) into v_paid
  from public.salary_payments p
  where p.user_id = new.user_id
    and p.pay_period_id = new.id;

  -- black hours are part of the worked hours: they are paid "black" instead of officially
  new.total_hours := v_hours;
  new.worked_gross := round(v_gross, 2);
  v_black := round(new.black_hours * new.hourly_rate_snapshot, 2);
  if new.pay_basis = 'monthly' then
    new.official_hours := v_hours;
    new.gross_salary := new.monthly_salary_snapshot;
  else
    new.official_hours := greatest(v_hours - new.black_hours, 0);
    new.gross_salary := greatest(round(v_gross, 2) - v_black, 0);
  end if;

  if new.contract_type <> 'manual'
     and new.tax_breakdown is not null
     and new.deductions_total is not null
     and (new.tax_breakdown ->> 'gross')::numeric = new.gross_salary then
    new.tax_amount := new.deductions_total;
    new.tax_status := coalesce(new.tax_breakdown ->> 'status', 'full');
  else
    new.tax_amount := round(new.gross_salary * new.tax_percentage_snapshot / 100, 2);
    if new.contract_type = 'manual' then
      new.tax_status := 'manual';
    elsif new.tax_breakdown is not null or new.tax_status <> 'unsupported' then
      -- waiting for the app to (re)compute with the stored rule version
      new.tax_status := 'stale';
    end if;
  end if;

  new.net_salary := new.gross_salary - new.tax_amount;

  -- Holiday pay (semesterersättning) 13 %: Sweden only, from the period's own country snapshot.
  v_rate := case when new.work_country = 'SE' then 13 else 0 end;
  new.holiday_rate := v_rate;
  -- official salary: accumulated separately, never added to the payout
  new.holiday_pay := round(new.gross_salary * v_rate / 100, 2);
  -- black hours: gross = hours × the period's rate.
  -- Sweden only: 30 % tax first, then 13 % holiday pay on what remains:
  --   total = gross × 0.70 × 1.13   (225 × 60 = 13 500 -> 9 450 -> +1 228.50 = 10 678.50)
  -- other countries: no tax, no holiday pay (total = gross)
  new.black_pay := v_black;
  new.black_tax_rate := case when new.work_country = 'SE' then 30 else 0 end;
  new.black_tax := round(new.black_pay * new.black_tax_rate / 100, 2);
  new.black_net := new.black_pay - new.black_tax;
  new.black_holiday_pay := round(new.black_net * v_rate / 100, 2);
  new.black_total := new.black_net + new.black_holiday_pay;
  -- sick leave: the amount per day the user entered, as received (no tax applied here)
  new.sick_days := v_sick_days;
  new.sick_pay := round(v_sick_pay, 2);
  new.actual_total := new.net_salary + new.black_total + new.sick_pay;

  new.paid_amount := v_paid;
  new.status := case
    when v_paid <= 0 then 'pending'
    when v_paid >= new.actual_total then 'paid'
    else 'partially_paid'
  end;
  new.updated_at := now();
  return new;
end;
$$;


-- Recalculate the periods a sick day falls into
create or replace function public.touch_pay_periods_for_sick_day()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    update public.pay_periods pp
       set updated_at = now()
     where pp.user_id = old.user_id
       and old.sick_date between pp.period_start and pp.period_end;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    update public.pay_periods pp
       set updated_at = now()
     where pp.user_id = new.user_id
       and new.sick_date between pp.period_start and pp.period_end;
  end if;
  return null;
end;
$$;

drop trigger if exists sick_days_touch_periods on public.sick_days;
create trigger sick_days_touch_periods
  after insert or update or delete on public.sick_days
  for each row execute function public.touch_pay_periods_for_sick_day();
