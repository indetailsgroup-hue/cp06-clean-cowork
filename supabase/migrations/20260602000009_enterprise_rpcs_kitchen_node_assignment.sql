-- Enterprise Structure & Topology (Module A1) — Kitchen Node & Assignment RPCs
-- Creates security definer RPCs for kitchen node and brand-location assignment operations:
--   create_kitchen_node(), assign_brand_to_location(), deactivate_brand_location_assignment()
-- All RPCs enforce governance role check, input validation, and audit logging.
-- Depends on:
--   20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql (resolve_actor, has_any_app_role)
--   20260602000000_enterprise_structure_enums_and_core_tables.sql (locations, brands)
--   20260602000001_enterprise_structure_relationship_tables.sql (kitchen_nodes, brand_location_assignments, profit_centers)
--   20260602000002_enterprise_audit_log.sql (enterprise_audit_log)
--   20260602000004_enterprise_rls_companies_brands.sql (is_enterprise_governance_role)

-- =============================================================================
-- RPC: create_kitchen_node
-- Creates a new kitchen node within a kitchen-type location.
-- Parameters:
--   p_location_id uuid — parent location (must be central_kitchen or branch_kitchen)
--   p_node_name text — node name (1–100 characters)
--   p_node_type kitchen_node_type — type of kitchen node
--   p_capacity_units integer — capacity (must be > 0)
--   p_sort_order integer — display order (must be >= 0)
-- Returns: uuid — the newly created kitchen node ID
-- =============================================================================

create or replace function public.create_kitchen_node(
  p_location_id uuid,
  p_node_name text,
  p_node_type public.kitchen_node_type,
  p_capacity_units integer,
  p_sort_order integer default 0
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_node_id uuid;
  v_location_type public.location_type;
  v_location_active boolean;
  v_actor text := public.resolve_actor('system');
begin
  -- governance role check
  if not public.is_enterprise_governance_role() then
    raise exception 'permission denied: governance role required';
  end if;

  -- input validation
  if p_node_name is null or char_length(trim(p_node_name)) < 1 or char_length(trim(p_node_name)) > 100 then
    raise exception 'node_name must be between 1 and 100 characters';
  end if;

  if p_capacity_units is null or p_capacity_units <= 0 then
    raise exception 'capacity_units must be greater than 0';
  end if;

  if p_sort_order is null or p_sort_order < 0 then
    raise exception 'sort_order must be non-negative';
  end if;

  -- validate location exists and is active
  select location_type, is_active into v_location_type, v_location_active
  from public.locations
  where id = p_location_id;

  if not found then
    raise exception 'location % not found', p_location_id;
  end if;

  if not v_location_active then
    raise exception 'location % is inactive', p_location_id;
  end if;

  -- validate location_type is kitchen-type
  if v_location_type not in ('central_kitchen', 'branch_kitchen') then
    raise exception 'kitchen nodes can only be created in kitchen-type locations';
  end if;

  -- insert kitchen node
  insert into public.kitchen_nodes (location_id, node_name, node_type, capacity_units, sort_order)
  values (p_location_id, trim(p_node_name), p_node_type, p_capacity_units, p_sort_order)
  returning id into v_node_id;

  -- audit logging
  insert into public.enterprise_audit_log (entity_type, entity_id, action_type, changed_fields, performed_by)
  values (
    'kitchen_node',
    v_node_id,
    'created',
    jsonb_build_object(
      'location_id', p_location_id,
      'node_name', trim(p_node_name),
      'node_type', p_node_type::text,
      'capacity_units', p_capacity_units,
      'sort_order', p_sort_order
    ),
    v_actor
  );

  return v_node_id;
end;
$$;

-- =============================================================================
-- RPC: assign_brand_to_location
-- Creates a brand-location assignment with validation for active entities and dates.
-- Parameters:
--   p_brand_id uuid — brand to assign (must be active)
--   p_location_id uuid — location to assign to (must be active)
--   p_effective_from date — assignment start date (required)
--   p_effective_until date — assignment end date (optional, must be >= effective_from)
-- Returns: uuid — the newly created assignment ID
-- =============================================================================

create or replace function public.assign_brand_to_location(
  p_brand_id uuid,
  p_location_id uuid,
  p_effective_from date,
  p_effective_until date default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_assignment_id uuid;
  v_brand_active boolean;
  v_location_active boolean;
  v_actor text := public.resolve_actor('system');
begin
  -- governance role check
  if not public.is_enterprise_governance_role() then
    raise exception 'permission denied: governance role required';
  end if;

  -- validate brand exists and is active
  select is_active into v_brand_active
  from public.brands
  where id = p_brand_id;

  if not found then
    raise exception 'brand % not found', p_brand_id;
  end if;

  if not v_brand_active then
    raise exception 'brand % is inactive — both brand and location must be active', p_brand_id;
  end if;

  -- validate location exists and is active
  select is_active into v_location_active
  from public.locations
  where id = p_location_id;

  if not found then
    raise exception 'location % not found', p_location_id;
  end if;

  if not v_location_active then
    raise exception 'location % is inactive — both brand and location must be active', p_location_id;
  end if;

  -- validate effective dates
  if p_effective_until is not null and p_effective_until < p_effective_from then
    raise exception 'effective_until must be equal to or later than effective_from';
  end if;

  -- attempt insert (partial unique index handles active duplicates)
  begin
    insert into public.brand_location_assignments (brand_id, location_id, effective_from, effective_until)
    values (p_brand_id, p_location_id, p_effective_from, p_effective_until)
    returning id into v_assignment_id;
  exception
    when unique_violation then
      raise exception 'an active assignment already exists for this brand and location combination';
  end;

  -- audit logging
  insert into public.enterprise_audit_log (entity_type, entity_id, action_type, changed_fields, performed_by)
  values (
    'brand_location_assignment',
    v_assignment_id,
    'created',
    jsonb_build_object(
      'brand_id', p_brand_id,
      'location_id', p_location_id,
      'effective_from', p_effective_from,
      'effective_until', p_effective_until
    ),
    v_actor
  );

  return v_assignment_id;
end;
$$;

-- =============================================================================
-- RPC: deactivate_brand_location_assignment
-- Deactivates a brand-location assignment and cascades to profit centers.
-- Sets effective_until to CURRENT_DATE if null or in the future.
-- Parameters:
--   p_assignment_id uuid — the assignment to deactivate
-- Returns: uuid — the deactivated assignment ID
-- =============================================================================

create or replace function public.deactivate_brand_location_assignment(p_assignment_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text := public.resolve_actor('system');
  v_cascade_count integer;
begin
  -- governance role check
  if not public.is_enterprise_governance_role() then
    raise exception 'permission denied: governance role required';
  end if;

  -- deactivate assignment and set effective_until
  update public.brand_location_assignments
  set
    is_active = false,
    effective_until = case
      when effective_until is null or effective_until > current_date then current_date
      else effective_until
    end,
    updated_at = now()
  where id = p_assignment_id and is_active = true;

  if not found then
    raise exception 'brand_location_assignment % not found or already inactive', p_assignment_id;
  end if;

  -- cascade: deactivate profit centers linked to this assignment
  update public.profit_centers
  set is_active = false, updated_at = now()
  where brand_location_assignment_id = p_assignment_id and is_active = true;

  get diagnostics v_cascade_count = row_count;

  -- audit logging
  insert into public.enterprise_audit_log (entity_type, entity_id, action_type, changed_fields, performed_by)
  values (
    'brand_location_assignment',
    p_assignment_id,
    'deactivated',
    jsonb_build_object(
      'is_active', jsonb_build_object('old', true, 'new', false),
      'effective_until', current_date,
      'cascaded_profit_centers_deactivated', v_cascade_count
    ),
    v_actor
  );

  return p_assignment_id;
end;
$$;
