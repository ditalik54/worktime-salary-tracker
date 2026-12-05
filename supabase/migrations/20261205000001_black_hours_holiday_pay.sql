-- =====================================================================
-- Black hours per pay period, per-location period report, and Swedish
-- holiday pay (13 %). Additive: existing rows keep their values
-- (black hours 0, no holiday pay outside Sweden, payout = net as before).
-- =====================================================================

alter table public.pay_periods
  add column black_hours        numeric(6, 2)  not null default 0 check (black_hours between 0 and 744),
  add column black_pay          numeric(12, 2) not null default 0,
  add column holiday_rate       numeric(5, 2)  not null default 0,
  add column holiday_pay        numeric(12, 2) not null default 0,
  add column black_holiday_pay  numeric(12, 2) not null default 0,
  add column black_total        numeric(12, 2) not null default 0,
  add column actual_total       numeric(12, 2) not null default 0,
  -- edited text of the period report (null = generated automatically from the entries)
  add column report_text        text check (report_text is null or char_length(report_text) <= 5000);

comment on column public.pay_periods.holiday_pay is 'Swedish holiday pay on the official gross; accumulated separately, not part of actual_total';
comment on column public.pay_periods.actual_total is 'net_salary + black_total: what is actually paid out for the period';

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

  select coalesce(sum(p.amount), 0) into v_paid
  from public.salary_payments p
  where p.user_id = new.user_id
    and p.pay_period_id = new.id;

  new.total_hours := v_hours;
  if new.pay_basis = 'monthly' then
    new.gross_salary := new.monthly_salary_snapshot;
  else
    new.gross_salary := round(v_gross, 2);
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
  -- black hours: hours × the period's rate, no tax; Swedish holiday pay added straight away
  new.black_pay := round(new.black_hours * new.hourly_rate_snapshot, 2);
  new.black_holiday_pay := round(new.black_pay * v_rate / 100, 2);
  new.black_total := new.black_pay + new.black_holiday_pay;
  new.actual_total := new.net_salary + new.black_total;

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

-- recompute every existing row once so the new columns are filled
-- (finalized rows are allowed: nothing protected changes)
update public.pay_periods set black_hours = black_hours;
