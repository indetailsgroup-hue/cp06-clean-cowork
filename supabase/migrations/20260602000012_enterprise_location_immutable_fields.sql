-- Enterprise Structure & Topology (Module A1) — Location Immutable Fields
-- Enforces Requirement 3.4 at the database layer: site_code and location_type
-- cannot be modified after a location is created. location_name, address fields,
-- parent_location_id, and is_active remain mutable.
--
-- Rationale: the locations_governance_all RLS policy grants governance roles
-- full UPDATE on public.locations, so without this guard a direct table update
-- of site_code / location_type would silently succeed. site_code is also an RLS
-- realm boundary consumed by downstream modules (C12), so it must be stable.
--
-- Depends on:
--   20260602000000_enterprise_structure_enums_and_core_tables.sql (locations)

-- =============================================================================
-- Function: prevent_location_immutable_fields
-- Raises if an UPDATE attempts to change site_code or location_type.
-- =============================================================================

create or replace function public.prevent_location_immutable_fields()
returns trigger
language plpgsql as $$
begin
  if new.site_code is distinct from old.site_code then
    raise exception 'site_code is immutable after creation (location %)', old.id
      using errcode = 'check_violation';
  end if;

  if new.location_type is distinct from old.location_type then
    raise exception 'location_type is immutable after creation (location %)', old.id
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

-- =============================================================================
-- Trigger: enterprise_locations_immutable_fields
-- Fires BEFORE UPDATE on public.locations to block changes to immutable columns.
-- Runs ahead of trg_locations_set_updated_at alphabetically is irrelevant — both
-- are BEFORE UPDATE row triggers and this one only validates (and returns NEW).
-- =============================================================================

create trigger enterprise_locations_immutable_fields
  before update on public.locations
  for each row execute function public.prevent_location_immutable_fields();
