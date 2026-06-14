-- A3 publish_recipe_version overlap/supersede fix — functional smoke test.
-- Runs in a transaction and ROLLS BACK. Sets admin JWT claims so is_recipe_publisher()
-- passes; inserts recipe/version rows directly (bypassing A1 brand-scope validation that
-- create_recipe performs) and exercises publish_recipe_version directly.
\set ON_ERROR_STOP on
begin;

select set_config('request.jwt.claims', '{"app_metadata":{"roles":["admin"]}}', true);

do $$
declare
  r1 uuid; r1v1 uuid; r1v2 uuid; r1v3 uuid;
  r2 uuid; r2v1 uuid; r2v2 uuid;
  v_status public.version_status;
  v_eff date; v_end date;
  ok boolean := true;
begin
  -- ===========================================================================
  -- Recipe R1: scenario (a) publish today -> active; (b) future-dated retains active;
  --            (c) reject publish dated <= an existing published date.
  -- ===========================================================================
  insert into public.recipe (brand_scope, name, created_by)
  values (gen_random_uuid(), 'smoke R1', 'smoke') returning id into r1;

  insert into public.recipe_version (recipe_id, version_number, status, yield_qty, yield_uom,
    r02_ready, allergen_complete, created_by)
  values (r1, 1, 'draft', 10, 'kg', true, true, 'smoke') returning id into r1v1;

  -- (a) publish v1 effective today -> active
  perform public.publish_recipe_version(r1v1, current_date);
  select status, effective_date, effective_end into v_status, v_eff, v_end
    from public.recipe_version where id = r1v1;
  if v_status = 'published' and v_eff = current_date and v_end is null then
    raise notice 'PASS (a) v1 published & active today (effective_end open)';
  else ok:=false; raise notice 'FAIL (a) v1 status=% eff=% end=%', v_status, v_eff, v_end; end if;

  -- (b) future-dated publish v2 effective tomorrow -> v1 must REMAIN active (Req 3.4)
  insert into public.recipe_version (recipe_id, version_number, status, yield_qty, yield_uom,
    r02_ready, allergen_complete, created_by)
  values (r1, 2, 'draft', 10, 'kg', true, true, 'smoke') returning id into r1v2;
  perform public.publish_recipe_version(r1v2, current_date + 1);

  select status, effective_end into v_status, v_end from public.recipe_version where id = r1v1;
  if v_status = 'published' and v_end is null then
    raise notice 'PASS (b) future-dated publish left v1 active/open (Req 3.4 retained current active)';
  else ok:=false; raise notice 'FAIL (b) v1 status=% end=% (should stay published/open)', v_status, v_end; end if;

  select status, effective_date into v_status, v_eff from public.recipe_version where id = r1v2;
  if v_status = 'published' and v_eff = current_date + 1 then
    raise notice 'PASS (b) v2 published future-dated effective tomorrow';
  else ok:=false; raise notice 'FAIL (b) v2 status=% eff=%', v_status, v_eff; end if;

  -- (c) attempt to publish v3 effective today (<= existing published dates) -> REJECT
  insert into public.recipe_version (recipe_id, version_number, status, yield_qty, yield_uom,
    r02_ready, allergen_complete, created_by)
  values (r1, 3, 'draft', 10, 'kg', true, true, 'smoke') returning id into r1v3;
  begin
    perform public.publish_recipe_version(r1v3, current_date);
    ok:=false; raise notice 'FAIL (c) publish dated <= existing published date was ALLOWED';
  exception when others then
    raise notice 'PASS (c) publish at/behind existing published date rejected (%)', sqlerrm;
  end;

  -- ===========================================================================
  -- Recipe R2: scenario (b corrected) FORWARD SUPERSEDE — the previously-unreachable
  -- Req 3.2 path. A prior version active since yesterday is superseded by a publish
  -- effective today: prior archived with effective_end=today, new version active.
  -- ===========================================================================
  insert into public.recipe (brand_scope, name, created_by)
  values (gen_random_uuid(), 'smoke R2', 'smoke') returning id into r2;

  insert into public.recipe_version (recipe_id, version_number, status, yield_qty, yield_uom,
    r02_ready, allergen_complete, created_by)
  values (r2, 1, 'draft', 5, 'l', true, true, 'smoke') returning id into r2v1;
  perform public.publish_recipe_version(r2v1, current_date);
  -- simulate it having taken effect yesterday (published on a prior day, still active/open)
  update public.recipe_version set effective_date = current_date - 1 where id = r2v1;

  insert into public.recipe_version (recipe_id, version_number, status, yield_qty, yield_uom,
    r02_ready, allergen_complete, created_by)
  values (r2, 2, 'draft', 5, 'l', true, true, 'smoke') returning id into r2v2;

  -- forward supersede now: publish v2 effective today
  perform public.publish_recipe_version(r2v2, current_date);

  select status, effective_end into v_status, v_end from public.recipe_version where id = r2v1;
  if v_status = 'archived' and v_end = current_date then
    raise notice 'PASS (b-fix) forward supersede archived prior v1 with effective_end=today (Req 3.2, 3.6)';
  else ok:=false; raise notice 'FAIL (b-fix) prior v1 status=% end=% (expected archived/today)', v_status, v_end; end if;

  select status, effective_date, effective_end into v_status, v_eff, v_end
    from public.recipe_version where id = r2v2;
  if v_status = 'published' and v_eff = current_date and v_end is null then
    raise notice 'PASS (b-fix) new v2 active from today (effective_end open)';
  else ok:=false; raise notice 'FAIL (b-fix) v2 status=% eff=% end=%', v_status, v_eff, v_end; end if;

  -- at-most-one-active invariant (P2): exactly one published row with effective_date<=today
  -- and the latest such date, for R2.
  if (select count(*) from public.recipe_version
        where recipe_id = r2 and status = 'published' and effective_date <= current_date) = 1 then
    raise notice 'PASS (P2) exactly one active published version for R2';
  else ok:=false; raise notice 'FAIL (P2) active-count<>1 for R2'; end if;

  if not ok then raise warning 'A3 PUBLISH OVERLAP SMOKE had failures';
  else raise notice 'A3 PUBLISH OVERLAP SMOKE: ALL PASS'; end if;
end $$;

rollback;
