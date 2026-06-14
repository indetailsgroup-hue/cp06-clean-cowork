-- Security & Access Federation (Module C12) — Capability matrix RPCs
-- Privileged upsert of a Capability_Matrix entry (with branch-role constraints)
-- and a total read that returns one permission_level per Resource_Class.
-- Both run as SECURITY DEFINER with search_path pinned to public; the upsert
-- re-checks the caller via public.is_access_admin() and audits before/after
-- state via public.resolve_actor().
-- Site-scoped Resource_Classes (operable by branch roles): enterprise_structure,
-- production_batch, release_projection. Non-site-scoped: knowledge_package,
-- audit_event. access_grant is never permitted for branch roles.
-- Covers Requirements: 1.2, 1.3, 1.4, 1.5, 9.1, 9.5, 11.6

-- =============================================================================
-- Function: upsert_capability_entry
-- Insert or update a single (role_key, resource_class) capability entry,
-- enforcing branch-role constraints (Req 1.5) and recording an audit entry
-- with the before/after state (Req 9.1, 9.5).
-- =============================================================================

create or replace function public.upsert_capability_entry(
  p_role_key text,
  p_resource_class public.resource_class,
  p_permission_level public.permission_level)
returns public.capability_matrix
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor();
  v_category public.role_category;
  v_is_site_scoped boolean;
  v_before public.capability_matrix;
  v_after public.capability_matrix;
begin
  -- Re-check the caller inside the SECURITY DEFINER body (Req 11.6).
  if not public.is_access_admin() then
    raise exception 'only access admins may modify the capability matrix'
      using errcode = '42501';
  end if;

  -- Resolve the role and its category (drives the branch-role constraints).
  select role_category into v_category
  from public.app_roles
  where role_key = p_role_key;

  if not found then
    raise exception 'unknown role_key %', p_role_key
      using errcode = 'check_violation';
  end if;

  -- Branch-role capability constraints (Req 1.5):
  --   * access_grant must be none
  --   * write is permitted only on site-scoped Resource_Classes
  --   * non-site-scoped classes (other than access_grant) carry at most read
  if v_category = 'branch' then
    v_is_site_scoped := p_resource_class in (
      'enterprise_structure', 'production_batch', 'release_projection');

    if p_resource_class = 'access_grant' and p_permission_level <> 'none' then
      raise exception
        'branch role % may not hold any permission on access_grant', p_role_key
        using errcode = 'check_violation';
    end if;

    if p_permission_level = 'write' and not v_is_site_scoped then
      raise exception
        'branch role % may only have write permission on site-scoped resource classes', p_role_key
        using errcode = 'check_violation';
    end if;
  end if;

  -- Capture the prior state for the audit trail (null when first configured).
  select * into v_before
  from public.capability_matrix
  where role_key = p_role_key and resource_class = p_resource_class;

  -- Upsert honoring the (role_key, resource_class) uniqueness constraint (Req 1.3).
  insert into public.capability_matrix (role_key, resource_class, permission_level)
  values (p_role_key, p_resource_class, p_permission_level)
  on conflict (role_key, resource_class) do update
    set permission_level = excluded.permission_level
  returning * into v_after;

  -- Append-only audit with before/after state (Req 9.1, 9.5).
  insert into public.federation_audit_log
    (event_type, role_key, performed_by, before_state, after_state)
  values (
    'capability_changed',
    p_role_key,
    v_actor,
    case when v_before.id is null then null else to_jsonb(v_before) end,
    to_jsonb(v_after));

  return v_after;
end;
$$;

-- =============================================================================
-- Function: get_capability_matrix
-- Return exactly one row per Resource_Class enum value, defaulting any
-- unconfigured class to 'none' (Req 1.4). Left join from the unnest of all
-- enum values keeps the result total regardless of how many entries exist.
-- =============================================================================

create or replace function public.get_capability_matrix(p_role_key text)
returns table (
  resource_class public.resource_class,
  permission_level public.permission_level)
language sql stable security definer set search_path = public as $$
  select rc.resource_class,
         coalesce(cm.permission_level, 'none'::public.permission_level) as permission_level
  from unnest(enum_range(null::public.resource_class)) as rc(resource_class)
  left join public.capability_matrix cm
    on cm.resource_class = rc.resource_class
   and cm.role_key = p_role_key
  order by rc.resource_class;
$$;

comment on function public.upsert_capability_entry(text, public.resource_class, public.permission_level)
  is 'Admin-only upsert of a capability_matrix entry enforcing branch-role constraints (Req 1.5) and auditing before/after state.';

comment on function public.get_capability_matrix(text)
  is 'Returns one permission_level per Resource_Class for a role_key, defaulting unconfigured classes to none (Req 1.4).';
