-- =====================================================================
-- Database tests: black hours per period, Swedish holiday pay (13 %),
-- actual payout, report text, and that other countries are untouched.
-- Runs after 20_tax_and_reference.sql (reuses users A/B and helpers).
-- =====================================================================
\set ON_ERROR_STOP 1

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true);

insert into public.work_objects (name) values ('Vargen');
insert into tests.ids select 'objV', id from public.work_objects where name = 'Vargen';
insert into public.work_entries (work_object_id, work_date, hours) values (tests.id('objV'), '2027-03-12', 8), (tests.id('objV'), '2027-03-13', 2);

-- Swedish period, manual 20 % deduction so the numbers are easy to check
insert into public.pay_periods (period_start, period_end, payment_date, hourly_rate_snapshot, tax_percentage_snapshot, currency,
                                work_country, tax_residence, contract_type, pay_basis)
values ('2027-03-10', '2027-04-09', '2027-04-25', 200, 20, 'SEK', 'SE', 'SE', 'manual', 'hourly');
insert into tests.ids select 'pSE', id from public.pay_periods where period_start = '2027-03-10';

select tests.ok((select gross_salary = 2000 and net_salary = 1600 and holiday_rate = 13 and holiday_pay = 260
                 from public.pay_periods where id = tests.id('pSE')),
                'Sweden: holiday pay = 13 % of the official gross (2000 -> 260), kept apart from net');
select tests.ok((select actual_total = 1600 and black_total = 0 from public.pay_periods where id = tests.id('pSE')),
                'without black hours the payout is the net salary');

update public.pay_periods set black_hours = 5 where id = tests.id('pSE');
select tests.ok((select black_pay = 1000 and black_tax = 300 and black_net = 700 and black_holiday_pay = 91 and black_total = 791
                 and total_hours = 10 and official_hours = 5 and worked_gross = 2000
                 and gross_salary = 1000 and tax_amount = 200 and net_salary = 800 and holiday_pay = 130 and actual_total = 1591
                 from public.pay_periods where id = tests.id('pSE')),
                'black hours come out of the worked hours: 10 h worked, 5 black -> official 5 h = 1000 gross, net 800; black 1000 -30 % = 700, +13 % of 700 = 791; payout 1591');

insert into public.salary_payments (pay_period_id, amount, payment_date) values (tests.id('pSE'), 800, '2027-04-25');
select tests.ok((select status from public.pay_periods where id = tests.id('pSE')) = 'partially_paid',
                'paying only the official net leaves the period partially paid when black pay is due');
insert into public.salary_payments (pay_period_id, amount, payment_date) values (tests.id('pSE'), 791, '2027-04-25');
select tests.ok((select status from public.pay_periods where id = tests.id('pSE')) = 'paid', 'paying net + black total marks it paid');

update public.pay_periods set is_finalized = true where id = tests.id('pSE');
update public.pay_periods set black_hours = 6 where id = tests.id('pSE');
select tests.ok((select black_total = 949.20 and official_hours = 4 and gross_salary = 800 and net_salary = 640 and actual_total = 1589.20
                 and holiday_pay = 104 and status = 'paid' from public.pay_periods where id = tests.id('pSE')),
                'black hours stay editable on a closed period and everything recalculates (4 h official = 800; 6 x 200 x 0.70 x 1.13 = 949.20)');

-- the example from the specification: rate 225, 60 black hours
insert into public.pay_periods (period_start, period_end, payment_date, hourly_rate_snapshot, tax_percentage_snapshot, currency,
                                work_country, tax_residence, contract_type, pay_basis, black_hours)
values ('2027-07-10', '2027-08-09', '2027-08-25', 225, 0, 'SEK', 'SE', 'SE', 'manual', 'hourly', 60);
select tests.ok((select black_pay = 13500 and black_tax_rate = 30 and black_tax = 4050 and black_net = 9450
                 and black_holiday_pay = 1228.50 and black_total = 10678.50
                 from public.pay_periods where period_start = '2027-07-10'),
                'Sweden: 225 x 60 = 13 500, -30 % = 9 450, +13 % of 9 450 = 1 228.50, total 10 678.50');
delete from public.pay_periods where period_start = '2027-07-10';

-- official holiday pay fund: monthly salary 5000 -> +650 to the fund, never to the take-home pay
insert into public.pay_periods (period_start, period_end, payment_date, hourly_rate_snapshot, tax_percentage_snapshot, currency,
                                work_country, tax_residence, contract_type, pay_basis, monthly_salary_snapshot)
values ('2027-08-10', '2027-09-09', '2027-09-25', 0, 0, 'SEK', 'SE', 'SE', 'manual', 'monthly', 5000);
select tests.ok((select gross_salary = 5000 and holiday_pay = 650 and net_salary = 5000 and actual_total = 5000
                 from public.pay_periods where period_start = '2027-08-10'),
                'Sweden fund: 5000 salary -> +650 holiday pay, take-home stays 5000');
update public.pay_periods set monthly_salary_snapshot = 6000 where period_start = '2027-08-10';
select tests.ok((select count(*) = 1 and sum(holiday_pay) = 780 from public.pay_periods where period_start = '2027-08-10'),
                'editing the salary recalculates the same contribution (780), no duplicate');
delete from public.pay_periods where period_start = '2027-08-10';
select tests.ok((select count(*) from public.pay_periods where id = tests.id('pSE')) = 1, 'one row per period: holiday pay cannot be counted twice');
select tests.fails($$update public.pay_periods set black_hours = -1 where id = tests.id('pSE')$$, 'negative black hours rejected');
select tests.fails($$update public.pay_periods set black_hours = 745 where id = tests.id('pSE')$$, 'more black hours than a month has rejected');

update public.pay_periods set report_text = E'10.03.27–09.04.27\nTim 10 Vargen' where id = tests.id('pSE');
select tests.ok((select report_text like '10.03.27%' from public.pay_periods where id = tests.id('pSE')), 'edited period report is stored');

-- another country: no holiday pay at all, black hours without 13 %
insert into public.work_entries (work_object_id, work_date, hours) values (tests.id('objV'), '2027-05-12', 10);
insert into public.pay_periods (period_start, period_end, payment_date, hourly_rate_snapshot, tax_percentage_snapshot, currency,
                                work_country, tax_residence, contract_type, pay_basis, black_hours)
values ('2027-05-10', '2027-06-09', '2027-06-25', 30, 10, 'PLN', 'PL', 'PL', 'manual', 'hourly', 4);
select tests.ok((select holiday_rate = 0 and holiday_pay = 0 and black_pay = 120 and black_tax = 0 and black_holiday_pay = 0 and black_total = 120
                 and official_hours = 6 and gross_salary = 180 and net_salary = 162 and actual_total = 282
                 from public.pay_periods where period_start = '2027-05-10'),
                'Poland: no 30 % and no 13 %, black hours paid at the plain rate and taken out of the official 10 h');
update public.pay_periods set black_hours = 12 where period_start = '2027-05-10';
select tests.ok((select official_hours = 0 and gross_salary = 0 and black_pay = 360 from public.pay_periods where period_start = '2027-05-10'),
                'more black hours than worked: official salary never goes below 0');
update public.pay_periods set black_hours = 4 where period_start = '2027-05-10';

-- deleting a period (no payments): its saved calculations go with it, entries stay
insert into public.tax_calculations (pay_period_id, reason, work_country, tax_residence, contract_type, currency, status, gross, total_deductions, net, breakdown)
select id, 'period', 'PL', 'PL', 'manual', 'PLN', 'manual', 300, 30, 270, '{}' from public.pay_periods where period_start = '2027-05-10';
update public.pay_periods set is_finalized = true where period_start = '2027-05-10';
delete from public.pay_periods where period_start = '2027-05-10';
select tests.ok((select count(*) from public.pay_periods where period_start = '2027-05-10') = 0, 'a closed period without payments can be deleted, with its saved calculations');
select tests.ok((select count(*) from public.work_entries where work_date = '2027-05-12') = 1, 'deleting a period keeps the work entries');
-- the app deletes only with paid_amount = 0, so a period with payments is never removed
delete from public.pay_periods where id = tests.id('pSE') and paid_amount = 0;
select tests.ok((select count(*) from public.pay_periods where id = tests.id('pSE')) = 1, 'the app''s delete leaves a period with payments untouched');
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000002', true);
select tests.ok((select count(*) from public.pay_periods where id = tests.id('pSE')) = 0, 'B cannot see A''s black hours or holiday pay');
update public.pay_periods set black_hours = 100 where id = tests.id('pSE');
commit;
select tests.ok((select black_hours from public.pay_periods where id = tests.id('pSE')) = 6, 'B cannot change A''s black hours');
