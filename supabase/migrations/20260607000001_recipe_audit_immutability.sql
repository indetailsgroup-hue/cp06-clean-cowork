-- Recipe / BOM Management (Module A3) — Append-only audit log and immutability guards
-- Creates the append-only recipe_audit_log (rejects UPDATE/DELETE by trigger) and
-- the two immutability guards: published/archived recipe_version rows are frozen,
-- and bom_line rows are writable only while the owning version is draft.
-- Builds on 20260607000000 (enums + tables incl. recipe_version, bom_line).
-- Conventions: lowercase SQL, named constraints, public. schema,
-- timezone('utc', now()) defaults, gen_random_uuid() PKs, errcode check_violation.

-- =============================================================================
-- Table: recipe_audit_log (append-only)
-- Retention is a minimum of 3 years (Req 12.6); no purge path exists in this module.
-- =============================================================================

create table public.recipe_audit_log (
  id uuid primary key default gen_random_uuid(),
  event_type public.recipe_event_type not null,
  entity_ref uuid not null,                        -- recipe / recipe_version / bom_line / menu reference
  brand_scope uuid not null,
  site_code text,                                  -- nullable: most recipe events are brand-scoped
  performed_by text not null,
  performed_at timestamptz not null default timezone('utc', now()),
  before_state jsonb,                              -- draft-edit / variant-change before (Req 12.4)
  after_state jsonb,                               -- draft-edit / variant-change after (Req 12.4)
  detail jsonb not null default '{}'::jsonb        -- publish: version_number, effective_date, readiness (Req 12.3)
);

-- Append-only enforcement: reject UPDATE/DELETE at the database level (Req 12.2).
create or replace function public.prevent_recipe_audit_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'recipe_audit_log is append-only: % not allowed', tg_op;
end;
$$;

create trigger recipe_audit_log_immutable
  before update or delete on public.recipe_audit_log
  for each row execute function public.prevent_recipe_audit_mutation();

create index idx_recipe_audit_event on public.recipe_audit_log(event_type);
create index idx_recipe_audit_entity on public.recipe_audit_log(entity_ref);
create index idx_recipe_audit_brand on public.recipe_audit_log(brand_scope);
create index idx_recipe_audit_site on public.recipe_audit_log(site_code);
create index idx_recipe_audit_performed_by on public.recipe_audit_log(performed_by);
create index idx_recipe_audit_performed_at on public.recipe_audit_log(performed_at);

-- =============================================================================
-- Immutability Guard (published/archived versions are frozen)
-- =============================================================================

-- Reject any edit to yield / metadata of a non-draft version (Req 2.4, P1).
create or replace function public.guard_recipe_version_immutable()
returns trigger language plpgsql as $$
begin
  if old.status in ('published', 'archived')
     and (new.yield_qty is distinct from old.yield_qty
          or new.yield_uom is distinct from old.yield_uom) then
    raise exception 'published versions are immutable' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger recipe_version_immutable
  before update on public.recipe_version
  for each row execute function public.guard_recipe_version_immutable();

-- BOM lines may be written only while the owning version is draft (Req 2.2, 2.4).
create or replace function public.guard_bom_line_draft_only()
returns trigger language plpgsql as $$
declare v_status public.version_status;
begin
  select status into v_status from public.recipe_version
    where id = coalesce(new.recipe_version_id, old.recipe_version_id);
  if v_status <> 'draft' then
    raise exception 'published versions are immutable' using errcode = 'check_violation';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger bom_line_draft_only
  before insert or update or delete on public.bom_line
  for each row execute function public.guard_bom_line_draft_only();
