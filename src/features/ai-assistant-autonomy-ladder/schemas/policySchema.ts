// src/features/ai-assistant-autonomy-ladder/schemas/policySchema.ts
// Zod validation schema for the set_autonomy_policy RPC / scoped policy editor form
// Validates: Requirements 2.1, 2.3

import { z } from 'zod';

// The four autonomy ladder tiers, in ascending order of independence (L0 < L1 < L2 < L3).
const AUTONOMY_TIERS = [
  'L0_advisory',
  'L1_propose',
  'L2_auto_within_guardrail',
  'L3_auto_with_notify',
] as const;

const POLICY_SCOPES = ['global', 'role', 'site'] as const;

/**
 * Schema for creating a scoped autonomy policy.
 * - action_type: non-empty key of the action being configured (Req 2.1).
 * - scope: global | role | site (Req 2.1).
 * - scope_ref: the role name (role) or site_code (site); null/absent for global (Req 2.1).
 *   For a site scope the value is re-validated against `public.get_active_site_codes()`
 *   inside `set_autonomy_policy` (Req 2.2) — this schema only enforces shape.
 * - tier: the chosen autonomy tier (Req 2.1); the registry ceiling is enforced
 *   server-side in `set_autonomy_policy` (Req 2.3).
 * - effective_from: optional ISO datetime the window starts on.
 * - effective_to: optional/nullable ISO datetime the window ends on.
 *
 * A refinement enforces the scope/scope_ref shape (Req 2.1):
 * - global => scope_ref is null/absent.
 * - role | site => scope_ref is present and non-empty.
 */
export const policySchema = z
  .object({
    action_type: z
      .string()
      .trim()
      .min(1, 'Action type is required'),
    scope: z.enum(POLICY_SCOPES, {
      errorMap: () => ({ message: 'Scope must be one of: global, role, site' }),
    }),
    scope_ref: z.string().trim().min(1).nullable().optional(),
    tier: z.enum(AUTONOMY_TIERS, {
      errorMap: () => ({
        message:
          'Tier must be one of: L0_advisory, L1_propose, L2_auto_within_guardrail, L3_auto_with_notify',
      }),
    }),
    effective_from: z
      .string()
      .datetime({ message: 'effective_from must be an ISO datetime string' })
      .optional(),
    effective_to: z
      .string()
      .datetime({ message: 'effective_to must be an ISO datetime string' })
      .nullable()
      .optional(),
  })
  .superRefine((data, ctx) => {
    const hasScopeRef = data.scope_ref !== null && data.scope_ref !== undefined;

    // global => no scope_ref (Req 2.1).
    if (data.scope === 'global' && hasScopeRef) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'A global policy must not carry a scope_ref',
        path: ['scope_ref'],
      });
    }

    // role | site => scope_ref present and non-empty (Req 2.1).
    if (data.scope !== 'global' && !hasScopeRef) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'A role or site policy must carry a non-empty scope_ref',
        path: ['scope_ref'],
      });
    }
  });

export type PolicyFormInput = z.infer<typeof policySchema>;
