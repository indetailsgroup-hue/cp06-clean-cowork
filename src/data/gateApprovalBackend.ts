import { getSupabaseClient, SupabaseRuntimeConfig } from '../lib/supabaseClient';
import { SupabaseClient } from '@supabase/supabase-js';

export interface ApproveGateInput {
  gateId: string;
  artifactId: string;
}

export type ApproveGateResponseCode =
  | 'SUCCESS'
  | 'UNAUTHORIZED_ACTOR'
  | 'GATE_NOT_FOUND'
  | 'ARTIFACT_GATE_MISMATCH'
  | 'ARTIFACT_NOT_FOUND'
  | 'INVALID_STATE_TRANSITION'
  | 'INTERNAL_RPC_ERROR'
  | 'UNKNOWN_ERROR';

export interface ApproveGateResult {
  success: boolean;
  code: ApproveGateResponseCode;
  message: string;
  artifact_state?: string;
}

export interface ApproveGateOptions {
  client?: SupabaseClient;
  config?: SupabaseRuntimeConfig;
}

export async function approveGate(
  input: ApproveGateInput,
  options: ApproveGateOptions = {}
): Promise<ApproveGateResult> {
  const client = options.client ?? getSupabaseClient(options.config);

  try {
    const { data, error } = await client.rpc('tcck_approve_gate', {
      p_gate_id: input.gateId,
      p_artifact_id: input.artifactId,
    });

    if (error) {
      return {
        success: false,
        code: 'INTERNAL_RPC_ERROR',
        message: error.message || 'A transport or internal Supabase error occurred.',
      };
    }

    const typedData = data as any;
    const rawCode = typedData?.code;

    const validCodes: ApproveGateResponseCode[] = [
      'SUCCESS',
      'UNAUTHORIZED_ACTOR',
      'GATE_NOT_FOUND',
      'ARTIFACT_GATE_MISMATCH',
      'ARTIFACT_NOT_FOUND',
      'INVALID_STATE_TRANSITION',
      'INTERNAL_RPC_ERROR',
      'UNKNOWN_ERROR'
    ];

    const isRecognizedCode = validCodes.includes(rawCode);
    const code: ApproveGateResponseCode = isRecognizedCode
      ? rawCode
      : 'UNKNOWN_ERROR';

    return {
      success: isRecognizedCode ? (typedData?.success ?? false) : false,
      code,
      message: typedData?.message || 'Unknown response from server.',
      artifact_state: typedData?.artifact_state,
    };
  } catch (err: any) {
    return {
      success: false,
      code: 'UNKNOWN_ERROR',
      message: err.message || 'An unexpected exception occurred.',
    };
  }
}
