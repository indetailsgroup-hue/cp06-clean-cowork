-- Up Migration
CREATE OR REPLACE FUNCTION public.tcck_approve_gate(
  p_gate_id uuid,
  p_artifact_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid;
  v_role text;
  v_gate public.tcck_gates%ROWTYPE;
  v_artifact public.tcck_artifacts%ROWTYPE;
BEGIN
  -- 1. Validate actor
  v_uid := auth.uid();
  v_role := auth.jwt() ->> 'role';
  
  IF v_uid IS NULL OR v_role NOT IN ('L4', 'L5', 'L6') THEN
    RETURN jsonb_build_object('success', false, 'code', 'UNAUTHORIZED_ACTOR', 'message', 'Unauthorized actor.');
  END IF;

  -- 2. Lock/select gate
  SELECT * INTO v_gate FROM public.tcck_gates WHERE id = p_gate_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'code', 'GATE_NOT_FOUND', 'message', 'Gate not found.');
  END IF;

  -- 3. Cross-check artifact identity
  IF v_gate.artifact_id != p_artifact_id THEN
    RETURN jsonb_build_object('success', false, 'code', 'ARTIFACT_GATE_MISMATCH', 'message', 'Artifact ID does not match Gate.');
  END IF;

  -- 4. Lock/select artifact
  SELECT * INTO v_artifact FROM public.tcck_artifacts WHERE id = p_artifact_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'code', 'ARTIFACT_NOT_FOUND', 'message', 'Artifact not found.');
  END IF;

  -- 5. Lock state transition rule
  IF v_artifact.state != v_gate.current_state THEN
    RETURN jsonb_build_object('success', false, 'code', 'INVALID_STATE_TRANSITION', 'message', 'Artifact state does not match gate current state.');
  END IF;

  -- 6. Update artifact state derived from gate
  UPDATE public.tcck_artifacts 
  SET state = v_gate.requested_state 
  WHERE id = p_artifact_id;

  -- 7. Delete/close gate
  DELETE FROM public.tcck_gates WHERE id = p_gate_id;

  -- 8. Insert audit log
  INSERT INTO public.tcck_audit_logs (actor_id, action, target_id, metadata)
  VALUES (
    v_uid::text, 
    'APPROVE_GATE', 
    p_gate_id::text, 
    jsonb_build_object('artifact_id', p_artifact_id, 'new_state', v_gate.requested_state, 'role', v_role)
  );

  -- 9. Return success
  RETURN jsonb_build_object('success', true, 'code', 'SUCCESS', 'message', 'Gate approved successfully.', 'artifact_state', v_gate.requested_state);
END;
$$;

-- Down Migration (Optional rollback snippet)
-- DROP FUNCTION IF EXISTS public.tcck_approve_gate(uuid, uuid);
