// src/features/security-access-federation/hooks/useGrantRequests.ts
// Hooks for Grant_Request entity using TanStack React Query + Supabase

import {
  useQuery,
  useMutation,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type {
  GrantRequest,
  GrantRequestStatus,
  RoleKey,
} from '../types/federation';

// ===== Query Key Factory =====

export const grantRequestKeys = {
  all: ['grant_requests'] as const,
  lists: () => [...grantRequestKeys.all, 'list'] as const,
  list: (params: GrantRequestListParams) =>
    [...grantRequestKeys.lists(), params] as const,
};

// ===== Parameter Types =====

export interface GrantRequestListParams {
  status?: GrantRequestStatus;
  principal_id?: string;
}

export interface CreateGrantRequestInput {
  principal_id: string;
  role_key: RoleKey;
  site_code?: string | null;
}

// ===== List Hook =====

async function fetchGrantRequests(
  params: GrantRequestListParams
): Promise<GrantRequest[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  let query = supabase.from('grant_requests').select('*');

  if (params.status !== undefined) {
    query = query.eq('status', params.status);
  }

  if (params.principal_id !== undefined) {
    query = query.eq('principal_id', params.principal_id);
  }

  query = query.order('requested_at', { ascending: false });

  const { data, error } = await query;

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as GrantRequest[];
}

export function useGrantRequests(
  params: GrantRequestListParams = {},
  options?: Omit<UseQueryOptions<GrantRequest[]>, 'queryKey' | 'queryFn'>
) {
  return useQuery<GrantRequest[]>({
    queryKey: grantRequestKeys.list(params),
    queryFn: () => fetchGrantRequests(params),
    ...options,
  });
}

// ===== Create Mutation =====

async function createGrantRequest(
  input: CreateGrantRequestInput
): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('create_grant_request', {
    p_principal_id: input.principal_id,
    p_role_key: input.role_key,
    p_site_code: input.site_code ?? null,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as string;
}

export function useCreateGrantRequest() {
  const queryClient = useQueryClient();

  return useMutation<string, Error, CreateGrantRequestInput>({
    mutationFn: createGrantRequest,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: grantRequestKeys.all });
      queryClient.invalidateQueries({ queryKey: ['grants'] });
    },
  });
}

// ===== Approve Mutation =====

async function approveGrantRequest(requestId: string): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('approve_grant_request', {
    p_request_id: requestId,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as string;
}

export function useApproveGrantRequest() {
  const queryClient = useQueryClient();

  return useMutation<string, Error, string>({
    mutationFn: approveGrantRequest,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: grantRequestKeys.all });
      queryClient.invalidateQueries({ queryKey: ['grants'] });
    },
  });
}

// ===== Reject Mutation =====

async function rejectGrantRequest(requestId: string): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('reject_grant_request', {
    p_request_id: requestId,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as string;
}

export function useRejectGrantRequest() {
  const queryClient = useQueryClient();

  return useMutation<string, Error, string>({
    mutationFn: rejectGrantRequest,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: grantRequestKeys.all });
      queryClient.invalidateQueries({ queryKey: ['grants'] });
    },
  });
}
