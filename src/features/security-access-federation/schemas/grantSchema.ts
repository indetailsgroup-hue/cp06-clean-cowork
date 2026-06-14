// src/features/security-access-federation/schemas/grantSchema.ts
// Zod validation schema for Access Grant creation forms
// Validates: Requirements 2.1, 2.2

import { z } from 'zod';

const ROLE_KEYS = [
  'admin',
  'operations',
  'finance',
  'executive_owner',
  'branch_manager',
  'branch_operator',
  'security_admin',
] as const;

/**
 * Schema for creating a new Access Grant.
 * - principal_id: valid UUID referencing auth.users(id)
 * - role_key: one of the 7 defined RoleKey values
 * - site_code: optional/nullable; when provided must match the A1 site_code
 *   format {3-letter city}-{area 1-20 chars}-{2-digit seq} (e.g., BKK-SILOM-01).
 *   Branch ⇒ required, non-branch ⇒ null is enforced server-side in create_access_grant.
 */
export const grantSchema = z.object({
  principal_id: z
    .string()
    .uuid('Principal ID must be a valid UUID'),
  role_key: z.enum(ROLE_KEYS, {
    errorMap: () => ({
      message:
        'Role must be one of: admin, operations, finance, executive_owner, branch_manager, branch_operator, security_admin',
    }),
  }),
  site_code: z
    .string()
    .regex(
      /^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$/,
      'Site code must match format: AAA-Area-00 (e.g., BKK-SILOM-01)',
    )
    .nullish(),
});

export type GrantFormInput = z.infer<typeof grantSchema>;
