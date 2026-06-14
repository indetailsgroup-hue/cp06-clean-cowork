// src/features/security-access-federation/__tests__/unit/schemas.test.ts
// Unit tests (example-based) for Security & Access Federation Zod validation schemas.
// Pure tests — NO database, run unconditionally on a normal `npm test`.
// Validates: Requirements 1.2, 2.4, 5.4, 10.3 (schema-encoded portions)

import { describe, expect, it } from 'vitest';
import { grantSchema } from '../../schemas/grantSchema';
import { capabilityEntrySchema } from '../../schemas/capabilityEntrySchema';
import { accessReviewSchema } from '../../schemas/accessReviewSchema';

// A stable, valid UUID used across reference-field tests.
const VALID_UUID = '11111111-1111-4111-8111-111111111111';

describe('grantSchema', () => {
  const validGrant = {
    principal_id: VALID_UUID,
    role_key: 'branch_manager' as const,
    site_code: 'BKK-SILOM-01',
  };

  it('accepts a fully valid grant with a site_code', () => {
    const result = grantSchema.safeParse(validGrant);
    expect(result.success).toBe(true);
  });

  it('accepts a valid grant with a null site_code (non-branch role)', () => {
    const result = grantSchema.safeParse({
      principal_id: VALID_UUID,
      role_key: 'admin',
      site_code: null,
    });
    expect(result.success).toBe(true);
  });

  it('accepts a valid grant with an omitted site_code (optional/nullish)', () => {
    const result = grantSchema.safeParse({
      principal_id: VALID_UUID,
      role_key: 'operations',
    });
    expect(result.success).toBe(true);
  });

  // Every one of the seven defined role_keys is accepted.
  it.each([
    'admin',
    'operations',
    'finance',
    'executive_owner',
    'branch_manager',
    'branch_operator',
    'security_admin',
  ] as const)('accepts the valid role_key %s', (role_key) => {
    const result = grantSchema.safeParse({ principal_id: VALID_UUID, role_key });
    expect(result.success).toBe(true);
  });

  it('rejects an invalid role_key outside the enum', () => {
    const result = grantSchema.safeParse({
      ...validGrant,
      role_key: 'super_admin',
    });
    expect(result.success).toBe(false);
  });

  // Invalid principal_id UUID.
  it('rejects a malformed principal_id UUID', () => {
    const result = grantSchema.safeParse({ ...validGrant, principal_id: 'not-a-uuid' });
    expect(result.success).toBe(false);
  });

  it('rejects an empty principal_id', () => {
    const result = grantSchema.safeParse({ ...validGrant, principal_id: '' });
    expect(result.success).toBe(false);
  });

  // Invalid site_code formats — must match ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$
  it('rejects a site_code missing the sequence segment', () => {
    const result = grantSchema.safeParse({ ...validGrant, site_code: 'BKK-SILOM' });
    expect(result.success).toBe(false);
  });

  it('rejects a site_code with a non-3-letter city prefix', () => {
    const result = grantSchema.safeParse({ ...validGrant, site_code: 'BK-SILOM-01' });
    expect(result.success).toBe(false);
  });

  it('rejects a site_code with a 4-letter city prefix', () => {
    const result = grantSchema.safeParse({ ...validGrant, site_code: 'BKKK-SILOM-01' });
    expect(result.success).toBe(false);
  });

  it('rejects a site_code with a lowercase city prefix', () => {
    const result = grantSchema.safeParse({ ...validGrant, site_code: 'bkk-SILOM-01' });
    expect(result.success).toBe(false);
  });

  it('rejects a site_code with a non-2-digit sequence', () => {
    const result = grantSchema.safeParse({ ...validGrant, site_code: 'BKK-SILOM-1' });
    expect(result.success).toBe(false);
  });

  it('rejects a site_code with a 3-digit sequence', () => {
    const result = grantSchema.safeParse({ ...validGrant, site_code: 'BKK-SILOM-001' });
    expect(result.success).toBe(false);
  });

  // Boundary: area segment at 1 and 20 chars (regex allows [A-Za-z0-9]{1,20}).
  it('accepts a site_code with a 1-char area segment (lower boundary)', () => {
    const result = grantSchema.safeParse({ ...validGrant, site_code: 'BKK-A-01' });
    expect(result.success).toBe(true);
  });

  it('accepts a site_code with a 20-char area segment (upper boundary)', () => {
    const result = grantSchema.safeParse({
      ...validGrant,
      site_code: `BKK-${'A'.repeat(20)}-01`,
    });
    expect(result.success).toBe(true);
  });

  it('rejects a site_code with a 21-char area segment (over upper boundary)', () => {
    const result = grantSchema.safeParse({
      ...validGrant,
      site_code: `BKK-${'A'.repeat(21)}-01`,
    });
    expect(result.success).toBe(false);
  });

  it('rejects a site_code with a hyphen inside the area segment', () => {
    const result = grantSchema.safeParse({ ...validGrant, site_code: 'BKK-SI-LOM-01' });
    expect(result.success).toBe(false);
  });
});

describe('capabilityEntrySchema', () => {
  const validEntry = {
    role_key: 'admin' as const,
    resource_class: 'enterprise_structure' as const,
    permission_level: 'write' as const,
  };

  it('accepts a fully valid capability entry', () => {
    const result = capabilityEntrySchema.safeParse(validEntry);
    expect(result.success).toBe(true);
  });

  // Structural capability mapping (Req 1.2): every Resource_Class is accepted.
  it.each([
    'enterprise_structure',
    'knowledge_package',
    'production_batch',
    'release_projection',
    'audit_event',
    'access_grant',
  ] as const)('accepts the valid resource_class %s', (resource_class) => {
    const result = capabilityEntrySchema.safeParse({ ...validEntry, resource_class });
    expect(result.success).toBe(true);
  });

  // Structural capability mapping (Req 1.2): every permission_level is accepted.
  it.each(['none', 'read', 'write'] as const)(
    'accepts the valid permission_level %s',
    (permission_level) => {
      const result = capabilityEntrySchema.safeParse({ ...validEntry, permission_level });
      expect(result.success).toBe(true);
    },
  );

  // Every one of the seven defined role_keys is accepted.
  it.each([
    'admin',
    'operations',
    'finance',
    'executive_owner',
    'branch_manager',
    'branch_operator',
    'security_admin',
  ] as const)('accepts the valid role_key %s', (role_key) => {
    const result = capabilityEntrySchema.safeParse({ ...validEntry, role_key });
    expect(result.success).toBe(true);
  });

  it('rejects an out-of-enum role_key', () => {
    const result = capabilityEntrySchema.safeParse({ ...validEntry, role_key: 'root' });
    expect(result.success).toBe(false);
  });

  it('rejects an out-of-enum resource_class', () => {
    const result = capabilityEntrySchema.safeParse({
      ...validEntry,
      resource_class: 'billing',
    });
    expect(result.success).toBe(false);
  });

  it('rejects an out-of-enum permission_level', () => {
    const result = capabilityEntrySchema.safeParse({
      ...validEntry,
      permission_level: 'admin',
    });
    expect(result.success).toBe(false);
  });

  it('rejects an entry missing the permission_level', () => {
    const { permission_level: _omitted, ...withoutLevel } = validEntry;
    const result = capabilityEntrySchema.safeParse(withoutLevel);
    expect(result.success).toBe(false);
  });
});

describe('accessReviewSchema', () => {
  const validReview = {
    review_period_start: '2025-01-01',
    review_period_due: '2025-03-31',
  };

  it('accepts a fully valid review period', () => {
    const result = accessReviewSchema.safeParse(validReview);
    expect(result.success).toBe(true);
  });

  // Boundary: due must be strictly after start.
  it('rejects a due date earlier than the start date', () => {
    const result = accessReviewSchema.safeParse({
      review_period_start: '2025-06-01',
      review_period_due: '2025-01-01',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a due date equal to the start date (must be strictly after)', () => {
    const result = accessReviewSchema.safeParse({
      review_period_start: '2025-01-01',
      review_period_due: '2025-01-01',
    });
    expect(result.success).toBe(false);
  });

  it('accepts a due date one day after the start date (boundary)', () => {
    const result = accessReviewSchema.safeParse({
      review_period_start: '2025-01-01',
      review_period_due: '2025-01-02',
    });
    expect(result.success).toBe(true);
  });

  it('rejects a malformed review_period_start date', () => {
    const result = accessReviewSchema.safeParse({
      ...validReview,
      review_period_start: '01/01/2025',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a malformed review_period_due date', () => {
    const result = accessReviewSchema.safeParse({
      ...validReview,
      review_period_due: '2025-3-1',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a missing review_period_due', () => {
    const { review_period_due: _omitted, ...withoutDue } = validReview;
    const result = accessReviewSchema.safeParse(withoutDue);
    expect(result.success).toBe(false);
  });
});
