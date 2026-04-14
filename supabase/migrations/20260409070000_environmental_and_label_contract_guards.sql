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

    if v_batch_release_projection_id is not null
      and p_release_projection_id is not null
      and v_batch_release_projection_id <> p_release_projection_id then
      raise exception 'environmental check release projection % does not match batch projection %', p_release_projection_id, v_batch_release_projection_id;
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
    coalesce(v_batch_release_projection_id, p_release_projection_id),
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

create or replace function public.set_digital_label_status(
  p_label_id uuid,
  p_next_status public.digital_label_status,
  p_superseded_by_label_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current_status public.digital_label_status;
  v_menu_key text;
  v_locale text;
  v_release_projection_id uuid;
  v_superseding_menu_key text;
  v_superseding_locale text;
  v_superseding_status public.digital_label_status;
  v_superseding_release_projection_id uuid;
  v_actor text := public.resolve_actor('system');
begin
  if not public.can_manage_digital_labels() then
    raise exception 'current actor is not allowed to manage digital labels';
  end if;

  select label_status, menu_key, locale, release_projection_id
  into v_current_status, v_menu_key, v_locale, v_release_projection_id
  from public.digital_labels
  where id = p_label_id
  for update;

  if not found then
    raise exception 'digital label % not found', p_label_id;
  end if;

  if v_current_status = p_next_status then
    return p_label_id;
  end if;

  if not (
    (v_current_status = 'draft' and p_next_status in ('approved', 'retired'))
    or (v_current_status = 'approved' and p_next_status in ('released', 'retired'))
    or (v_current_status = 'released' and p_next_status in ('superseded', 'retired'))
  ) then
    raise exception 'digital label % cannot transition from % to %', p_label_id, v_current_status, p_next_status;
  end if;

  if p_next_status = 'released' then
    if not public.is_release_authority() then
      raise exception 'current actor is not allowed to release digital labels';
    end if;

    if v_release_projection_id is null or not public.is_active_release_projection(v_release_projection_id) then
      raise exception 'digital label % must point to an active release projection before release', p_label_id;
    end if;
  end if;

  if p_next_status = 'superseded' then
    if p_superseded_by_label_id is null then
      raise exception 'superseded digital label requires superseded_by_label_id';
    end if;

    if p_superseded_by_label_id = p_label_id then
      raise exception 'digital label % cannot be superseded by itself', p_label_id;
    end if;

    select menu_key, locale, label_status, release_projection_id
    into v_superseding_menu_key, v_superseding_locale, v_superseding_status, v_superseding_release_projection_id
    from public.digital_labels
    where id = p_superseded_by_label_id;

    if not found then
      raise exception 'superseding digital label % not found', p_superseded_by_label_id;
    end if;

    if v_superseding_menu_key <> v_menu_key or v_superseding_locale <> v_locale then
      raise exception 'superseding digital label % must match menu_key % and locale %', p_superseded_by_label_id, v_menu_key, v_locale;
    end if;

    if v_superseding_status <> 'released' then
      raise exception 'superseding digital label % must already be released', p_superseded_by_label_id;
    end if;

    if v_superseding_release_projection_id is null or not public.is_active_release_projection(v_superseding_release_projection_id) then
      raise exception 'superseding digital label % must point to an active release projection', p_superseded_by_label_id;
    end if;
  end if;

  update public.digital_labels
  set
    label_status = p_next_status,
    approved_by = case when p_next_status = 'approved' then v_actor else approved_by end,
    approved_at = case when p_next_status = 'approved' then timezone('utc', now()) else approved_at end,
    released_at = case when p_next_status = 'released' then timezone('utc', now()) else released_at end,
    superseded_by_label_id = case when p_next_status = 'superseded' then p_superseded_by_label_id else superseded_by_label_id end
  where id = p_label_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'digital_label',
    p_label_id,
    'digital_label_status_changed',
    v_actor,
    jsonb_build_object(
      'from_status', v_current_status,
      'to_status', p_next_status,
      'superseded_by_label_id', p_superseded_by_label_id
    )
  );

  return p_label_id;
end;
$$;