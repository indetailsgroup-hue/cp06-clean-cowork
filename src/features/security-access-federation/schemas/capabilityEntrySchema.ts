// src/features/security-access-federation/schemas/capabilityEntrySchema.ts
// Zod validation schema for Capability_Matrix entry forms
// Validates: Requirements 1.4, 1.5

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

const RESOURCE_CLASSES = [
  'enterprise_structure',
  'knowledge_package',
  'production_batch',
  'release_projection',
  'audit_event',
  'access_grant',
] as const;

const PERMISSION_LEVELS = ['none', 'read', 'write'] as const;

/**
 * Schema for a single Capability_Matrix entry (role_key × resource_class → permission_level).
 * - role_key: one of the 7 defined RoleKey values
 * - resource_class: one of the 6 defined ResourceClass values
 * - permission_level: none | read | write
 * Branch-role constraints are enforced server-side in upsert_capability_entry.
 */
export const capabilityEntrySchema = z.object({
  role_key: z.enum(ROLE_KEYS, {
    errorMap: () => ({
      message:
        'Role must be one of: admin, operations, finance, executive_owner, branch_manager, branch_operator, security_admin',
    }),
  }),
  resource_class: z.enum(RESOURCE_CLASSES, {
    errorMap: () => ({
      message:
        'Resource class must be one of: enterprise_structure, knowledge_package, production_batch, release_projection, audit_event, access_grant',
    }),
  }),
  permission_level: z.enum(PERMISSION_LEVELS, {
    errorMap: () => ({
      message: 'Permission level must be one of: none, read, write',
    }),
  }),
});

export type CapabilityEntryFormInput = z.infer<typeof capabilityEntrySchema>;
