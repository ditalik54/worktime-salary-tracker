-- =====================================================================
-- Database tests: countries/currencies/tax rules reference data, tax
-- settings, per-object rates, tax-engine pay periods, finalized snapshot
-- immutability and the append-only tax_calculations history.
-- Runs after 10_rls_and_triggers.sql (reuses its helpers and users A/B).
-- =====================================================================
\set ON_ERROR_STOP 1

-- ---------------------------------------------------------------- reference data
select tests.ok((select count(*) from public.countries) = 50, '50 European countries seeded');
select tests.ok((select default_currency from public.countries where code = 'BG') = 'EUR', 'Bulgaria defaults to EUR (euro since 2026-01-01)');
select tests.ok((select is_historical from public.currencies where code = 'BGN'), 'BGN kept only as a historical currency');
select tests.ok((select minor_units from public.currencies where code = 'ISK') = 0, 'ISK has 0 minor units (ISO 4217)');
select tests.ok((select default_currency from public.countries where code = 'XK') = 'EUR', 'Kosovo (XK) uses EUR');
select tests.ok((select count(*) from public.tax_rules) = 8, 'eight verified tax rules seeded (PL 3, GB 1, UA 2, SE 2)');
select tests.ok((select count(*) from public.tax_rules where country_code = 'SE' and support_status = 'full') = 2, 'Sweden 2026 rules (before and from 1 April) are fully supported');
select tests.ok((select count(*) from public.tax_rules where cardinality(source_urls) = 0) = 0, 'every tax rule has an official source');
select tests.ok((select (parameters ->> 'pensionDisabilityAnnualCap')::bigint from public.tax_rules where rule_version = 'PL-UOP-2026.1') = 28260000,
                'PL 2026 30x cap stored in minor units');

-- ---------------------------------------------------------------- existing data untouched
select tests.ok((select count(*) from public.pay_periods where contract_type <> 'manual') = 0,
                'existing pay periods keep the manual mode after the migration');
select tests.ok((select count(*) from public.user_settings where contract_type = 'manual' and work_country = 'PL') = 2,
                'existing settings default to PL + manual');

-- =====================================================================
-- USER A
-- =====================================================================
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true);

select tests.ok((select count(*) from public.countries) = 50, 'signed-in user can read countries');
select tests.ok((select count(*) from public.tax_rules) = 8, 'signed-in user can read tax rules');
select tests.fails($$insert into public.countries (code, name_uk, name_en, default_currency) values ('ZZ', 'x', 'x', 'EUR')$$,
                   'users cannot change reference data');
select tests.fails($$update public.tax_rules set parameters = '{}'::jsonb$$, 'users cannot change tax rules');

update public.user_settings
   set work_country = 'UA', tax_residence = 'PL', currency = 'UAH', contract_type = 'employment',
       tax_params = '{"uaPsp": true}', tax_year = 2026, pay_basis = 'hourly', calc_mode = 'net';
select tests.ok((select work_country = 'UA' and tax_residence = 'PL' and currency = 'UAH' and calc_mode = 'net'
                 from public.user_settings), 'work country, tax residence and currency are stored separately');
select tests.fails($$update public.user_settings set work_country = 'ZZ'$$, 'unknown country code rejected');
select tests.fails($$update public.user_settings set currency = 'XYZ'$$, 'unknown currency code rejected');
select tests.fails($$update public.user_settings set pay_basis = 'weekly'$$, 'invalid pay basis rejected');

-- per-object rate is copied onto new entries
insert into public.work_objects (name, hourly_rate) values ('Rate object', 50);
insert into public.work_objects (name) values ('Plain object');
insert into tests.ids select 'objP', id from public.work_objects where name = 'Plain object';
insert into tests.ids select 'objR', id from public.work_objects where name = 'Rate object';
insert into public.work_entries (work_object_id, work_date, hours) values (tests.id('objR'), '2026-05-12', 2);
select tests.ok((select hourly_rate from public.work_entries where work_object_id = tests.id('objR')) = 50,
                'entry takes the object hourly rate');
update public.work_objects set hourly_rate = 70 where id = tests.id('objR');
select tests.ok((select hourly_rate from public.work_entries where work_object_id = tests.id('objR')) = 50,
                'changing the object rate does not rewrite recorded entries');

-- tax-engine period: May 2026, default rate 30 for other objects
insert into public.work_entries (work_object_id, work_date, hours) values (tests.id('objP'), '2026-05-13', 10);
insert into public.pay_periods (period_start, period_end, payment_date, hourly_rate_snapshot, tax_percentage_snapshot, currency,
                                work_country, tax_residence, contract_type, tax_params, pay_basis)
values ('2026-05-10', '2026-06-09', '2026-06-25', 30, 0, 'PLN', 'PL', 'PL', 'employment', '{"pit2": true}', 'hourly');
insert into tests.ids select 'pTax', id from public.pay_periods where period_start = '2026-05-10';

select tests.ok((select gross_salary from public.pay_periods where id = tests.id('pTax')) = 400,
                'gross uses each entry rate: 2h x 50 + 10h x 30 = 400');
select tests.ok((select tax_status from public.pay_periods where id = tests.id('pTax')) = 'stale',
                'engine period without a breakdown is marked stale');

update public.pay_periods
   set tax_breakdown = '{"gross": 400, "status": "full", "lines": []}', deductions_total = 105.71,
       tax_rule_version = 'PL-UOP-2026.1', tax_year = 2026, tax_calculated_at = now()
 where id = tests.id('pTax');
select tests.ok((select tax_amount = 105.71 and net_salary = 294.29 and tax_status = 'full'
                 from public.pay_periods where id = tests.id('pTax')),
                'stored breakdown drives tax and net (net = gross - employee deductions)');

-- a late entry changes gross: breakdown no longer matches -> stale, never a silent wrong net
insert into public.work_entries (work_object_id, work_date, hours) values (tests.id('objP'), '2026-05-20', 1);
select tests.ok((select gross_salary = 430 and tax_status = 'stale' from public.pay_periods where id = tests.id('pTax')),
                'gross change marks the engine calculation stale');

update public.pay_periods
   set tax_breakdown = '{"gross": 430, "status": "full", "lines": []}', deductions_total = 113.63
 where id = tests.id('pTax');

-- monthly salary basis
insert into public.pay_periods (period_start, period_end, payment_date, hourly_rate_snapshot, tax_percentage_snapshot, currency,
                                pay_basis, monthly_salary_snapshot)
values ('2026-03-10', '2026-04-09', '2026-04-25', 0, 10, 'PLN', 'monthly', 4806);
select tests.ok((select gross_salary = 4806 and tax_amount = 480.60 from public.pay_periods where period_start = '2026-03-10'),
                'monthly basis: gross is the monthly salary; manual 10% applied');

-- finalize the engine period, then try to change its snapshot
update public.pay_periods set is_finalized = true where id = tests.id('pTax');
select tests.fails($$update public.pay_periods set tax_rule_version = 'PL-UOP-2027.1' where id = tests.id('pTax')$$,
                   'finalized period keeps its tax rule version');
select tests.fails($$update public.pay_periods set contract_type = 'mandate' where id = tests.id('pTax')$$,
                   'finalized period keeps its contract type');
select tests.fails($$update public.pay_periods set currency = 'EUR' where id = tests.id('pTax')$$,
                   'finalized period keeps its currency');
select tests.fails($$update public.pay_periods set tax_params = '{}' where id = tests.id('pTax')$$,
                   'finalized period keeps its tax parameters');

-- history
insert into public.tax_calculations (pay_period_id, reason, work_country, tax_residence, contract_type, currency, tax_year,
                                     rule_version, status, params, gross, income_tax, employee_social, employee_health,
                                     total_deductions, net, employer_total, breakdown)
values (tests.id('pTax'), 'finalized', 'PL', 'PL', 'employment', 'PLN', 2026, 'PL-UOP-2026.1', 'full', '{"pit2": true}',
        430, 0, 58.95, 33.39, 92.34, 337.66, 88.0, '{}');
select tests.ok((select count(*) from public.tax_calculations) = 1, 'calculation saved to history');
select tests.fails($$insert into public.tax_calculations (pay_period_id, reason, work_country, tax_residence, contract_type, currency,
                     status, gross, total_deductions, net, breakdown)
                     values (tests.id('pTax'), 'period', 'PL', 'PL', 'employment', 'PLN', 'full', 100, 10, 80, '{}')$$,
                   'history row must satisfy net = gross - deductions');
select tests.fails($$update public.tax_calculations set net = 0$$, 'history rows cannot be updated');
select tests.fails($$delete from public.tax_calculations$$, 'history rows cannot be deleted');
select tests.ok((select count(*) from public.tax_calculations where net = 337.66) = 1, 'history row unchanged');
commit;

-- =====================================================================
-- USER B cannot see or write A's tax data
-- =====================================================================
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000002', true);
select tests.ok((select count(*) from public.tax_calculations) = 0, 'B cannot read A''s tax calculations');
select tests.ok((select count(*) from public.user_settings where work_country = 'UA') = 0, 'B cannot read A''s tax settings');
select tests.fails($$insert into public.tax_calculations (pay_period_id, reason, work_country, tax_residence, contract_type, currency,
                     status, gross, total_deductions, net, breakdown)
                     values (tests.id('pTax'), 'period', 'PL', 'PL', 'employment', 'PLN', 'full', 100, 10, 90, '{}')$$,
                   'B cannot attach a calculation to A''s pay period');
select tests.fails($$insert into public.tax_calculations (user_id, pay_period_id, reason, work_country, tax_residence, contract_type, currency,
                     status, gross, total_deductions, net, breakdown)
                     values (tests.id('A'), tests.id('pTax'), 'period', 'PL', 'PL', 'employment', 'PLN', 'full', 100, 10, 90, '{}')$$,
                   'B cannot write a calculation as A');
select tests.ok((select count(*) from public.countries) = 50, 'B can read reference data');
commit;

-- ---------------------------------------------------------------- anonymous
begin;
set local role anon;
select tests.fails($$select * from public.tax_rules$$, 'anon cannot read tax rules');
select tests.fails($$select * from public.tax_calculations$$, 'anon cannot read tax calculations');
commit;
