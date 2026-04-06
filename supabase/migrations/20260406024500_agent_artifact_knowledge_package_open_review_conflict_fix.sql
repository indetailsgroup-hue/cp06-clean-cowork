-- Agent Artifact Knowledge-Package Open-Review Conflict Fix
-- Depends on:
--   20260406020500_agent_artifact_knowledge_package_promotion_ambiguity_fix.sql

create or replace function public.promote_agent_artifact_to_knowledge_package(
  p_artifact_id uuid,
  p_target_payload jsonb default '{}'::jsonb
)
returns table (
  artifact_id uuid,
  family_id uuid,
  package_id uuid,
  package_status public.package_status,
  artifact_status public.agent_artifact_status
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_workflow_id uuid;
  v_artifact_type public.agent_artifact_type;
  v_current_artifact_status public.agent_artifact_status;
  v_artifact_title text;
  v_artifact_payload jsonb;
  v_linked_entity_type text;
  v_linked_entity_id uuid;
  v_workflow_package_id uuid;
  v_payload jsonb;
  v_payload_package_id uuid;
  v_payload_family_id uuid;
  v_existing_package_family_id uuid;
  v_existing_package_status public.package_status;
  v_existing_version_label text;
  v_effective_family_id uuid;
  v_effective_package_id uuid;
  v_effective_status public.package_status;
  v_existing_family_code text;
  v_family_code text;
  v_canonical_name text;
  v_domain_type text;
  v_owner_role text;
  v_linked_paste_ids text[] := '{}'::text[];
  v_linked_menu_ids text[] := '{}'::text[];
  v_has_linked_paste_ids boolean := false;
  v_has_linked_menu_ids boolean := false;
  v_version_label text;
  v_title text;
  v_objective text;
  v_source_channel public.source_channel;
  v_requested_status public.package_status;
  v_risk_level public.risk_level;
  v_risk_flags_json jsonb;
  v_change_summary text;
  v_created_by text;
  v_human_owner text;
  v_supersedes_package_id uuid;
  v_open_review boolean := false;
  v_review_tasks jsonb := '[]'::jsonb;
  v_review_task jsonb;
  v_review_stage text;
  v_review_role public.review_role;
  v_review_assignee text;
  v_review_checklist jsonb;
  v_seeded_task_count integer := 0;
  v_actor text := public.resolve_actor('system');
begin
  if not public.can_operate_agent_control_plane() then
    raise exception 'current actor is not allowed to promote agent artifacts into knowledge packages';
  end if;

  if jsonb_typeof(coalesce(p_target_payload, '{}'::jsonb)) <> 'object' then
    raise exception 'knowledge package promotion payload must be a json object';
  end if;

  select
    aa.workflow_id,
    aa.artifact_type,
    aa.artifact_status,
    aa.artifact_title,
    aa.artifact_payload,
    aa.linked_entity_type,
    aa.linked_entity_id,
    aw.package_id
  into
    v_workflow_id,
    v_artifact_type,
    v_current_artifact_status,
    v_artifact_title,
    v_artifact_payload,
    v_linked_entity_type,
    v_linked_entity_id,
    v_workflow_package_id
  from public.agent_artifacts aa
  join public.agent_workflows aw on aw.id = aa.workflow_id
  where aa.id = p_artifact_id
  for update of aa, aw;

  if not found then
    raise exception 'agent artifact % not found', p_artifact_id;
  end if;

  if v_artifact_type <> 'knowledge_package_candidate' then
    raise exception 'promote_agent_artifact_to_knowledge_package only accepts knowledge_package_candidate artifacts, got %', v_artifact_type;
  end if;

  v_payload := coalesce(v_artifact_payload, '{}'::jsonb) || coalesce(p_target_payload, '{}'::jsonb);

  if jsonb_typeof(v_payload) <> 'object' then
    raise exception 'merged knowledge package payload must be a json object';
  end if;

  if v_current_artifact_status = 'emitted' then
    if v_linked_entity_type = 'knowledge_package' and v_linked_entity_id is not null then
      select kp.family_id, kp.package_status
      into v_effective_family_id, v_effective_status
      from public.knowledge_packages kp
      where kp.id = v_linked_entity_id;

      if not found then
        raise exception 'knowledge package % linked from emitted artifact % no longer exists', v_linked_entity_id, p_artifact_id;
      end if;

      return query
      select p_artifact_id, v_effective_family_id, v_linked_entity_id, v_effective_status, v_current_artifact_status;
      return;
    end if;

    raise exception 'agent artifact % is already emitted to % (%)', p_artifact_id, v_linked_entity_type, v_linked_entity_id;
  end if;

  if v_current_artifact_status in ('rejected', 'superseded') then
    raise exception 'agent artifact % cannot be promoted from status %', p_artifact_id, v_current_artifact_status;
  end if;

  if v_current_artifact_status <> 'approved' then
    raise exception 'agent artifact % must be approved before promotion; current status is %', p_artifact_id, v_current_artifact_status;
  end if;

  if v_linked_entity_type is not null or v_linked_entity_id is not null then
    raise exception 'agent artifact % is already linked to % (%)', p_artifact_id, v_linked_entity_type, v_linked_entity_id;
  end if;

  if v_payload ? 'risk_flags_json' and jsonb_typeof(v_payload -> 'risk_flags_json') <> 'array' then
    raise exception 'knowledge package risk_flags_json must be a json array';
  end if;

  if v_payload ? 'linked_paste_ids' then
    if jsonb_typeof(v_payload -> 'linked_paste_ids') <> 'array' then
      raise exception 'knowledge package linked_paste_ids must be a json array';
    end if;

    select coalesce(array_agg(value), '{}'::text[])
    into v_linked_paste_ids
    from jsonb_array_elements_text(v_payload -> 'linked_paste_ids') as value;

    v_has_linked_paste_ids := true;
  end if;

  if v_payload ? 'linked_menu_ids' then
    if jsonb_typeof(v_payload -> 'linked_menu_ids') <> 'array' then
      raise exception 'knowledge package linked_menu_ids must be a json array';
    end if;

    select coalesce(array_agg(value), '{}'::text[])
    into v_linked_menu_ids
    from jsonb_array_elements_text(v_payload -> 'linked_menu_ids') as value;

    v_has_linked_menu_ids := true;
  end if;

  if v_payload ? 'review_tasks' and jsonb_typeof(v_payload -> 'review_tasks') <> 'array' then
    raise exception 'knowledge package review_tasks must be a json array';
  end if;

  v_payload_package_id := nullif(v_payload ->> 'package_id', '')::uuid;
  if v_payload_package_id is not null and v_workflow_package_id is not null and v_payload_package_id <> v_workflow_package_id then
    raise exception 'promotion package_id % does not match workflow package_id %', v_payload_package_id, v_workflow_package_id;
  end if;

  v_effective_package_id := coalesce(v_payload_package_id, v_workflow_package_id);

  if v_effective_package_id is not null then
    select kp.family_id, kp.package_status, kp.version_label
    into v_existing_package_family_id, v_existing_package_status, v_existing_version_label
    from public.knowledge_packages kp
    where kp.id = v_effective_package_id
    for update;

    if not found then
      raise exception 'knowledge package % not found', v_effective_package_id;
    end if;

    if v_existing_package_status in ('in_review', 'approved', 'released', 'archived') then
      raise exception 'knowledge package % cannot be promoted from immutable status %', v_effective_package_id, v_existing_package_status;
    end if;

    v_effective_family_id := v_existing_package_family_id;
  end if;

  v_payload_family_id := nullif(v_payload ->> 'family_id', '')::uuid;
  v_family_code := nullif(v_payload ->> 'family_code', '');
  v_canonical_name := nullif(v_payload ->> 'canonical_name', '');
  v_domain_type := nullif(v_payload ->> 'domain_type', '');
  v_owner_role := nullif(v_payload ->> 'owner_role', '');

  if v_effective_family_id is null then
    if v_payload_family_id is not null then
      select pf.id, pf.family_code
      into v_effective_family_id, v_existing_family_code
      from public.package_families pf
      where pf.id = v_payload_family_id
      for update;

      if not found then
        raise exception 'package family % not found', v_payload_family_id;
      end if;
    elsif v_family_code is not null then
      select pf.id, pf.family_code
      into v_effective_family_id, v_existing_family_code
      from public.package_families pf
      where pf.family_code = v_family_code
      for update;

      if not found then
        if v_canonical_name is null then
          raise exception 'knowledge package promotion requires canonical_name when creating a new package family';
        end if;

        if v_domain_type is null then
          raise exception 'knowledge package promotion requires domain_type when creating a new package family';
        end if;

        insert into public.package_families (
          family_code,
          canonical_name,
          domain_type,
          linked_paste_ids,
          linked_menu_ids,
          owner_role
        )
        values (
          v_family_code,
          v_canonical_name,
          v_domain_type,
          coalesce(v_linked_paste_ids, '{}'::text[]),
          coalesce(v_linked_menu_ids, '{}'::text[]),
          coalesce(v_owner_role, 'knowledge_curator')
        )
        returning id, family_code into v_effective_family_id, v_existing_family_code;
      end if;
    else
      raise exception 'knowledge package promotion requires family_id or family_code';
    end if;
  else
    select pf.family_code
    into v_existing_family_code
    from public.package_families pf
    where pf.id = v_effective_family_id
    for update;

    if not found then
      raise exception 'package family % not found', v_effective_family_id;
    end if;
  end if;

  if v_family_code is not null and v_existing_family_code is not null and v_family_code <> v_existing_family_code then
    raise exception 'family_code % does not match resolved package family %', v_family_code, v_existing_family_code;
  end if;

  update public.package_families
  set
    canonical_name = case when v_canonical_name is not null then v_canonical_name else canonical_name end,
    domain_type = case when v_domain_type is not null then v_domain_type else domain_type end,
    linked_paste_ids = case when v_has_linked_paste_ids then v_linked_paste_ids else linked_paste_ids end,
    linked_menu_ids = case when v_has_linked_menu_ids then v_linked_menu_ids else linked_menu_ids end,
    owner_role = case when v_owner_role is not null then v_owner_role else owner_role end
  where id = v_effective_family_id;

  v_version_label := nullif(v_payload ->> 'version_label', '');
  if v_effective_package_id is null and v_version_label is null then
    raise exception 'knowledge package promotion requires version_label';
  end if;

  if v_effective_package_id is null then
    select kp.id, kp.package_status
    into v_effective_package_id, v_existing_package_status
    from public.knowledge_packages kp
    where kp.family_id = v_effective_family_id
      and kp.version_label = v_version_label
    for update;

    if found and v_existing_package_status in ('in_review', 'approved', 'released', 'archived') then
      raise exception 'knowledge package % cannot be promoted from immutable status %', v_effective_package_id, v_existing_package_status;
    end if;
  elsif v_version_label is not null and v_version_label <> v_existing_version_label then
    raise exception 'version_label % does not match resolved package % version %', v_version_label, v_effective_package_id, v_existing_version_label;
  end if;

  v_title := coalesce(nullif(v_payload ->> 'title', ''), nullif(v_artifact_title, ''));
  v_objective := coalesce(v_payload ->> 'objective', '');
  v_source_channel := coalesce(nullif(v_payload ->> 'source_channel', '')::public.source_channel, 'ai_generated'::public.source_channel);
  v_risk_level := coalesce(nullif(v_payload ->> 'risk_level', '')::public.risk_level, 'low'::public.risk_level);
  v_risk_flags_json := case
    when v_payload ? 'risk_flags_json' then coalesce(v_payload -> 'risk_flags_json', '[]'::jsonb)
    else '[]'::jsonb
  end;
  v_change_summary := coalesce(v_payload ->> 'change_summary', '');
  v_created_by := coalesce(nullif(v_payload ->> 'created_by', ''), v_actor);
  v_human_owner := coalesce(nullif(v_payload ->> 'human_owner', ''), v_actor);
  v_supersedes_package_id := nullif(v_payload ->> 'supersedes_package_id', '')::uuid;
  v_open_review := case
    when v_payload ? 'open_review' then coalesce(nullif(v_payload ->> 'open_review', '')::boolean, false)
    else false
  end;

  if v_effective_package_id is null then
    insert into public.knowledge_packages as kp (
      family_id,
      version_label,
      title,
      objective,
      source_channel,
      package_status,
      risk_level,
      risk_flags_json,
      change_summary,
      created_by,
      human_owner,
      supersedes_package_id
    )
    values (
      v_effective_family_id,
      v_version_label,
      coalesce(v_title, 'Promoted knowledge package'),
      v_objective,
      v_source_channel,
      'human_edited'::public.package_status,
      v_risk_level,
      v_risk_flags_json,
      v_change_summary,
      v_created_by,
      v_human_owner,
      v_supersedes_package_id
    )
    returning kp.id, kp.package_status into v_effective_package_id, v_effective_status;
  else
    update public.knowledge_packages as kp
    set
      title = coalesce(v_title, kp.title),
      objective = case when v_payload ? 'objective' then v_objective else kp.objective end,
      source_channel = coalesce(v_source_channel, kp.source_channel),
      risk_level = coalesce(v_risk_level, kp.risk_level),
      risk_flags_json = case when v_payload ? 'risk_flags_json' then v_risk_flags_json else kp.risk_flags_json end,
      change_summary = case when v_payload ? 'change_summary' then v_change_summary else kp.change_summary end,
      human_owner = coalesce(v_human_owner, kp.human_owner),
      supersedes_package_id = coalesce(v_supersedes_package_id, kp.supersedes_package_id)
    where kp.id = v_effective_package_id
    returning kp.package_status into v_effective_status;
  end if;

  if v_open_review then
    v_review_tasks := case
      when v_payload ? 'review_tasks' and jsonb_array_length(v_payload -> 'review_tasks') > 0 then v_payload -> 'review_tasks'
      else jsonb_build_array(
        jsonb_build_object('stage', 'science', 'review_role', 'food_science', 'checklist_json', '{}'::jsonb),
        jsonb_build_object('stage', 'operations', 'review_role', 'operations', 'checklist_json', '{}'::jsonb),
        jsonb_build_object('stage', 'finance', 'review_role', 'finance', 'checklist_json', '{}'::jsonb)
      )
    end;

    for v_review_task in
      select value
      from jsonb_array_elements(v_review_tasks)
    loop
      if jsonb_typeof(v_review_task) <> 'object' then
        raise exception 'knowledge package review_tasks entries must be json objects';
      end if;

      v_review_role := nullif(v_review_task ->> 'review_role', '')::public.review_role;
      if v_review_role is null then
        raise exception 'knowledge package review_tasks entries require review_role';
      end if;

      v_review_stage := coalesce(
        nullif(v_review_task ->> 'stage', ''),
        case v_review_role
          when 'knowledge_curator' then 'curation'
          when 'food_science' then 'science'
          when 'operations' then 'operations'
          when 'finance' then 'finance'
          when 'qa_release' then 'release'
          when 'executive_owner' then 'executive'
        end
      );
      v_review_assignee := nullif(v_review_task ->> 'assignee', '');

      if v_review_task ? 'checklist_json' and jsonb_typeof(v_review_task -> 'checklist_json') <> 'object' then
        raise exception 'knowledge package review_tasks checklist_json must be a json object';
      end if;

      v_review_checklist := case
        when v_review_task ? 'checklist_json' then coalesce(v_review_task -> 'checklist_json', '{}'::jsonb)
        else '{}'::jsonb
      end;

      insert into public.review_tasks (
        package_id,
        stage,
        review_role,
        assignee,
        checklist_json,
        decision,
        blocking_issues,
        review_notes,
        completed_at
      )
      values (
        v_effective_package_id,
        v_review_stage,
        v_review_role,
        v_review_assignee,
        v_review_checklist,
        'pending',
        '[]'::jsonb,
        null,
        null
      )
      on conflict on constraint review_tasks_package_stage_role_key
      do update
      set
        assignee = coalesce(excluded.assignee, public.review_tasks.assignee),
        checklist_json = excluded.checklist_json,
        decision = 'pending',
        blocking_issues = '[]'::jsonb,
        review_notes = null,
        completed_at = null;

      v_seeded_task_count := v_seeded_task_count + 1;
    end loop;

    v_effective_status := public.sync_package_status_from_review_tasks(v_effective_package_id, v_actor);
  else
    v_requested_status := coalesce(nullif(v_payload ->> 'package_status', '')::public.package_status, 'human_edited'::public.package_status);

    if v_requested_status not in ('ai_draft', 'human_edited') then
      raise exception 'knowledge package promotion without open_review only allows ai_draft or human_edited package_status, got %', v_requested_status;
    end if;

    update public.knowledge_packages as kp
    set package_status = v_requested_status
    where kp.id = v_effective_package_id;

    v_effective_status := v_requested_status;
  end if;

  update public.agent_workflows as aw
  set package_id = coalesce(aw.package_id, v_effective_package_id)
  where aw.id = v_workflow_id;

  update public.agent_artifacts
  set
    artifact_status = 'emitted',
    linked_entity_type = 'knowledge_package',
    linked_entity_id = v_effective_package_id
  where id = p_artifact_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values
    (
      'package_family',
      v_effective_family_id,
      'package_family_upserted_from_agent_artifact',
      v_actor,
      jsonb_build_object(
        'artifact_id', p_artifact_id,
        'workflow_id', v_workflow_id,
        'family_code', v_existing_family_code
      )
    ),
    (
      'knowledge_package',
      v_effective_package_id,
      'knowledge_package_upserted_from_agent_artifact',
      v_actor,
      jsonb_build_object(
        'artifact_id', p_artifact_id,
        'workflow_id', v_workflow_id,
        'family_id', v_effective_family_id,
        'package_status', v_effective_status,
        'open_review', v_open_review,
        'seeded_review_task_count', v_seeded_task_count
      )
    ),
    (
      'agent_artifact',
      p_artifact_id,
      'agent_artifact_promoted_to_knowledge_package',
      v_actor,
      jsonb_build_object(
        'workflow_id', v_workflow_id,
        'family_id', v_effective_family_id,
        'package_id', v_effective_package_id,
        'package_status', v_effective_status,
        'open_review', v_open_review
      )
    );

  return query
  select p_artifact_id, v_effective_family_id, v_effective_package_id, v_effective_status, 'emitted'::public.agent_artifact_status;
end;
$$;

revoke all on function public.promote_agent_artifact_to_knowledge_package(uuid, jsonb) from public;

grant execute on function public.promote_agent_artifact_to_knowledge_package(uuid, jsonb) to authenticated, service_role;

comment on function public.promote_agent_artifact_to_knowledge_package(uuid, jsonb)
  is 'Promotes an approved knowledge_package_candidate artifact into package_families/knowledge_packages, optionally seeds review_tasks, then marks the artifact as emitted and linked to the knowledge_package.';