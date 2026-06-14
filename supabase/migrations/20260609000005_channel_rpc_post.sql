-- Channel Profitability (Module A15) — Snapshot posting write RPC
--   * post_profitability_snapshot — transition a DRAFT profitability_snapshot to POSTED;
--                                   record posted_by via resolve_actor() + posted_at;
--                                   immutable thereafter via the guard from
--                                   20260609000001 (guard_profitability_snapshot_immutable);
--                                   audit snapshot_posted (Req 5.1)
--
-- Mirrors A14's post_snapshot (20260608000006): SECURITY DEFINER, set search_path = public,
-- re-checks is_costing_role() FIRST (42501), the draft -> posted UPDATE is the only legal
-- transition (the immutability guard freezes the snapshot from there), records the actor +
-- posted_at, and appends an append-only audit entry. Rejects an unknown id or an already-posted
-- snapshot with check_violation.
--
-- Conventions: lowercase SQL, public. schema, SECURITY DEFINER with set search_path = public,
-- errcode 42501 permission denied / check_violation validation, audit actor via
-- public.resolve_actor('system'). Applies after 20260609000004 (compute write RPC), so the A15
-- enums, tables, audit log, RLS policies, the create/retire RPCs, and compute_channel_profitability
-- already exist; reuses C12 (resolve_actor) and A14 (is_costing_role) — redefines none.

-- =============================================================================
-- post_profitability_snapshot — transition a draft snapshot to posted (Req 5.1)
-- Records posted_by via resolve_actor() + posted_at. The
-- guard_profitability_snapshot_immutable trigger freezes the snapshot thereafter. Rejects an
-- unknown id or an already-posted snapshot with check_violation.
-- =============================================================================

create or replace function public.post_profitability_snapshot(p_snapshot_id uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_snap public.profitability_snapshot%rowtype;
  v_channel text;
begin
  -- Authorization re-check FIRST (Req 7.3, 7.4)
  if not public.is_costing_role() then
    raise exception 'permission denied: costing role required' using errcode = '42501';
  end if;

  select * into v_snap from public.profitability_snapshot where id = p_snapshot_id;
  if not found then
    raise exception 'unknown profitability_snapshot %', p_snapshot_id using errcode = 'check_violation';
  end if;

  if v_snap.status = 'posted' then
    raise exception 'profitability_snapshot % is already posted', p_snapshot_id
      using errcode = 'check_violation';
  end if;

  v_channel := v_snap.base_sales_type::text || ':' || coalesce(v_snap.sub_channel::text, '');

  -- The draft -> posted transition is the only legal UPDATE of a posted-bound snapshot; the
  -- immutability guard freezes it from here (Req 5.1, 5.2, 5.7).
  update public.profitability_snapshot
     set status = 'posted',
         posted_by = v_actor,
         posted_at = timezone('utc', now())
   where id = p_snapshot_id;

  -- Audit snapshot_posted with the canonical channel id, the snapshot's provenance, and the
  -- A14 basis source (Req 5.1, 6.1, 6.3).
  insert into public.channel_profitability_audit_log (event_type, entity_ref, brand_scope,
    site_code, channel, provenance, a14_basis_source, performed_by)
  values ('snapshot_posted', p_snapshot_id, v_snap.brand_scope, v_snap.site_code, v_channel,
    v_snap.provenance, v_snap.a14_cost_basis_source, v_actor);

  return p_snapshot_id;
end;
$$;

comment on function public.post_profitability_snapshot(uuid) is
  'SECURITY DEFINER: re-checks is_costing_role() (42501), transitions a DRAFT profitability_snapshot to POSTED recording posted_by = resolve_actor() + posted_at (immutable thereafter via guard_profitability_snapshot_immutable), rejects an unknown id or an already-posted snapshot with check_violation, and audits snapshot_posted carrying the canonical channel id, provenance, and a14_basis_source (Req 5.1, 7.3, 7.4).';
