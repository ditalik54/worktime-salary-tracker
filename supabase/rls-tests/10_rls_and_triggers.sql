-- =====================================================================
-- Database tests: CRUD, salary triggers, payments and Row Level Security.
-- Run by scripts/test-db.sh. Any failed assertion aborts with an error.
-- =====================================================================
\set ON_ERROR_STOP 1

create schema if not exists tests;
grant usage on schema tests to anon, authenticated;
create or replace function tests.ok(cond boolean, msg text) returns void
language plpgsql as $$
begin
  if cond is distinct from true then
    raise exception 'FAILED: %', msg;
  end if;
  raise notice 'ok - %', msg;
end $$;
grant execute on function tests.ok(boolean, text) to anon, authenticated;

-- Expect a statement to fail
create or replace function tests.fails(stmt text, msg text) returns void
language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    raise notice 'ok - % (rejected: %)', msg, sqlerrm;
    return;
  end;
  raise exception 'FAILED: % (statement succeeded)', msg;
end $$;
grant execute on function tests.fails(text, text) to anon, authenticated;

-- Shared ids table (readable by test roles only through this function)
create table tests.ids (k text primary key, v uuid);
grant select, insert, update on tests.ids to authenticated, anon;
create or replace function tests.id(key text) returns uuid language sql stable as $$
  select v from tests.ids where k = key $$;
grant execute on function tests.id(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Users (signup trigger creates profile + settings)
-- ---------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@example.com', '{"full_name":"User A"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.com', '{}');
insert into tests.ids values
  ('A', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('B', 'bbbbbbbb-0000-0000-0000-000000000002');

select tests.ok((select count(*) from public.profiles) = 2, 'signup trigger creates profiles');
select tests.ok((select full_name from public.profiles where id = tests.id('A')) = 'User A', 'profile takes full_name from metadata');
select tests.ok((select count(*) from public.user_settings
                 where currency = 'PLN' and payment_day = 25 and period_start_day = 10) = 2,
                'signup trigger creates default settings (PLN, day 25, period from 10th)');

-- =====================================================================
-- USER A
-- =====================================================================
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true);

update public.user_settings set hourly_rate = 30, tax_percentage = 12;

insert into public.work_objects (name, address) values ('Object A', 'ul. Prosta 1');
insert into public.work_objects (name) values ('Object B');
insert into tests.ids select 'objA', id from public.work_objects where name = 'Object A';
insert into tests.ids select 'objB', id from public.work_objects where name = 'Object B';
select tests.ok((select user_id from public.work_objects where id = tests.id('objA')) = tests.id('A'),
                'user_id defaults to auth.uid()');

-- Several objects, decimal hours (one entry per day)
insert into public.work_entries (work_object_id, work_date, hours, comment) values
  (tests.id('objA'), '2027-01-12', 8,    'morning'),
  (tests.id('objB'), '2027-01-11', 4,    null),
  (tests.id('objA'), '2027-01-13', 7.5,  null),
  (tests.id('objB'), '2027-01-14', 8.25, null);
select tests.fails($$insert into public.work_entries (work_object_id, work_date, hours) values (tests.id('objB'), '2027-01-12', 4)$$,
                   'a second entry on the same day is rejected, even for another object');
select tests.ok((select sum(hours) from public.work_entries) = 27.75, 'decimal hours are stored exactly');

select tests.fails($$insert into public.work_entries (work_object_id, work_date, hours) values (tests.id('objA'), '2027-01-15', 0)$$,
                   'hours = 0 rejected');
select tests.fails($$insert into public.work_entries (work_object_id, work_date, hours) values (tests.id('objA'), '2027-01-15', -1)$$,
                   'negative hours rejected');
select tests.fails($$insert into public.work_entries (work_object_id, work_date, hours) values (tests.id('objA'), '2027-01-15', 24.5)$$,
                   'more than 24h rejected');
select tests.fails($$insert into public.work_entries (work_object_id, hours) values (tests.id('objA'), 8)$$,
                   'date is required');
select tests.fails($$insert into public.work_entries (work_date, hours) values ('2027-01-15', 8)$$,
                   'work object is required');

-- Pay period Jan 10 - Feb 9 with snapshot 30 zł / 12 %
insert into public.pay_periods (period_start, period_end, payment_date, hourly_rate_snapshot, tax_percentage_snapshot)
values ('2027-01-10', '2027-02-09', '2027-02-25', 30, 12);
insert into tests.ids select 'pp1', id from public.pay_periods where period_start = '2027-01-10';

select tests.ok((select total_hours = 27.75 and gross_salary = 832.50 and tax_amount = 99.90 and net_salary = 732.60
                 from public.pay_periods where id = tests.id('pp1')),
                'period totals: 27.75h x 30 = 832.50 gross, 99.90 tax, 732.60 net');

-- Update entry -> totals recalculated
update public.work_entries set hours = 9 where work_date = '2027-01-13';
select tests.ok((select total_hours from public.pay_periods where id = tests.id('pp1')) = 29.25,
                'editing an entry recalculates the period');

-- Delete entry -> totals recalculated
delete from public.work_entries where work_date = '2027-01-14';
select tests.ok((select total_hours from public.pay_periods where id = tests.id('pp1')) = 21,
                'deleting an entry recalculates the period');

rollback;

-- Main scenario (committed, used by the cross-user checks below)
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true);
update public.user_settings set hourly_rate = 30, tax_percentage = 12;
insert into public.work_objects (id, name) values ('a0000000-0000-0000-0000-00000000000a', 'Object A');
insert into public.work_objects (id, name) values ('a0000000-0000-0000-0000-00000000000b', 'Object B');

-- 200 hours in Jan 10 - Feb 9: 25 days x 8h, alternating objects
insert into public.work_entries (work_object_id, work_date, hours)
select case when g % 2 = 0 then 'a0000000-0000-0000-0000-00000000000a'::uuid else 'a0000000-0000-0000-0000-00000000000b'::uuid end,
       date '2027-01-10' + g, 8
from generate_series(0, 24) g;
-- Feb 10 is the first day of the next period
insert into public.work_entries (work_object_id, work_date, hours) values
  ('a0000000-0000-0000-0000-00000000000a', '2027-02-10', 6);

insert into public.pay_periods (id, period_start, period_end, payment_date, hourly_rate_snapshot, tax_percentage_snapshot, is_finalized)
values ('a1000000-0000-0000-0000-000000000001', '2027-01-10', '2027-02-09', '2027-02-25', 30, 12, true);
select tests.ok((select total_hours = 200 and gross_salary = 6000 and tax_amount = 720 and net_salary = 5280 and status = 'pending'
                 from public.pay_periods where id = 'a1000000-0000-0000-0000-000000000001'),
                'spec example: 200h x 30 zł, 12% tax = 6000 / 720 / 5280, status pending');
select tests.ok((select finalized_at is not null from public.pay_periods where id = 'a1000000-0000-0000-0000-000000000001'),
                'finalized_at is set');

-- Rate change must not rewrite a finalized period
update public.user_settings set hourly_rate = 40, tax_percentage = 20;
select tests.ok((select gross_salary from public.pay_periods where id = 'a1000000-0000-0000-0000-000000000001') = 6000,
                'changing settings keeps the finalized period at 6000');
select tests.fails($$update public.pay_periods set hourly_rate_snapshot = 40 where id = 'a1000000-0000-0000-0000-000000000001'$$,
                   'finalized snapshot cannot be changed directly');

-- Overlapping periods rejected
select tests.fails($$insert into public.pay_periods (period_start, period_end, hourly_rate_snapshot, tax_percentage_snapshot) values ('2027-02-01', '2027-03-09', 40, 20)$$,
                   'overlapping pay periods rejected');

-- Next period: Feb 10 - Mar 9 at the new rate; Feb 10 belongs here
insert into public.pay_periods (id, period_start, period_end, payment_date, hourly_rate_snapshot, tax_percentage_snapshot)
values ('a1000000-0000-0000-0000-000000000002', '2027-02-10', '2027-03-09', '2027-03-25', 40, 20);
select tests.ok((select total_hours = 6 and gross_salary = 240 and net_salary = 192
                 from public.pay_periods where id = 'a1000000-0000-0000-0000-000000000002'),
                'Feb 10 belongs to the new period, computed at the new rate (6h x 40, 20%)');

-- Payments: two advances, then the rest
insert into public.salary_payments (pay_period_id, amount, payment_date, payment_type) values
  ('a1000000-0000-0000-0000-000000000001', 1000, '2027-01-25', 'advance');
select tests.ok((select status = 'partially_paid' and paid_amount = 1000
                 from public.pay_periods where id = 'a1000000-0000-0000-0000-000000000001'),
                'one advance -> partially paid');
insert into public.salary_payments (pay_period_id, amount, payment_date, payment_type) values
  ('a1000000-0000-0000-0000-000000000001', 1500.55, '2027-02-05', 'advance');
select tests.ok((select paid_amount = 2500.55 and net_salary - paid_amount = 2779.45
                 from public.pay_periods where id = 'a1000000-0000-0000-0000-000000000001'),
                'multiple advances: paid 2500.55, remaining 2779.45');
insert into public.salary_payments (pay_period_id, amount, payment_date, payment_type) values
  ('a1000000-0000-0000-0000-000000000001', 2779.45, '2027-02-25', 'salary');
select tests.ok((select status = 'paid' from public.pay_periods where id = 'a1000000-0000-0000-0000-000000000001'),
                'full payment -> paid');
delete from public.salary_payments where payment_type = 'salary';
select tests.ok((select status = 'partially_paid' from public.pay_periods where id = 'a1000000-0000-0000-0000-000000000001'),
                'deleting a payment updates status');
select tests.fails($$insert into public.salary_payments (pay_period_id, amount, payment_date) values ('a1000000-0000-0000-0000-000000000001', 0, '2027-02-25')$$,
                   'zero payment rejected');

-- Objects with entries cannot be deleted (archive instead)
select tests.fails($$delete from public.work_objects where id = 'a0000000-0000-0000-0000-00000000000a'$$,
                   'object with entries cannot be deleted');
update public.work_objects set status = 'archived' where id = 'a0000000-0000-0000-0000-00000000000a';
select tests.ok((select count(*) from public.work_entries where work_object_id = 'a0000000-0000-0000-0000-00000000000a') = 14,
                'archiving keeps historical entries');
commit;

-- =====================================================================
-- USER B tries to reach User A's data
-- =====================================================================
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000002', true);

select tests.ok((select count(*) from public.work_entries) = 0, 'B sees no entries of A');
select tests.ok((select count(*) from public.work_objects) = 0, 'B sees no objects of A');
select tests.ok((select count(*) from public.pay_periods) = 0, 'B sees no pay periods of A');
select tests.ok((select count(*) from public.salary_payments) = 0, 'B sees no payments of A');
select tests.ok((select count(*) from public.profiles) = 1, 'B sees only own profile');
select tests.ok((select count(*) from public.user_settings) = 1, 'B sees only own settings');

update public.work_entries set hours = 1;
update public.user_settings set hourly_rate = 1 where user_id = tests.id('A');
delete from public.work_objects;
delete from public.salary_payments;
delete from public.pay_periods;

select tests.fails($$insert into public.work_objects (user_id, name) values (tests.id('A'), 'Injected')$$,
                   'B cannot insert rows owned by A');
select tests.fails($$insert into public.work_entries (work_object_id, work_date, hours) values ('a0000000-0000-0000-0000-00000000000b', '2027-03-01', 8)$$,
                   'B cannot attach an entry to A''s object');
select tests.fails($$insert into public.work_entries (user_id, work_object_id, work_date, hours) values (tests.id('A'), 'a0000000-0000-0000-0000-00000000000b', '2027-03-01', 8)$$,
                   'B cannot write an entry as A');
select tests.fails($$insert into public.salary_payments (pay_period_id, amount, payment_date) values ('a1000000-0000-0000-0000-000000000001', 100, '2027-03-01')$$,
                   'B cannot add a payment to A''s pay period');
insert into public.work_objects (id, name) values ('b0000000-0000-0000-0000-00000000000b', 'B object');
select tests.fails($$update public.work_objects set user_id = tests.id('A') where id = 'b0000000-0000-0000-0000-00000000000b'$$,
                   'B cannot hand an object over to A');
commit;

-- As A again: nothing of A's was changed by B
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true);
select tests.ok((select count(*) from public.work_entries where hours = 1) = 0, 'B''s update did not touch A''s entries');
select tests.ok((select hourly_rate from public.user_settings) = 40, 'B''s update did not touch A''s settings');
select tests.ok((select count(*) from public.work_objects) = 2, 'B''s delete did not touch A''s objects');
select tests.ok((select count(*) from public.salary_payments) = 2, 'B''s delete did not touch A''s payments');
select tests.ok((select count(*) from public.pay_periods) = 2, 'B''s delete did not touch A''s periods');
commit;

-- =====================================================================
-- Anonymous (not logged in)
-- =====================================================================
begin;
set local role anon;
select tests.fails($$select * from public.work_entries$$, 'anon cannot read work_entries');
select tests.fails($$select * from public.profiles$$, 'anon cannot read profiles');
select tests.fails($$insert into public.work_objects (name) values ('x')$$, 'anon cannot insert');
commit;

-- Authenticated role without a user id sees nothing
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '', true);
select tests.ok((select count(*) from public.work_entries) = 0, 'authenticated role without a uid sees no rows');
commit;
