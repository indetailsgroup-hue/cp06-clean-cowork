-- AI Predictive Ordering — Purchase-order line read RPC with decision-support context
-- A single READ-ONLY RPC that returns, for every line of a Purchase_Order, the
-- demand/supply components, the Net_Requirement, the AI_Suggested_Quantity, any
-- manager Override_Quantity, the effective Order_Quantity (coalesce(override,
-- suggestion)), the CCP/within-par flags, AND the two decision-support figures:
--   * Last_Order      — the effective Order_Quantity of the most recent PRIOR
--                       submitted line for the same Site_Code + Ingredient +
--                       Supplier (most recent = by the prior PO's submitted_at).
--   * N_Week_Average  — the arithmetic mean of the effective Order_Quantities of
--                       submitted lines for the same Site_Code + Ingredient +
--                       Supplier whose PO was submitted within the trailing
--                       p_n_weeks weeks.
--
-- Both decision-support figures are presented as NULL (absent) — never 0 — when
-- no qualifying prior submitted order exists (Req 7.3). The N_Week_Average is
-- scoped strictly to the SAME Site_Code, Ingredient, and Supplier (Req 7.4).
--
-- This is a READ only: SECURITY INVOKER + STABLE so the existing RLS read policies
-- (purchase_order_line_read via the parent PO's visibility, and purchase_order /
-- ordering_session policies reusing the C12 helpers is_governance_role() /
-- has_site_access()) scope every row to the caller. The prior-order lookups are
-- likewise RLS-scoped under SECURITY INVOKER, so a caller only ever sees history
-- for sites they can access. No mutation, no audit, no side effects (Req 13.3).
--
-- Mirrors the SECURITY INVOKER STABLE set search_path = public read pattern of
-- 20260604000012_forecast_rpc_get_contract.sql. Applies AFTER the ordering tables
-- (20260605000001). Does NOT redefine the auth/topology/forecasting models.
-- Covers Requirements: 3.4, 6.1, 6.2, 7.1, 7.2, 7.3, 7.4, 13.3.

-- =============================================================================
-- Function: get_po_lines
-- Per Purchase_Order_Line of p_po_id (joined to ingredient for code/name), return
-- the line's demand/supply/net/pack components, AI suggestion + override + effective
-- qty, CCP/within-par flags, and the Last_Order + N_Week_Average context. Read-only,
-- RLS-scoped (SECURITY INVOKER STABLE). Return shape matches PurchaseOrderLineView
-- (PurchaseOrderLine + effective_qty + last_order_qty + n_week_average_qty), with the
-- ingredient identity fields added for display. Ordered by ingredient_code.
-- =============================================================================

create or replace function public.get_po_lines(
  p_po_id uuid,
  p_n_weeks integer default 4
)
returns table (
  line_id uuid,
  ingredient_id uuid,
  ingredient_code text,
  ingredient_name text,
  ingredient_demand numeric,
  on_hand_effective numeric,
  projected_on_delivery numeric,
  net_requirement numeric,
  pack_size numeric,
  ai_suggested_qty integer,
  override_qty integer,
  effective_qty integer,
  is_ccp boolean,
  within_par boolean,
  last_order_qty integer,
  n_week_average_qty numeric
)
language sql stable security invoker set search_path = public as $$
  with cur as (
    -- Resolve the current PO's Site_Code and Supplier_Id to scope the prior-order
    -- history lookup. RLS-scoped: an inaccessible PO yields no row (hence no lines).
    select po.id, po.site_code, po.supplier_id
    from public.purchase_order po
    where po.id = p_po_id
  )
  select
    pol.id                                                   as line_id,
    pol.ingredient_id,
    ing.ingredient_code,
    ing.name                                                 as ingredient_name,
    pol.ingredient_demand,
    pol.on_hand_effective,
    pol.projected_on_delivery,
    pol.net_requirement,
    pol.pack_size,
    pol.ai_suggested_qty,
    pol.override_qty,
    coalesce(pol.override_qty, pol.ai_suggested_qty)         as effective_qty,
    pol.is_ccp,
    pol.within_par,
    -- Last_Order: effective Order_Quantity of the most recent PRIOR submitted line
    -- for the same Site_Code + Ingredient + Supplier; NULL when none (Req 7.1, 7.3).
    (
      select coalesce(plo.override_qty, plo.ai_suggested_qty)
      from public.purchase_order_line plo
      join public.purchase_order ppo on ppo.id = plo.purchase_order_id
      where ppo.status = 'submitted'
        and ppo.id <> cur.id
        and ppo.site_code = cur.site_code
        and ppo.supplier_id = cur.supplier_id
        and plo.ingredient_id = pol.ingredient_id
      order by ppo.submitted_at desc
      limit 1
    )                                                        as last_order_qty,
    -- N_Week_Average: mean of effective Order_Quantities of submitted lines for the
    -- same Site_Code + Ingredient + Supplier within the trailing p_n_weeks weeks;
    -- avg() over an empty set yields NULL (absent, not 0) (Req 7.2, 7.3, 7.4).
    (
      select avg(coalesce(plo.override_qty, plo.ai_suggested_qty))
      from public.purchase_order_line plo
      join public.purchase_order ppo on ppo.id = plo.purchase_order_id
      where ppo.status = 'submitted'
        and ppo.id <> cur.id
        and ppo.site_code = cur.site_code
        and ppo.supplier_id = cur.supplier_id
        and plo.ingredient_id = pol.ingredient_id
        and ppo.submitted_at >= timezone('utc', now()) - (p_n_weeks * interval '7 days')
    )                                                        as n_week_average_qty
  from cur
  join public.purchase_order_line pol on pol.purchase_order_id = cur.id
  join public.ingredient ing on ing.id = pol.ingredient_id
  order by ing.ingredient_code;
$$;

comment on function public.get_po_lines(uuid, integer) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): per Purchase_Order_Line of p_po_id, returns demand/supply/net/pack components, AI suggestion + override + effective qty (coalesce(override,suggestion)), CCP/within-par flags, plus Last_Order (most recent prior submitted effective qty for the same site/ingredient/supplier) and N_Week_Average (mean of trailing p_n_weeks-week submitted effective qtys for the same site/ingredient/supplier). Both context figures NULL when no prior submitted order exists (absent, never 0); no side effects (Req 3.4, 6.1, 6.2, 7.1, 7.2, 7.3, 7.4, 13.3).';
