-- =====================================================================
-- Countries, currencies and the multi-country tax engine
--
-- Additive only: no existing row is deleted or changed in value.
-- Existing users and pay periods keep contract_type = 'manual', which is
-- exactly the previous behaviour (one percentage of gross).
-- Reference data (countries, currencies, tax_rules) is loaded by
-- 20261204000002_reference_data.sql, generated from src/lib.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Reference tables (read-only for signed-in users)
-- ---------------------------------------------------------------------
create table public.currencies (
  code          text primary key check (code ~ '^[A-Z]{3}$'),
  name_uk       text not null,
  name_en       text not null,
  minor_units   smallint not null check (minor_units between 0 and 4),
  is_historical boolean not null default false,
  valid_to      date
);

create table public.countries (
  code              text primary key check (code ~ '^[A-Z]{2}$'),
  name_uk           text not null,
  name_en           text not null,
  default_currency  text not null references public.currencies (code),
  is_eu             boolean not null default false
);

create table public.tax_rules (
  id                 uuid primary key default gen_random_uuid(),
  country_code       text not null references public.countries (code),
  contract_type      text not null check (char_length(contract_type) between 1 and 40),
  tax_year           smallint not null check (tax_year between 2000 and 2100),
  effective_from     date not null,
  effective_to       date not null,
  rule_version       text not null unique,
  support_status     text not null check (support_status in ('full', 'partial', 'unsupported')),
  calculator         text not null,
  -- brackets, allowances, employee social / health, employer contributions,
  -- thresholds and limits, all in minor units and basis points
  parameters         jsonb not null,
  limitations        text[] not null default '{}',
  source_urls        text[] not null,
  source_titles      text[] not null,
  source_published   date,
  last_verified      date not null,
  created_at         timestamptz not null default now(),
  check (effective_to >= effective_from),
  check (cardinality(source_urls) > 0)
);

create index tax_rules_lookup_idx on public.tax_rules (country_code, contract_type, effective_from);

-- ---------------------------------------------------------------------
-- user_settings: work country, tax residence, contract, tax parameters
-- ---------------------------------------------------------------------
alter table public.user_settings
  add column work_country     text not null default 'PL',
  add column tax_residence    text not null default 'PL',
  add column contract_type    text not null default 'manual' check (char_length(contract_type) between 1 and 40),
  add column tax_year         smallint check (tax_year is null or tax_year between 2000 and 2100),
  add column tax_params       jsonb not null default '{}'::jsonb check (jsonb_typeof(tax_params) = 'object'),
  add column currency_manual  boolean not null default false,
  add column pay_basis        text not null default 'hourly' check (pay_basis in ('hourly', 'monthly')),
  add column monthly_salary   numeric(12, 2) not null default 0 check (monthly_salary >= 0),
  add column calc_mode        text not null default 'gross' check (calc_mode in ('gross', 'net'));

alter table public.user_settings
  add constraint user_settings_work_country_fkey  foreign key (work_country)  references public.countries (code) not valid,
  add constraint user_settings_tax_residence_fkey foreign key (tax_residence) references public.countries (code) not valid,
  -- NOT VALID: rows saved earlier with a non-European currency are kept as they are
  add constraint user_settings_currency_fkey      foreign key (currency)      references public.currencies (code) not valid;

-- ---------------------------------------------------------------------
-- Per-object hourly rate (optional). Each work entry keeps the rate it was
-- recorded with, so later rate changes never rewrite old entries.
-- ---------------------------------------------------------------------
alter table public.work_objects
  add column hourly_rate numeric(10, 2) check (hourly_rate is null or hourly_rate >= 0);

alter table public.work_entries
  add column hourly_rate numeric(10, 2) check (hourly_rate is null or hourly_rate >= 0);

create or replace function public.set_entry_rate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.work_object_id is distinct from old.work_object_id then
    select o.hourly_rate into new.hourly_rate
    from public.work_objects o
    where o.id = new.work_object_id and o.user_id = new.user_id;
  end if;
  return new;
end;
$$;

create trigger work_entries_set_rate
  before insert or update on public.work_entries
  for each row execute function public.set_entry_rate();

-- ---------------------------------------------------------------------
-- pay_periods: snapshot of the tax settings and the calculation
-- ---------------------------------------------------------------------
alter table public.pay_periods
  add column work_country             text,
  add column tax_residence            text,
  add column contract_type            text not null default 'manual',
  add column tax_year                 smallint,          -- explicit tax year chosen in settings (null = from pay date)
  add column tax_params               jsonb not null default '{}'::jsonb,
  add column tax_rule_version         text,
  add column tax_status               text not null default 'manual'
    check (tax_status in ('manual', 'full', 'partial', 'unsupported', 'stale')),
  add column deductions_total         numeric(12, 2),
  add column tax_breakdown            jsonb,
  add column tax_calculated_at        timestamptz,
  add column pay_basis                text not null default 'hourly' check (pay_basis in ('hourly', 'monthly')),
  add column monthly_salary_snapshot  numeric(12, 2) not null default 0 check (monthly_salary_snapshot >= 0);

-- Pay period computation, extended:
--   gross (hourly)  = round(sum(hours × (entry rate or snapshot rate)), 2)
--   gross (monthly) = monthly salary snapshot
--   tax-engine periods: deductions come from the stored breakdown, which the app
--   computes with the stored rule version. If gross changed since then, the row is
--   marked 'stale' and the manual percentage is used until the app recomputes it.
--   manual periods: tax = round(gross × tax% / 100, 2), as before.
create or replace function public.compute_pay_period()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_hours numeric;
  v_gross numeric;
  v_paid  numeric;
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
  new.paid_amount := v_paid;
  new.status := case
    when v_paid <= 0 then 'pending'
    when v_paid >= new.net_salary then 'paid'
    else 'partially_paid'
  end;
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- tax_calculations: append-only history of every saved calculation
-- ---------------------------------------------------------------------
create table public.tax_calculations (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  pay_period_id     uuid not null,
  calculated_at     timestamptz not null default now(),
  reason            text not null check (reason in ('period', 'finalized', 'payment')),
  work_country      text not null,
  tax_residence     text not null,
  contract_type     text not null,
  currency          text not null,
  tax_year          smallint,
  rule_version      text,
  status            text not null check (status in ('manual', 'full', 'partial', 'unsupported')),
  params            jsonb not null default '{}'::jsonb,
  gross             numeric(12, 2) not null,
  income_tax        numeric(12, 2) not null default 0,
  employee_social   numeric(12, 2) not null default 0,
  employee_health   numeric(12, 2) not null default 0,
  other_deductions  numeric(12, 2) not null default 0,
  total_deductions  numeric(12, 2) not null,
  net               numeric(12, 2) not null,
  employer_total    numeric(12, 2) not null default 0,
  breakdown         jsonb not null,
  check (net = gross - total_deductions),
  foreign key (pay_period_id, user_id)
    references public.pay_periods (id, user_id) on delete cascade
);

create index tax_calculations_user_period_idx on public.tax_calculations (user_id, pay_period_id, calculated_at desc);

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.currencies       enable row level security;
alter table public.countries        enable row level security;
alter table public.tax_rules        enable row level security;
alter table public.tax_calculations enable row level security;

create policy "currencies_read" on public.currencies for select to authenticated using (true);
create policy "countries_read"  on public.countries  for select to authenticated using (true);
create policy "tax_rules_read"  on public.tax_rules  for select to authenticated using (true);

-- history is append-only: no update or delete policies
create policy "tax_calculations_select_own" on public.tax_calculations
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "tax_calculations_insert_own" on public.tax_calculations
  for insert to authenticated with check ((select auth.uid()) = user_id);

revoke all on public.currencies, public.countries, public.tax_rules, public.tax_calculations from anon;
revoke all on public.currencies, public.countries, public.tax_rules from authenticated;
grant select on public.currencies, public.countries, public.tax_rules to authenticated;
revoke all on public.tax_calculations from authenticated;
grant select, insert on public.tax_calculations to authenticated;
