-- Costing Engine (Module A14) — Audit and retroactive-chain read RPCs (RLS-scoped)
-- SECURITY INVOKER, read-only RPCs that surface the append-only Cost_Audit_Log and the
-- retroactive-adjustment chain for a posted snapshot. Both run as the caller so the
-- table RLS policies (Finance/Costing role gate AND the
-- is_governance_role() OR has_brand_site_access(brand_scope) UNION) decide which rows are
-- visible — these functions add NO authorization of their own beyond what RLS enforces.
--   * get_cost_audit            — filterable Cost_Audit_Log (event_type, entity, brand,
--                                 site, performed_by, date range), newest first (Req 9.1)
--   * get_retroactive_adjustments — the original Posted_Snapshot plus every appended
--                                 retroactive_adjustment referencing it, chronological (Req 8.4)
-- Conventions: lowercase SQL, public. schema, SECURITY INVOKER with
-- set search_path = public, jsonb returns via jsonb_agg / jsonb_build_object / to_jsonb,
-- coalesced to '[]'::jsonb so an empty/forbidden result is an empty array, never null.
-- Applies after 20260608000000 (tables: cost_snapshot, retroactive_adjustment,
-- cost_audit_log) and 20260608000003 (RLS policies on those tables). Redefines no
-- C12/A1/A3 helper and writes nothing.

-- =============================================================================
-- get_cost_audit — filterable, RLS-scoped Cost_Audit_Log read (Req 9.1)
-- =============================================================================
-- Returns the audit entries matching ANY combination of the supplied filters using the
-- `x is null or col = x` idiom (a null argument means "no filter on that dimension").
-- Ordered performed_at desc (newest first). RLS on cost_audit_log restricts the rows the
-- caller may see; the result is a jsonb array, coalesced to '[]' when empty.

create or replace function public.get_cost_audit(
  p_event_type public.cost_event_type default null,
  p_entity_ref uuid default null,
  p_brand_scope uuid default null,
  p_site_code text default null,
  p_performed_by text default null,
  p_from timestamptz default null,
  p_to timestamptz default null
)
returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(
    jsonb_agg(to_jsonb(c) order by c.performed_at desc),
    '[]'::jsonb
  )
  from public.cost_audit_log c
  where (p_event_type is null or c.event_type = p_event_type)
    and (p_entity_ref is null or c.entity_ref = p_entity_ref)
    and (p_brand_scope is null or c.brand_scope = p_brand_scope)
    and (p_site_code is null or c.site_code = p_site_code)
    and (p_performed_by is null or c.performed_by = p_performed_by)
    and (p_from is null or c.performed_at >= p_from)
    and (p_to is null or c.performed_at <= p_to);
$$;

comment on function public.get_cost_audit(public.cost_event_type, uuid, uuid, text, text, timestamptz, timestamptz)
  is 'A14: RLS-scoped, filterable read of the append-only cost_audit_log, newest first (Req 9.1). SECURITY INVOKER — RLS decides visible rows.';

-- =============================================================================
-- get_retroactive_adjustments — original snapshot + appended adjustment chain (Req 8.4)
-- =============================================================================
-- Returns a jsonb object: { original: <cost_snapshot or null>, adjustments: [ ... ] }.
-- `adjustments` are every retroactive_adjustment referencing p_original_snapshot_id,
-- ordered by created_at asc (chronological — Req 8.4) so the correction history reads in
-- the order it was appended; the original Posted_Snapshot is never mutated. RLS on
-- cost_snapshot and retroactive_adjustment (which resolves brand via the original
-- snapshot's brand_scope) restricts visibility — a forbidden snapshot yields a null
-- `original` and an empty `adjustments` array.

create or replace function public.get_retroactive_adjustments(
  p_original_snapshot_id uuid
)
returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'original', (
      select to_jsonb(s)
      from public.cost_snapshot s
      where s.id = p_original_snapshot_id
    ),
    'adjustments', coalesce(
      (
        select jsonb_agg(to_jsonb(r) order by r.created_at asc)
        from public.retroactive_adjustment r
        where r.original_snapshot_id = p_original_snapshot_id
      ),
      '[]'::jsonb
    )
  );
$$;

comment on function public.get_retroactive_adjustments(uuid)
  is 'A14: RLS-scoped read of the original posted cost_snapshot plus every appended retroactive_adjustment referencing it, chronological by created_at (Req 8.4). SECURITY INVOKER read-only.';
