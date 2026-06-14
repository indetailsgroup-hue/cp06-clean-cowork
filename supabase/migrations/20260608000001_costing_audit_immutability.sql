-- Costing Engine (Module A14) — Append-only audit log and immutability guards
-- Creates the append-only cost_audit_log (with its UPDATE/DELETE guard) and the
-- posted-snapshot immutability guard on cost_snapshot.
-- A posted snapshot is a permanent historical record: DELETE is rejected and any
-- substantive UPDATE of a posted snapshot's cost fields is rejected (only the
-- set_updated_at touch is allowed). A draft snapshot stays freely recomputable.
-- Reuses the shared public.set_updated_at() trigger (defined by A1/C12); does NOT
-- redefine it.
-- Conventions: lowercase SQL, errcode check_violation, plain plpgsql triggers,
-- public. schema, timezone('utc', now()) defaults, gen_random_uuid() PKs.
-- Applies after 20260608000000 (enums + tables).

-- =============================================================================
-- Table: cost_audit_log (append-only)
-- =============================================================================

create table public.cost_audit_log (
  id uuid primary key default gen_random_uuid(),
  event_type public.cost_event_type not null,
  entity_ref uuid not null,                        -- cost_rate / cost_snapshot / variance / adjustment reference
  brand_scope uuid not null,
  site_code text,
  provenance jsonb not null default '{}'::jsonb,   -- the cost figure's full provenance (Req 9.1, 9.3)
  performed_by text not null,                      -- resolve_actor()
  performed_at timestamptz not null default timezone('utc', now()),
  detail jsonb not null default '{}'::jsonb         -- trigger + delta for retro events (Req 9.3)
);

create or replace function public.prevent_cost_audit_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'cost_audit_log is append-only: % not allowed', tg_op;
end;
$$;

create trigger cost_audit_log_immutable
  before update or delete on public.cost_audit_log
  for each row execute function public.prevent_cost_audit_mutation();

create index idx_cost_audit_event on public.cost_audit_log(event_type);
create index idx_cost_audit_entity on public.cost_audit_log(entity_ref);
create index idx_cost_audit_brand on public.cost_audit_log(brand_scope);
create index idx_cost_audit_site on public.cost_audit_log(site_code);
create index idx_cost_audit_performed_by on public.cost_audit_log(performed_by);
create index idx_cost_audit_performed_at on public.cost_audit_log(performed_at);

-- =============================================================================
-- Posted-Snapshot Immutability Guard
-- =============================================================================

-- A posted snapshot is a permanent historical record. Reject any UPDATE that mutates a posted
-- snapshot's cost fields, and reject any DELETE of a posted snapshot. The only legal UPDATE is the
-- draft -> posted transition itself (performed by post_snapshot) (Req 7.1, 7.2, 7.4).
create or replace function public.guard_cost_snapshot_immutable()
returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'posted' then
      raise exception 'posted snapshots are immutable and cannot be deleted'
        using errcode = 'check_violation';
    end if;
    return old;
  end if;

  -- UPDATE path
  if old.status = 'posted' then
    -- Allow only the updated_at touch from set_updated_at(); reject every substantive change.
    if new.status is distinct from old.status
       or new.total_cost is distinct from old.total_cost
       or new.unit_cost is distinct from old.unit_cost
       or new.provenance is distinct from old.provenance
       or new.recipe_version_id is distinct from old.recipe_version_id
       or new.sales_type is distinct from old.sales_type
       or new.costing_date is distinct from old.costing_date
       or new.period is distinct from old.period then
      raise exception 'posted snapshots are immutable'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

create trigger cost_snapshot_immutable
  before update or delete on public.cost_snapshot
  for each row execute function public.guard_cost_snapshot_immutable();
