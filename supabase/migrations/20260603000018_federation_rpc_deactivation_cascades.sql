-- Security & Access Federation (Module C12) — Deactivation cascade RPCs
-- handle_user_deactivation(p_principal_id) revokes every active grant for a
-- principal, audits each revocation with cascade='user_deactivation', and
-- recomputes the projection to empty roles/site_codes.
-- handle_site_deactivation(p_site_code, p_auto_revoke) flags every active grant
-- for an inactive site for review and, when p_auto_revoke is true, revokes the
-- already-flagged grants, audits each with cascade='site_deactivation', and
-- recomputes each affected principal's projection.
-- Both are SECURITY DEFINER and re-check public.is_access_admin() (42501 on deny);
-- the actor is resolved from the JWT via public.resolve_actor (never a client arg).
-- Covers Requirements: 8.1, 8.2, 8.3, 8.4

-- =============================================================================
-- Function: handle_user_deactivation
-- User deactivation: revoke all grants, project to empty (Req 8.1, 8.4).
-- =============================================================================
create or replace function public.handle_user_deactivation(p_principal_id uuid)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_count integer := 0;
  v_g record;
begin
  if not public.is_access_admin() then
    raise exception 'permission denied' using errcode = '42501';
  end if;

  for v_g in
    select * from public.access_grants where principal_id = p_principal_id and status = 'active'
  loop
    update public.access_grants
      set status = 'revoked', revoked_by = v_actor, revoked_at = timezone('utc', now())
    where id = v_g.id;
    insert into public.federation_audit_log (event_type, principal_id, role_key, site_code, performed_by, after_state)
    values ('grant_revoked', v_g.principal_id, v_g.role_key, v_g.site_code, v_actor,
      jsonb_build_object('cascade', 'user_deactivation'));   -- Req 8.4
    v_count := v_count + 1;
  end loop;

  perform public.recompute_app_metadata_projection(p_principal_id);  -- → empty roles/site_codes (Req 8.1)
  return v_count;
end;
$$;

-- =============================================================================
-- Function: handle_site_deactivation
-- Site deactivation: flag matching active branch grants; optionally auto-revoke
-- flagged (Req 8.2, 8.3, 8.4).
-- =============================================================================
create or replace function public.handle_site_deactivation(
  p_site_code text, p_auto_revoke boolean default false)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_count integer := 0;
  v_g record;
begin
  if not public.is_access_admin() then
    raise exception 'permission denied' using errcode = '42501';
  end if;

  -- Flag every active branch-scoped grant for that site (Req 8.2)
  update public.access_grants
    set revocation_review_flag = true
  where site_code = p_site_code and status = 'active';

  insert into public.federation_audit_log (event_type, site_code, performed_by, after_state)
  values ('site_flagged_for_review', p_site_code, v_actor,
    jsonb_build_object('auto_revoke', p_auto_revoke));

  if p_auto_revoke then          -- Req 8.3: revoke ONLY already-flagged grants
    for v_g in
      select * from public.access_grants
      where site_code = p_site_code and status = 'active' and revocation_review_flag = true
    loop
      update public.access_grants
        set status = 'revoked', revoked_by = v_actor, revoked_at = timezone('utc', now())
      where id = v_g.id;
      insert into public.federation_audit_log (event_type, principal_id, role_key, site_code, performed_by, after_state)
      values ('grant_revoked', v_g.principal_id, v_g.role_key, v_g.site_code, v_actor,
        jsonb_build_object('cascade', 'site_deactivation'));   -- Req 8.4
      perform public.recompute_app_metadata_projection(v_g.principal_id);  -- Req 8.3
      v_count := v_count + 1;
    end loop;
  end if;
  return v_count;
end;
$$;
