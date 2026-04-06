-- Release Projection Rollback RPC
-- Depends on:
--   20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql
--   20260404157000_agent_artifact_release_projection_activation.sql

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
    supersedes_projection_id = coalesce(supersedes_projection_id, v_previous_active_projection_id),
    rollback_projection_id = null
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

create or replace function public.rollback_release_projection(
  p_projection_id uuid,
  p_actor text,
  p_target_projection_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_runtime_key text;
  v_projection_status public.release_status;
  v_current_package_id uuid;
  v_existing_rollback_projection_id uuid;
  v_default_target_projection_id uuid;
  v_effective_target_projection_id uuid;
  v_target_runtime_key text;
  v_target_status public.release_status;
  v_target_package_id uuid;
  v_target_family_id uuid;
  v_actor text := public.resolve_actor(p_actor);
begin
  if not public.is_release_authority() then
    raise exception 'current actor is not allowed to rollback a release projection';
  end if;

  select
    rp.runtime_key,
    rp.release_status,
    rp.package_id,
    rp.rollback_projection_id,
    rp.supersedes_projection_id
  into
    v_runtime_key,
    v_projection_status,
    v_current_package_id,
    v_existing_rollback_projection_id,
    v_default_target_projection_id
  from public.release_projections rp
  where rp.id = p_projection_id
  for update of rp;

  if not found then
    raise exception 'release projection % not found', p_projection_id;
  end if;

  if v_projection_status = 'rolled_back' and v_existing_rollback_projection_id is not null then
    perform 1
    from public.release_projections rp
    where rp.id = v_existing_rollback_projection_id
      and rp.runtime_key = v_runtime_key
      and rp.release_status = 'active';

    if found then
      return v_existing_rollback_projection_id;
    end if;

    raise exception 'release projection % is already rolled back but target % is not active', p_projection_id, v_existing_rollback_projection_id;
  end if;

  if v_projection_status <> 'active' then
    raise exception 'release projection % can only be rolled back from active status; current status is %', p_projection_id, v_projection_status;
  end if;

  v_effective_target_projection_id := coalesce(p_target_projection_id, v_default_target_projection_id);

  if v_effective_target_projection_id is null then
    raise exception 'release projection % has no rollback target; provide p_target_projection_id explicitly', p_projection_id;
  end if;

  if v_effective_target_projection_id = p_projection_id then
    raise exception 'release projection % cannot roll back to itself', p_projection_id;
  end if;

  perform 1
  from public.release_projections rp
  where rp.runtime_key = v_runtime_key
    and rp.release_status = 'active'
    and rp.id <> p_projection_id
  for update;

  if found then
    raise exception 'runtime_key % has another active projection while rolling back %', v_runtime_key, p_projection_id;
  end if;

  select
    rp.runtime_key,
    rp.release_status,
    rp.package_id,
    kp.family_id
  into
    v_target_runtime_key,
    v_target_status,
    v_target_package_id,
    v_target_family_id
  from public.release_projections rp
  join public.knowledge_packages kp on kp.id = rp.package_id
  where rp.id = v_effective_target_projection_id
  for update of rp, kp;

  if not found then
    raise exception 'rollback target release projection % not found', v_effective_target_projection_id;
  end if;

  if v_target_runtime_key <> v_runtime_key then
    raise exception 'rollback target projection % runtime_key % does not match projection % runtime_key %', v_effective_target_projection_id, v_target_runtime_key, p_projection_id, v_runtime_key;
  end if;

  if v_target_status not in ('superseded', 'rolled_back') then
    raise exception 'rollback target projection % must be superseded or rolled_back; current status is %', v_effective_target_projection_id, v_target_status;
  end if;

  update public.release_projections
  set
    release_status = 'rolled_back',
    rollback_projection_id = v_effective_target_projection_id
  where id = p_projection_id;

  update public.release_projections
  set
    release_status = 'active',
    released_by = v_actor,
    released_at = timezone('utc', now()),
    rollback_projection_id = null
  where id = v_effective_target_projection_id;

  update public.knowledge_packages
  set package_status = 'released'
  where id = v_target_package_id;

  update public.package_families
  set active_package_id = v_target_package_id
  where id = v_target_family_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values
    (
      'release_projection',
      p_projection_id,
      'projection_rolled_back',
      v_actor,
      jsonb_build_object(
        'runtime_key', v_runtime_key,
        'rollback_to_projection_id', v_effective_target_projection_id,
        'package_id', v_current_package_id
      )
    ),
    (
      'release_projection',
      v_effective_target_projection_id,
      'projection_restored_from_rollback',
      v_actor,
      jsonb_build_object(
        'runtime_key', v_runtime_key,
        'rolled_back_projection_id', p_projection_id
      )
    ),
    (
      'knowledge_package',
      v_target_package_id,
      'package_restored_from_rollback',
      v_actor,
      jsonb_build_object(
        'runtime_key', v_runtime_key,
        'projection_id', v_effective_target_projection_id,
        'rolled_back_projection_id', p_projection_id
      )
    );

  return v_effective_target_projection_id;
end;
$$;

revoke all on function public.activate_release_projection(uuid, text, boolean) from public;
revoke all on function public.rollback_release_projection(uuid, text, uuid) from public;

grant execute on function public.activate_release_projection(uuid, text, boolean) to authenticated, service_role;
grant execute on function public.rollback_release_projection(uuid, text, uuid) to authenticated, service_role;

comment on function public.activate_release_projection(uuid, text, boolean)
  is 'Activates a release_projection for a runtime_key, superseding the previous active projection and clearing stale rollback linkage if a rolled-back projection is restored.';

comment on function public.rollback_release_projection(uuid, text, uuid)
  is 'Rolls back an active release_projection to a previous superseded or rolled_back projection, restores the active package pointer, and appends audit trail events.';