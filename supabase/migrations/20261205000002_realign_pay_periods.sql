-- =====================================================================
-- realign_pay_periods: rebuild all of the caller's pay periods to a new
-- layout (after the period start day / payment day changed) in ONE
-- transaction. Payments are moved onto the new periods instead of being
-- lost through the ON DELETE CASCADE. The client computes the layout
-- (src/lib/payPeriodSync.ts planRealign); the database guarantees:
--   * the caller's periods are exactly p_expected (no concurrent change),
--   * every period that holds payments is mapped to exactly one new period,
--   * new periods never overlap (exclusion constraint),
--   * RLS applies (SECURITY INVOKER).
-- =====================================================================
create or replace function public.realign_pay_periods(p_expected uuid[], p_periods jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid      uuid := auth.uid();
  v_current  uuid[];
  v_expected uuid[];
  v_pays     jsonb;
  v_map      jsonb := '{}'::jsonb;
  v_item     jsonb;
  v_new_id   uuid;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if jsonb_typeof(p_periods) is distinct from 'array' then
    raise exception 'p_periods must be an array' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('realign_pay_periods:' || v_uid::text));

  select coalesce(array_agg(id order by id), '{}') into v_current
    from public.pay_periods where user_id = v_uid;
  select coalesce(array_agg(x order by x), '{}') into v_expected
    from (select distinct unnest(p_expected) as x) s;
  if v_current is distinct from v_expected then
    raise exception 'Pay periods changed meanwhile, reload and try again' using errcode = '40001';
  end if;

  -- each old period appears in at most one source_ids list
  if exists (
    select s from jsonb_array_elements(p_periods) e, jsonb_array_elements_text(coalesce(e->'source_ids', '[]')) s
    group by s having count(*) > 1
  ) then
    raise exception 'A period is mapped twice' using errcode = '22023';
  end if;

  -- every period with payments must be mapped
  if exists (
    select 1 from public.salary_payments sp
     where sp.user_id = v_uid
       and not exists (
         select 1 from jsonb_array_elements(p_periods) e, jsonb_array_elements_text(coalesce(e->'source_ids', '[]')) s
          where s = sp.pay_period_id::text)
  ) then
    raise exception 'Every period with payments must be mapped' using errcode = '22023';
  end if;

  select coalesce(jsonb_agg(to_jsonb(sp)), '[]') into v_pays
    from public.salary_payments sp where sp.user_id = v_uid;

  delete from public.pay_periods where user_id = v_uid;  -- cascades payments + tax history

  for v_item in select value from jsonb_array_elements(p_periods) loop
    insert into public.pay_periods (
      period_start, period_end, payment_date,
      hourly_rate_snapshot, tax_percentage_snapshot, currency, is_finalized,
      work_country, tax_residence, contract_type, tax_year, tax_params,
      pay_basis, monthly_salary_snapshot, tax_rule_version,
      black_hours, report_text
    ) values (
      (v_item->>'period_start')::date,
      (v_item->>'period_end')::date,
      (v_item->>'payment_date')::date,
      coalesce((v_item->>'hourly_rate_snapshot')::numeric, 0),
      coalesce((v_item->>'tax_percentage_snapshot')::numeric, 0),
      coalesce(v_item->>'currency', 'PLN'),
      coalesce((v_item->>'is_finalized')::boolean, false),
      v_item->>'work_country',
      v_item->>'tax_residence',
      coalesce(v_item->>'contract_type', 'manual'),
      (v_item->>'tax_year')::smallint,
      coalesce(v_item->'tax_params', '{}'::jsonb),
      coalesce(v_item->>'pay_basis', 'hourly'),
      coalesce((v_item->>'monthly_salary_snapshot')::numeric, 0),
      v_item->>'tax_rule_version',
      coalesce((v_item->>'black_hours')::numeric, 0),
      v_item->>'report_text'
    ) returning id into v_new_id;

    select v_map || coalesce(jsonb_object_agg(s, v_new_id), '{}')
      into v_map
      from jsonb_array_elements_text(coalesce(v_item->'source_ids', '[]')) s;
  end loop;

  insert into public.salary_payments (id, user_id, pay_period_id, amount, payment_date, payment_type, comment, created_at)
  select r.id, r.user_id, (v_map->>r.pay_period_id::text)::uuid, r.amount, r.payment_date, r.payment_type, r.comment, r.created_at
    from jsonb_populate_recordset(null::public.salary_payments, v_pays) r;
end;
$$;

revoke all on function public.realign_pay_periods(uuid[], jsonb) from public, anon;
grant execute on function public.realign_pay_periods(uuid[], jsonb) to authenticated;
