-- Agent Artifact Knowledge-Document Promotion Bridge
-- Depends on:
--   20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql
--   20260404155000_agent_artifact_review_action.sql

create or replace function public.promote_agent_artifact_to_knowledge_document(
  p_artifact_id uuid,
  p_target_payload jsonb default '{}'::jsonb
)
returns table (
  artifact_id uuid,
  document_id uuid,
  section_id uuid,
  package_id uuid,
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
  v_effective_package_id uuid;
  v_doc_code text;
  v_document_type public.document_type;
  v_document_id uuid;
  v_section_key text;
  v_section_id uuid;
  v_title text;
  v_source_uri text;
  v_source_checksum text;
  v_language text;
  v_version_note text;
  v_metadata jsonb;
  v_section_heading text;
  v_section_body_md text;
  v_section_sort_order integer;
  v_section_structured_payload jsonb;
  v_actor text := public.resolve_actor('system');
begin
  if not public.can_operate_agent_control_plane() then
    raise exception 'current actor is not allowed to promote agent artifacts into knowledge documents';
  end if;

  if jsonb_typeof(coalesce(p_target_payload, '{}'::jsonb)) <> 'object' then
    raise exception 'knowledge document promotion payload must be a json object';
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

  if v_artifact_type <> 'document_draft' then
    raise exception 'promote_agent_artifact_to_knowledge_document only accepts document_draft artifacts, got %', v_artifact_type;
  end if;

  v_payload := coalesce(v_artifact_payload, '{}'::jsonb) || coalesce(p_target_payload, '{}'::jsonb);

  if jsonb_typeof(v_payload) <> 'object' then
    raise exception 'merged knowledge document payload must be a json object';
  end if;

  v_section_key := nullif(v_payload ->> 'section_key', '');

  if v_current_artifact_status = 'emitted' then
    if v_linked_entity_type = 'knowledge_document' and v_linked_entity_id is not null then
      select kd.package_id
      into v_effective_package_id
      from public.knowledge_documents kd
      where kd.id = v_linked_entity_id;

      if not found then
        raise exception 'knowledge document % linked from emitted artifact % no longer exists', v_linked_entity_id, p_artifact_id;
      end if;

      if v_section_key is not null then
        select ds.id
        into v_section_id
        from public.document_sections ds
        where ds.document_id = v_linked_entity_id
          and ds.section_key = v_section_key;
      end if;

      return query
      select p_artifact_id, v_linked_entity_id, v_section_id, v_effective_package_id, v_current_artifact_status;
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

  v_payload_package_id := nullif(v_payload ->> 'package_id', '')::uuid;

  if v_payload_package_id is not null and v_workflow_package_id is not null and v_payload_package_id <> v_workflow_package_id then
    raise exception 'promotion package_id % does not match workflow package_id %', v_payload_package_id, v_workflow_package_id;
  end if;

  v_effective_package_id := coalesce(v_payload_package_id, v_workflow_package_id);
  if v_effective_package_id is null then
    raise exception 'knowledge document promotion requires package_id in workflow or payload';
  end if;

  v_doc_code := nullif(v_payload ->> 'doc_code', '');
  if v_doc_code is null then
    raise exception 'knowledge document promotion requires doc_code';
  end if;

  if v_payload ? 'metadata' and jsonb_typeof(v_payload -> 'metadata') <> 'object' then
    raise exception 'knowledge document metadata must be a json object';
  end if;

  v_document_type := nullif(v_payload ->> 'document_type', '')::public.document_type;
  v_title := coalesce(nullif(v_payload ->> 'title', ''), nullif(v_artifact_title, ''));
  v_source_uri := nullif(v_payload ->> 'source_uri', '');
  v_source_checksum := nullif(v_payload ->> 'source_checksum', '');
  v_language := nullif(v_payload ->> 'language', '');
  v_version_note := nullif(v_payload ->> 'version_note', '');
  v_metadata := case when v_payload ? 'metadata' then coalesce(v_payload -> 'metadata', '{}'::jsonb) else null end;

  select kd.id
  into v_document_id
  from public.knowledge_documents kd
  where kd.package_id = v_effective_package_id
    and kd.doc_code = v_doc_code
  for update;

  if not found then
    if v_document_type is null then
      raise exception 'knowledge document promotion requires document_type when doc_code % does not exist yet', v_doc_code;
    end if;

    insert into public.knowledge_documents (
      package_id,
      doc_code,
      document_type,
      title,
      source_uri,
      source_checksum,
      language,
      version_note,
      metadata
    )
    values (
      v_effective_package_id,
      v_doc_code,
      v_document_type,
      coalesce(v_title, 'Promoted knowledge document'),
      v_source_uri,
      v_source_checksum,
      coalesce(v_language, 'th'),
      v_version_note,
      coalesce(v_metadata, '{}'::jsonb)
    )
    returning id into v_document_id;
  else
    update public.knowledge_documents
    set
      document_type = coalesce(v_document_type, document_type),
      title = coalesce(v_title, title),
      source_uri = coalesce(v_source_uri, source_uri),
      source_checksum = coalesce(v_source_checksum, source_checksum),
      language = coalesce(v_language, language),
      version_note = coalesce(v_version_note, version_note),
      metadata = coalesce(v_metadata, metadata)
    where id = v_document_id;
  end if;

  v_section_heading := nullif(v_payload ->> 'section_heading', '');
  v_section_body_md := case when v_payload ? 'section_body_md' then coalesce(v_payload ->> 'section_body_md', '') else null end;
  v_section_sort_order := case
    when v_payload ? 'section_sort_order' then coalesce(nullif(v_payload ->> 'section_sort_order', '')::integer, 0)
    else null
  end;
  v_section_structured_payload := case
    when v_payload ? 'section_structured_payload' then v_payload -> 'section_structured_payload'
    else null
  end;

  if v_section_key is not null then
    select ds.id
    into v_section_id
    from public.document_sections ds
    where ds.document_id = v_document_id
      and ds.section_key = v_section_key
    for update;

    if not found then
      insert into public.document_sections (
        document_id,
        section_key,
        heading,
        body_md,
        structured_payload,
        sort_order
      )
      values (
        v_document_id,
        v_section_key,
        coalesce(v_section_heading, v_title, 'Promoted section'),
        coalesce(v_section_body_md, ''),
        v_section_structured_payload,
        coalesce(v_section_sort_order, 0)
      )
      returning id into v_section_id;
    else
      update public.document_sections
      set
        heading = coalesce(v_section_heading, heading),
        body_md = case when v_payload ? 'section_body_md' then coalesce(v_section_body_md, '') else body_md end,
        structured_payload = case when v_payload ? 'section_structured_payload' then v_section_structured_payload else structured_payload end,
        sort_order = coalesce(v_section_sort_order, sort_order)
      where id = v_section_id;
    end if;
  end if;

  update public.agent_workflows
  set package_id = coalesce(package_id, v_effective_package_id)
  where id = v_workflow_id;

  update public.agent_artifacts
  set
    artifact_status = 'emitted',
    linked_entity_type = 'knowledge_document',
    linked_entity_id = v_document_id
  where id = p_artifact_id;

  insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
  values
    (
      'knowledge_document',
      v_document_id,
      'knowledge_document_upserted_from_agent_artifact',
      v_actor,
      jsonb_build_object(
        'artifact_id', p_artifact_id,
        'workflow_id', v_workflow_id,
        'package_id', v_effective_package_id,
        'doc_code', v_doc_code,
        'section_id', v_section_id
      )
    ),
    (
      'agent_artifact',
      p_artifact_id,
      'agent_artifact_promoted_to_knowledge_document',
      v_actor,
      jsonb_build_object(
        'workflow_id', v_workflow_id,
        'package_id', v_effective_package_id,
        'document_id', v_document_id,
        'section_id', v_section_id,
        'doc_code', v_doc_code
      )
    );

  if v_section_id is not null then
    insert into public.audit_events (entity_type, entity_id, event_type, actor, payload_json)
    values (
      'document_section',
      v_section_id,
      'document_section_upserted_from_agent_artifact',
      v_actor,
      jsonb_build_object(
        'artifact_id', p_artifact_id,
        'workflow_id', v_workflow_id,
        'document_id', v_document_id,
        'section_key', v_section_key
      )
    );
  end if;

  return query
  select p_artifact_id, v_document_id, v_section_id, v_effective_package_id, 'emitted'::public.agent_artifact_status;
end;
$$;

revoke all on function public.promote_agent_artifact_to_knowledge_document(uuid, jsonb) from public;

grant execute on function public.promote_agent_artifact_to_knowledge_document(uuid, jsonb) to authenticated, service_role;

comment on function public.promote_agent_artifact_to_knowledge_document(uuid, jsonb)
  is 'Promotes an approved document_draft artifact into knowledge_documents/document_sections, then marks the artifact as emitted and linked to the target knowledge_document.';