-- Costing Engine (Module A14) — Retroactive COGS recalculation write RPCs (A16-gated)
-- Implements the explicit, append-only, provenance-carrying, A16-gated retroactive
-- COGS recalculation path and its approval gate:
--   * recompute_cogs_for_snapshot — recompute the COGS for one affected posted snapshot
--                                   from resolved CostRates (reuses resolve_cost_rate_row)
--                                   given its already-obtained Explosion_Contract (helper)
--   * retro_requires_approval     — the A16 approval-gate predicate (documented seam)
--   * recalc_retroactive_cogs     — identify affected posted snapshots, FAIL CLOSED per
--                                   subject on explosion_failed, APPEND a retroactive
--                                   adjustment (never overwrite the original), hold
--                                   pending behind the A16 gate, audit (Req 8.1-8.6, 9.3)
--   * approve_retroactive_adjustment — flip a pending adjustment to approved, record the
--                                   approver, audit (Req 8.6, 10.5)
-- Conventions: lowercase SQL, public. schema, SECURITY DEFINER with
-- set search_path = public, errcode 42501 permission denied / check_violation validation,
-- audit actor via public.resolve_actor('system').
-- Applies after 20260608000007 (variance write RPC), so the enums, tables, audit log,
-- access helpers, RLS policies, resolve_cost_rate_row, and the cost/variance write RPCs
-- already exist; consumes the A3 contract exclusively through
-- public.explode_recipe_version(p_recipe_version_id, p_sales_type) and recomputes no BOM.

-- =============================================================================
-- recompute_cogs_for_snapshot — recompute COGS for one affected posted snapshot
-- (Req 8.3)
-- Given an affected posted snapshot and its (already-obtained) Explosion_Contract,
-- recompute the COGS by resolving each leaf's CostRate as of the snapshot's
-- costing_date / scope / site / brand (reusing resolve_cost_rate_row, site-over-brand
-- precedence) and summing leafQty (verbatim) × unit_cost. Returns the recomputed total.
-- The caller obtains the explosion and handles fail-closed on explosion_failed; this
-- helper assumes a successful explosion. It NEVER substitutes a default or zero rate —
-- an unresolved leaf raises check_violation (Req 1.5), so a recomputed COGS is only ever
-- produced from a complete set of resolved rates.
-- SECURITY INVOKER (default for plain SQL) — runs under the rights of its caller, which
-- inside recalc_retroactive_cogs is the SECURITY DEFINER context.
-- =============================================================================

create or replace function public.recompute_cogs_for_snapshot(
  p_snapshot_id uuid,
  p_explosion jsonb
)
returns numeric
language plpgsql
set search_path = public as $$
declare
  v_snap public.cost_snapshot%rowtype;
  v_scope public.cost_scope;
  v_leaf jsonb;
  v_rate public.cost_rate%rowtype;
  v_total numeric(16,4) := 0;
begin
  select * into v_snap from public.cost_snapshot where id = p_snapshot_id;
  if v_snap.id is null then
    raise exception 'snapshot % not found', p_snapshot_id using errcode = 'check_violation';
  end if;

  -- Derive the resolution scope from the snapshot: a site_code-bearing snapshot resolves
  -- at site scope, otherwise brand scope (mirrors how the snapshot was originally costed).
  v_scope := case when v_snap.site_code is not null then 'site'::public.cost_scope
                  else 'brand'::public.cost_scope end;

  -- Recompute = Σ leafQty (used EXACTLY as provided by A3 — no re-roll-up / re-convert)
  -- × resolved CostRate as of the snapshot's costing_date (Req 8.3).
  for v_leaf in select * from jsonb_array_elements(p_explosion -> 'leaves') loop
    v_rate := public.resolve_cost_rate_row(
      (v_leaf ->> 'ingredient_ref')::uuid, v_scope, v_snap.site_code,
      v_snap.brand_scope, v_snap.costing_date);

    -- No rate in effect ⇒ explicit error; NEVER a default/zero rate or partial sum (Req 1.5)
    if v_rate.id is null then
      raise exception 'no cost rate in effect for ingredient % on %',
        (v_leaf ->> 'ingredient_ref'), v_snap.costing_date using errcode = 'check_violation';
    end if;

    v_total := v_total + (v_leaf ->> 'quantity')::numeric * v_rate.unit_cost;
  end loop;

  return v_total;
end;
$$;

-- =============================================================================
-- retro_requires_approval — A16 approval-gate predicate (documented seam)
-- (Req 8.6, 10.5)
-- Determines whether a Retroactive_Adjustment for the given brand must be held `pending`
-- until an Approval_Role approves it. This is the A16 governance seam / upgrade point:
-- today it returns true by default so every retroactive adjustment is held pending
-- approval (the conservative, audit-friendly default). When A16 Governance/Approval ships,
-- this predicate becomes the integration point that decides — per brand / trigger / delta
-- threshold — whether approval is required. It deliberately ignores its argument today.
-- =============================================================================

create or replace function public.retro_requires_approval(
  p_brand_scope uuid
)
returns boolean
language sql
immutable
set search_path = public as $$
  -- A16 upgrade point: default to holding every retroactive adjustment pending approval.
  select true;
$$;

-- =============================================================================
-- recalc_retroactive_cogs — identify affected posted snapshots, fail closed per subject,
-- APPEND a provenance-carrying retroactive adjustment behind the A16 gate, audit
-- (Req 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 9.3)
-- =============================================================================

create or replace function public.recalc_retroactive_cogs(
  p_trigger public.retro_trigger,
  p_recipe_version_id uuid,
  p_sales_type public.sales_type,
  p_period text
)
returns setof uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_snap public.cost_snapshot%rowtype;
  v_explosion jsonb;
  v_recomputed numeric(16,4);
  v_adjustment_id uuid;
  v_requires_approval boolean;
begin
  -- Authorization re-check (Req 10.3, 10.4)
  if not public.is_costing_role() then
    raise exception 'permission denied: costing role required' using errcode = '42501';
  end if;

  -- Identify every POSTED snapshot matching the affected (closed) subject + period whose
  -- cost basis changes — backdated RecipeVersion, delayed credit note, or corrected
  -- Actual_Purchase_Price (Req 8.1, 8.2).
  for v_snap in
    select * from public.cost_snapshot
     where status = 'posted'
       and recipe_version_id = p_recipe_version_id
       and sales_type = p_sales_type
       and period = p_period
  loop
    -- Re-obtain the explosion; FAIL CLOSED for this subject on explosion_failed: produce
    -- NO adjustment for it, the original posted snapshot stands, report via warning
    -- (Req 8.5, consistent with Req 2.3).
    v_explosion := public.explode_recipe_version(v_snap.recipe_version_id, v_snap.sales_type);
    if (v_explosion ->> 'outcome') = 'explosion_failed' then
      raise warning 'retro recalc skipped (explosion_failed) for snapshot %', v_snap.id;
      continue;
    end if;

    -- Recompute the COGS from resolved CostRates as of the snapshot's costing_date.
    v_recomputed := public.recompute_cogs_for_snapshot(v_snap.id, v_explosion);

    -- A16 seam gate: hold the adjustment pending unless approval is not required.
    v_requires_approval := public.retro_requires_approval(v_snap.brand_scope);

    -- APPEND a correction referencing the original posted snapshot; NEVER overwrite the
    -- original (Req 8.3, 8.4, 7.3). delta = recomputed - original.total_cost.
    insert into public.retroactive_adjustment (original_snapshot_id, trigger, recomputed_value,
      delta, status, provenance, created_by, approved_by, approved_at)
    values (v_snap.id, p_trigger, v_recomputed, v_recomputed - v_snap.total_cost,
      case when v_requires_approval then 'pending'::public.retro_status
           else 'approved'::public.retro_status end,
      jsonb_build_object('recipe_version_id', v_snap.recipe_version_id,
        'sales_type', v_snap.sales_type, 'period', p_period, 'trigger', p_trigger),
      v_actor,
      case when v_requires_approval then null else v_actor end,
      case when v_requires_approval then null else timezone('utc', now()) end)
    returning id into v_adjustment_id;

    -- Audit the retro adjustment with the original ref, trigger, and delta (Req 9.1, 9.3).
    insert into public.cost_audit_log (event_type, entity_ref, brand_scope, site_code,
      provenance, performed_by, detail)
    values ('retro_adjustment_created', v_adjustment_id, v_snap.brand_scope, v_snap.site_code,
      jsonb_build_object('original_snapshot_id', v_snap.id),
      v_actor,
      jsonb_build_object('trigger', p_trigger, 'delta', v_recomputed - v_snap.total_cost));

    return next v_adjustment_id;
  end loop;
end;
$$;

-- =============================================================================
-- approve_retroactive_adjustment — flip a pending adjustment to approved, audit
-- (Req 8.6, 10.5)
-- =============================================================================

create or replace function public.approve_retroactive_adjustment(
  p_adjustment_id uuid
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_adj public.retroactive_adjustment%rowtype;
begin
  -- Authorization re-check: only an Approval_Role (A16 governance seam) may approve
  -- (Req 10.5, consistent with Req 8.6).
  if not public.is_approval_role() then
    raise exception 'permission denied: approval role required' using errcode = '42501';
  end if;

  select * into v_adj from public.retroactive_adjustment where id = p_adjustment_id;
  if v_adj.id is null then
    raise exception 'retroactive adjustment % not found', p_adjustment_id
      using errcode = 'check_violation';
  end if;
  if v_adj.status <> 'pending' then
    raise exception 'retroactive adjustment % is not pending (status %)',
      p_adjustment_id, v_adj.status using errcode = 'check_violation';
  end if;

  -- Transition pending -> approved; record the approver via resolve_actor() (Req 8.6).
  update public.retroactive_adjustment
     set status = 'approved'::public.retro_status,
         approved_by = v_actor,
         approved_at = timezone('utc', now())
   where id = p_adjustment_id;

  insert into public.cost_audit_log (event_type, entity_ref, brand_scope, site_code,
    provenance, performed_by, detail)
  select 'retro_adjustment_approved', v_adj.id, s.brand_scope, s.site_code,
    jsonb_build_object('original_snapshot_id', v_adj.original_snapshot_id),
    v_actor,
    jsonb_build_object('trigger', v_adj.trigger, 'delta', v_adj.delta)
    from public.cost_snapshot s
   where s.id = v_adj.original_snapshot_id;

  return p_adjustment_id;
end;
$$;
