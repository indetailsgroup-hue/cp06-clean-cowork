-- Knowledge + Quality Auth Claims and Policy Hardening
-- Depends on:
--   20260404143000_knowledge_quality_foundation.sql
--   20260404144000_knowledge_quality_orchestration_and_rls.sql

create or replace function public.current_app_roles()
returns jsonb
language sql
stable
as $$
  select coalesce(auth.jwt() -> 'app_metadata' -> 'roles', '[]'::jsonb);
$$;

create or replace function public.current_workspace_audiences()
returns jsonb
language sql
stable
as $$
  select coalesce(auth.jwt() -> 'app_metadata' -> 'workspace_audiences', '[]'::jsonb);
$$;

create or replace function public.current_site_codes()
returns jsonb
language sql
stable
as $$
  select coalesce(auth.jwt() -> 'app_metadata' -> 'site_codes', '[]'::jsonb);
$$;

create or replace function public.resolve_actor(p_fallback text default 'system')
returns text
language sql
stable
as $$
  select coalesce(
    nullif(auth.jwt() ->> 'email', ''),
    nullif(auth.uid()::text, ''),
    nullif(p_fallback, ''),
    'system'
  );
$$;

create or replace function public.has_app_role(p_role text)
returns boolean
language sql
stable
as $$
  select public.current_app_roles() ? p_role;
$$;

create or replace function public.has_any_app_role(p_roles text[])
returns boolean
language sql
stable
as $$
  select exists (
    select 1
    from unnest(coalesce(p_roles, array[]::text[])) as role_name
    where public.current_app_roles() ? role_name
  );
$$;

create or replace function public.has_workspace_audience(p_audience text)
returns boolean
language sql
stable
as $$
  select public.current_workspace_audiences() ? p_audience;
$$;

create or replace function public.has_site_access(p_site_code text)
returns boolean
language sql
stable
as $$
  select p_site_code is not null and public.current_site_codes() ? p_site_code;
$$;

create or replace function public.is_governance_role()
returns boolean
language sql
stable
as $$
  select public.has_any_app_role(array[
    'central_operator',
    'knowledge_curator',
    'food_science',
    'operations',
    'finance',
    'qa_release',
    'executive_owner',
    'admin'
  ]);
$$;

create or replace function public.is_release_authority()
returns boolean
language sql
stable
as $$
  select public.has_any_app_role(array['qa_release', 'executive_owner', 'admin']);
$$;

create or replace function public.is_high_risk_release_authority()
returns boolean
language sql
stable
as $$
  select public.has_any_app_role(array['executive_owner', 'admin']);
$$;

create or replace function public.can_review_task_role(p_review_role public.review_role)
returns boolean
language sql
stable
as $$
  select case p_review_role
    when 'knowledge_curator' then public.has_any_app_role(array['knowledge_curator', 'qa_release', 'executive_owner', 'admin'])
    when 'food_science' then public.has_any_app_role(array['food_science', 'qa_release', 'executive_owner', 'admin'])
    when 'operations' then public.has_any_app_role(array['operations', 'qa_release', 'executive_owner', 'admin'])
    when 'finance' then public.has_any_app_role(array['finance', 'qa_release', 'executive_owner', 'admin'])
    when 'qa_release' then public.has_any_app_role(array['qa_release', 'executive_owner', 'admin'])
    when 'executive_owner' then public.has_any_app_role(array['executive_owner', 'admin'])
    else false
  end;
$$;

create or replace function public.can_manage_batch_disposition_for_site(p_site_code text)
returns boolean
language sql
stable
as $$
  select public.has_any_app_role(array['central_operator', 'qa_release', 'admin'])
    or (
      public.has_any_app_role(array['branch_manager'])
      and public.has_site_access(p_site_code)
    );
$$;

create or replace function public.sync_package_status_from_review_tasks(
  p_package_id uuid,
  p_actor text default 'system'
)
returns public.package_status
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current_status public.package_status;
  v_next_status public.package_status;
  v_review_decision public.review_decision;
  v_actor text := public.resolve_actor(p_actor);
begin
  if not public.has_any_app_role(array['knowledge_curator', 'qa_release', 'executive_owner', 'admin']) then
    if not exists (
      select 1
      from public.review_tasks rt
      where rt.package_id = p_package_id
        and public.can_review_task_role(rt.review_role)
    ) then
      raise exception 'current actor is not allowed to sync package status from review tasks';
    end if;
  end if;

  select package_status
  into v_current_status
  from public.knowledge_packages
  where id = p_package_id
  for update;

  if not found then
    raise exception 'knowledge package % not found', p_package_id;
  end if;

  if v_current_status in ('released', 'archived') then
    raise exception 'cannot sync review tasks for package in immutable state: %', v_current_status;
  end if;

  v_review_decision := public.compute_package_review_decision(p_package_id);

  v_next_status := case v_review_decision
    when 'approved' then 'approved'
    when 'changes_requested' then 'human_edited'
    when 'rejected' then 'rejected'
    else 'in_review'
  end;

  if v_next_status is distinct from v_current_status then
    update public.knowledge_packages
    set package_status = v_next_status
    where id = p_package_id;

    insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
    values (
      'knowledge_package',
      p_package_id,
      'package_status_synced_from_review_tasks',
      v_actor,
      jsonb_build_object(
        'from_status', v_current_status,
        'to_status', v_next_status,
        'review_decision', v_review_decision
      )
    );
  end if;

  return v_next_status;
end;
$$;

create or replace function public.activate_release_projection(
  p_projection_id uuid,
  p_actor text,
  p_allow_high_risk boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_runtime_key text;
  v_package_id uuid;
  v_projection_status public.release_status;
  v_package_status public.package_status;
  v_risk_level public.risk_level;
  v_family_id uuid;
  v_previous_active_projection_id uuid;
  v_actor text := public.resolve_actor(p_actor);
begin
  if not public.is_release_authority() then
    raise exception 'current actor is not allowed to activate a release projection';
  end if;

  if p_allow_high_risk and not public.is_high_risk_release_authority() then
    raise exception 'current actor is not allowed to override high-risk release activation';
  end if;

  select
    rp.runtime_key,
    rp.package_id,
    rp.release_status,
    kp.package_status,
    kp.risk_level,
    kp.family_id
  into
    v_runtime_key,
    v_package_id,
    v_projection_status,
    v_package_status,
    v_risk_level,
    v_family_id
  from public.release_projections rp
  join public.knowledge_packages kp on kp.id = rp.package_id
  where rp.id = p_projection_id
  for update of rp, kp;

  if not found then
    raise exception 'release projection % not found', p_projection_id;
  end if;

  if v_projection_status = 'active' then
    return p_projection_id;
  end if;

  if v_projection_status not in ('pending_release', 'rolled_back', 'superseded') then
    raise exception 'release projection % cannot be activated from status %', p_projection_id, v_projection_status;
  end if;

  if v_package_status <> 'approved' and v_package_status <> 'released' then
    raise exception 'package % must be approved before activation; current status is %', v_package_id, v_package_status;
  end if;

  if v_risk_level = 'red_zone' then
    raise exception 'package % is red_zone and cannot use standard release activation', v_package_id;
  end if;

  if v_risk_level = 'high' and not p_allow_high_risk then
    raise exception 'package % is high risk and requires explicit high-risk approval', v_package_id;
  end if;

  select id
  into v_previous_active_projection_id
  from public.release_projections
  where runtime_key = v_runtime_key
    and release_status = 'active'
    and id <> p_projection_id
  for update;

  if v_previous_active_projection_id is not null then
    update public.release_projections
    set release_status = 'superseded'
    where id = v_previous_active_projection_id;

    insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
    values (
      'release_projection',
      v_previous_active_projection_id,
      'projection_superseded',
      v_actor,
      jsonb_build_object('superseded_by', p_projection_id, 'runtime_key', v_runtime_key)
    );
  end if;

  update public.release_projections
  set
    release_status = 'active',
    released_by = v_actor,
    released_at = timezone('utc', now()),
    supersedes_projection_id = coalesce(supersedes_projection_id, v_previous_active_projection_id)
  where id = p_projection_id;

  update public.knowledge_packages
  set package_status = 'released'
  where id = v_package_id;

  update public.package_families
  set active_package_id = v_package_id
  where id = v_family_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values
    (
      'release_projection',
      p_projection_id,
      'projection_activated',
      v_actor,
      jsonb_build_object('runtime_key', v_runtime_key, 'previous_active_projection_id', v_previous_active_projection_id)
    ),
    (
      'knowledge_package',
      v_package_id,
      'package_released',
      v_actor,
      jsonb_build_object('projection_id', p_projection_id, 'runtime_key', v_runtime_key)
    );

  return p_projection_id;
end;
$$;

create or replace function public.append_batch_disposition(
  p_batch_id uuid,
  p_disposition public.batch_disposition_status,
  p_decided_by text,
  p_reason_code text default null,
  p_trigger_measurement_id uuid default null,
  p_decision_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_blocker_count integer;
  v_disposition_id uuid;
  v_site_code text;
  v_actor text := public.resolve_actor(p_decided_by);
begin
  select site_code
  into v_site_code
  from public.production_batches
  where id = p_batch_id
  for update;

  if not found then
    raise exception 'production batch % not found', p_batch_id;
  end if;

  if not public.can_manage_batch_disposition_for_site(v_site_code) then
    raise exception 'current actor is not allowed to manage batch disposition for site %', v_site_code;
  end if;

  if p_disposition = 'released' then
    v_blocker_count := public.batch_release_blocker_count(p_batch_id);

    if v_blocker_count > 0 then
      raise exception 'batch % has % unresolved release blocker specs', p_batch_id, v_blocker_count;
    end if;
  end if;

  insert into public.batch_dispositions (
    batch_id,
    disposition,
    reason_code,
    trigger_measurement_id,
    decision_notes,
    decided_by
  )
  values (
    p_batch_id,
    p_disposition,
    p_reason_code,
    p_trigger_measurement_id,
    p_decision_notes,
    v_actor
  )
  returning id into v_disposition_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'production_batch',
    p_batch_id,
    'batch_disposition_appended',
    v_actor,
    jsonb_build_object(
      'disposition_id', v_disposition_id,
      'disposition', p_disposition,
      'reason_code', p_reason_code
    )
  );

  return v_disposition_id;
end;
$$;

create or replace function public.submit_review_task_decision(
  p_task_id uuid,
  p_decision public.review_decision,
  p_review_notes text default null,
  p_blocking_issues jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_package_id uuid;
  v_review_role public.review_role;
  v_previous_decision public.review_decision;
  v_actor text := public.resolve_actor('system');
begin
  if jsonb_typeof(coalesce(p_blocking_issues, '[]'::jsonb)) <> 'array' then
    raise exception 'blocking issues payload must be a json array';
  end if;

  select package_id, review_role, decision
  into v_package_id, v_review_role, v_previous_decision
  from public.review_tasks
  where id = p_task_id
  for update;

  if not found then
    raise exception 'review task % not found', p_task_id;
  end if;

  if not public.can_review_task_role(v_review_role) then
    raise exception 'current actor is not allowed to submit decision for review role %', v_review_role;
  end if;

  update public.review_tasks
  set
    decision = p_decision,
    review_notes = p_review_notes,
    blocking_issues = coalesce(p_blocking_issues, '[]'::jsonb),
    completed_at = case when p_decision = 'pending' then null else timezone('utc', now()) end
  where id = p_task_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'review_task',
    p_task_id,
    'review_task_decision_submitted',
    v_actor,
    jsonb_build_object(
      'package_id', v_package_id,
      'review_role', v_review_role,
      'from_decision', v_previous_decision,
      'to_decision', p_decision
    )
  );

  perform public.sync_package_status_from_review_tasks(v_package_id, v_actor);

  return p_task_id;
end;
$$;

revoke all on function public.sync_package_status_from_review_tasks(uuid, text) from public;
revoke all on function public.activate_release_projection(uuid, text, boolean) from public;
revoke all on function public.append_batch_disposition(uuid, public.batch_disposition_status, text, text, uuid, text) from public;
revoke all on function public.submit_review_task_decision(uuid, public.review_decision, text, jsonb) from public;

grant execute on function public.sync_package_status_from_review_tasks(uuid, text) to authenticated, service_role;
grant execute on function public.activate_release_projection(uuid, text, boolean) to authenticated, service_role;
grant execute on function public.append_batch_disposition(uuid, public.batch_disposition_status, text, text, uuid, text) to authenticated, service_role;
grant execute on function public.submit_review_task_decision(uuid, public.review_decision, text, jsonb) to authenticated, service_role;

drop policy if exists release_projections_active_read_authenticated on public.release_projections;
drop policy if exists quality_specs_active_release_read_authenticated on public.quality_specs;
drop policy if exists allergen_matrix_active_release_read_authenticated on public.allergen_matrix;
drop policy if exists delivery_profiles_active_release_read_authenticated on public.delivery_profiles;

create policy package_families_governance_read_authenticated
  on public.package_families
  for select
  to authenticated
  using (public.is_governance_role());

create policy knowledge_packages_governance_read_authenticated
  on public.knowledge_packages
  for select
  to authenticated
  using (public.is_governance_role());

create policy knowledge_documents_governance_read_authenticated
  on public.knowledge_documents
  for select
  to authenticated
  using (public.is_governance_role());

create policy document_sections_governance_read_authenticated
  on public.document_sections
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.knowledge_documents kd
      where kd.id = document_sections.document_id
        and public.is_governance_role()
    )
  );

create policy scientific_claims_governance_read_authenticated
  on public.scientific_claims
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.document_sections ds
      join public.knowledge_documents kd on kd.id = ds.document_id
      where ds.id = scientific_claims.section_id
        and public.is_governance_role()
    )
  );

create policy operational_modules_governance_read_authenticated
  on public.operational_modules
  for select
  to authenticated
  using (public.is_governance_role());

create policy branch_playbooks_governance_read_authenticated
  on public.branch_playbooks
  for select
  to authenticated
  using (public.is_governance_role());

create policy review_tasks_role_aware_read_authenticated
  on public.review_tasks
  for select
  to authenticated
  using (
    public.is_governance_role()
    or public.can_review_task_role(review_tasks.review_role)
  );

create policy release_projections_active_runtime_read_authenticated
  on public.release_projections
  for select
  to authenticated
  using (release_status = 'active');

create policy release_projections_governance_read_authenticated
  on public.release_projections
  for select
  to authenticated
  using (public.is_governance_role());

create policy quality_specs_runtime_or_governance_read_authenticated
  on public.quality_specs
  for select
  to authenticated
  using (
    public.is_governance_role()
    or exists (
      select 1
      from public.release_projections rp
      where rp.id = quality_specs.release_projection_id
        and rp.release_status = 'active'
    )
  );

create policy allergen_matrix_runtime_or_governance_read_authenticated
  on public.allergen_matrix
  for select
  to authenticated
  using (
    public.is_governance_role()
    or exists (
      select 1
      from public.release_projections rp
      where rp.id = allergen_matrix.release_projection_id
        and rp.release_status = 'active'
    )
  );

create policy delivery_profiles_runtime_or_governance_read_authenticated
  on public.delivery_profiles
  for select
  to authenticated
  using (
    public.is_governance_role()
    or exists (
      select 1
      from public.release_projections rp
      where rp.id = delivery_profiles.release_projection_id
        and rp.release_status = 'active'
    )
  );

create policy production_batches_site_or_governance_read_authenticated
  on public.production_batches
  for select
  to authenticated
  using (
    public.is_governance_role()
    or public.has_site_access(production_batches.site_code)
  );

create policy batch_measurements_site_or_governance_read_authenticated
  on public.batch_measurements
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.production_batches pb
      where pb.id = batch_measurements.batch_id
        and (
          public.is_governance_role()
          or public.has_site_access(pb.site_code)
        )
    )
  );

create policy batch_dispositions_site_or_governance_read_authenticated
  on public.batch_dispositions
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.production_batches pb
      where pb.id = batch_dispositions.batch_id
        and (
          public.is_governance_role()
          or public.has_site_access(pb.site_code)
        )
    )
  );

create policy batch_lot_links_site_or_governance_read_authenticated
  on public.batch_lot_links
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.production_batches pb
      where pb.id = batch_lot_links.batch_id
        and (
          public.is_governance_role()
          or public.has_site_access(pb.site_code)
        )
    )
  );

create policy source_lots_site_or_governance_read_authenticated
  on public.source_lots
  for select
  to authenticated
  using (
    public.is_governance_role()
    or exists (
      select 1
      from public.batch_lot_links bll
      join public.production_batches pb on pb.id = bll.batch_id
      where bll.source_lot_id = source_lots.id
        and public.has_site_access(pb.site_code)
    )
  );

create policy instrument_calibrations_operational_read_authenticated
  on public.instrument_calibrations
  for select
  to authenticated
  using (
    public.has_any_app_role(array['branch_operator', 'branch_manager'])
    or public.is_governance_role()
  );

create policy audit_events_release_governance_read_authenticated
  on public.audit_events
  for select
  to authenticated
  using (public.has_any_app_role(array['qa_release', 'executive_owner', 'admin']));

comment on function public.current_app_roles()
  is 'Returns JWT app roles from auth.jwt().app_metadata.roles for RLS and RPC guards.';

comment on function public.resolve_actor(text)
  is 'Derives the audit actor from JWT email or auth.uid before falling back to a supplied value.';

comment on function public.submit_review_task_decision(uuid, public.review_decision, text, jsonb)
  is 'Client-safe review RPC that validates caller role, updates review_tasks, writes audit_events, and syncs package_status.';

comment on function public.activate_release_projection(uuid, text, boolean)
  is 'Release RPC hardened with release-authority checks and high-risk override restrictions.';

comment on function public.append_batch_disposition(uuid, public.batch_disposition_status, text, text, uuid, text)
  is 'Disposition RPC hardened with site access checks and release-blocker validation.';