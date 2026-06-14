-- Enterprise Structure & Topology (Module A1) — Location RPCs
-- Creates security definer RPCs for location CRUD operations:
--   create_location(), deactivate_location(), set_location_parent()
-- All RPCs enforce governance role check, input validation, and audit logging.
-- Depends on:
--   20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql (resolve_actor, has_any_app_role)
--   20260602000000_enterprise_structure_enums_and_core_tables.sql (locations, kitchen_nodes)
--   20260602000001_enterprise_relationship_and_leaf_tables.sql (brand_location_assignments, cost_centers, profit_centers)
--   20260602000002_enterprise_audit_log.sql (enterprise_audit_log)
--   20260602000004_enterprise_rls_companies_brands.sql (is_enterprise_governance_role)

-- =============================================================================
-- RPC: create_location
-- Creates a new location record with governance check, company validation,
-- input validation, and audit logging.
-- Parameters:
--   p_company_id uuid — parent company (must exist and be active)
--   p_location_name text — location name (1–200 characters)
--   p_site_code text — unique site code (format: ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$)
--   p_location_type location_type — one of: central_kitchen, branch_kitchen, warehouse, hub
--   p_address_line text — optional address line
--   p_district text — optional district
--   p_province text — optional province
--   p_postal_code text — optional postal code (5 digits)
-- Returns: uuid — the newly created location ID
-- =============================================================================

create or replace function public.create_location(
  p_company_id uuid,
  p_location_name text,
  p_site_code text,
  p_location_type public.location_type,
  p_address_line text default null,
  p_district text default null,
  p_province text default null,
  p_postal_code text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_location_id uuid;
  v_company_active boolean;
  v_actor text := public.resolve_actor('system');
begin
  -- governance role check
  if not public.is_enterprise_governance_role() then
    raise exception 'permission denied: governance role required';
  end if;

  -- input validation: location_name
  if p_location_name is null or char_length(trim(p_location_name)) < 1 or char_length(trim(p_location_name)) > 200 then
    raise exception 'location_name must be between 1 and 200 characters';
  end if;

  -- input validation: site_code format
  if p_site_code is null or p_site_code !~ '^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$' then
    raise exception 'site_code must match format: 3-letter city code, hyphen, area name (1-20 alphanumeric), hyphen, 2-digit sequence';
  end if;

  -- input validation: postal_code format (if provided)
  if p_postal_code is not null and p_postal_code !~ '^\d{5}$' then
    raise exception 'postal_code must be exactly 5 digits';
  end if;

  -- validate parent company exists and is active
  select is_active into v_company_active
  from public.companies
  where id = p_company_id;

  if not found then
    raise exception 'company % not found', p_company_id;
  end if;

  if not v_company_active then
    raise exception 'cannot create location under inactive company %', p_company_id;
  end if;

  -- insert location
  insert into public.locations (
    company_id, location_name, site_code, location_type,
    address_line, district, province, postal_code
  )
  values (
    p_company_id, trim(p_location_name), p_site_code, p_location_type,
    p_address_line, p_district, p_province, p_postal_code
  )
  returning id into v_location_id;

  -- audit logging
  insert into public.enterprise_audit_log (entity_type, entity_id, action_type, changed_fields, performed_by)
  values (
    'location',
    v_location_id,
    'created',
    jsonb_build_object(
      'company_id', p_company_id,
      'location_name', trim(p_location_name),
      'site_code', p_site_code,
      'location_type', p_location_type::text,
      'address_line', p_address_line,
      'district', p_district,
      'province', p_province,
      'postal_code', p_postal_code
    ),
    v_actor
  );

  return v_location_id;
end;
$$;

-- =============================================================================
-- RPC: deactivate_location
-- Deactivates a location with full cascade:
--   1. Set location is_active = false
--   2. Deactivate brand_location_assignments for this location
--   3. Deactivate kitchen_nodes at this location
--   4. Deactivate cost_centers for entity_type='location' AND entity_id=location
--   5. Deactivate cost_centers for entity_type='kitchen_node' AND entity_id IN (kitchen_nodes at location)
--   6. Orphan direct children (set parent_location_id = NULL)
--   7. Deactivate profit_centers for affected brand_location_assignments
-- Parameters:
--   p_location_id uuid — the location to deactivate
-- Returns: uuid — the deactivated location ID
-- =============================================================================

create or replace function public.deactivate_location(p_location_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text := public.resolve_actor('system');
  v_site_code text;
begin
  -- governance role check
  if not public.is_enterprise_governance_role() then
    raise exception 'permission denied: governance role required';
  end if;

  -- verify location exists and is active
  select site_code into v_site_code
  from public.locations
  where id = p_location_id and is_active = true;

  if not found then
    raise exception 'location % not found or already inactive', p_location_id;
  end if;

  -- 1. Deactivate the location itself
  update public.locations
  set is_active = false, updated_at = now()
  where id = p_location_id;

  -- 2. Cascade: deactivate brand_location_assignments for this location
  update public.brand_location_assignments
  set is_active = false, updated_at = now()
  where location_id = p_location_id and is_active = true;

  -- 3. Cascade: deactivate kitchen_nodes at this location
  update public.kitchen_nodes
  set is_active = false, updated_at = now()
  where location_id = p_location_id and is_active = true;

  -- 4. Cascade: deactivate cost_centers for entity_type='location'
  update public.cost_centers
  set is_active = false, updated_at = now()
  where entity_type = 'location' and entity_id = p_location_id and is_active = true;

  -- 5. Cascade: deactivate cost_centers for kitchen_nodes at this location
  update public.cost_centers
  set is_active = false, updated_at = now()
  where entity_type = 'kitchen_node'
    and entity_id in (select id from public.kitchen_nodes where location_id = p_location_id)
    and is_active = true;

  -- 6. Cascade: orphan direct children (set parent_location_id = NULL)
  update public.locations
  set parent_location_id = null, updated_at = now()
  where parent_location_id = p_location_id;

  -- 7. Cascade: deactivate profit_centers for affected brand_location_assignments
  update public.profit_centers
  set is_active = false, updated_at = now()
  where brand_location_assignment_id in (
    select id from public.brand_location_assignments where location_id = p_location_id
  ) and is_active = true;

  -- audit logging
  insert into public.enterprise_audit_log (entity_type, entity_id, action_type, changed_fields, performed_by)
  values (
    'location',
    p_location_id,
    'deactivated',
    jsonb_build_object(
      'is_active', jsonb_build_object('old', true, 'new', false),
      'site_code', v_site_code
    ),
    v_actor
  );

  return p_location_id;
end;
$$;

-- =============================================================================
-- RPC: set_location_parent
-- Sets the parent_location_id for a location with validations:
--   - If parent is NULL: clear the parent, audit, return
--   - Validate parent exists, is active, and has type IN (central_kitchen, warehouse, hub)
--   - Check self-reference (p_parent_location_id = p_location_id)
--   - Check circular reference via recursive CTE
--   - Check depth: levels from proposed parent to root +1 must not exceed 5
-- Parameters:
--   p_location_id uuid — the location to update
--   p_parent_location_id uuid — the proposed parent (NULL to clear)
-- Returns: uuid — the updated location ID
-- =============================================================================

create or replace function public.set_location_parent(
  p_location_id uuid,
  p_parent_location_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_parent_type public.location_type;
  v_parent_active boolean;
  v_depth integer;
  v_is_circular boolean;
  v_actor text := public.resolve_actor('system');
  v_old_parent uuid;
begin
  -- governance role check
  if not public.is_enterprise_governance_role() then
    raise exception 'permission denied: governance role required';
  end if;

  -- if parent is NULL, just clear the parent
  if p_parent_location_id is null then
    select parent_location_id into v_old_parent
    from public.locations
    where id = p_location_id;

    if not found then
      raise exception 'location % not found', p_location_id;
    end if;

    update public.locations
    set parent_location_id = null, updated_at = now()
    where id = p_location_id;

    insert into public.enterprise_audit_log (entity_type, entity_id, action_type, changed_fields, performed_by)
    values (
      'location',
      p_location_id,
      'updated',
      jsonb_build_object('parent_location_id', jsonb_build_object('old', v_old_parent, 'new', null)),
      v_actor
    );

    return p_location_id;
  end if;

  -- check self-reference
  if p_parent_location_id = p_location_id then
    raise exception 'circular hierarchy not allowed';
  end if;

  -- validate parent exists, is active, and has valid type
  select location_type, is_active into v_parent_type, v_parent_active
  from public.locations
  where id = p_parent_location_id;

  if not found then
    raise exception 'parent location % not found', p_parent_location_id;
  end if;

  if not v_parent_active then
    raise exception 'parent location must be active';
  end if;

  if v_parent_type not in ('central_kitchen', 'warehouse', 'hub') then
    raise exception 'parent location must be central_kitchen, warehouse, or hub; got %', v_parent_type;
  end if;

  -- check circular reference via recursive CTE
  -- The proposed parent must not be a descendant of p_location_id
  with recursive ancestors as (
    select parent_location_id
    from public.locations
    where id = p_parent_location_id
    union all
    select l.parent_location_id
    from public.locations l
    join ancestors a on l.id = a.parent_location_id
    where l.parent_location_id is not null
  )
  select exists (
    select 1 from ancestors where parent_location_id = p_location_id
  ) into v_is_circular;

  if v_is_circular then
    raise exception 'circular hierarchy not allowed';
  end if;

  -- check depth: count levels from proposed parent up to root, +1 must not exceed 5
  with recursive depth_check as (
    select p_parent_location_id as loc_id, 1 as lvl
    union all
    select l.parent_location_id, dc.lvl + 1
    from public.locations l
    join depth_check dc on l.id = dc.loc_id
    where l.parent_location_id is not null
  )
  select max(lvl) + 1 into v_depth from depth_check;

  if v_depth > 5 then
    raise exception 'maximum hierarchy depth of 5 levels exceeded (would be %)', v_depth;
  end if;

  -- get old parent for audit
  select parent_location_id into v_old_parent
  from public.locations
  where id = p_location_id;

  -- update parent
  update public.locations
  set parent_location_id = p_parent_location_id, updated_at = now()
  where id = p_location_id;

  -- audit logging
  insert into public.enterprise_audit_log (entity_type, entity_id, action_type, changed_fields, performed_by)
  values (
    'location',
    p_location_id,
    'updated',
    jsonb_build_object('parent_location_id', jsonb_build_object('old', v_old_parent, 'new', p_parent_location_id)),
    v_actor
  );

  return p_location_id;
end;
$$;
