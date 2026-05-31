import { describe, it, expect, vi } from 'vitest';
import { approveGate, ApproveGateInput } from './gateApprovalBackend';
import { SupabaseClient } from '@supabase/supabase-js';

describe('gateApprovalBackend', () => {
  const mockInput: ApproveGateInput = {
    gateId: 'gate-123',
    artifactId: 'artifact-456'
  };

  it('maps SUCCESS response correctly', async () => {
    const mockClient = {
      rpc: vi.fn().mockResolvedValue({
        data: {
          success: true,
          code: 'SUCCESS',
          message: 'Gate approved successfully.',
          artifact_state: 'APPROVED'
        },
        error: null
      })
    } as unknown as SupabaseClient;

    const result = await approveGate(mockInput, { client: mockClient });

    expect(mockClient.rpc).toHaveBeenCalledWith('tcck_approve_gate', {
      p_gate_id: 'gate-123',
      p_artifact_id: 'artifact-456'
    });
    expect(result).toEqual({
      success: true,
      code: 'SUCCESS',
      message: 'Gate approved successfully.',
      artifact_state: 'APPROVED'
    });
  });

  it('maps UNAUTHORIZED_ACTOR response correctly', async () => {
    const mockClient = {
      rpc: vi.fn().mockResolvedValue({
        data: {
          success: false,
          code: 'UNAUTHORIZED_ACTOR',
          message: 'Unauthorized actor.'
        },
        error: null
      })
    } as unknown as SupabaseClient;

    const result = await approveGate(mockInput, { client: mockClient });
    expect(result.code).toBe('UNAUTHORIZED_ACTOR');
    expect(result.success).toBe(false);
  });

  it('maps GATE_NOT_FOUND response correctly', async () => {
    const mockClient = {
      rpc: vi.fn().mockResolvedValue({
        data: {
          success: false,
          code: 'GATE_NOT_FOUND',
          message: 'Gate not found.'
        },
        error: null
      })
    } as unknown as SupabaseClient;

    const result = await approveGate(mockInput, { client: mockClient });
    expect(result.code).toBe('GATE_NOT_FOUND');
  });

  it('maps Supabase rpc error object to INTERNAL_RPC_ERROR', async () => {
    const mockClient = {
      rpc: vi.fn().mockResolvedValue({
        data: null,
        error: { message: 'Failed to fetch' }
      })
    } as unknown as SupabaseClient;

    const result = await approveGate(mockInput, { client: mockClient });
    expect(result.code).toBe('INTERNAL_RPC_ERROR');
    expect(result.success).toBe(false);
    expect(result.message).toBe('Failed to fetch');
  });

  it('maps thrown exception to UNKNOWN_ERROR', async () => {
    const mockClient = {
      rpc: vi.fn().mockRejectedValue(new Error('Network disconnected'))
    } as unknown as SupabaseClient;

    const result = await approveGate(mockInput, { client: mockClient });
    expect(result.code).toBe('UNKNOWN_ERROR');
    expect(result.success).toBe(false);
    expect(result.message).toBe('Network disconnected');
  });

  it('maps unrecognized backend code to UNKNOWN_ERROR and forces success=false even if backend returns true', async () => {
    const mockClient = {
      rpc: vi.fn().mockResolvedValue({
        data: {
          success: true, // Edge case: backend claims success but code is unrecognized
          code: 'WEIRD_NEW_CODE',
          message: 'Something weird happened.'
        },
        error: null
      })
    } as unknown as SupabaseClient;

    const result = await approveGate(mockInput, { client: mockClient });
    expect(result.code).toBe('UNKNOWN_ERROR');
    expect(result.success).toBe(false);
  });
});
