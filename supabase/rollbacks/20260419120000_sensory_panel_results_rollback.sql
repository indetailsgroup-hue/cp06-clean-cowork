-- 20260419120000_sensory_panel_results_rollback.sql
-- ============================================================================
-- MANUAL / OUT-OF-BAND ROLLBACK SCRIPT — NOT A MIGRATION.
--
-- Relocated out of supabase/migrations/ on 2026-06-02: keeping it in the
-- migrations directory (a) created a duplicate migration version with
-- 20260419120000_sensory_panel_results.sql, breaking `supabase db reset`
-- project-wide (schema_migrations PK violation), and (b) would have DROPPED
-- the sensory_panel_results table on every reset, immediately undoing the
-- forward migration. This file is a manual, signed-off operation only.
--
-- To apply manually (only with sign-off, after archiving per retention rules):
--   psql "$DATABASE_URL" -f supabase/rollbacks/20260419120000_sensory_panel_results_rollback.sql
-- ----------------------------------------------------------------------------
-- Reverses 20260419120000_sensory_panel_results.sql.
-- SAFE ONLY IF no data has been written since the forward migration applied
-- (panel results are immutable audit-trail data — dropping them after go-live
-- would violate Thai FDA GMP 420 5-year retention).
--
-- Order (reverse of forward):
--   1. policies          (depend on table)
--   2. trigger           (depends on table)
--   3. trigger function  (depends on nothing table-side once trigger is gone)
--   4. indexes           (auto-dropped with table but explicit for clarity)
--   5. table             (cascade removes any remaining dependents)
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Policies
-- ---------------------------------------------------------------------------
drop policy if exists sensory_panel_results_select_authenticated
  on public.sensory_panel_results;
drop policy if exists sensory_panel_results_insert_food_science
  on public.sensory_panel_results;
drop policy if exists sensory_panel_results_update_signoff
  on public.sensory_panel_results;

-- ---------------------------------------------------------------------------
-- 2. Trigger
-- ---------------------------------------------------------------------------
drop trigger if exists sensory_panel_results_updated_at_trg
  on public.sensory_panel_results;

-- ---------------------------------------------------------------------------
-- 3. Trigger function
-- ---------------------------------------------------------------------------
drop function if exists public.sensory_panel_results_set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. Indexes (explicit; `drop table ... cascade` would handle them too)
-- ---------------------------------------------------------------------------
drop index if exists public.sensory_panel_results_production_binding_idx;
drop index if exists public.sensory_panel_results_session_date_idx;
drop index if exists public.sensory_panel_results_cp_series_idx;

-- ---------------------------------------------------------------------------
-- 5. Table
-- ---------------------------------------------------------------------------
-- Guard (data-integrity-M3): refuse to drop the audit table if any rows exist.
-- Thai FDA GMP 420 mandates 5-year immutable retention; dropping a populated
-- audit table is an out-of-band, signed-off operation, not an automated rollback.
-- Operators intending to drop a populated table must archive first (pg_dump or
-- snapshot into public.sensory_panel_results_archive_YYYYMMDD) and then comment
-- out this guard in a one-off manual rollback copy — never remove it here.
do $$
begin
  if to_regclass('public.sensory_panel_results') is not null
     and exists (select 1 from public.sensory_panel_results limit 1) then
    raise exception using
      errcode = 'P0001',
      message = 'Refusing to drop sensory_panel_results — table has rows. '
             || 'Archive first (Thai FDA GMP 420 5-year retention) before rollback.';
  end if;
end $$;

drop table if exists public.sensory_panel_results cascade;

commit;
