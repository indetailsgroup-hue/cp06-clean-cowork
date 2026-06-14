-- AI Sales Forecasting (Sales_Forecast_Engine) — record_input_sync RPC
-- SECURITY DEFINER RPC that records a single input-synchronization attempt
-- (POS / LINE / aggregator) into the append-only forecast_input_sync_log and
-- writes a matching forecast_audit_log entry. Mirrors the C12 RPC style:
-- SECURITY DEFINER with `set search_path = public`, re-checks the caller via
-- public.is_forecast_admin(), and resolves the actor via public.resolve_actor()
-- rather than trusting a client-supplied identifier.
--
-- A successful or partial sync records an `input_synced` audit event; a failed
-- sync records an `input_sync_failed` audit event with the supplied error_detail.
-- Every call only APPENDS rows — it never updates or deletes prior sync-log
-- rows, so the most recent successfully synchronized data stays intact (Req 3.4).
--
-- Reuses C12: public.is_forecast_admin() (built on has_any_app_role()),
--   public.resolve_actor(text).
-- Applies AFTER the append-only logs (20260604000002) and access helpers
-- (20260604000003). Does NOT redefine the auth model.
-- Covers Requirements: 3.1, 3.3, 3.4, 10.5, 11.1

-- =============================================================================
-- Function: record_input_sync
-- Append a Forecast_Input_Sync_Log entry for a (site_code, source) attempt and
-- record the corresponding audit event. Returns the new sync-log row id.
-- =============================================================================

create or replace function public.record_input_sync(
  p_site_code text,
  p_source public.sync_source,
  p_status public.sync_status,
  p_record_count integer default 0,
  p_error_detail jsonb default null
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_sync_id uuid;
  v_event public.forecast_event_type;
  v_record_count integer := coalesce(p_record_count, 0);
begin
  -- Authorization re-check inside the function (Req 10.5)
  if not public.is_forecast_admin() then
    raise exception 'permission denied: admin or operations required' using errcode = '42501';
  end if;

  -- record_count must be non-negative (mirrors the table check for a friendly error)
  if v_record_count < 0 then
    raise exception 'record_count must be non-negative, got %', v_record_count
      using errcode = 'check_violation';
  end if;

  -- Append the sync-log row (append-only: never mutates prior rows) (Req 3.1, 3.3, 3.4)
  insert into public.forecast_input_sync_log
    (source, site_code, status, record_count, error_detail, synced_at)
  values
    (p_source, p_site_code, p_status, v_record_count, p_error_detail, timezone('utc', now()))
  returning id into v_sync_id;

  -- Map sync status to the audit event type (Req 11.1)
  v_event := case
    when p_status = 'failed' then 'input_sync_failed'::public.forecast_event_type
    else 'input_synced'::public.forecast_event_type
  end;

  insert into public.forecast_audit_log
    (event_type, site_code, entity_ref, performed_by, after_state, detail)
  values
    (v_event, p_site_code, v_sync_id, v_actor,
     jsonb_build_object(
       'source', p_source,
       'status', p_status,
       'record_count', v_record_count
     ),
     jsonb_build_object(
       'sync_log_id', v_sync_id,
       'error_detail', p_error_detail
     ));

  return v_sync_id;
end;
$$;

comment on function public.record_input_sync(text, public.sync_source, public.sync_status, integer, jsonb) is
  'SECURITY DEFINER: re-checks is_forecast_admin(), resolves actor via resolve_actor(), appends an append-only forecast_input_sync_log row, and records an input_synced/input_sync_failed forecast_audit_log entry (Req 3.1, 3.3, 3.4, 10.5, 11.1).';
