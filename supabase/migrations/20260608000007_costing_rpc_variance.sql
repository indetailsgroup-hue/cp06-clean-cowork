-- Costing Engine (Module A14) — Cost-variance write RPC (price + usage/yield decomposition)
-- SECURITY DEFINER computation of a CostVariance between two POSTED cost snapshots.
--   * compute_cost_variance — total CostVariance = StandardCost − ActualCost, decomposed
--     into Price_Variance and Usage_Yield_Variance that sum EXACTLY to the total (Req 4.1–4.5)
-- Re-checks the caller via the C12-composed public.is_finance_reader() helper (raising 42501
-- otherwise), resolves the audit actor via public.resolve_actor('system'), requires BOTH
-- referenced snapshots to exist and be `posted` (else check_violation naming the
-- missing/unposted side — Req 4.5), and appends a public.cost_audit_log row.
-- Conventions: lowercase SQL, public. schema, SECURITY DEFINER with
-- set search_path = public, errcode 42501 permission denied / check_violation validation.
-- Applies after 20260608000000 (tables: cost_snapshot, cost_variance, cost_audit_log),
-- 20260608000003 (access helpers: is_finance_reader). Reuses C12 (resolve_actor,
-- is_finance_reader via has_any_app_role) — redefines none.
--
-- DECOMPOSITION & THE COMPONENTS-SUM IDENTITY
-- -------------------------------------------
-- The total variance is taken directly from the two snapshots' posted totals:
--     total_variance = standard.total_cost − actual.total_cost
-- Price_Variance follows Req 4.2 — Σ over ingredients of
--     (standard rate − actual price) × held-constant (standard) quantity
-- derived from the per-ingredient line detail captured in each snapshot's provenance
-- (the standard snapshot supplies standard rate + standard quantity; the actual
-- snapshot supplies the actual unit price). Key names are matched defensively
-- ('unit_cost'/'rate', 'quantity'/'qty', 'unit_price'/'price') so the decomposition is
-- robust to the exact provenance shape the standard/actual RPCs emit. Where an
-- ingredient's actual price is absent from provenance, its price contribution is zero.
-- WHERE granular per-line provenance is unavailable on either side, Price_Variance
-- resolves to 0 and the entire variance is attributed to Usage_Yield_Variance.
-- Usage_Yield_Variance is then computed as the RESIDUAL:
--     usage_yield_variance = total_variance − price_variance
-- This GUARANTEES the components sum exactly to the total (Req 4.3); the
-- cost_variance_components_sum check (round(.,4)) on the table backstops the identity.

-- =============================================================================
-- compute_cost_variance — total + price/usage_yield decomposition (Req 4.1–4.5)
-- =============================================================================

create or replace function public.compute_cost_variance(
  p_standard_snapshot_id uuid,
  p_actual_snapshot_id uuid
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_std public.cost_snapshot%rowtype;
  v_act public.cost_snapshot%rowtype;
  v_total numeric(16,4);
  v_price numeric(16,4);
  v_usage numeric(16,4);
  v_pct numeric(10,4);
  v_period text;
  v_id uuid;
begin
  -- Authorization re-check: cost-data computation requires a Finance reader (Req 4.1, 10.1)
  if not public.is_finance_reader() then
    raise exception 'permission denied: finance role required' using errcode = '42501';
  end if;

  -- Load the standard side; it must exist and be posted (Req 4.5).
  select * into v_std from public.cost_snapshot where id = p_standard_snapshot_id;
  if not found then
    raise exception 'standard snapshot % not found' , p_standard_snapshot_id
      using errcode = 'check_violation';
  end if;
  if v_std.status <> 'posted' then
    raise exception 'standard snapshot % is not posted; cannot compute variance against an unposted figure',
      p_standard_snapshot_id using errcode = 'check_violation';
  end if;

  -- Load the actual side; it must exist and be posted (Req 4.5).
  select * into v_act from public.cost_snapshot where id = p_actual_snapshot_id;
  if not found then
    raise exception 'actual snapshot % not found', p_actual_snapshot_id
      using errcode = 'check_violation';
  end if;
  if v_act.status <> 'posted' then
    raise exception 'actual snapshot % is not posted; cannot compute variance against an unposted figure',
      p_actual_snapshot_id using errcode = 'check_violation';
  end if;

  -- Total CostVariance = posted StandardCost − posted ActualCost (Req 4.1).
  v_total := round(v_std.total_cost - v_act.total_cost, 4);

  -- Price_Variance: Σ (standard rate − actual price) × held-constant standard quantity
  -- (Req 4.2), derived from each snapshot's per-ingredient provenance lines. Matches
  -- key names defensively; an ingredient with no actual price contributes 0 to price.
  v_price := round(coalesce((
    select sum((sl.rate - coalesce(al.price, sl.rate)) * sl.qty)
    from (
      select (e->>'ingredient_ref') as ingredient_ref,
             coalesce((e->>'unit_cost')::numeric, (e->>'rate')::numeric, 0) as rate,
             coalesce((e->>'quantity')::numeric, (e->>'qty')::numeric, 0) as qty
      from jsonb_array_elements(
        case when jsonb_typeof(v_std.provenance->'lines') = 'array'
             then v_std.provenance->'lines' else '[]'::jsonb end
      ) e
    ) sl
    left join (
      select (e->>'ingredient_ref') as ingredient_ref,
             coalesce((e->>'unit_price')::numeric, (e->>'price')::numeric) as price
      from jsonb_array_elements(
        case when jsonb_typeof(v_act.provenance->'lines') = 'array'
             then v_act.provenance->'lines' else '[]'::jsonb end
      ) e
    ) al on al.ingredient_ref = sl.ingredient_ref
  ), 0), 4);

  -- Usage_Yield_Variance is the residual so the components sum EXACTLY to the total
  -- (Req 4.3; cost_variance_components_sum backstops with round(.,4)).
  v_usage := round(v_total - v_price, 4);

  -- Variance_Percent = CostVariance / StandardCost; undefined (null) when StandardCost
  -- is zero rather than dividing by zero (Req 4.4).
  if v_std.total_cost <> 0 then
    v_pct := round(v_total / v_std.total_cost, 4);
  else
    v_pct := null;
  end if;

  -- brand_scope / site_code / period come from the standard snapshot. period is
  -- not-null on cost_variance; fall back to the costing_date month label when absent.
  v_period := coalesce(v_std.period, to_char(v_std.costing_date, 'YYYY-MM'));

  insert into public.cost_variance (standard_snapshot_id, actual_snapshot_id, brand_scope,
    site_code, period, total_variance, price_variance, usage_yield_variance,
    variance_percent, created_by)
  values (p_standard_snapshot_id, p_actual_snapshot_id, v_std.brand_scope,
    v_std.site_code, v_period, v_total, v_price, v_usage, v_pct, v_actor)
  returning id into v_id;

  insert into public.cost_audit_log (event_type, entity_ref, brand_scope, site_code,
    provenance, performed_by, detail)
  values ('variance_computed', v_id, v_std.brand_scope, v_std.site_code,
    jsonb_build_object('standard_snapshot_id', p_standard_snapshot_id,
      'actual_snapshot_id', p_actual_snapshot_id, 'period', v_period),
    v_actor,
    jsonb_build_object('total_variance', v_total, 'price_variance', v_price,
      'usage_yield_variance', v_usage, 'variance_percent', v_pct));

  return v_id;
end;
$$;
