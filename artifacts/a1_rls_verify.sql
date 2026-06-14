-- A1 RLS verification — exercises the real RLS policies via role+claims simulation.
-- Seeds an in-scope / out-of-scope topology, then asserts what each role can read
-- and that non-governance writes are denied. Cleans up at the end.
-- PASS/FAIL is emitted via RAISE NOTICE; any FAIL also raises a WARNING.

\set ON_ERROR_STOP on

-- ============================================================================
-- 1. Seed (as postgres superuser — RLS bypassed)
-- ============================================================================
begin;

insert into public.companies (id, company_name, tax_id, contact_email) values
  ('c0000000-0000-4000-8000-000000000001','RLS Verify Co','1112223334445','rls@example.com');

insert into public.locations (id, company_id, location_name, site_code, location_type) values
  ('10000000-0000-4000-8000-0000000000a1','c0000000-0000-4000-8000-000000000001','In Scope','BKK-INSCOPE-01','branch_kitchen'),
  ('10000000-0000-4000-8000-0000000000b2','c0000000-0000-4000-8000-000000000001','Out Scope','BKK-OUTSCOP-02','branch_kitchen');

insert into public.kitchen_nodes (id, location_id, node_name, node_type, capacity_units, sort_order) values
  ('20000000-0000-4000-8000-0000000000a1','10000000-0000-4000-8000-0000000000a1','Prep In','prep_station',4,0),
  ('20000000-0000-4000-8000-0000000000b2','10000000-0000-4000-8000-0000000000b2','Prep Out','prep_station',4,0);

insert into public.brands (id, company_id, brand_name, brand_code) values
  ('b0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000001','RLS Brand','RLSB');

insert into public.brand_location_assignments (id, brand_id, location_id, effective_from) values
  ('a0000000-0000-4000-8000-0000000000a1','b0000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-0000000000a1','2026-01-01'),
  ('a0000000-0000-4000-8000-0000000000b2','b0000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-0000000000b2','2026-01-01');

insert into public.enterprise_audit_log (entity_type, entity_id, action_type, performed_by) values
  ('location','10000000-0000-4000-8000-0000000000a1','created','rls-verify-seed'),
  ('location','10000000-0000-4000-8000-0000000000b2','created','rls-verify-seed');

commit;

-- ============================================================================
-- 2. GOVERNANCE (roles=['admin']) — full read across all tables (Req 8.1)
-- ============================================================================
begin;
select set_config('request.jwt.claims','{"app_metadata":{"roles":["admin"]}}', true);
set local role authenticated;
do $$
declare ok boolean := true; n int;
begin
  select count(*) into n from public.companies where id='c0000000-0000-4000-8000-000000000001';
  if n=1 then raise notice 'PASS gov reads company'; else ok:=false; raise notice 'FAIL gov company=%',n; end if;
  select count(*) into n from public.locations where company_id='c0000000-0000-4000-8000-000000000001';
  if n=2 then raise notice 'PASS gov reads both locations'; else ok:=false; raise notice 'FAIL gov locations=%',n; end if;
  select count(*) into n from public.kitchen_nodes where location_id::text like '10000000%';
  if n=2 then raise notice 'PASS gov reads both kitchen_nodes'; else ok:=false; raise notice 'FAIL gov nodes=%',n; end if;
  select count(*) into n from public.brand_location_assignments where brand_id='b0000000-0000-4000-8000-000000000001';
  if n=2 then raise notice 'PASS gov reads both assignments'; else ok:=false; raise notice 'FAIL gov assignments=%',n; end if;
  if not ok then raise warning 'GOVERNANCE checks had failures'; end if;
end $$;
rollback;

-- ============================================================================
-- 3. BRANCH MANAGER (roles=['branch_manager'], site_codes=['BKK-INSCOPE-01'])
--    Site-scoped read of locations/nodes/assignments/audit; no governance tables (Req 8.2)
-- ============================================================================
begin;
select set_config('request.jwt.claims','{"app_metadata":{"roles":["branch_manager"],"site_codes":["BKK-INSCOPE-01"]}}', true);
set local role authenticated;
do $$
declare ok boolean := true; n int;
begin
  select count(*) into n from public.locations where id='10000000-0000-4000-8000-0000000000a1';
  if n=1 then raise notice 'PASS mgr sees in-scope location'; else ok:=false; raise notice 'FAIL mgr in-scope loc=%',n; end if;
  select count(*) into n from public.locations where id='10000000-0000-4000-8000-0000000000b2';
  if n=0 then raise notice 'PASS mgr cannot see out-scope location'; else ok:=false; raise notice 'FAIL mgr out-scope loc=%',n; end if;
  select count(*) into n from public.kitchen_nodes where id='20000000-0000-4000-8000-0000000000a1';
  if n=1 then raise notice 'PASS mgr sees in-scope node'; else ok:=false; raise notice 'FAIL mgr in node=%',n; end if;
  select count(*) into n from public.kitchen_nodes where id='20000000-0000-4000-8000-0000000000b2';
  if n=0 then raise notice 'PASS mgr cannot see out-scope node'; else ok:=false; raise notice 'FAIL mgr out node=%',n; end if;
  select count(*) into n from public.brand_location_assignments where id='a0000000-0000-4000-8000-0000000000a1';
  if n=1 then raise notice 'PASS mgr sees in-scope assignment'; else ok:=false; raise notice 'FAIL mgr in assign=%',n; end if;
  select count(*) into n from public.brand_location_assignments where id='a0000000-0000-4000-8000-0000000000b2';
  if n=0 then raise notice 'PASS mgr cannot see out-scope assignment'; else ok:=false; raise notice 'FAIL mgr out assign=%',n; end if;
  select count(*) into n from public.companies where id='c0000000-0000-4000-8000-000000000001';
  if n=0 then raise notice 'PASS mgr cannot read companies'; else ok:=false; raise notice 'FAIL mgr companies=%',n; end if;
  select count(*) into n from public.enterprise_audit_log where entity_id='10000000-0000-4000-8000-0000000000a1';
  if n>=1 then raise notice 'PASS mgr sees in-scope audit'; else ok:=false; raise notice 'FAIL mgr in audit=%',n; end if;
  select count(*) into n from public.enterprise_audit_log where entity_id='10000000-0000-4000-8000-0000000000b2';
  if n=0 then raise notice 'PASS mgr cannot see out-scope audit'; else ok:=false; raise notice 'FAIL mgr out audit=%',n; end if;
  if not ok then raise warning 'BRANCH MANAGER checks had failures'; end if;
end $$;
rollback;

-- ============================================================================
-- 4. BRANCH OPERATOR (roles=['branch_operator'], site_codes=['BKK-INSCOPE-01'])
--    Locations + nodes scoped; NO assignment read (Req 8.3)
-- ============================================================================
begin;
select set_config('request.jwt.claims','{"app_metadata":{"roles":["branch_operator"],"site_codes":["BKK-INSCOPE-01"]}}', true);
set local role authenticated;
do $$
declare ok boolean := true; n int;
begin
  select count(*) into n from public.locations where id='10000000-0000-4000-8000-0000000000a1';
  if n=1 then raise notice 'PASS op sees in-scope location'; else ok:=false; raise notice 'FAIL op in loc=%',n; end if;
  select count(*) into n from public.locations where id='10000000-0000-4000-8000-0000000000b2';
  if n=0 then raise notice 'PASS op cannot see out-scope location'; else ok:=false; raise notice 'FAIL op out loc=%',n; end if;
  select count(*) into n from public.kitchen_nodes where id='20000000-0000-4000-8000-0000000000a1';
  if n=1 then raise notice 'PASS op sees in-scope node'; else ok:=false; raise notice 'FAIL op in node=%',n; end if;
  select count(*) into n from public.brand_location_assignments where id='a0000000-0000-4000-8000-0000000000a1';
  if n=0 then raise notice 'PASS op cannot read assignments (manager-only)'; else ok:=false; raise notice 'FAIL op assign=%',n; end if;
  if not ok then raise warning 'BRANCH OPERATOR checks had failures'; end if;
end $$;
rollback;

-- ============================================================================
-- 5. WRITE DENIAL — branch_manager cannot INSERT/UPDATE (Req 8.5)
-- ============================================================================
begin;
select set_config('request.jwt.claims','{"app_metadata":{"roles":["branch_manager"],"site_codes":["BKK-INSCOPE-01"]}}', true);
set local role authenticated;
do $$
declare ok boolean := true; affected int;
begin
  begin
    insert into public.locations (company_id, location_name, site_code, location_type)
      values ('c0000000-0000-4000-8000-000000000001','Illegal','BKK-ILLEGAL-09','branch_kitchen');
    ok:=false; raise notice 'FAIL mgr INSERT location was allowed';
  exception when others then
    raise notice 'PASS mgr INSERT location denied (%)', sqlerrm;
  end;

  update public.locations set location_name='Hacked' where id='10000000-0000-4000-8000-0000000000a1';
  get diagnostics affected = row_count;
  if affected=0 then raise notice 'PASS mgr UPDATE affected 0 rows'; else ok:=false; raise notice 'FAIL mgr UPDATE affected % rows',affected; end if;

  if not ok then raise warning 'WRITE DENIAL checks had failures'; end if;
end $$;
rollback;

-- ============================================================================
-- 6. Cleanup (as postgres). Note: enterprise_audit_log is append-only (trigger
-- blocks DELETE), so the 2 seeded audit rows intentionally remain.
-- ============================================================================
begin;
delete from public.brand_location_assignments where brand_id='b0000000-0000-4000-8000-000000000001';
delete from public.kitchen_nodes where location_id::text like '10000000%';
delete from public.brands where id='b0000000-0000-4000-8000-000000000001';
delete from public.locations where company_id='c0000000-0000-4000-8000-000000000001';
delete from public.companies where id='c0000000-0000-4000-8000-000000000001';
commit;
