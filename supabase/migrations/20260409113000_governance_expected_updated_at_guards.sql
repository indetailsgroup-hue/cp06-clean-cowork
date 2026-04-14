drop function if exists public.transition_capa_case(uuid, public.capa_case_status, text, text, text, text);

create or replace function public.transition_capa_case(
  p_capa_case_id uuid,
  p_next_status public.capa_case_status,
  p_root_cause text default null,
  p_corrective_action text default null,
  p_preventive_action text default null,
  p_verification_notes text default null,
  p_expected_updated_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current_status public.capa_case_status;
  v_site_code text;
  v_current_updated_at timestamptz;
  v_actor text := public.resolve_actor('system');
begin
  select status, site_code, updated_at
  into v_current_status, v_site_code, v_current_updated_at
  from public.capa_cases
  where id = p_capa_case_id
  for update;

  if not found then
    raise exception 'CAPA case % not found', p_capa_case_id;
  end if;

  if not public.can_manage_capa_for_site(v_site_code) then
    raise exception 'current actor is not allowed to transition CAPA case for site %', v_site_code;
  end if;

  if p_expected_updated_at is not null and v_current_updated_at is distinct from p_expected_updated_at then
    raise exception 'stale CAPA transition update';
  end if;

  if v_current_status = p_next_status then
    return p_capa_case_id;
  end if;

  if not (
    (v_current_status = 'open' and p_next_status in ('in_progress', 'void'))
    or (v_current_status = 'in_progress' and p_next_status in ('awaiting_verification', 'void'))
    or (v_current_status = 'awaiting_verification' and p_next_status in ('in_progress', 'closed', 'void'))
  ) then
    raise exception 'CAPA case % cannot transition from % to %', p_capa_case_id, v_current_status, p_next_status;
  end if;

  if p_next_status = 'closed'
    and (
      nullif(coalesce(p_root_cause, ''), '') is null
      or nullif(coalesce(p_corrective_action, ''), '') is null
      or nullif(coalesce(p_preventive_action, ''), '') is null
    ) then
    raise exception 'closing CAPA case % requires root cause, corrective action, and preventive action', p_capa_case_id;
  end if;

  update public.capa_cases
  set
    status = p_next_status,
    root_cause = coalesce(p_root_cause, root_cause),
    corrective_action = coalesce(p_corrective_action, corrective_action),
    preventive_action = coalesce(p_preventive_action, preventive_action),
    context_json = case
      when nullif(coalesce(p_verification_notes, ''), '') is null then context_json
      else jsonb_set(context_json, '{verification_notes}', to_jsonb(p_verification_notes), true)
    end,
    verified_by = case when p_next_status = 'closed' then v_actor else verified_by end,
    verified_at = case when p_next_status = 'closed' then timezone('utc', now()) else verified_at end,
    closed_at = case when p_next_status = 'closed' then timezone('utc', now()) when p_next_status <> 'closed' then null else closed_at end
  where id = p_capa_case_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'capa_case',
    p_capa_case_id,
    'capa_case_transitioned',
    v_actor,
    jsonb_build_object(
      'from_status', v_current_status,
      'to_status', p_next_status,
      'previous_updated_at', v_current_updated_at,
      'expected_updated_at', p_expected_updated_at
    )
  );

  return p_capa_case_id;
end;
$$;

revoke all on function public.transition_capa_case(uuid, public.capa_case_status, text, text, text, text, timestamptz) from public;

grant execute on function public.transition_capa_case(uuid, public.capa_case_status, text, text, text, text, timestamptz) to authenticated, service_role;

comment on function public.transition_capa_case(uuid, public.capa_case_status, text, text, text, text, timestamptz)
  is 'Transitions a CAPA case under the existing site/transition guards with compare-on-write protection on updated_at and audit logging.';

drop function if exists public.set_digital_label_status(uuid, public.digital_label_status, uuid);

create or replace function public.set_digital_label_status(
  p_label_id uuid,
  p_next_status public.digital_label_status,
  p_superseded_by_label_id uuid default null,
  p_expected_updated_at timestamptz default null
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
  v_current_updated_at timestamptz;
  v_superseding_menu_key text;
  v_superseding_locale text;
  v_superseding_status public.digital_label_status;
  v_superseding_release_projection_id uuid;
  v_actor text := public.resolve_actor('system');
begin
  if not public.can_manage_digital_labels() then
    raise exception 'current actor is not allowed to manage digital labels';
  end if;

  select label_status, menu_key, locale, release_projection_id, updated_at
  into v_current_status, v_menu_key, v_locale, v_release_projection_id, v_current_updated_at
  from public.digital_labels
  where id = p_label_id
  for update;

  if not found then
    raise exception 'digital label % not found', p_label_id;
  end if;

  if p_expected_updated_at is not null and v_current_updated_at is distinct from p_expected_updated_at then
    raise exception 'stale digital label status update';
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
      'superseded_by_label_id', p_superseded_by_label_id,
      'previous_updated_at', v_current_updated_at,
      'expected_updated_at', p_expected_updated_at
    )
  );

  return p_label_id;
end;
$$;

revoke all on function public.set_digital_label_status(uuid, public.digital_label_status, uuid, timestamptz) from public;

grant execute on function public.set_digital_label_status(uuid, public.digital_label_status, uuid, timestamptz) to authenticated, service_role;

comment on function public.set_digital_label_status(uuid, public.digital_label_status, uuid, timestamptz)
  is 'Transitions a digital label under the existing governance/release guards with compare-on-write protection on updated_at and audit logging.';

drop function if exists public.set_vendor_approval_status(uuid, public.vendor_approval_status, text, text);

create or replace function public.set_vendor_approval_status(
  p_vendor_id uuid,
  p_next_status public.vendor_approval_status,
  p_notes text default null,
  p_suspension_reason text default null,
  p_expected_updated_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current_status public.vendor_approval_status;
  v_current_updated_at timestamptz;
  v_actor text := public.resolve_actor('system');
begin
  if not public.can_manage_vendor_approval() then
    raise exception 'current actor is not allowed to manage vendor approval';
  end if;

  select approval_status, updated_at
  into v_current_status, v_current_updated_at
  from public.approved_vendors
  where id = p_vendor_id
  for update;

  if not found then
    raise exception 'approved vendor % not found', p_vendor_id;
  end if;

  if p_expected_updated_at is not null and v_current_updated_at is distinct from p_expected_updated_at then
    raise exception 'stale vendor approval update';
  end if;

  if v_current_status = p_next_status then
    return p_vendor_id;
  end if;

  if v_current_status = 'revoked' then
    raise exception 'revoked vendor % cannot transition to %', p_vendor_id, p_next_status;
  end if;

  if p_next_status = 'pending_review' and v_current_status <> 'pending_review' then
    raise exception 'vendor % cannot transition back to pending_review from %', p_vendor_id, v_current_status;
  end if;

  if p_next_status = 'suspended' and nullif(coalesce(p_suspension_reason, ''), '') is null then
    raise exception 'suspension reason is required when suspending vendor %', p_vendor_id;
  end if;

  update public.approved_vendors
  set
    approval_status = p_next_status,
    approved_by = case when p_next_status in ('approved', 'conditionally_approved') then v_actor else approved_by end,
    approved_at = case when p_next_status in ('approved', 'conditionally_approved') then timezone('utc', now()) else approved_at end,
    suspended_by = case when p_next_status = 'suspended' then v_actor else null end,
    suspended_at = case when p_next_status = 'suspended' then timezone('utc', now()) else null end,
    suspension_reason = case when p_next_status = 'suspended' then p_suspension_reason else null end,
    notes = coalesce(p_notes, notes)
  where id = p_vendor_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'approved_vendor',
    p_vendor_id,
    'vendor_approval_status_changed',
    v_actor,
    jsonb_build_object(
      'from_status', v_current_status,
      'to_status', p_next_status,
      'suspension_reason', p_suspension_reason,
      'previous_updated_at', v_current_updated_at,
      'expected_updated_at', p_expected_updated_at
    )
  );

  return p_vendor_id;
end;
$$;

revoke all on function public.set_vendor_approval_status(uuid, public.vendor_approval_status, text, text, timestamptz) from public;

grant execute on function public.set_vendor_approval_status(uuid, public.vendor_approval_status, text, text, timestamptz) to authenticated, service_role;

comment on function public.set_vendor_approval_status(uuid, public.vendor_approval_status, text, text, timestamptz)
  is 'Updates approved vendor status under the existing governance guard with compare-on-write protection on updated_at and audit logging.';

drop function if exists public.verify_supplier_coa(uuid, public.coa_verification_status, text);

create or replace function public.verify_supplier_coa(
  p_coa_id uuid,
  p_verification_status public.coa_verification_status,
  p_deviation_summary text default null,
  p_expected_updated_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current_status public.coa_verification_status;
  v_current_updated_at timestamptz;
  v_actor text := public.resolve_actor('system');
begin
  if not public.can_verify_supplier_coa() then
    raise exception 'current actor is not allowed to verify supplier COA';
  end if;

  if p_verification_status = 'pending' then
    raise exception 'supplier COA verification cannot transition back to pending';
  end if;

  if p_verification_status = 'superseded' then
    raise exception 'supplier COA supersede requires replacement-link contract';
  end if;

  select verification_status, updated_at
  into v_current_status, v_current_updated_at
  from public.supplier_coa_records
  where id = p_coa_id
  for update;

  if not found then
    raise exception 'supplier COA % not found', p_coa_id;
  end if;

  if p_expected_updated_at is not null and v_current_updated_at is distinct from p_expected_updated_at then
    raise exception 'stale supplier COA verification update';
  end if;

  if v_current_status = p_verification_status then
    return p_coa_id;
  end if;

  if v_current_status = 'superseded' then
    raise exception 'supplier COA % is already superseded', p_coa_id;
  end if;

  if p_verification_status in ('accepted_with_deviation', 'rejected')
    and nullif(coalesce(p_deviation_summary, ''), '') is null then
    raise exception 'deviation summary is required when supplier COA verification becomes %', p_verification_status;
  end if;

  update public.supplier_coa_records
  set
    verification_status = p_verification_status,
    deviation_summary = coalesce(p_deviation_summary, deviation_summary),
    verified_by = v_actor,
    verified_at = timezone('utc', now())
  where id = p_coa_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values (
    'supplier_coa_record',
    p_coa_id,
    'supplier_coa_verified',
    v_actor,
    jsonb_build_object(
      'from_status', v_current_status,
      'to_status', p_verification_status,
      'previous_updated_at', v_current_updated_at,
      'expected_updated_at', p_expected_updated_at
    )
  );

  return p_coa_id;
end;
$$;

revoke all on function public.verify_supplier_coa(uuid, public.coa_verification_status, text, timestamptz) from public;

grant execute on function public.verify_supplier_coa(uuid, public.coa_verification_status, text, timestamptz) to authenticated, service_role;

comment on function public.verify_supplier_coa(uuid, public.coa_verification_status, text, timestamptz)
  is 'Verifies supplier COA records under the existing governance contract with compare-on-write protection on updated_at and audit logging.';