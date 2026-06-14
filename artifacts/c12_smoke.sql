-- C12 functional smoke test. Runs in a transaction and rolls back.
-- SECURITY DEFINER RPCs check is_access_admin() via request.jwt.claims, so we set
-- claims to an admin and call the RPCs directly (no role switch needed).
\set ON_ERROR_STOP on
begin;

-- A throwaway principal in auth.users.
insert into auth.users (id, email)
values ('dddddddd-0000-4000-8000-000000000001', 'c12smoke@example.com');

-- Simulate an admin caller.
select set_config('request.jwt.claims', '{"app_metadata":{"roles":["admin"]}}', true);

do $$
declare
  v_principal uuid := 'dddddddd-0000-4000-8000-000000000001';
  v_grant uuid;
  v_admin_grant uuid;
  v_roles jsonb;
  v_audit int;
  ok boolean := true;
begin
  -- 1. create a governance (operations) grant — no site_code
  v_grant := public.create_access_grant(v_principal, 'operations', null);
  if v_grant is null then ok:=false; raise notice 'FAIL create_access_grant returned null'; else raise notice 'PASS created operations grant'; end if;

  -- 2. projection wrote app_metadata.roles
  select raw_app_meta_data -> 'roles' into v_roles from auth.users where id = v_principal;
  if v_roles @> '["operations"]'::jsonb then raise notice 'PASS app_metadata.roles contains operations'; else ok:=false; raise notice 'FAIL roles=%', v_roles; end if;

  -- 3. projection cache row exists, not stale
  if exists (select 1 from public.app_metadata_projections where principal_id=v_principal and not is_stale and roles @> array['operations']) then
    raise notice 'PASS projection cache row present'; else ok:=false; raise notice 'FAIL projection cache missing'; end if;

  -- 4. audit entries for grant_created + projection_recomputed
  select count(*) into v_audit from public.federation_audit_log
    where principal_id=v_principal and event_type in ('grant_created','projection_recomputed');
  if v_audit >= 2 then raise notice 'PASS audit entries recorded (%)', v_audit; else ok:=false; raise notice 'FAIL audit count=%', v_audit; end if;

  -- 5. branch role requires site_code -> should raise
  begin
    perform public.create_access_grant(v_principal, 'branch_manager', null);
    ok:=false; raise notice 'FAIL branch role without site_code was allowed';
  exception when others then raise notice 'PASS branch role without site_code rejected (%)', sqlerrm; end;

  -- 6. governance role with site_code -> should raise
  begin
    perform public.create_access_grant(v_principal, 'finance', 'BKK-SILOM-01');
    ok:=false; raise notice 'FAIL governance role with site_code was allowed';
  exception when others then raise notice 'PASS governance role with site_code rejected'; end;

  -- 7. last-admin guard: create the only admin grant, revoke should fail
  v_admin_grant := public.create_access_grant(v_principal, 'admin', null);
  begin
    perform public.revoke_grant(v_admin_grant);
    ok:=false; raise notice 'FAIL revoked the last admin grant';
  exception when others then raise notice 'PASS last-admin guard blocked revoke (%)', sqlerrm; end;

  -- 8. non-admin caller is rejected
  perform set_config('request.jwt.claims', '{"app_metadata":{"roles":["branch_operator"]}}', true);
  begin
    perform public.create_access_grant(v_principal, 'operations', null);
    ok:=false; raise notice 'FAIL non-admin could create grant';
  exception when others then raise notice 'PASS non-admin create rejected (%)', sqlerrm; end;

  if not ok then raise warning 'C12 SMOKE had failures'; else raise notice 'C12 SMOKE: ALL PASS'; end if;
end $$;

rollback;
