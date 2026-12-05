-- =====================================================================
-- Database tests: realign_pay_periods (period rule changed) rebuilds all
-- periods in one transaction and moves payments onto the new periods.
-- Uses a fresh user C so the other tests' data is not involved.
-- =====================================================================
\set ON_ERROR_STOP 1

insert into auth.users (id, email, raw_user_meta_data) values ('cccccccc-0000-0000-0000-000000000003', 'c@example.com', '{}');

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-0000-0000-0000-000000000003', true);

insert into public.work_objects (name) values ('Mineral');
insert into tests.ids select 'objM', id from public.work_objects where name = 'Mineral';
insert into public.work_entries (work_object_id, work_date, hours)
select tests.id('objM'), d::date, 12 from generate_series('2026-11-04'::date, '2026-11-08'::date, '1 day') d;

-- old 1st-to-last layout, both closed and paid
insert into public.pay_periods (period_start, period_end, payment_date, hourly_rate_snapshot, tax_percentage_snapshot, currency, is_finalized, black_hours)
values ('2026-11-01', '2026-11-30', '2026-12-15', 2600, 0, 'SEK', true, 2),
       ('2026-12-01', '2026-12-09', '2026-12-25', 2600, 0, 'SEK', true, 0);
insert into tests.ids select 'cNov', id from public.pay_periods where period_start = '2026-11-01';
insert into tests.ids select 'cDec', id from public.pay_periods where period_start = '2026-12-01';
insert into public.salary_payments (pay_period_id, amount, payment_date, comment) values
  (tests.id('cNov'), 104832, '2026-12-05', 'big'), (tests.id('cDec'), 12, '2026-12-05', 'small');

-- a stale expected list is refused, nothing changes
select tests.fails($$select public.realign_pay_periods(array[tests.id('cNov')], '[]'::jsonb)$$, 'a stale period list is refused');
-- leaving a paid period unmapped is refused
select tests.fails($$select public.realign_pay_periods(array[tests.id('cNov'), tests.id('cDec')],
  jsonb_build_array(jsonb_build_object('period_start','2026-10-10','period_end','2026-11-09','payment_date','2026-11-25','source_ids', jsonb_build_array(tests.id('cNov')))))$$,
  'a period with payments must be mapped');
-- overlapping new periods are refused
select tests.fails($$select public.realign_pay_periods(array[tests.id('cNov'), tests.id('cDec')], jsonb_build_array(
  jsonb_build_object('period_start','2026-10-10','period_end','2026-11-09','payment_date','2026-11-25','source_ids', jsonb_build_array(tests.id('cNov'))),
  jsonb_build_object('period_start','2026-11-01','period_end','2026-12-09','payment_date','2026-12-25','source_ids', jsonb_build_array(tests.id('cDec')))))$$,
  'overlapping periods are refused');
select tests.ok((select count(*) from public.pay_periods) = 2 and (select count(*) from public.salary_payments) = 2, 'a refused rebuild leaves everything as it was');

select public.realign_pay_periods(array[tests.id('cNov'), tests.id('cDec')], jsonb_build_array(
  jsonb_build_object('period_start','2026-10-10','period_end','2026-11-09','payment_date','2026-11-25','hourly_rate_snapshot',2600,
    'tax_percentage_snapshot',0,'currency','SEK','is_finalized',true,'work_country','SE','black_hours',2,'source_ids', jsonb_build_array(tests.id('cNov'))),
  jsonb_build_object('period_start','2026-11-10','period_end','2026-12-09','payment_date','2026-12-25','hourly_rate_snapshot',2600,
    'tax_percentage_snapshot',0,'currency','SEK','is_finalized',false,'work_country','SE','source_ids', jsonb_build_array(tests.id('cDec')))));

select tests.ok((select string_agg(period_start || '..' || period_end, ',' order by period_start) from public.pay_periods)
                = '2026-10-10..2026-11-09,2026-11-10..2026-12-09', 'periods follow the new rule');
select tests.ok((select total_hours = 60 and official_hours = 58 and gross_salary = 150800 and paid_amount = 104832 and black_hours = 2 and is_finalized
                 from public.pay_periods where period_start = '2026-10-10'), 'hours, payment and black hours land on the period with the work');
select tests.ok((select paid_amount = 12 and total_hours = 0 and not is_finalized from public.pay_periods where period_start = '2026-11-10'),
                'the other payment moves to the current period');
select tests.ok((select count(*) = 2 and bool_and(id is not null) from public.salary_payments where comment in ('big', 'small')),
                'payments keep their comments');
select tests.ok((select count(*) from public.work_entries) = 5, 'work entries are untouched');
commit;

-- another user cannot rebuild C's periods: only their own periods are checked and deleted
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000002', true);
select tests.fails($$select public.realign_pay_periods(array(select id from public.pay_periods where false) || array['cccccccc-0000-0000-0000-000000000003'::uuid], '[]'::jsonb)$$, 'B naming someone else''s periods is refused');
select public.realign_pay_periods(array(select id from public.pay_periods), '[]'::jsonb);
commit;
select tests.ok((select count(*) from public.pay_periods where user_id = 'cccccccc-0000-0000-0000-000000000003') = 2, 'C''s periods are untouched by B');

begin;
set local role anon;
select tests.fails($$select public.realign_pay_periods('{}'::uuid[], '[]'::jsonb)$$, 'anonymous callers cannot run it');
commit;

-- one work entry per day
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-0000-0000-0000-000000000003', true);
select tests.fails($$insert into public.work_entries (work_object_id, work_date, hours) values (tests.id('objM'), '2026-11-04', 3)$$,
                   'the same day cannot be entered twice');
commit;
