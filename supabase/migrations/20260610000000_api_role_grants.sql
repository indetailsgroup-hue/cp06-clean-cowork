-- API role grants for the public schema (Supabase baseline).
-- =============================================================================
-- WHY THIS MIGRATION EXISTS
-- Migrations applied by the `postgres` role do not, under this project's default
-- privileges, auto-grant table DML to the Supabase API roles (anon / authenticated /
-- service_role). Without an explicit grant, a fresh apply leaves those roles with only
-- TRUNCATE/REFERENCES/TRIGGER on the tables these migrations create, so:
--   * SECURITY INVOKER read RPCs (e.g. get_channel_ranking, resolve_channel_input,
--     the costing/recipe/forecast/ordering/federation/enterprise read RPCs) — which run
--     as the CALLING role — fail with "permission denied for table ..."; and
--   * direct authenticated table reads from the client (e.g. the useChannelInputs hook's
--     `.from('channel_revenue_input').select()`) fail the same way.
-- SECURITY DEFINER write RPCs are unaffected (they run as their owner), which is why the
-- write path worked even without these grants — but the READ path did not.
--
-- This migration makes the grant posture EXPLICIT and PORTABLE so the schema behaves
-- identically regardless of which role applies the migrations or how the target's default
-- privileges are configured. It mirrors the standard Supabase baseline: grant broadly to
-- the API roles and let ROW LEVEL SECURITY govern access. Every table in these modules has
-- RLS enabled with restrictive policies (reads gated `to authenticated`, writes flowing only
-- through SECURITY DEFINER RPCs), so the security model is unchanged — these grants only let
-- RLS be reached instead of failing at the table-privilege layer. On Supabase cloud, where
-- the API roles are already granted, this migration is an idempotent no-op.
-- Applies last (20260610*), after every module migration.
-- =============================================================================

-- Schema usage for the API roles.
grant usage on schema public to anon, authenticated, service_role;

-- Existing objects: grant broadly; ROW LEVEL SECURITY enforces row visibility and the
-- "writes only via SECURITY DEFINER RPC" invariant (no table has an authenticated write
-- policy). service_role additionally bypasses RLS for backend/administrative use.
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
grant all on all routines in schema public to anon, authenticated, service_role;

-- Future objects created in public by the migration role inherit the same posture, so later
-- migrations need not repeat these grants.
alter default privileges for role postgres in schema public
  grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant all on sequences to anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant all on routines to anon, authenticated, service_role;
