-- Channel Profitability (Module A15) — RLS read policies (Finance/Costing gate over the C12 UNION)
-- Enables row level security and adds TO authenticated SELECT read policies on the A15
-- channel-revenue / profitability spine and the append-only channel_profitability_audit_log.
-- The read predicate is the Finance/Costing role gate AND the UNION
-- public.is_governance_role() OR public.has_brand_site_access(brand_scope) — governance
-- overrides branch scope, never an intersection (Req 7.1, 7.2).
--
-- There are NO authenticated INSERT/UPDATE/DELETE policies on any table: every write
-- flows through a SECURITY DEFINER RPC added in later migrations (Req 7.3).
--
-- Reuses C12 helpers (public.is_governance_role(), public.has_site_access(text)), the
-- A14 access helpers (public.is_finance_reader(), public.is_costing_role() — applied in
-- 20260608000002_costing_access_helpers.sql), and the A3 brand-site helper
-- public.has_brand_site_access(uuid) (applied in 20260607000002_recipe_rls.sql) —
-- redefines NONE of them. Unlike A14, A15 ships NO access-helpers migration of its own:
-- its Finance/Costing read gate and Costing write gate are identical to A14's, so it
-- references A14's helpers directly.
-- Conventions: lowercase SQL, public. schema, TO authenticated.
-- Applies after 20260609000001 (audit + immutability guards), mirroring the A14
-- equivalent 20260608000003_costing_rls.sql.

-- =============================================================================
-- RLS read policies — channel-revenue / profitability spine
-- =============================================================================

-- channel_revenue_input: brand-scoped directly.
alter table public.channel_revenue_input enable row level security;
create policy channel_revenue_input_read on public.channel_revenue_input
  for select to authenticated
  using (
    (public.is_finance_reader() or public.is_costing_role())
    and (public.is_governance_role() or public.has_brand_site_access(brand_scope))
  );

-- profitability_snapshot: brand-scoped directly.
alter table public.profitability_snapshot enable row level security;
create policy profitability_snapshot_read on public.profitability_snapshot
  for select to authenticated
  using (
    (public.is_finance_reader() or public.is_costing_role())
    and (public.is_governance_role() or public.has_brand_site_access(brand_scope))
  );

-- =============================================================================
-- RLS read policy — append-only audit log
-- =============================================================================
-- Governance reads all; branch reads entries for site_codes it can access; brand-scoped
-- entries are readable when the principal can access any site under that brand (Req 7.2).
alter table public.channel_profitability_audit_log enable row level security;
create policy channel_profitability_audit_read on public.channel_profitability_audit_log
  for select to authenticated
  using (
    (public.is_finance_reader() or public.is_costing_role())
    and (public.is_governance_role()
         or (site_code is not null and public.has_site_access(site_code))
         or public.has_brand_site_access(brand_scope))
  );
