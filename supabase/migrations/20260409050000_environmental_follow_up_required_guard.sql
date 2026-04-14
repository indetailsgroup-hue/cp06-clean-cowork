create or replace function public.record_environmental_check(
  p_check_code text,
  p_site_code text,
  p_zone_code text,
  p_check_type text,
  p_station_code text default null,
  p_batch_id uuid default null,
  p_release_projection_id uuid default null,
  p_measured_value numeric default null,
  p_measurement_unit text default null,
  p_result_status public.measure_pass_fail default 'na',
  p_evidence_uri text default null,
  p_follow_up_required boolean default false,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_batch_site_code text;
  v_batch_release_projection_id uuid;
  v_check_id uuid;
  v_actor text := public.resolve_actor('system');
begin
  if not public.can_record_environmental_check_for_site(p_site_code) then
    raise exception 'current actor is not allowed to record environmental check for site %', p_site_code;
  end if;

  if p_result_status in ('warning', 'fail') and not p_follow_up_required then
    raise exception 'environmental check result status % requires follow_up_required=true', p_result_status;
  end if;

  if p_batch_id is not null then
    select site_code, release_projection_id
    into v_batch_site_code, v_batch_release_projection_id
    from public.production_batches
    where id = p_batch_id;

    if not found then
      raise exception 'production batch % not found', p_batch_id;
    end if;

    if v_batch_site_code <> p_site_code then
      raise exception 'environmental check site % does not match batch site %', p_site_code, v_batch_site_code;
    end if;
  end if;

  insert into public.environmental_checks (
    check_code,
    site_code,
    zone_code,
    station_code,
    batch_id,
    release_projection_id,
    check_type,
    measured_value,
    measurement_unit,
    result_status,
    observed_at,
    observed_by,
    evidence_uri,
    follow_up_required,
    notes
  )
  values (
    p_check_code,
    p_site_code,
    p_zone_code,
    p_station_code,
    p_batch_id,
    coalesce(p_release_projection_id, v_batch_release_projection_id),
    p_check_type,
    p_measured_value,
    p_measurement_unit,
    p_result_status,
    timezone('utc', now()),
    v_actor,
    p_evidence_uri,
    p_follow_up_required,
    p_notes
  )
  returning id into v_check_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'environmental_check',
    v_check_id,
    'environmental_check_recorded',
    v_actor,
    jsonb_build_object(
      'site_code', p_site_code,
      'zone_code', p_zone_code,
      'check_type', p_check_type,
      'result_status', p_result_status,
      'follow_up_required', p_follow_up_required
    )
  );

  return v_check_id;
end;
$$;