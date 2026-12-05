-- Holiday fund withdrawals: own rows only, positive amounts.
\set ON_ERROR_STOP 1
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true);
insert into public.holiday_withdrawals (amount, taken_on, comment) values (500, '2027-06-01', 'semester');
select tests.ok((select count(*) = 1 and sum(amount) = 500 and min(country) = 'SE' and min(currency) = 'SEK' from public.holiday_withdrawals), 'a withdrawal is stored (defaults SE / SEK)');
select tests.fails($$insert into public.holiday_withdrawals (amount) values (0)$$, 'zero amount rejected');
select tests.fails($$insert into public.holiday_withdrawals (amount) values (-5)$$, 'negative amount rejected');
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000002', true);
select tests.ok((select count(*) from public.holiday_withdrawals) = 0, 'B cannot see A''s withdrawals');
delete from public.holiday_withdrawals;
select tests.fails($$insert into public.holiday_withdrawals (user_id, amount) values ('aaaaaaaa-0000-0000-0000-000000000001', 1)$$, 'B cannot add a withdrawal for A');
commit;
select tests.ok((select count(*) from public.holiday_withdrawals) = 1, 'B cannot delete A''s withdrawals');
