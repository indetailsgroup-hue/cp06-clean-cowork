-- Channel Profitability (Module A15) — Append-only audit guard and posted-snapshot immutability
-- Adds the UPDATE/DELETE guard on the append-only channel_profitability_audit_log and the
-- posted-snapshot immutability guard on profitability_snapshot.
-- A posted ProfitabilitySnapshot is a permanent historical record: DELETE is rejected and any
-- UPDATE that mutates a posted snapshot's frozen fields is rejected (only a no-op set_updated_at
-- touch is allowed). A draft snapshot stays freely recomputable / replaceable.
-- Reuses the shared public.set_updated_at() trigger (attached in 20260609000000); does NOT
-- redefine it.
-- Conventions: lowercase SQL, errcode check_violation, plain plpgsql triggers, public. schema.
-- Applies after 20260609000000 (enums + tables), mirroring the A14 equivalent
-- 20260608000001_costing_audit_immutability.sql.

-- =============================================================================
-- Append-only guard: channel_profitability_audit_log
-- The audit log is append-only; UPDATE and DELETE are rejected (Req 6.2).
-- =============================================================================

create or replace function public.prevent_channel_profitability_audit_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'channel_profitability_audit_log is append-only: % not allowed', tg_op;
end;
$$;

create trigger channel_profitability_audit_log_immutable
  before update or delete on public.channel_profitability_audit_log
  for each row execute function public.prevent_channel_profitability_audit_mutation();

-- =============================================================================
-- Posted-Snapshot Immutability Guard: profitability_snapshot
-- A posted snapshot is a permanent historical record. Reject any DELETE of a posted snapshot,
-- and reject any UPDATE that mutates a posted snapshot's frozen fields. The only legal UPDATE
-- of a posted snapshot is a no-op set_updated_at touch. A draft snapshot remains freely
-- recomputable / replaceable (Req 5.2, 5.3, 5.4, 5.7).
-- =============================================================================

create or replace function public.guard_profitability_snapshot_immutable()
returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'posted' then
      raise exception 'posted profitability snapshots are immutable'
        using errcode = 'check_violation';
    end if;
    return old;
  end if;

  -- UPDATE path
  if old.status = 'posted' then
    -- Allow only the updated_at touch from set_updated_at(); reject every substantive change.
    if new.status is distinct from old.status
       or new.a14_cost_basis is distinct from old.a14_cost_basis
       or new.a14_cost_basis_source is distinct from old.a14_cost_basis_source
       or new.cost_basis is distinct from old.cost_basis
       or new.gross_revenue is distinct from old.gross_revenue
       or new.net_revenue is distinct from old.net_revenue
       or new.channel_fees is distinct from old.channel_fees
       or new.channel_margin is distinct from old.channel_margin
       or new.contribution_margin is distinct from old.contribution_margin
       or new.channel_food_cost_percent is distinct from old.channel_food_cost_percent
       or new.profit_percent is distinct from old.profit_percent
       or new.contribution_percent is distinct from old.contribution_percent
       or new.viability is distinct from old.viability
       or new.provenance is distinct from old.provenance
       or new.menu_item_id is distinct from old.menu_item_id
       or new.recipe_version_id is distinct from old.recipe_version_id
       or new.base_sales_type is distinct from old.base_sales_type
       or new.sub_channel is distinct from old.sub_channel
       or new.costing_date is distinct from old.costing_date
       or new.posted_by is distinct from old.posted_by
       or new.posted_at is distinct from old.posted_at then
      raise exception 'posted profitability snapshots are immutable'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

create trigger profitability_snapshot_immutable
  before update or delete on public.profitability_snapshot
  for each row execute function public.guard_profitability_snapshot_immutable();
