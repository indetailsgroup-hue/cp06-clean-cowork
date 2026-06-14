-- Enterprise Structure & Topology (Module A1) — Cost Center & Profit Center RPCs
-- Creates security definer RPCs for cost center and profit center operations:
--   create_cost_center(), create_profit_center()
-- All RPCs enforce governance role check, input validation, and audit logging.
-- Depends on:
--   20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql (resolve_actor, has_any_app_role)
--   20260602000000_enterprise_structure_enums_and_core_tables.sql (locations)
--   20260602000001_enterprise_structure_relationship_tables.sql (kitchen_nodes, cost_centers, profit_centers, brand_location_assignments)
--   20260602000002_enterprise_audit_log.sql (enterprise_audit_log)
--   20260602000004_enterprise_rls_companies_brands.sql (is_enterprise_governance_role)

-- =============================================================================
-- RPC: create_cost_center
-- Creates a new cost center record with governance check, entity validation
-- (location or kitchen_node must exist and be active), and audit logging.
-- Parameters:
--   p_cost_center_code text — unique code (4–20 alphanumeric with optional hyphens)
--   p_cost_center_name text — cost center name (1–100 characters)
--   p_entity_type cost_center_entity_type — one of: location, kitchen_node
--   p_entity_id uuid — ID of the location or kitchen_node
-- Returns: uuid — the newly created cost center ID
-- =============================================================================

create or replace function public.create_cost_center(
  p_cost_center_code text,
  p_cost_center_name text,
  p_entity_type public.cost_center_entity_type,
  p_entity_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cost_center_id uuid;
  v_entity_active boolean;
  v_actor text := public.resolve_actor('system');
begin
  -- governance role check
  if not public.is_enterprise_governance_role() then
    raise exception 'permission denied: governance role required';
  end if;

  -- input validation: cost_center_code format
  if p_cost_center_code is null or p_cost_center_code !~ '^[A-Za-z0-9\-]{4,20}$' then
    raise exception 'cost_center_code must be 4–20 alphanumeric characters with optional hyphens';
  end if;

  -- input validation: cost_center_name length
  if p_cost_center_name is null or char_length(trim(p_cost_center_name)) < 1 or char_length(trim(p_cost_center_name)) > 100 then
    raise exception 'cost_center_name must be between 1 and 100 characters';
  end if;

  -- validate entity exists and is active
  if p_entity_type = 'location' then
    select is_active into v_entity_active
    from public.locations
    where id = p_entity_id;

    if not found then
      raise exception 'location % not found', p_entity_id;
    end if;

    if not v_entity_active then
      raise exception 'cannot create cost center for inactive location %', p_entity_id;
    end if;

  elsif p_entity_type = 'kitchen_node' then
    select is_active into v_entity_active
    from public.kitchen_nodes
    where id = p_entity_id;

    if not found then
      raise exception 'kitchen_node % not found', p_entity_id;
    end if;

    if not v_entity_active then
      raise exception 'cannot create cost center for inactive kitchen_node %', p_entity_id;
    end if;
  end if;

  -- insert cost center
  insert into public.cost_centers (cost_center_code, cost_center_name, entity_type, entity_id)
  values (p_cost_center_code, trim(p_cost_center_name), p_entity_type, p_entity_id)
  returning id into v_cost_center_id;

  -- audit logging
  insert into public.enterprise_audit_log (entity_type, entity_id, action_type, changed_fields, performed_by)
  values (
    'cost_center',
    v_cost_center_id,
    'created',
    jsonb_build_object(
      'cost_center_code', p_cost_center_code,
      'cost_center_name', trim(p_cost_center_name),
      'entity_type', p_entity_type::text,
      'entity_id', p_entity_id
    ),
    v_actor
  );

  return v_cost_center_id;
end;
$$;

-- =============================================================================
-- RPC: create_profit_center
-- Creates a new profit center record with governance check, brand_location_assignment
-- validation (must exist and be active), and audit logging.
-- Parameters:
--   p_profit_center_code text — unique code (4–20 alphanumeric with optional hyphens)
--   p_profit_center_name text — profit center name (1–100 characters)
--   p_brand_location_assignment_id uuid — must reference an active brand_location_assignment
-- Returns: uuid — the newly created profit center ID
-- =============================================================================

create or replace function public.create_profit_center(
  p_profit_center_code text,
  p_profit_center_name text,
  p_brand_location_assignment_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profit_center_id uuid;
  v_assignment_active boolean;
  v_actor text := public.resolve_actor('system');
begin
  -- governance role check
  if not public.is_enterprise_governance_role() then
    raise exception 'permission denied: governance role required';
  end if;

  -- input validation: profit_center_code format
  if p_profit_center_code is null or p_profit_center_code !~ '^[A-Za-z0-9\-]{4,20}$' then
    raise exception 'profit_center_code must be 4–20 alphanumeric characters with optional hyphens';
  end if;

  -- input validation: profit_center_name length
  if p_profit_center_name is null or char_length(trim(p_profit_center_name)) < 1 or char_length(trim(p_profit_center_name)) > 100 then
    raise exception 'profit_center_name must be between 1 and 100 characters';
  end if;

  -- validate brand_location_assignment exists and is active
  select is_active into v_assignment_active
  from public.brand_location_assignments
  where id = p_brand_location_assignment_id;

  if not found then
    raise exception 'invalid or inactive brand-location assignment';
  end if;

  if not v_assignment_active then
    raise exception 'invalid or inactive brand-location assignment';
  end if;

  -- insert profit center
  insert into public.profit_centers (profit_center_code, profit_center_name, brand_location_assignment_id)
  values (p_profit_center_code, trim(p_profit_center_name), p_brand_location_assignment_id)
  returning id into v_profit_center_id;

  -- audit logging
  insert into public.enterprise_audit_log (entity_type, entity_id, action_type, changed_fields, performed_by)
  values (
    'profit_center',
    v_profit_center_id,
    'created',
    jsonb_build_object(
      'profit_center_code', p_profit_center_code,
      'profit_center_name', trim(p_profit_center_name),
      'brand_location_assignment_id', p_brand_location_assignment_id
    ),
    v_actor
  );

  return v_profit_center_id;
end;
$$;
