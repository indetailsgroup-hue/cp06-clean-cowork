// src/features/security-access-federation/schemas/grantRequestSchema.ts
// Zod validation schema for Grant Request creation forms
// Validates: Requirements 7.1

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
 * Schema for creating a new Grant Request.
 * Mirrors the grant creation shape (no grant is activated until approved).
 * - principal_id: valid UUID referencing auth.users(id)
 * - role_key: one of the 7 defined RoleKey values
 * - site_code: optional/nullable; when provided must match the A1 site_code format
 */
export const grantRequestSchema = z.object({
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

export type GrantRequestFormInput = z.infer<typeof grantRequestSchema>;
