create or replace function public.append_capa_evidence(
  p_capa_case_id uuid,
  p_evidence_type text,
  p_evidence_uri text default null,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_site_code text;
  v_evidence_id uuid;
  v_actor text := public.resolve_actor('system');
  v_evidence_uri text := nullif(trim(coalesce(p_evidence_uri, '')), '');
  v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  select site_code
  into v_site_code
  from public.capa_cases
  where id = p_capa_case_id;

  if not found then
    raise exception 'CAPA case % not found', p_capa_case_id;
  end if;

  if not public.can_manage_capa_for_site(v_site_code) then
    raise exception 'current actor is not allowed to append CAPA evidence for site %', v_site_code;
  end if;

  if v_evidence_uri is null and v_note is null then
    raise exception 'CAPA evidence requires evidence_uri or note';
  end if;

  insert into public.capa_evidence (
    capa_case_id,
    evidence_type,
    evidence_uri,
    note,
    recorded_by,
    recorded_at
  )
  values (
    p_capa_case_id,
    p_evidence_type,
    v_evidence_uri,
    v_note,
    v_actor,
    timezone('utc', now())
  )
  returning id into v_evidence_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'capa_case',
    p_capa_case_id,
    'capa_evidence_appended',
    v_actor,
    jsonb_build_object(
      'capa_evidence_id', v_evidence_id,
      'evidence_type', p_evidence_type
    )
  );

  return v_evidence_id;
end;
$$;

create or replace function public.update_capa_case_assignment(
  p_capa_case_id uuid,
  p_owner_employee_code text,
  p_due_at timestamptz default null,
  p_clear_due_at boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_site_code text;
  v_current_status public.capa_case_status;
  v_current_owner_employee_code text;
  v_current_due_at timestamptz;
  v_next_owner_employee_code text;
  v_next_due_at timestamptz;
  v_actor text := public.resolve_actor('system');
begin
  select site_code, status, owner_employee_code, due_at
  into v_site_code, v_current_status, v_current_owner_employee_code, v_current_due_at
  from public.capa_cases
  where id = p_capa_case_id
  for update;

  if not found then
    raise exception 'CAPA case % not found', p_capa_case_id;
  end if;

  if not public.can_manage_capa_for_site(v_site_code) then
    raise exception 'current actor is not allowed to update CAPA case assignment for site %', v_site_code;
  end if;

  if v_current_status in ('closed', 'void') then
    raise exception 'terminal CAPA case % cannot update assignment or due date', p_capa_case_id;
  end if;

  v_next_owner_employee_code := nullif(trim(coalesce(p_owner_employee_code, '')), '');
  if v_next_owner_employee_code is null then
    raise exception 'CAPA case % requires a non-empty owner employee code', p_capa_case_id;
  end if;

  v_next_due_at := case
    when p_clear_due_at then null
    when p_due_at is not null then p_due_at
    else v_current_due_at
  end;

  if v_next_owner_employee_code = v_current_owner_employee_code
    and (
      (v_next_due_at is null and v_current_due_at is null)
      or v_next_due_at = v_current_due_at
    ) then
    return p_capa_case_id;
  end if;

  update public.capa_cases
  set
    owner_employee_code = v_next_owner_employee_code,
    due_at = v_next_due_at
  where id = p_capa_case_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'capa_case',
    p_capa_case_id,
    'capa_case_assignment_updated',
    v_actor,
    jsonb_build_object(
      'previous_owner_employee_code', v_current_owner_employee_code,
      'next_owner_employee_code', v_next_owner_employee_code,
      'previous_due_at', v_current_due_at,
      'next_due_at', v_next_due_at,
      'cleared_due_at', p_clear_due_at
    )
  );

  return p_capa_case_id;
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
  v_release_projection_id uuid;
  v_menu_key text;
  v_locale text;
  v_superseding_menu_key text;
  v_superseding_locale text;
  v_superseding_status public.digital_label_status;
  v_superseding_release_projection_id uuid;
  v_actor text := public.resolve_actor('system');
begin
  if not public.can_manage_digital_labels() then
    raise exception 'current actor is not allowed to manage digital labels';
  end if;

  select label_status, release_projection_id, menu_key, locale
  into v_current_status, v_release_projection_id, v_menu_key, v_locale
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

comment on function public.append_capa_evidence(uuid, text, text, text)
  is 'Appends CAPA evidence rows and requires either an evidence URI or note payload under the existing can_manage_capa_for_site guard.';

comment on function public.update_capa_case_assignment(uuid, text, timestamptz, boolean)
  is 'Updates CAPA case owner assignment and due date under the existing can_manage_capa_for_site guard, excluding terminal closed/void cases.';

comment on function public.set_digital_label_status(uuid, public.digital_label_status, uuid)
  is 'Transitions digital label rows while requiring released active replacements for supersede actions.';