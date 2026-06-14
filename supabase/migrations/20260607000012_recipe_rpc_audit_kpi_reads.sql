-- Recipe / BOM Management (A3) — Audit and KPI read RPCs
-- SECURITY INVOKER, set search_path = public, read-only. Both functions run under the
-- caller's RLS context: the recipe_audit_log read policy (20260607000002) and the
-- menu/recipe/recipe_version read policies restrict visible rows to governance roles
-- and principals with brand/site access, so these RPCs never widen visibility.
--   get_recipe_audit — return recipe_audit_log entries matching ANY combination of the
--                       supplied filters (null = no filter on that dimension), ordered by
--                       performed_at desc, as a jsonb array (Req 12.5).
--   get_recipe_kpis  — return draft / published counts, the review_required backlog, and
--                       the allergen-incomplete count for a brand scope as a jsonb object
--                       (Req 8.5).
-- Conventions: lowercase SQL, security invoker set search_path = public, jsonb structured
-- return (matching the shipped read-RPC pattern). No mutation, no monetary data.
-- Builds on 20260607000000 (tables), 20260607000001 (recipe_audit_log), and
-- 20260607000002 (RLS read policies).

-- =============================================================================
-- get_recipe_audit — filterable, RLS-scoped audit trail (Req 12.5)
-- =============================================================================
-- Each parameter is an optional filter; a null argument disables filtering on that
-- dimension (the "x is null or column = x" idiom). p_recipe_ref matches the audit
-- entry's entity_ref (recipe / recipe_version / bom_line / menu reference). RLS on
-- recipe_audit_log restricts the rows the caller can see; this function adds the
-- requested filters on top of that visibility. Returns a jsonb array ordered by
-- performed_at desc (newest first), or '[]' when nothing matches / is visible.

create or replace function public.get_recipe_audit(
  p_event_type public.recipe_event_type default null,
  p_recipe_ref uuid default null,
  p_brand_scope uuid default null,
  p_site_code text default null,
  p_performed_by text default null,
  p_from timestamptz default null,
  p_to timestamptz default null
)
returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'event_type', a.event_type,
        'entity_ref', a.entity_ref,
        'brand_scope', a.brand_scope,
        'site_code', a.site_code,
        'performed_by', a.performed_by,
        'performed_at', a.performed_at,
        'before_state', a.before_state,
        'after_state', a.after_state,
        'detail', a.detail
      )
      order by a.performed_at desc
    ),
    '[]'::jsonb
  )
  from public.recipe_audit_log a
  where (p_event_type is null or a.event_type = p_event_type)
    and (p_recipe_ref is null or a.entity_ref = p_recipe_ref)
    and (p_brand_scope is null or a.brand_scope = p_brand_scope)
    and (p_site_code is null or a.site_code = p_site_code)
    and (p_performed_by is null or a.performed_by = p_performed_by)
    and (p_from is null or a.performed_at >= p_from)
    and (p_to is null or a.performed_at <= p_to);
$$;

-- =============================================================================
-- get_recipe_kpis — read-model KPIs for a brand scope (Req 8.5)
-- =============================================================================
-- Returns a jsonb object with the version-lifecycle counts for the brand scope:
--   draft_count            — recipe versions still in draft
--   published_count        — currently published versions
--   review_required_count  — dependents awaiting review (propagation backlog, Req 10.2)
--   allergen_incomplete_count — versions whose allergen completeness is unresolved (Req 8.5)
-- All counts run under the caller's RLS context (recipe / recipe_version read policies),
-- joined to recipe to scope by brand. Read-only; no monetary data.

create or replace function public.get_recipe_kpis(
  p_brand_scope uuid
)
returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'brand_scope', p_brand_scope,
    'draft_count', count(*) filter (where rv.status = 'draft'),
    'published_count', count(*) filter (where rv.status = 'published'),
    'review_required_count', count(*) filter (where rv.propagation_status = 'review_required'),
    'allergen_incomplete_count', count(*) filter (where rv.allergen_complete = false)
  )
  from public.recipe_version rv
  join public.recipe r on r.id = rv.recipe_id
  where r.brand_scope = p_brand_scope;
$$;
