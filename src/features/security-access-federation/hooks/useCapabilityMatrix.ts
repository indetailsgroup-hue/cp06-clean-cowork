// src/features/security-access-federation/hooks/useCapabilityMatrix.ts
// Capability_Matrix read/write hooks using TanStack React Query + Supabase

import {
  useQuery,
  useMutation,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type {
  CapabilityEntry,
  PermissionLevel,
  ResourceClass,
  RoleKey,
} from '../types/federation';

// ===== Query Key Factory =====

export const capabilityMatrixKeys = {
  all: ['capability_matrix'] as const,
  matrices: () => [...capabilityMatrixKeys.all, 'matrix'] as const,
  matrix: (roleKey: RoleKey) =>
    [...capabilityMatrixKeys.matrices(), roleKey] as const,
};

// ===== Matrix Query Hook =====

async function fetchCapabilityMatrix(
  roleKey: RoleKey
): Promise<CapabilityEntry[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('get_capability_matrix', {
    p_role_key: roleKey,
  });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as CapabilityEntry[];
}

export function useCapabilityMatrix(
  roleKey: RoleKey,
  options?: Omit<UseQueryOptions<CapabilityEntry[]>, 'queryKey' | 'queryFn'>
) {
  return useQuery<CapabilityEntry[]>({
    queryKey: capabilityMatrixKeys.matrix(roleKey),
    queryFn: () => fetchCapabilityMatrix(roleKey),
    ...options,
  });
}

// ===== Upsert Mutation =====

export interface UpsertCapabilityEntryInput {
  role_key: RoleKey;
  resource_class: ResourceClass;
  permission_level: PermissionLevel;
}

async function upsertCapabilityEntry(
  input: UpsertCapabilityEntryInput
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { error } = await supabase.rpc('upsert_capability_entry', {
    p_role_key: input.role_key,
    p_resource_class: input.resource_class,
    p_permission_level: input.permission_level,
  });

  if (error) {
    throw new Error(error.message);
  }
}

export function useUpsertCapabilityEntry() {
  const queryClient = useQueryClient();

  return useMutation<void, Error, UpsertCapabilityEntryInput>({
    mutationFn: upsertCapabilityEntry,
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: capabilityMatrixKeys.matrix(variables.role_key),
      });
    },
  });
}
