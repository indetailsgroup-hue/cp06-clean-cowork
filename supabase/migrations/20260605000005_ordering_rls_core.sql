-- AI Predictive Ordering (Predictive_Ordering_Engine) — RLS: core ordering tables
-- Enables row level security on the ordering core tables and creates site-scoped
-- read policies. All policies are gated `to authenticated` and reuse the existing
-- C12 helpers public.is_governance_role() and public.has_site_access(). Governance
-- roles read every site; Branch roles read only the site_codes for which
-- has_site_access() returns true (Req 12.1, 12.2, 12.3).
--
-- There are NO authenticated INSERT/UPDATE/DELETE policies on any of these tables:
-- every write flows through a SECURITY DEFINER RPC that re-checks the caller and
-- resolves the actor via public.resolve_actor() (Req 12.5). With RLS enabled and no
-- write policy, authenticated clients cannot mutate these tables directly.
--
-- Reuses C12: public.is_governance_role(), public.has_site_access(text) (Req 12.4)
-- — does not redefine the auth model.
-- Depends on:
--   20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql (has_site_access)
--   20260603000000_federation_enums_roles_capability.sql (is_governance_role)
--   20260605000001_ordering_session_and_purchase_orders.sql (ordering_session, purchase_order, purchase_order_line)
--   20260605000002_on_hand_adjustment.sql (on_hand_adjustment)
--   20260605000003_po_audit_log.sql (po_audit_log)
-- Covers Requirements: 12.1, 12.2, 12.3, 12.4, 14.5

-- =============================================================================
-- RLS: ordering_session
-- Branch roles read their own site_codes; governance roles read all.
-- No authenticated write policy — writes flow only through SECURITY DEFINER RPCs.
-- =============================================================================

alter table public.ordering_session enable row level security;

create policy ordering_session_read on public.ordering_session
  for select
  to authenticated
  using (
    public.is_governance_role()
    or public.has_site_access(ordering_session.site_code)
  );

-- =============================================================================
-- RLS: purchase_order
-- Branch roles read their own site_codes; governance roles read all.
-- No authenticated write policy — writes flow only through SECURITY DEFINER RPCs.
-- =============================================================================

alter table public.purchase_order enable row level security;

create policy purchase_order_read on public.purchase_order
  for select
  to authenticated
  using (
    public.is_governance_role()
    or public.has_site_access(purchase_order.site_code)
  );

-- =============================================================================
-- RLS: purchase_order_line
-- Visible when the parent purchase_order is visible to the caller. Scoped via an
-- EXISTS sub-query on the parent's site_code so line visibility always tracks the
-- parent PO's visibility rule (Req 12.1, 12.2, 12.3).
-- No authenticated write policy — writes flow only through SECURITY DEFINER RPCs.
-- =============================================================================

alter table public.purchase_order_line enable row level security;

create policy purchase_order_line_read on public.purchase_order_line
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.purchase_order po
      where po.id = purchase_order_line.purchase_order_id
        and (
          public.is_governance_role()
          or public.has_site_access(po.site_code)
        )
    )
  );

-- =============================================================================
-- RLS: on_hand_adjustment
-- Branch roles read their own site_codes; governance roles read all.
-- On-hand adjustments are session-scoped and carry their own site_code.
-- No authenticated write policy — writes flow only through SECURITY DEFINER RPCs.
-- =============================================================================

alter table public.on_hand_adjustment enable row level security;

create policy on_hand_adjustment_read on public.on_hand_adjustment
  for select
  to authenticated
  using (
    public.is_governance_role()
    or public.has_site_access(on_hand_adjustment.site_code)
  );

-- =============================================================================
-- RLS: po_audit_log (append-only)
-- Branch roles read their own site_codes; governance roles read all. Backs the
-- filterable, RLS-scoped audit view (Req 14.5). Audit entries are appended by the
-- SECURITY DEFINER RPCs only and the table rejects UPDATE/DELETE at the trigger
-- level. No authenticated write policy.
-- =============================================================================

alter table public.po_audit_log enable row level security;

create policy po_audit_log_read on public.po_audit_log
  for select
  to authenticated
  using (
    public.is_governance_role()
    or public.has_site_access(po_audit_log.site_code)
  );
