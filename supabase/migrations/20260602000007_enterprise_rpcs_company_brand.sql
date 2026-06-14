-- Enterprise Structure & Topology (Module A1) — Company & Brand RPCs
-- Creates security definer RPCs for company and brand CRUD operations:
--   create_company(), deactivate_company(), create_brand(), deactivate_brand()
-- All RPCs enforce governance role check, input validation, and audit logging.
-- Depends on:
--   20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql (resolve_actor, has_any_app_role)
--   20260602000000_enterprise_structure_enums_and_core_tables.sql (companies, brands)
--   20260602000002_enterprise_audit_log.sql (enterprise_audit_log)
--   20260602000004_enterprise_rls_companies_brands.sql (is_enterprise_governance_role)

-- =============================================================================
-- RPC: create_company
-- Creates a new company record with governance check, input validation, and audit logging.
-- Parameters:
--   p_company_name text — company name (1–200 characters)
--   p_tax_id text — Thai 13-digit tax ID
--   p_contact_email text — valid email address
-- Returns: uuid — the newly created company ID
-- =============================================================================

create or replace function public.create_company(
  p_company_name text,
  p_tax_id text,
  p_contact_email text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_actor text := public.resolve_actor('system');
begin
  -- governance role check
  if not public.is_enterprise_governance_role() then
    raise exception 'permission denied: governance role required';
  end if;

  -- input validation
  if p_company_name is null or char_length(trim(p_company_name)) < 1 or char_length(trim(p_company_name)) > 200 then
    raise exception 'company_name must be between 1 and 200 characters';
  end if;

  if p_tax_id is null or p_tax_id !~ '^\d{13}$' then
    raise exception 'tax_id must be exactly 13 digits';
  end if;

  if p_contact_email is null or p_contact_email !~ '^[^@]+@[^@]+\.[^@]+$' then
    raise exception 'contact_email must be a valid email address';
  end if;

  -- insert company
  insert into public.companies (company_name, tax_id, contact_email)
  values (trim(p_company_name), p_tax_id, trim(p_contact_email))
  returning id into v_company_id;

  -- audit logging
  insert into public.enterprise_audit_log (entity_type, entity_id, action_type, changed_fields, performed_by)
  values (
    'company',
    v_company_id,
    'created',
    jsonb_build_object(
      'company_name', trim(p_company_name),
      'tax_id', p_tax_id,
      'contact_email', trim(p_contact_email)
    ),
    v_actor
  );

  return v_company_id;
end;
$$;

-- =============================================================================
-- RPC: deactivate_company
-- Deactivates a company record. Refuses if any active brands exist under it.
-- Parameters:
--   p_company_id uuid — the company to deactivate
-- Returns: uuid — the deactivated company ID
-- =============================================================================

create or replace function public.deactivate_company(p_company_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_active_brand_count integer;
  v_actor text := public.resolve_actor('system');
begin
  -- governance role check
  if not public.is_enterprise_governance_role() then
    raise exception 'permission denied: governance role required';
  end if;

  -- check for active brands
  select count(*) into v_active_brand_count
  from public.brands
  where company_id = p_company_id and is_active = true;

  if v_active_brand_count > 0 then
    raise exception 'cannot deactivate company with % active brand(s) — deactivate brands first', v_active_brand_count;
  end if;

  -- deactivate company
  update public.companies
  set is_active = false, updated_at = now()
  where id = p_company_id and is_active = true;

  if not found then
    raise exception 'company % not found or already inactive', p_company_id;
  end if;

  -- audit logging
  insert into public.enterprise_audit_log (entity_type, entity_id, action_type, changed_fields, performed_by)
  values (
    'company',
    p_company_id,
    'deactivated',
    '{"is_active": {"old": true, "new": false}}'::jsonb,
    v_actor
  );

  return p_company_id;
end;
$$;

-- =============================================================================
-- RPC: create_brand
-- Creates a new brand record under a company with governance check, parent
-- company validation (must exist and be active), and audit logging.
-- Parameters:
--   p_company_id uuid — parent company (must be active)
--   p_brand_name text — brand name (1–100 characters)
--   p_brand_code text — uppercase alphanumeric code (3–10 characters)
--   p_description text — optional description
-- Returns: uuid — the newly created brand ID
-- =============================================================================

create or replace function public.create_brand(
  p_company_id uuid,
  p_brand_name text,
  p_brand_code text,
  p_description text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_brand_id uuid;
  v_company_active boolean;
  v_actor text := public.resolve_actor('system');
begin
  -- governance role check
  if not public.is_enterprise_governance_role() then
    raise exception 'permission denied: governance role required';
  end if;

  -- input validation
  if p_brand_name is null or char_length(trim(p_brand_name)) < 1 or char_length(trim(p_brand_name)) > 100 then
    raise exception 'brand_name must be between 1 and 100 characters';
  end if;

  if p_brand_code is null or p_brand_code !~ '^[A-Z0-9]{3,10}$' then
    raise exception 'brand_code must be 3–10 uppercase alphanumeric characters';
  end if;

  -- validate parent company exists and is active
  select is_active into v_company_active
  from public.companies
  where id = p_company_id;

  if not found then
    raise exception 'company % not found', p_company_id;
  end if;

  if not v_company_active then
    raise exception 'cannot create brand under inactive company %', p_company_id;
  end if;

  -- insert brand
  insert into public.brands (company_id, brand_name, brand_code, description)
  values (p_company_id, trim(p_brand_name), p_brand_code, p_description)
  returning id into v_brand_id;

  -- audit logging
  insert into public.enterprise_audit_log (entity_type, entity_id, action_type, changed_fields, performed_by)
  values (
    'brand',
    v_brand_id,
    'created',
    jsonb_build_object(
      'company_id', p_company_id,
      'brand_name', trim(p_brand_name),
      'brand_code', p_brand_code,
      'description', p_description
    ),
    v_actor
  );

  return v_brand_id;
end;
$$;

-- =============================================================================
-- RPC: deactivate_brand
-- Deactivates a brand and cascades: sets all brand_location_assignments for
-- that brand to is_active = false.
-- Parameters:
--   p_brand_id uuid — the brand to deactivate
-- Returns: uuid — the deactivated brand ID
-- =============================================================================

create or replace function public.deactivate_brand(p_brand_id uuid)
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

  -- deactivate brand
  update public.brands
  set is_active = false, updated_at = now()
  where id = p_brand_id and is_active = true;

  if not found then
    raise exception 'brand % not found or already inactive', p_brand_id;
  end if;

  -- cascade: deactivate all active brand_location_assignments for this brand
  update public.brand_location_assignments
  set is_active = false, updated_at = now()
  where brand_id = p_brand_id and is_active = true;

  get diagnostics v_cascade_count = row_count;

  -- audit logging
  insert into public.enterprise_audit_log (entity_type, entity_id, action_type, changed_fields, performed_by)
  values (
    'brand',
    p_brand_id,
    'deactivated',
    jsonb_build_object(
      'is_active', jsonb_build_object('old', true, 'new', false),
      'cascaded_assignments_deactivated', v_cascade_count
    ),
    v_actor
  );

  return p_brand_id;
end;
$$;
