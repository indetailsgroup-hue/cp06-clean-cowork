// src/features/security-access-federation/hooks/useGrantMutations.ts
// Grant create/revoke mutation hooks using TanStack React Query + Supabase

import {
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { RoleKey } from '../types/federation';
import { grantKeys } from './useGrants';

// Queries invalidated whenever the active grant set changes. Grant lists,
// effective-access resolution, and principal summaries all derive from grants.
function invalidateGrantDerivedQueries(
  queryClient: ReturnType<typeof useQueryClient>
) {
  queryClient.invalidateQueries({ queryKey: grantKeys.all });
  queryClient.invalidateQueries({ queryKey: ['effective_access'] });
  queryClient.invalidateQueries({ queryKey: ['principal_access_summary'] });
}

// ===== Create Access Grant Mutation =====

export interface CreateAccessGrantInput {
  principal_id: string;
  role_key: RoleKey;
  site_code?: string | null;
  source_request_id?: string | null;
}

async function createAccessGrant(
  input: CreateAccessGrantInput
): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('create_access_grant', {
    p_principal_id: input.principal_id,
    p_role_key: input.role_key,
    p_site_code: input.site_code ?? null,
    p_source_request_id: input.source_request_id ?? null,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as string;
}

export function useCreateAccessGrant() {
  const queryClient = useQueryClient();

  return useMutation<string, Error, CreateAccessGrantInput>({
    mutationFn: createAccessGrant,
    onSuccess: () => {
      invalidateGrantDerivedQueries(queryClient);
    },
  });
}

// ===== Revoke Grant Mutation =====

async function revokeGrant(grantId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { error } = await supabase.rpc('revoke_grant', {
    p_grant_id: grantId,
  });

  if (error) {
    throw new Error(error.message);
  }
}

export function useRevokeGrant() {
  const queryClient = useQueryClient();

  return useMutation<void, Error, string>({
    mutationFn: revokeGrant,
    onSuccess: () => {
      invalidateGrantDerivedQueries(queryClient);
    },
  });
}
