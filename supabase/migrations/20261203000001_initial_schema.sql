-- =====================================================================
-- WorkTime & Salary Tracker — initial schema
-- Tables, constraints, indexes, triggers and Row Level Security.
-- Run with `supabase db push` or paste into Supabase SQL Editor.
-- =====================================================================

-- Supabase keeps extensions in the "extensions" schema (on its default search_path)
create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------------
-- Helper: updated_at
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text check (full_name is null or char_length(full_name) <= 120),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- user_settings (one row per user)
-- ---------------------------------------------------------------------
create table public.user_settings (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null unique references auth.users (id) on delete cascade,
  hourly_rate       numeric(10, 2) not null default 0 check (hourly_rate >= 0),
  tax_percentage    numeric(5, 2)  not null default 0 check (tax_percentage >= 0 and tax_percentage <= 100),
  currency          text not null default 'PLN' check (currency ~ '^[A-Z]{3}$'),
  payment_day       smallint not null default 25 check (payment_day between 1 and 31),
  -- Day of month on which a new pay period starts. Limited to 1..28 so that
  -- every month contains it (no ambiguity in February).
  period_start_day  smallint not null default 10 check (period_start_day between 1 and 28),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create trigger user_settings_updated_at
  before update on public.user_settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- work_objects
-- ---------------------------------------------------------------------
create table public.work_objects (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name         text not null check (char_length(btrim(name)) between 1 and 120),
  address      text check (address is null or char_length(address) <= 250),
  description  text check (description is null or char_length(description) <= 2000),
  status       text not null default 'active' check (status in ('active', 'archived')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  -- Target for the composite FK from work_entries (prevents cross-user links)
  unique (id, user_id)
);

create index work_objects_user_status_idx on public.work_objects (user_id, status);

create trigger work_objects_updated_at
  before update on public.work_objects
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- work_entries
-- ---------------------------------------------------------------------
create table public.work_entries (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  work_object_id  uuid not null,
  work_date       date not null,
  hours           numeric(5, 2) not null check (hours > 0 and hours <= 24),
  comment         text check (comment is null or char_length(comment) <= 1000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  -- Composite FK: the object must belong to the same user.
  -- RESTRICT: objects are archived, never deleted while they have entries.
  foreign key (work_object_id, user_id)
    references public.work_objects (id, user_id) on delete restrict
);

create index work_entries_user_date_idx   on public.work_entries (user_id, work_date desc);
create index work_entries_user_object_idx on public.work_entries (user_id, work_object_id, work_date);

create trigger work_entries_updated_at
  before update on public.work_entries
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- pay_periods
-- Snapshot of the rate and tax applied to a pay period. Rows with
-- is_finalized = true are never changed by settings updates.
-- Totals and payment status are maintained by triggers.
-- ---------------------------------------------------------------------
create table public.pay_periods (
  id                       uuid primary key default gen_random_uuid(),
  user_id                  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  period_start             date not null,
  period_end               date not null,
  payment_date             date,
  hourly_rate_snapshot     numeric(10, 2) not null check (hourly_rate_snapshot >= 0),
  tax_percentage_snapshot  numeric(5, 2)  not null check (tax_percentage_snapshot >= 0 and tax_percentage_snapshot <= 100),
  currency                 text not null default 'PLN',
  total_hours              numeric(8, 2)  not null default 0,
  gross_salary             numeric(12, 2) not null default 0,
  tax_amount               numeric(12, 2) not null default 0,
  net_salary               numeric(12, 2) not null default 0,
  paid_amount              numeric(12, 2) not null default 0,
  status                   text not null default 'pending' check (status in ('pending', 'partially_paid', 'paid')),
  is_finalized             boolean not null default false,
  finalized_at             timestamptz,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  check (period_end >= period_start),
  unique (id, user_id),
  -- Non-overlapping periods per user
  exclude using gist (user_id with =, daterange(period_start, period_end, '[]') with &&)
);

create index pay_periods_user_start_idx on public.pay_periods (user_id, period_start desc);

-- ---------------------------------------------------------------------
-- salary_payments
-- ---------------------------------------------------------------------
create table public.salary_payments (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  pay_period_id  uuid not null,
  amount         numeric(12, 2) not null check (amount > 0),
  payment_date   date not null,
  payment_type   text not null default 'salary' check (payment_type in ('advance', 'partial', 'salary')),
  comment        text check (comment is null or char_length(comment) <= 1000),
  created_at     timestamptz not null default now(),
  foreign key (pay_period_id, user_id)
    references public.pay_periods (id, user_id) on delete cascade
);

create index salary_payments_user_period_idx on public.salary_payments (user_id, pay_period_id);
create index salary_payments_user_date_idx   on public.salary_payments (user_id, payment_date desc);

-- ---------------------------------------------------------------------
-- Pay period computation (BEFORE INSERT/UPDATE on pay_periods)
-- gross = round(total_hours * rate, 2)
-- tax   = round(gross * tax% / 100, 2)
-- net   = gross - tax
-- ---------------------------------------------------------------------
create or replace function public.compute_pay_period()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_hours numeric;
  v_paid  numeric;
begin
  if tg_op = 'UPDATE' then
    -- Finalized snapshots are immutable (rate/tax/range) unless the row is
    -- explicitly re-opened in the same statement.
    if old.is_finalized and new.is_finalized and (
         new.hourly_rate_snapshot    is distinct from old.hourly_rate_snapshot
      or new.tax_percentage_snapshot is distinct from old.tax_percentage_snapshot
      or new.period_start            is distinct from old.period_start
      or new.period_end              is distinct from old.period_end) then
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

  select coalesce(sum(e.hours), 0) into v_hours
  from public.work_entries e
  where e.user_id = new.user_id
    and e.work_date between new.period_start and new.period_end;

  select coalesce(sum(p.amount), 0) into v_paid
  from public.salary_payments p
  where p.user_id = new.user_id
    and p.pay_period_id = new.id;

  new.total_hours  := v_hours;
  new.gross_salary := round(v_hours * new.hourly_rate_snapshot, 2);
  new.tax_amount   := round(new.gross_salary * new.tax_percentage_snapshot / 100, 2);
  new.net_salary   := new.gross_salary - new.tax_amount;
  new.paid_amount  := v_paid;
  new.status := case
    when v_paid <= 0 then 'pending'
    when v_paid >= new.net_salary then 'paid'
    else 'partially_paid'
  end;
  new.updated_at := now();
  return new;
end;
$$;

create trigger pay_periods_compute
  before insert or update on public.pay_periods
  for each row execute function public.compute_pay_period();

-- Recalculate pay periods touched by a work entry change
create or replace function public.touch_pay_periods_for_entry()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    update public.pay_periods pp
       set updated_at = now()
     where pp.user_id = old.user_id
       and old.work_date between pp.period_start and pp.period_end;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    update public.pay_periods pp
       set updated_at = now()
     where pp.user_id = new.user_id
       and new.work_date between pp.period_start and pp.period_end;
  end if;
  return null;
end;
$$;

create trigger work_entries_touch_periods
  after insert or update or delete on public.work_entries
  for each row execute function public.touch_pay_periods_for_entry();

-- Recalculate paid amount / status when payments change
create or replace function public.touch_pay_period_for_payment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    update public.pay_periods set updated_at = now()
     where id = old.pay_period_id and user_id = old.user_id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    update public.pay_periods set updated_at = now()
     where id = new.pay_period_id and user_id = new.user_id;
  end if;
  return null;
end;
$$;

create trigger salary_payments_touch_period
  after insert or update or delete on public.salary_payments
  for each row execute function public.touch_pay_period_for_payment();

-- ---------------------------------------------------------------------
-- New user bootstrap: profile + default settings
-- SECURITY DEFINER because it runs from auth.users insert.
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, nullif(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), ''))
  on conflict (id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Row Level Security
-- Every user-owned table: the caller can only see and change own rows.
-- ---------------------------------------------------------------------
alter table public.profiles        enable row level security;
alter table public.user_settings   enable row level security;
alter table public.work_objects    enable row level security;
alter table public.work_entries    enable row level security;
alter table public.pay_periods     enable row level security;
alter table public.salary_payments enable row level security;

-- profiles: id is the user id
create policy "profiles_select_own" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check ((select auth.uid()) = id);
create policy "profiles_update_own" on public.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "profiles_delete_own" on public.profiles
  for delete to authenticated using ((select auth.uid()) = id);

-- Generic user_id policies
do $$
declare
  t text;
begin
  foreach t in array array['user_settings', 'work_objects', 'work_entries', 'pay_periods', 'salary_payments']
  loop
    execute format(
      'create policy %I on public.%I for select to authenticated using ((select auth.uid()) = user_id)',
      t || '_select_own', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)',
      t || '_insert_own', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',
      t || '_update_own', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using ((select auth.uid()) = user_id)',
      t || '_delete_own', t);
  end loop;
end;
$$;

-- No access at all for anonymous visitors
revoke all on public.profiles, public.user_settings, public.work_objects,
              public.work_entries, public.pay_periods, public.salary_payments from anon;

grant select, insert, update, delete on public.profiles, public.user_settings, public.work_objects,
              public.work_entries, public.pay_periods, public.salary_payments to authenticated;
