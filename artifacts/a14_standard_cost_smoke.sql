-- Rolled-back smoke test for resolve_cost_rate_row + compute_standard_cost (A14 task 6.1).
-- Verifies: (1) site-over-brand precedence, (2) brand fallback, (3) no-rate => no row,
-- (4) compute_standard_cost FAILS CLOSED on an explosion_failed outcome and writes NO snapshot.
begin;

-- Simulate a Costing_Role principal (admin) for the SECURITY DEFINER auth re-check.
select set_config('request.jwt.claims', '{"app_metadata":{"roles":["admin"]}}', true);
\echo '--- is_costing_role (expect t) ---'
select public.is_costing_role() as is_costing;

-- A2 ingredient referenced by the cost rates.
insert into public.ingredient (id, ingredient_code, name, base_unit, is_ccp)
values ('aaaaaaaa-0000-0000-0000-0000000000f1', 'SMK-A14', 'A14 Smoke Ingredient', 'g', false)
on conflict (id) do nothing;

-- Two rates in effect for the same ingredient + brand on 2025-06-01:
--   brand-wide rate = 10.00, site rate (SMK-SITE-01) = 7.00.
insert into public.cost_rate (ingredient_ref, scope, site_code, brand_scope, unit_cost, base_uom, effective_date, effective_end, created_by)
values
  ('aaaaaaaa-0000-0000-0000-0000000000f1', 'brand', null, '00000000-0000-0000-0000-0000000000c1', 10.0000, 'g', '2025-01-01', null, 'smoke'),
  ('aaaaaaaa-0000-0000-0000-0000000000f1', 'site', 'SMK-SITE-01', '00000000-0000-0000-0000-0000000000c1', 7.0000, 'g', '2025-05-01', null, 'smoke');

\echo '--- CASE 1: both in effect -> SITE rate wins (expect unit_cost=7.0000, scope=site) ---'
select scope, site_code, unit_cost
  from public.resolve_cost_rate_row(
    'aaaaaaaa-0000-0000-0000-0000000000f1', 'site', 'SMK-SITE-01',
    '00000000-0000-0000-0000-0000000000c1', date '2025-06-01');

\echo '--- CASE 2: date before site window -> BRAND rate (expect unit_cost=10.0000, scope=brand) ---'
select scope, site_code, unit_cost
  from public.resolve_cost_rate_row(
    'aaaaaaaa-0000-0000-0000-0000000000f1', 'site', 'SMK-SITE-01',
    '00000000-0000-0000-0000-0000000000c1', date '2025-03-01');

\echo '--- CASE 3: date before ANY window -> resolved id IS NULL (caller raises; never default/zero) ---'
select (public.resolve_cost_rate_row(
    'aaaaaaaa-0000-0000-0000-0000000000f1', 'site', 'SMK-SITE-01',
    '00000000-0000-0000-0000-0000000000c1', date '2024-01-01')).id is null as no_rate_in_effect;

-- Seed an A1 company + active location so the A1 scope validation passes and execution
-- reaches the A3 explosion call (the fail-closed path under test). Rolled back at end.
insert into public.companies (id, company_name, tax_id, contact_email, is_active)
values ('00000000-0000-0000-0000-0000000000c1', 'A14 Smoke Co', '1234567890123', 'smoke@example.com', true)
on conflict (id) do nothing;
insert into public.locations (company_id, location_name, site_code, location_type, is_active)
values ('00000000-0000-0000-0000-0000000000c1', 'A14 Smoke Site', 'SMK-SITE-01', 'central_kitchen', true)
on conflict do nothing;

\echo '--- CASE 4: compute_standard_cost FAILS CLOSED on explosion_failed, writes NO snapshot ---'
do $$
declare
  v_site text;
  v_brand uuid;
  v_before bigint;
  v_after bigint;
  v_errcode text;
  v_msg text;
begin
  -- Pick the seeded active site/brand.
  select site_code, company_id into v_site, v_brand
    from public.get_active_site_codes() limit 1;
  if v_site is null then
    raise notice 'no active site available; skipping fail-closed call';
    return;
  end if;

  select count(*) into v_before from public.cost_snapshot;

  begin
    -- Unknown recipe_version_id => A3 returns explosion_failed => must raise check_violation.
    perform public.compute_standard_cost(
      'dddddddd-0000-0000-0000-000000000099'::uuid, 'dine_in', date '2025-06-01',
      'site', v_site, v_brand);
    raise notice 'UNEXPECTED: compute_standard_cost returned without raising';
  exception when others then
    get stacked diagnostics v_errcode = returned_sqlstate, v_msg = message_text;
    raise notice 'compute_standard_cost raised sqlstate=% message=%', v_errcode, v_msg;
  end;

  select count(*) into v_after from public.cost_snapshot;
  raise notice 'cost_snapshot count before=% after=% (expect EQUAL: no snapshot written)', v_before, v_after;
end $$;

rollback;
