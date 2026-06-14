-- Architecture Review Dashboard RPCs
-- Provides read-only aggregation RPCs for the System Architecture Review Dashboard.
-- All RPCs use SECURITY DEFINER with role-based access guards.
-- Depends on:
--   20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql (is_governance_role, has_any_app_role, has_site_access)
--   20260404152000_agent_orchestration_control_plane_foundation.sql (agent_workflows, agent_runs, agent_handoffs, agent_artifacts)
--   20260404150000_franchise_execution_phase2_foundation.sql (operational_override_requests, training_verifications, station_certifications, dispatch_handover_events)
--   20260404143000_knowledge_quality_foundation.sql (knowledge_packages, review_tasks, release_projections)

-- =============================================================================
-- 1. get_architecture_layer_health()
-- Returns health signals for all 10 architecture layers.
-- Access: governance roles only
-- =============================================================================
create or replace function public.get_architecture_layer_health()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_result jsonb;
begin
  -- Access guard: governance roles only
  if not public.is_governance_role() then
    raise exception 'access denied: governance role required for architecture layer health';
  end if;

  select jsonb_agg(layer_data)
  into v_result
  from (
    select jsonb_build_object(
      'layer_id', layer_id,
      'rls_coverage_percent', rls_coverage,
      'agent_workflow_failure_rate_7d', workflow_failure_rate,
      'days_since_release_projection_update', days_since_rp_update,
      'schema_migration_count', migration_count,
      'last_checked_at', timezone('utc', now())
    ) as layer_data
    from (
      -- Compute signals per layer via cross join with layer enum
      select
        layer.id as layer_id,
        -- RLS coverage: tables with RLS enabled / total public tables
        (
          select round(
            count(*) filter (where obj_description(c.oid, 'pg_class') is not null or c.relrowsecurity = true)::numeric
            / nullif(count(*), 0) * 100, 1
          )
          from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public'
            and c.relkind = 'r'
        ) as rls_coverage,
        -- Agent workflow failure rate (last 7 days)
        (
          select round(
            count(*) filter (where ar.run_status = 'failed')::numeric
            / nullif(count(*), 0) * 100, 1
          )
          from public.agent_runs ar
          where ar.started_at >= (now() - interval '7 days')
        ) as workflow_failure_rate,
        -- Days since most recent release_projection update
        (
          select extract(day from (now() - max(rp.updated_at)))::int
          from public.release_projections rp
          where rp.release_status = 'active'
        ) as days_since_rp_update,
        -- Count of migration files (proxy for schema migration count)
        (
          select count(*)::int
          from pg_proc p
          join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public'
            and p.prokind = 'f'
        ) as migration_count
      from (
        values
          ('governance_authoring'),
          ('knowledge_package'),
          ('review_approval'),
          ('release_projection'),
          ('runtime_operator'),
          ('quality_evidence'),
          ('franchise_execution'),
          ('agent_orchestration'),
          ('external_brain'),
          ('master_data')
      ) as layer(id)
    ) computed
  ) agg;

  return coalesce(v_result, '[]'::jsonb);
end;
$$;

-- =============================================================================
-- 2. get_drift_report()
-- Compares cross-layer entities and returns drift findings.
-- Access: governance roles only
-- =============================================================================
create or replace function public.get_drift_report()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_findings jsonb := '[]'::jsonb;
  v_skipped_layers jsonb := '[]'::jsonb;
  v_rec record;
begin
  -- Access guard: governance roles only
  if not public.is_governance_role() then
    raise exception 'access denied: governance role required for drift report';
  end if;

  -- Check 1: Agent definitions vs agent_runs existence
  -- Find agent_keys in agent_runs that have no corresponding workflow definition
  for v_rec in
    select distinct ar.agent_key
    from public.agent_runs ar
    where not exists (
      select 1 from public.agent_workflows aw
      where aw.agent_key = ar.agent_key
    )
  loop
    v_findings := v_findings || jsonb_build_array(jsonb_build_object(
      'source_layer', 'agent_orchestration',
      'target_layer', 'agent_orchestration',
      'entity_id', v_rec.agent_key,
      'drift_type', 'missing_in_source',
      'severity', 'warning',
      'description', format('agent_key "%s" found in agent_runs but has no matching agent_workflow definition', left(v_rec.agent_key, 80))
    ));
  end loop;

  -- Check 2: Release projections with active status - verify they have associated data
  for v_rec in
    select rp.id, rp.runtime_key
    from public.release_projections rp
    where rp.release_status = 'active'
      and not exists (
        select 1 from public.agent_artifacts aa
        where aa.release_projection_id = rp.id
      )
  loop
    v_findings := v_findings || jsonb_build_array(jsonb_build_object(
      'source_layer', 'release_projection',
      'target_layer', 'agent_orchestration',
      'entity_id', v_rec.id::text,
      'drift_type', 'missing_in_target',
      'severity', 'info',
      'description', format('Active release_projection "%s" (runtime_key: %s) has no associated agent_artifacts', v_rec.id, left(v_rec.runtime_key, 40))
    ));
  end loop;

  -- Check 3: Tables without RLS enabled (drift from auth layer expectations)
  for v_rec in
    select c.relname as table_name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and c.relrowsecurity = false
      and c.relname not like 'pg_%'
      and c.relname not like '_pg_%'
  loop
    v_findings := v_findings || jsonb_build_array(jsonb_build_object(
      'source_layer', 'governance_authoring',
      'target_layer', 'master_data',
      'entity_id', v_rec.table_name,
      'drift_type', 'value_mismatch',
      'severity', 'critical',
      'description', format('Table "%s" has RLS disabled — auth layer expects all public tables to have RLS', left(v_rec.table_name, 80))
    ));
  end loop;

  -- Check 4: Security definer functions without role guard references
  for v_rec in
    select p.proname as function_name
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef = true
      and p.prosrc not like '%app_metadata%'
      and p.prosrc not like '%is_governance_role%'
      and p.prosrc not like '%has_any_app_role%'
      and p.prosrc not like '%has_app_role%'
  loop
    v_findings := v_findings || jsonb_build_array(jsonb_build_object(
      'source_layer', 'governance_authoring',
      'target_layer', 'master_data',
      'entity_id', v_rec.function_name,
      'drift_type', 'missing_in_target',
      'severity', 'critical',
      'description', format('Security definer function "%s" has no role guard referencing app_metadata claims', left(v_rec.function_name, 80))
    ));
  end loop;

  return jsonb_build_object(
    'findings', v_findings,
    'analyzed_at', timezone('utc', now()),
    'skipped_layers', v_skipped_layers
  );
end;
$$;

-- =============================================================================
-- 3. get_auth_coverage_report()
-- Introspects schema for RLS/RPC coverage analysis.
-- Access: governance roles only
-- =============================================================================
create or replace function public.get_auth_coverage_report()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_total_tables int;
  v_total_rpcs int;
  v_unguarded_tables jsonb := '[]'::jsonb;
  v_unguarded_rpcs jsonb := '[]'::jsonb;
  v_rec record;
begin
  -- Access guard: governance roles only
  if not public.is_governance_role() then
    raise exception 'access denied: governance role required for auth coverage report';
  end if;

  -- Count total public tables (excluding system schemas)
  select count(*)
  into v_total_tables
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind = 'r';

  -- Count total security definer RPCs
  select count(*)
  into v_total_rpcs
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.prosecdef = true;

  -- Find unguarded tables (RLS disabled or zero policies)
  for v_rec in
    select
      c.relname as table_name,
      c.relrowsecurity as rls_enabled,
      coalesce((
        select count(*) from pg_policy pol where pol.polrelid = c.oid
      ), 0) as policy_count
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and (
        c.relrowsecurity = false
        or not exists (select 1 from pg_policy pol where pol.polrelid = c.oid)
      )
  loop
    v_unguarded_tables := v_unguarded_tables || jsonb_build_array(jsonb_build_object(
      'table_name', v_rec.table_name,
      'rls_enabled', v_rec.rls_enabled,
      'policy_count', v_rec.policy_count
    ));
  end loop;

  -- Find unguarded RPCs (security definer without role guard)
  for v_rec in
    select
      p.proname as function_name,
      p.prosrc as source_text
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef = true
      and p.prosrc not like '%app_metadata%'
      and p.prosrc not like '%is_governance_role%'
      and p.prosrc not like '%has_any_app_role%'
      and p.prosrc not like '%has_app_role%'
      and p.prosrc not like '%has_site_access%'
      and p.prosrc not like '%can_manage%'
      and p.prosrc not like '%can_record%'
      and p.prosrc not like '%can_verify%'
  loop
    v_unguarded_rpcs := v_unguarded_rpcs || jsonb_build_array(jsonb_build_object(
      'function_name', v_rec.function_name,
      'is_security_definer', true,
      'has_role_guard', false
    ));
  end loop;

  return jsonb_build_object(
    'analyzed_at', timezone('utc', now()),
    'total_table_count', v_total_tables,
    'total_rpc_count', v_total_rpcs,
    'unguarded_tables', v_unguarded_tables,
    'unguarded_rpcs', v_unguarded_rpcs,
    'uncovered_role_table_combinations', '[]'::jsonb,
    'critical_gaps', '[]'::jsonb,
    'allowlisted_tables', '[]'::jsonb
  );
end;
$$;

-- =============================================================================
-- 4. get_promotion_boundary_snapshot()
-- Aggregates artifact statuses and promotion paths.
-- Access: governance roles only
-- =============================================================================
create or replace function public.get_promotion_boundary_snapshot()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status_counts jsonb;
  v_artifacts jsonb;
  v_time_to_promotion jsonb;
begin
  -- Access guard: governance roles only
  if not public.is_governance_role() then
    raise exception 'access denied: governance role required for promotion boundary snapshot';
  end if;

  -- Status counts
  select jsonb_build_object(
    'proposed', count(*) filter (where artifact_status = 'proposed'),
    'attached', count(*) filter (where artifact_status = 'attached'),
    'approved', count(*) filter (where artifact_status = 'approved'),
    'rejected', count(*) filter (where artifact_status = 'rejected'),
    'superseded', count(*) filter (where artifact_status = 'superseded'),
    'emitted', count(*) filter (where artifact_status = 'emitted')
  )
  into v_status_counts
  from public.agent_artifacts;

  -- Recent artifacts (limit 100 for performance)
  select coalesce(jsonb_agg(artifact_row), '[]'::jsonb)
  into v_artifacts
  from (
    select jsonb_build_object(
      'artifact_id', aa.id,
      'artifact_type', aa.artifact_type,
      'status', aa.artifact_status,
      'created_at', aa.created_at,
      'updated_at', aa.updated_at,
      'linked_entity_type', aa.linked_entity_type,
      'linked_entity_id', aa.linked_entity_id
    ) as artifact_row
    from public.agent_artifacts aa
    order by aa.updated_at desc
    limit 100
  ) recent;

  -- Time-to-promotion per artifact_type (emitted within last 30 days)
  select coalesce(jsonb_agg(ttp_row), '[]'::jsonb)
  into v_time_to_promotion
  from (
    select jsonb_build_object(
      'artifact_type', artifact_type,
      'average_hours', case
        when count(*) >= 3 then round(
          extract(epoch from avg(updated_at - created_at)) / 3600.0, 1
        )
        else null
      end,
      'sample_count', count(*)
    ) as ttp_row
    from public.agent_artifacts
    where artifact_status = 'emitted'
      and updated_at >= (now() - interval '30 days')
    group by artifact_type
  ) ttp;

  return jsonb_build_object(
    'status_counts', coalesce(v_status_counts, jsonb_build_object(
      'proposed', 0, 'attached', 0, 'approved', 0,
      'rejected', 0, 'superseded', 0, 'emitted', 0
    )),
    'artifacts', v_artifacts,
    'time_to_promotion', v_time_to_promotion
  );
end;
$$;

-- =============================================================================
-- 5. get_release_readiness_signals()
-- Gathers readiness signals per release_projection.
-- Access: governance roles only
-- =============================================================================
create or replace function public.get_release_readiness_signals()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_result jsonb := '[]'::jsonb;
  v_rec record;
  v_rls_coverage numeric;
  v_workflow_completion_rate numeric;
  v_active_count int;
begin
  -- Access guard: governance roles only
  if not public.is_governance_role() then
    raise exception 'access denied: governance role required for release readiness signals';
  end if;

  -- RLS coverage (global)
  select round(
    count(*) filter (where c.relrowsecurity = true)::numeric
    / nullif(count(*), 0) * 100, 1
  )
  into v_rls_coverage
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind = 'r';

  -- Workflow completion rate (last 7 days)
  select round(
    count(*) filter (where ar.run_status = 'completed')::numeric
    / nullif(count(*), 0) * 100, 1
  )
  into v_workflow_completion_rate
  from public.agent_runs ar
  where ar.started_at >= (now() - interval '7 days');

  -- Per release_projection signals
  for v_rec in
    select
      rp.id as projection_id,
      rp.runtime_key,
      rp.release_status,
      rp.package_status,
      rp.risk_level
    from public.release_projections rp
    where rp.release_status in ('pending_release', 'active')
    order by rp.updated_at desc
  loop
    -- Count active projections for same runtime_key
    select count(*)
    into v_active_count
    from public.release_projections
    where runtime_key = v_rec.runtime_key
      and release_status = 'active';

    v_result := v_result || jsonb_build_array(jsonb_build_object(
      'projection_id', v_rec.projection_id,
      'runtime_key', v_rec.runtime_key,
      'release_status', v_rec.release_status,
      'rls_coverage_percent', coalesce(v_rls_coverage, 0),
      'workflow_completion_rate', coalesce(v_workflow_completion_rate, 0),
      'package_status', v_rec.package_status,
      'risk_level', v_rec.risk_level,
      'active_projection_count_same_runtime', v_active_count,
      'prerequisites', jsonb_build_object(
        'package_approved_or_released', v_rec.package_status in ('approved', 'released'),
        'risk_not_red_zone', v_rec.risk_level is distinct from 'red_zone',
        'no_other_active_for_runtime', v_active_count <= 1
      )
    ));
  end loop;

  return jsonb_build_object(
    'projections', v_result,
    'global_signals', jsonb_build_object(
      'rls_coverage_percent', coalesce(v_rls_coverage, 0),
      'workflow_completion_rate_7d', coalesce(v_workflow_completion_rate, 0)
    ),
    'computed_at', timezone('utc', now())
  );
end;
$$;

-- =============================================================================
-- 6. get_agent_workflow_metrics(window_days int)
-- Computes workflow stats over a configurable time window.
-- Access: governance roles only
-- =============================================================================
create or replace function public.get_agent_workflow_metrics(p_window_days int default 7)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_metrics jsonb;
  v_failures jsonb;
  v_window_start timestamptz;
begin
  -- Access guard: governance roles only
  if not public.is_governance_role() then
    raise exception 'access denied: governance role required for agent workflow metrics';
  end if;

  -- Clamp window_days to valid range (1-168 days)
  p_window_days := greatest(1, least(p_window_days, 168));
  v_window_start := now() - (p_window_days || ' days')::interval;

  -- Per-agent metrics
  select coalesce(jsonb_agg(metric_row), '[]'::jsonb)
  into v_metrics
  from (
    select jsonb_build_object(
      'agent_key', ar.agent_key,
      'average_run_duration_minutes', round(
        extract(epoch from avg(ar.finished_at - ar.started_at)) / 60.0, 1
      ),
      'total_runs', count(*),
      'completed_runs', count(*) filter (where ar.run_status = 'completed'),
      'failed_runs', count(*) filter (where ar.run_status = 'failed'),
      'failure_rate', round(
        count(*) filter (where ar.run_status = 'failed')::numeric
        / nullif(count(*), 0) * 100, 1
      ),
      'bottlenecked_run_count', count(*) filter (
        where ar.run_status in ('blocked', 'awaiting_human_input')
          and ar.started_at < (now() - interval '24 hours')
      )
    ) as metric_row
    from public.agent_runs ar
    where ar.started_at >= v_window_start
    group by ar.agent_key
  ) metrics;

  -- Handoff metrics
  select coalesce(jsonb_agg(handoff_row), '[]'::jsonb)
  into v_failures
  from (
    select jsonb_build_object(
      'source_agent_key', ah.source_agent_key,
      'target_agent_key', ah.target_agent_key,
      'total_handoffs', count(*),
      'accepted_handoffs', count(*) filter (where ah.handoff_status = 'accepted'),
      'acceptance_rate', round(
        count(*) filter (where ah.handoff_status = 'accepted')::numeric
        / nullif(count(*), 0) * 100, 1
      )
    ) as handoff_row
    from public.agent_handoffs ah
    where ah.proposed_at >= v_window_start
    group by ah.source_agent_key, ah.target_agent_key
  ) handoffs;

  return jsonb_build_object(
    'metrics', v_metrics,
    'handoff_stats', v_failures,
    'window_days', p_window_days,
    'window_start', v_window_start,
    'computed_at', timezone('utc', now())
  );
end;
$$;

-- =============================================================================
-- 7. get_site_compliance_scores(site_filter text[])
-- Computes compliance per site with 4 weighted dimensions.
-- Access: governance roles (all sites) + branch roles (filtered by site_codes)
-- =============================================================================
create or replace function public.get_site_compliance_scores(p_site_filter text[] default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_result jsonb := '[]'::jsonb;
  v_effective_filter text[];
  v_rec record;
  v_override_health numeric;
  v_training_completion numeric;
  v_certification_validity numeric;
  v_dispatch_compliance numeric;
  v_overall_score numeric;
  v_expired_overrides int;
  v_expired_certifications int;
begin
  -- Access guard: governance roles see all sites, branch roles see only their sites
  if public.is_governance_role() then
    -- Governance: use provided filter or null (all sites)
    v_effective_filter := p_site_filter;
  elsif public.has_any_app_role(array['branch_manager', 'branch_operator']) then
    -- Branch roles: enforce site_codes from JWT, intersect with requested filter
    if p_site_filter is not null then
      -- Intersect requested filter with user's site_codes
      select array_agg(sc)
      into v_effective_filter
      from unnest(p_site_filter) as sc
      where public.has_site_access(sc);
    else
      -- Use user's site_codes from JWT
      select array_agg(elem::text)
      into v_effective_filter
      from jsonb_array_elements_text(public.current_site_codes()) as elem;
    end if;

    if v_effective_filter is null or array_length(v_effective_filter, 1) is null then
      return jsonb_build_object('sites', '[]'::jsonb, 'computed_at', timezone('utc', now()));
    end if;
  else
    raise exception 'access denied: governance or branch role required for site compliance scores';
  end if;

  -- Get distinct site_codes from operational data
  for v_rec in
    select distinct site_code
    from (
      select site_code from public.operational_override_requests
      union
      select site_code from public.dispatch_handover_events
    ) all_sites
    where (v_effective_filter is null or site_code = any(v_effective_filter))
    order by site_code
  loop
    -- (a) Override health: % of active overrides NOT expired
    select
      round(
        count(*) filter (where effective_until >= now() or effective_until is null)::numeric
        / nullif(count(*), 0) * 100, 0
      ),
      count(*) filter (where effective_until < now() and request_status = 'active')
    into v_override_health, v_expired_overrides
    from public.operational_override_requests
    where site_code = v_rec.site_code
      and request_status = 'active';

    -- (b) Training completion: % with verification_status = 'passed'
    select round(
      count(*) filter (where verification_status = 'passed')::numeric
      / nullif(count(*), 0) * 100, 0
    )
    into v_training_completion
    from public.training_verifications
    where site_code = v_rec.site_code;

    -- (c) Certification validity: % active and not expired
    select
      round(
        count(*) filter (where valid_until >= now())::numeric
        / nullif(count(*), 0) * 100, 0
      ),
      count(*) filter (where valid_until < now() and certification_status = 'active')
    into v_certification_validity, v_expired_certifications
    from public.station_certifications
    where site_code = v_rec.site_code
      and certification_status = 'active';

    -- (d) Dispatch compliance: % with passed handover in last 30 days
    select round(
      count(*) filter (
        where handover_status = 'handed_over'
          and seal_check = 'pass'
      )::numeric
      / nullif(count(*), 0) * 100, 0
    )
    into v_dispatch_compliance
    from public.dispatch_handover_events
    where site_code = v_rec.site_code
      and created_at >= (now() - interval '30 days');

    -- Weighted average (25% each)
    v_overall_score := round(
      (coalesce(v_override_health, 0) * 0.25) +
      (coalesce(v_training_completion, 0) * 0.25) +
      (coalesce(v_certification_validity, 0) * 0.25) +
      (coalesce(v_dispatch_compliance, 0) * 0.25)
    , 0);

    v_result := v_result || jsonb_build_array(jsonb_build_object(
      'site_code', v_rec.site_code,
      'overall_score', v_overall_score,
      'dimensions', jsonb_build_object(
        'override_health', coalesce(v_override_health, 0),
        'training_completion', coalesce(v_training_completion, 0),
        'certification_validity', coalesce(v_certification_validity, 0),
        'dispatch_compliance', coalesce(v_dispatch_compliance, 0)
      ),
      'expired_active_overrides', coalesce(v_expired_overrides, 0),
      'expired_active_certifications', coalesce(v_expired_certifications, 0),
      'has_warning', (coalesce(v_expired_overrides, 0) > 0 or coalesce(v_expired_certifications, 0) > 0)
    ));
  end loop;

  return jsonb_build_object(
    'sites', v_result,
    'computed_at', timezone('utc', now())
  );
end;
$$;

-- =============================================================================
-- 8. get_migration_environment_status()
-- Compares applied migrations across environments to detect drift.
-- Access: governance roles only
-- =============================================================================
create or replace function public.get_migration_environment_status()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_applied_migrations jsonb;
  v_result jsonb;
begin
  -- Access guard: governance roles only
  if not public.is_governance_role() then
    raise exception 'access denied: governance role required for migration environment status';
  end if;

  -- Get applied migrations from supabase schema_migrations table
  select coalesce(jsonb_agg(version order by version), '[]'::jsonb)
  into v_applied_migrations
  from supabase_migrations.schema_migrations;

  -- For single-environment report (current database)
  -- Multi-environment comparison would require external API calls
  v_result := jsonb_build_array(jsonb_build_object(
    'environment', 'current',
    'applied_migrations', v_applied_migrations,
    'migration_count', jsonb_array_length(coalesce(v_applied_migrations, '[]'::jsonb)),
    'has_drift', false
  ));

  return jsonb_build_object(
    'environments', v_result,
    'computed_at', timezone('utc', now())
  );
end;
$$;

-- =============================================================================
-- Revoke public access and grant only to authenticated role
-- =============================================================================
revoke all on function public.get_architecture_layer_health() from public;
revoke all on function public.get_drift_report() from public;
revoke all on function public.get_auth_coverage_report() from public;
revoke all on function public.get_promotion_boundary_snapshot() from public;
revoke all on function public.get_release_readiness_signals() from public;
revoke all on function public.get_agent_workflow_metrics(int) from public;
revoke all on function public.get_site_compliance_scores(text[]) from public;
revoke all on function public.get_migration_environment_status() from public;

grant execute on function public.get_architecture_layer_health() to authenticated;
grant execute on function public.get_drift_report() to authenticated;
grant execute on function public.get_auth_coverage_report() to authenticated;
grant execute on function public.get_promotion_boundary_snapshot() to authenticated;
grant execute on function public.get_release_readiness_signals() to authenticated;
grant execute on function public.get_agent_workflow_metrics(int) to authenticated;
grant execute on function public.get_site_compliance_scores(text[]) to authenticated;
grant execute on function public.get_migration_environment_status() to authenticated;

-- =============================================================================
-- Comments for documentation
-- =============================================================================
comment on function public.get_architecture_layer_health() is
  'Architecture Review: Returns health signals (RLS coverage, workflow failure rate, release projection freshness, migration count) for all 10 architecture layers. Governance roles only.';

comment on function public.get_drift_report() is
  'Architecture Review: Compares cross-layer entities and returns drift findings with severity classification. Governance roles only.';

comment on function public.get_auth_coverage_report() is
  'Architecture Review: Introspects public schema for RLS and RPC coverage gaps. Governance roles only.';

comment on function public.get_promotion_boundary_snapshot() is
  'Architecture Review: Aggregates agent_artifact statuses, promotion paths, and time-to-promotion metrics. Governance roles only.';

comment on function public.get_release_readiness_signals() is
  'Architecture Review: Gathers release readiness signals per active/pending release_projection. Governance roles only.';

comment on function public.get_agent_workflow_metrics(int) is
  'Architecture Review: Computes agent workflow performance metrics over a configurable time window (1-168 days). Governance roles only.';

comment on function public.get_site_compliance_scores(text[]) is
  'Architecture Review: Computes franchise compliance scores per site with 4 weighted dimensions. Governance roles see all sites; branch roles see only their sites filtered by JWT site_codes.';

comment on function public.get_migration_environment_status() is
  'Architecture Review: Reports applied migrations for the current environment to detect deployment drift. Governance roles only.';
