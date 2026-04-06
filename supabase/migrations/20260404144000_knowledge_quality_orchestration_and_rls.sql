-- Knowledge + Quality Orchestration and RLS Baseline
-- Depends on: 20260404143000_knowledge_quality_foundation.sql

create or replace function public.compute_package_review_decision(p_package_id uuid)
returns public.review_decision
language plpgsql
stable
as $$
declare
  v_rejected_count integer := 0;
  v_changes_requested_count integer := 0;
  v_pending_count integer := 0;
  v_approved_count integer := 0;
begin
  select
    count(*) filter (where review_role in ('food_science', 'operations', 'finance') and decision = 'rejected'),
    count(*) filter (where review_role in ('food_science', 'operations', 'finance') and decision = 'changes_requested'),
    count(*) filter (where review_role in ('food_science', 'operations', 'finance') and decision = 'pending'),
    count(*) filter (where review_role in ('food_science', 'operations', 'finance') and decision = 'approved')
  into
    v_rejected_count,
    v_changes_requested_count,
    v_pending_count,
    v_approved_count
  from public.review_tasks
  where package_id = p_package_id;

  if v_rejected_count > 0 then
    return 'rejected';
  end if;

  if v_changes_requested_count > 0 then
    return 'changes_requested';
  end if;

  if v_approved_count = 3 and v_pending_count = 0 then
    return 'approved';
  end if;

  return 'pending';
end;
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
begin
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
      coalesce(p_actor, 'system'),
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
begin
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
      p_actor,
      jsonb_build_object('superseded_by', p_projection_id, 'runtime_key', v_runtime_key)
    );
  end if;

  update public.release_projections
  set
    release_status = 'active',
    released_by = p_actor,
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
      p_actor,
      jsonb_build_object('runtime_key', v_runtime_key, 'previous_active_projection_id', v_previous_active_projection_id)
    ),
    (
      'knowledge_package',
      v_package_id,
      'package_released',
      p_actor,
      jsonb_build_object('projection_id', p_projection_id, 'runtime_key', v_runtime_key)
    );

  return p_projection_id;
end;
$$;

create or replace function public.batch_release_blocker_count(p_batch_id uuid)
returns integer
language sql
stable
as $$
  with batch_context as (
    select runtime_key, release_projection_id
    from public.production_batches
    where id = p_batch_id
  ), blocker_specs as (
    select qs.id
    from public.quality_specs qs
    join batch_context bc on true
    where qs.is_release_blocker = true
      and (
        qs.release_projection_id = bc.release_projection_id
        or (qs.release_projection_id is null and qs.runtime_key = bc.runtime_key)
      )
  ), latest_measurements as (
    select distinct on (quality_spec_id)
      quality_spec_id,
      pass_fail
    from public.batch_measurements
    where batch_id = p_batch_id
      and quality_spec_id is not null
    order by quality_spec_id, measured_at desc, id desc
  )
  select count(*)::integer
  from blocker_specs bs
  left join latest_measurements lm on lm.quality_spec_id = bs.id
  where lm.pass_fail is distinct from 'pass'::public.measure_pass_fail;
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
begin
  perform 1
  from public.production_batches
  where id = p_batch_id
  for update;

  if not found then
    raise exception 'production batch % not found', p_batch_id;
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
    p_decided_by
  )
  returning id into v_disposition_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'production_batch',
    p_batch_id,
    'batch_disposition_appended',
    p_decided_by,
    jsonb_build_object(
      'disposition_id', v_disposition_id,
      'disposition', p_disposition,
      'reason_code', p_reason_code
    )
  );

  return v_disposition_id;
end;
$$;

alter table public.package_families enable row level security;
alter table public.knowledge_packages enable row level security;
alter table public.knowledge_documents enable row level security;
alter table public.document_sections enable row level security;
alter table public.scientific_claims enable row level security;
alter table public.operational_modules enable row level security;
alter table public.branch_playbooks enable row level security;
alter table public.review_tasks enable row level security;
alter table public.release_projections enable row level security;
alter table public.audit_events enable row level security;
alter table public.quality_specs enable row level security;
alter table public.instrument_calibrations enable row level security;
alter table public.production_batches enable row level security;
alter table public.batch_measurements enable row level security;
alter table public.batch_dispositions enable row level security;
alter table public.allergen_matrix enable row level security;
alter table public.source_lots enable row level security;
alter table public.batch_lot_links enable row level security;
alter table public.delivery_profiles enable row level security;

create policy release_projections_active_read_authenticated
  on public.release_projections
  for select
  to authenticated
  using (release_status = 'active');

create policy quality_specs_active_release_read_authenticated
  on public.quality_specs
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.release_projections rp
      where rp.id = quality_specs.release_projection_id
        and rp.release_status = 'active'
    )
  );

create policy allergen_matrix_active_release_read_authenticated
  on public.allergen_matrix
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.release_projections rp
      where rp.id = allergen_matrix.release_projection_id
        and rp.release_status = 'active'
    )
  );

create policy delivery_profiles_active_release_read_authenticated
  on public.delivery_profiles
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.release_projections rp
      where rp.id = delivery_profiles.release_projection_id
        and rp.release_status = 'active'
    )
  );

comment on function public.compute_package_review_decision(uuid)
  is 'Aggregates science, operations, and finance review rows into a single review decision. Runtime must not read review_tasks directly.';

comment on function public.sync_package_status_from_review_tasks(uuid, text)
  is 'Moves package_status based on aggregated review task decisions. Intended to be called by the orchestration layer only.';

comment on function public.activate_release_projection(uuid, text, boolean)
  is 'Activates a single release projection for a runtime_key, supersedes the previous one, and marks the package as released.';

comment on function public.append_batch_disposition(uuid, public.batch_disposition_status, text, text, uuid, text)
  is 'Appends a new batch disposition record and blocks release when release-blocking quality specs remain unresolved.';

-- RLS baseline notes:
-- 1) No client write policies are added yet. Service-role or trusted backend functions must handle writes.
-- 2) Only active release-facing reference tables are readable to authenticated users at this stage.
-- 3) Additional policies should be added after app roles, branch/central audiences, and auth claims are finalized.