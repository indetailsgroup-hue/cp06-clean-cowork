-- Costing Engine (A14) — RLS read policies (Finance/Costing gate over the C12 UNION)
-- Enables row level security and adds TO authenticated SELECT read policies on the A14
-- cost-data spine and the append-only cost_audit_log. The read predicate is the
-- Finance/Costing role gate AND the UNION public.is_governance_role() OR
-- public.has_brand_site_access(brand_scope) — governance overrides branch scope, never
-- an intersection (Req 10.1, 10.2).
--
-- There are NO authenticated INSERT/UPDATE/DELETE policies on any table: every write
-- flows through a SECURITY DEFINER RPC added in later migrations.
--
-- Reuses C12 helpers (public.is_governance_role(), public.has_site_access(text)), the
-- A14 access helpers (public.is_finance_reader(), public.is_costing_role() — applied in
-- 20260608000002_costing_access_helpers.sql), and the A3 brand-site helper
-- public.has_brand_site_access(uuid) (applied in 20260607000002_recipe_rls.sql) —
-- redefines NONE of them. Conventions: lowercase SQL, public. schema, TO authenticated.

-- =============================================================================
-- RLS read policies — cost-data spine
-- =============================================================================

-- cost_rate: brand-scoped directly.
alter table public.cost_rate enable row level security;
create policy cost_rate_read on public.cost_rate
  for select to authenticated
  using (
    (public.is_finance_reader() or public.is_costing_role())
    and (public.is_governance_role() or public.has_brand_site_access(brand_scope))
  );

-- actual_purchase_price: brand-scoped directly (A11 upgrade-point input seam).
alter table public.actual_purchase_price enable row level security;
create policy actual_purchase_price_read on public.actual_purchase_price
  for select to authenticated
  using (
    (public.is_finance_reader() or public.is_costing_role())
    and (public.is_governance_role() or public.has_brand_site_access(brand_scope))
  );

-- cost_snapshot: brand-scoped directly.
alter table public.cost_snapshot enable row level security;
create policy cost_snapshot_read on public.cost_snapshot
  for select to authenticated
  using (
    (public.is_finance_reader() or public.is_costing_role())
    and (public.is_governance_role() or public.has_brand_site_access(brand_scope))
  );

-- batch_cost_snapshot: no direct brand_scope — resolve brand via the owning cost_snapshot.
alter table public.batch_cost_snapshot enable row level security;
create policy batch_cost_snapshot_read on public.batch_cost_snapshot
  for select to authenticated
  using (
    (public.is_finance_reader() or public.is_costing_role())
    and exists (
      select 1 from public.cost_snapshot cs
       where cs.id = cost_snapshot_id
         and (public.is_governance_role() or public.has_brand_site_access(cs.brand_scope))
    )
  );

-- cost_variance: brand-scoped directly.
alter table public.cost_variance enable row level security;
create policy cost_variance_read on public.cost_variance
  for select to authenticated
  using (
    (public.is_finance_reader() or public.is_costing_role())
    and (public.is_governance_role() or public.has_brand_site_access(brand_scope))
  );

-- retroactive_adjustment: no direct brand_scope — resolve brand via the original cost_snapshot.
alter table public.retroactive_adjustment enable row level security;
create policy retroactive_adjustment_read on public.retroactive_adjustment
  for select to authenticated
  using (
    (public.is_finance_reader() or public.is_costing_role())
    and exists (
      select 1 from public.cost_snapshot cs
       where cs.id = original_snapshot_id
         and (public.is_governance_role() or public.has_brand_site_access(cs.brand_scope))
    )
  );

-- =============================================================================
-- RLS read policy — append-only audit log
-- =============================================================================
-- Governance reads all; branch reads entries for site_codes it can access; brand-scoped
-- entries are readable when the principal can access any site under that brand (Req 10.2).
alter table public.cost_audit_log enable row level security;
create policy cost_audit_read on public.cost_audit_log
  for select to authenticated
  using (
    (public.is_finance_reader() or public.is_costing_role())
    and (public.is_governance_role()
         or (site_code is not null and public.has_site_access(site_code))
         or public.has_brand_site_access(brand_scope))
  );
