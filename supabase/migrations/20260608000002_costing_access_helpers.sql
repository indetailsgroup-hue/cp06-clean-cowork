-- Costing Engine (A14) — Module access-control helpers
-- Composition over existing C12 helpers (has_any_app_role, is_governance_role).
-- Redefines NONE of the C12 helpers; these are thin compositions only.
-- Applied BEFORE the RLS migration (20260608000003) so the RLS policies that
-- reference is_finance_reader() / is_costing_role() resolve on a fresh replay.

-- Finance_Role: read cost data and compute/read variance (finance + admin) (Req 10.1).
create or replace function public.is_finance_reader()
returns boolean language sql stable as $$
  select public.has_any_app_role(array['finance', 'admin']);
$$;

-- Costing_Role: compute and post StandardCost/ActualCost, create cost rates (Req 10.3, 10.4).
create or replace function public.is_costing_role()
returns boolean language sql stable as $$
  select public.has_any_app_role(array['finance', 'operations', 'admin']);
$$;

-- Approval_Role: approve a Retroactive_Adjustment — the A16 governance seam (Req 8.6, 10.5).
create or replace function public.is_approval_role()
returns boolean language sql stable as $$
  select public.is_governance_role();
$$;
