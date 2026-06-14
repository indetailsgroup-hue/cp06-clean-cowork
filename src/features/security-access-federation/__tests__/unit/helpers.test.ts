// src/features/security-access-federation/__tests__/unit/helpers.test.ts
// Unit tests (example-based) for Security & Access Federation pure helpers:
//   - projectionHelpers (computeProjectedRoles / computeProjectedSiteCodes)
//   - capabilityRules   (isSiteScopedResourceClass / validateBranchCapability)
//   - grantUniqueness   (normalizeGrantTuple / hasDuplicateActiveTuple / clampPageSize)
// Pure tests — NO database, run unconditionally on a normal `npm test`.
// Validates: Requirements 1.2, 1.6, 2.4, 5.4, 10.3 (pure-helper portions),
//            plus 4.2, 4.3, 4.7 projection content rules and 1.5 branch constraints.

import { describe, expect, it } from 'vitest';

import {
  computeProjectedRoles,
  computeProjectedSiteCodes,
} from '../../utils/projectionHelpers';
import {
  SITE_SCOPED_RESOURCE_CLASSES,
  isSiteScopedResourceClass,
  validateBranchCapability,
} from '../../utils/capabilityRules';
import {
  clampPageSize,
  hasDuplicateActiveTuple,
  normalizeGrantTuple,
} from '../../utils/grantUniqueness';
import type {
  AccessGrant,
  PermissionLevel,
  ResourceClass,
  RoleCategory,
  RoleKey,
} from '../../types/federation';

// -----------------------------------------------------------------------------
// Canonical role -> category mapping (mirrors the app_roles seed + the existing
// auth model). Governance roles are exactly those recognized by
// public.is_governance_role(): admin, operations, finance, executive_owner.
// (Requirement 1.6)
// -----------------------------------------------------------------------------
const ROLE_CATEGORY: Readonly<Record<RoleKey, RoleCategory>> = {
  admin: 'governance',
  operations: 'governance',
  finance: 'governance',
  executive_owner: 'governance',
  branch_manager: 'branch',
  branch_operator: 'branch',
  security_admin: 'security',
};

const GOVERNANCE_ROLES: RoleKey[] = [
  'admin',
  'operations',
  'finance',
  'executive_owner',
];

// Factory for an AccessGrant test fixture with sensible defaults.
let grantSeq = 0;
function makeGrant(overrides: Partial<AccessGrant> = {}): AccessGrant {
  grantSeq += 1;
  const base: AccessGrant = {
    id: `00000000-0000-4000-8000-${String(grantSeq).padStart(12, '0')}`,
    principal_id: '11111111-1111-4111-8111-111111111111',
    role_key: 'branch_manager',
    site_code: 'BKK-SILOM-01',
    status: 'active',
    revocation_review_flag: false,
    granted_by: 'system',
    granted_at: '2025-01-01T00:00:00Z',
    revoked_by: null,
    revoked_at: null,
    source_request_id: null,
  };
  return { ...base, ...overrides };
}

// -----------------------------------------------------------------------------
// projectionHelpers — computeProjectedRoles (Req 4.2, 4.4)
// -----------------------------------------------------------------------------
describe('computeProjectedRoles', () => {
  it('returns an empty array for no grants', () => {
    expect(computeProjectedRoles([])).toEqual([]);
  });

  it('returns the distinct active role_keys in first-seen order', () => {
    const grants = [
      makeGrant({ role_key: 'branch_manager', site_code: 'BKK-SILOM-01' }),
      makeGrant({ role_key: 'operations', site_code: null }),
      makeGrant({ role_key: 'branch_manager', site_code: 'BKK-SILOM-02' }),
    ];
    expect(computeProjectedRoles(grants)).toEqual(['branch_manager', 'operations']);
  });

  it('excludes revoked grants from the projected roles (Req 4.4)', () => {
    const grants = [
      makeGrant({ role_key: 'operations', site_code: null }),
      makeGrant({
        role_key: 'admin',
        site_code: null,
        status: 'revoked',
        revoked_by: 'system',
        revoked_at: '2025-02-01T00:00:00Z',
      }),
    ];
    expect(computeProjectedRoles(grants)).toEqual(['operations']);
  });

  it('returns an empty array when every grant is revoked', () => {
    const grants = [
      makeGrant({
        role_key: 'admin',
        site_code: null,
        status: 'revoked',
        revoked_by: 'system',
        revoked_at: '2025-02-01T00:00:00Z',
      }),
    ];
    expect(computeProjectedRoles(grants)).toEqual([]);
  });
});

// -----------------------------------------------------------------------------
// projectionHelpers — computeProjectedSiteCodes (Req 4.3, 4.7)
// -----------------------------------------------------------------------------
describe('computeProjectedSiteCodes', () => {
  it('returns an empty array for no grants', () => {
    expect(computeProjectedSiteCodes([], ROLE_CATEGORY)).toEqual([]);
  });

  it('returns the distinct active branch-scoped site_codes in first-seen order', () => {
    const grants = [
      makeGrant({ role_key: 'branch_manager', site_code: 'BKK-SILOM-01' }),
      makeGrant({ role_key: 'branch_operator', site_code: 'BKK-SILOM-02' }),
      makeGrant({ role_key: 'branch_manager', site_code: 'BKK-SILOM-01' }),
    ];
    expect(computeProjectedSiteCodes(grants, ROLE_CATEGORY)).toEqual([
      'BKK-SILOM-01',
      'BKK-SILOM-02',
    ]);
  });

  it('excludes governance-role grants from site_codes (Req 4.7, 1.6)', () => {
    const grants = GOVERNANCE_ROLES.map((role_key) =>
      // Governance grants should never carry a site_code in practice, but even
      // if one is present it must NOT contribute to the projection.
      makeGrant({ role_key, site_code: 'BKK-SILOM-09' }),
    );
    expect(computeProjectedSiteCodes(grants, ROLE_CATEGORY)).toEqual([]);
  });

  it('excludes security-role grants from site_codes (Req 4.7)', () => {
    const grants = [makeGrant({ role_key: 'security_admin', site_code: 'BKK-SILOM-09' })];
    expect(computeProjectedSiteCodes(grants, ROLE_CATEGORY)).toEqual([]);
  });

  it('ignores grants with a null site_code', () => {
    const grants = [
      makeGrant({ role_key: 'branch_manager', site_code: null }),
      makeGrant({ role_key: 'branch_operator', site_code: 'BKK-SILOM-03' }),
    ];
    expect(computeProjectedSiteCodes(grants, ROLE_CATEGORY)).toEqual(['BKK-SILOM-03']);
  });

  it('excludes revoked branch grants from site_codes', () => {
    const grants = [
      makeGrant({
        role_key: 'branch_manager',
        site_code: 'BKK-SILOM-01',
        status: 'revoked',
        revoked_by: 'system',
        revoked_at: '2025-02-01T00:00:00Z',
      }),
      makeGrant({ role_key: 'branch_operator', site_code: 'BKK-SILOM-02' }),
    ];
    expect(computeProjectedSiteCodes(grants, ROLE_CATEGORY)).toEqual(['BKK-SILOM-02']);
  });
});

// -----------------------------------------------------------------------------
// Requirement 1.6 — governance-role alignment with is_governance_role()
// The pure projection layer must treat exactly admin/operations/finance/
// executive_owner as governance (no site_codes), branch roles as site-scoped,
// and security_admin as security (no site_codes).
// -----------------------------------------------------------------------------
describe('governance-role alignment (Req 1.6)', () => {
  it('classifies exactly the four governance roles as governance', () => {
    const governance = (Object.keys(ROLE_CATEGORY) as RoleKey[]).filter(
      (k) => ROLE_CATEGORY[k] === 'governance',
    );
    expect(governance.sort()).toEqual(
      ['admin', 'executive_owner', 'finance', 'operations'].sort(),
    );
  });

  it('classifies the two branch roles as branch', () => {
    const branch = (Object.keys(ROLE_CATEGORY) as RoleKey[]).filter(
      (k) => ROLE_CATEGORY[k] === 'branch',
    );
    expect(branch.sort()).toEqual(['branch_manager', 'branch_operator'].sort());
  });

  it('classifies security_admin as the only security role', () => {
    const security = (Object.keys(ROLE_CATEGORY) as RoleKey[]).filter(
      (k) => ROLE_CATEGORY[k] === 'security',
    );
    expect(security).toEqual(['security_admin']);
  });

  it('only branch grants contribute site_codes, governance/security do not', () => {
    const grants = [
      makeGrant({ role_key: 'admin', site_code: 'BKK-SILOM-01' }),
      makeGrant({ role_key: 'security_admin', site_code: 'BKK-SILOM-02' }),
      makeGrant({ role_key: 'branch_manager', site_code: 'BKK-SILOM-03' }),
    ];
    expect(computeProjectedSiteCodes(grants, ROLE_CATEGORY)).toEqual(['BKK-SILOM-03']);
  });
});

// -----------------------------------------------------------------------------
// capabilityRules — isSiteScopedResourceClass + structural mapping (Req 1.2, 1.5)
// -----------------------------------------------------------------------------
describe('isSiteScopedResourceClass', () => {
  it.each(['enterprise_structure', 'production_batch', 'release_projection'] as const)(
    'treats %s as site-scoped',
    (rc) => {
      expect(isSiteScopedResourceClass(rc)).toBe(true);
    },
  );

  it.each(['knowledge_package', 'audit_event', 'access_grant'] as const)(
    'treats %s as NOT site-scoped',
    (rc) => {
      expect(isSiteScopedResourceClass(rc)).toBe(false);
    },
  );

  it('exposes exactly the three site-scoped resource classes', () => {
    expect([...SITE_SCOPED_RESOURCE_CLASSES].sort()).toEqual(
      ['enterprise_structure', 'production_batch', 'release_projection'].sort(),
    );
  });
});

// -----------------------------------------------------------------------------
// capabilityRules — validateBranchCapability (Req 1.5)
// -----------------------------------------------------------------------------
describe('validateBranchCapability', () => {
  // access_grant must always be `none` for branch roles.
  it('accepts access_grant with permission none', () => {
    expect(validateBranchCapability('access_grant', 'none').ok).toBe(true);
  });

  it.each(['read', 'write'] as const)(
    'rejects access_grant with permission %s',
    (level) => {
      const result = validateBranchCapability('access_grant', level);
      expect(result.ok).toBe(false);
      expect(result.reason).toMatch(/access_grant/);
    },
  );

  // Site-scoped classes allow none, read, or write.
  it.each([
    ['enterprise_structure', 'none'],
    ['enterprise_structure', 'read'],
    ['enterprise_structure', 'write'],
    ['production_batch', 'write'],
    ['release_projection', 'write'],
  ] as ReadonlyArray<readonly [ResourceClass, PermissionLevel]>)(
    'accepts site-scoped %s with permission %s',
    (rc, level) => {
      expect(validateBranchCapability(rc, level).ok).toBe(true);
    },
  );

  // Non-site-scoped classes (other than access_grant) allow at most read.
  it.each([
    ['knowledge_package', 'none'],
    ['knowledge_package', 'read'],
    ['audit_event', 'none'],
    ['audit_event', 'read'],
  ] as ReadonlyArray<readonly [ResourceClass, PermissionLevel]>)(
    'accepts non-site-scoped %s with permission %s',
    (rc, level) => {
      expect(validateBranchCapability(rc, level).ok).toBe(true);
    },
  );

  it.each(['knowledge_package', 'audit_event'] as const)(
    'rejects write on non-site-scoped %s',
    (rc) => {
      const result = validateBranchCapability(rc, 'write');
      expect(result.ok).toBe(false);
      expect(result.reason).toMatch(/at most read/);
    },
  );
});

// -----------------------------------------------------------------------------
// grantUniqueness — normalizeGrantTuple + hasDuplicateActiveTuple (Req 2.4)
// -----------------------------------------------------------------------------
describe('normalizeGrantTuple', () => {
  it('coalesces a null site_code to the empty segment', () => {
    const withNull = normalizeGrantTuple({
      principal_id: 'p1',
      role_key: 'admin',
      site_code: null,
    });
    const withEmpty = normalizeGrantTuple({
      principal_id: 'p1',
      role_key: 'admin',
      site_code: '',
    });
    expect(withNull).toBe(withEmpty);
  });

  it('produces distinct keys for differing site_codes', () => {
    const a = normalizeGrantTuple({
      principal_id: 'p1',
      role_key: 'branch_manager',
      site_code: 'BKK-SILOM-01',
    });
    const b = normalizeGrantTuple({
      principal_id: 'p1',
      role_key: 'branch_manager',
      site_code: 'BKK-SILOM-02',
    });
    expect(a).not.toBe(b);
  });

  it('produces distinct keys for differing principals and roles', () => {
    const a = normalizeGrantTuple({
      principal_id: 'p1',
      role_key: 'admin',
      site_code: null,
    });
    const b = normalizeGrantTuple({
      principal_id: 'p2',
      role_key: 'admin',
      site_code: null,
    });
    const c = normalizeGrantTuple({
      principal_id: 'p1',
      role_key: 'operations',
      site_code: null,
    });
    expect(new Set([a, b, c]).size).toBe(3);
  });
});

describe('hasDuplicateActiveTuple (Req 2.4)', () => {
  it('returns false for an empty grant set', () => {
    expect(hasDuplicateActiveTuple([])).toBe(false);
  });

  it('returns false when all active tuples are unique', () => {
    const grants = [
      makeGrant({ role_key: 'branch_manager', site_code: 'BKK-SILOM-01' }),
      makeGrant({ role_key: 'branch_manager', site_code: 'BKK-SILOM-02' }),
      makeGrant({ role_key: 'operations', site_code: null }),
    ];
    expect(hasDuplicateActiveTuple(grants)).toBe(false);
  });

  it('detects duplicate active branch tuples (same principal/role/site)', () => {
    const grants = [
      makeGrant({ role_key: 'branch_manager', site_code: 'BKK-SILOM-01' }),
      makeGrant({ role_key: 'branch_manager', site_code: 'BKK-SILOM-01' }),
    ];
    expect(hasDuplicateActiveTuple(grants)).toBe(true);
  });

  it('detects duplicate active non-branch tuples (null site_code collapses)', () => {
    const grants = [
      makeGrant({ role_key: 'admin', site_code: null }),
      makeGrant({ role_key: 'admin', site_code: null }),
    ];
    expect(hasDuplicateActiveTuple(grants)).toBe(true);
  });

  it('ignores revoked grants when detecting duplicates', () => {
    const grants = [
      makeGrant({ role_key: 'branch_manager', site_code: 'BKK-SILOM-01' }),
      makeGrant({
        role_key: 'branch_manager',
        site_code: 'BKK-SILOM-01',
        status: 'revoked',
        revoked_by: 'system',
        revoked_at: '2025-02-01T00:00:00Z',
      }),
    ];
    expect(hasDuplicateActiveTuple(grants)).toBe(false);
  });
});

// -----------------------------------------------------------------------------
// grantUniqueness — clampPageSize (Req 10.3) — boundaries 0 / 1 / 100 / 101
// -----------------------------------------------------------------------------
describe('clampPageSize (Req 10.3)', () => {
  it('defaults to 20 when null', () => {
    expect(clampPageSize(null)).toBe(20);
  });

  it('defaults to 20 when undefined', () => {
    expect(clampPageSize(undefined)).toBe(20);
  });

  it('defaults to 20 for non-finite values (NaN / Infinity)', () => {
    expect(clampPageSize(Number.NaN)).toBe(20);
    expect(clampPageSize(Number.POSITIVE_INFINITY)).toBe(20);
  });

  it('clamps 0 up to the minimum of 1', () => {
    expect(clampPageSize(0)).toBe(1);
  });

  it('clamps negative values up to the minimum of 1', () => {
    expect(clampPageSize(-5)).toBe(1);
  });

  it('accepts the minimum boundary value of 1', () => {
    expect(clampPageSize(1)).toBe(1);
  });

  it('accepts the maximum boundary value of 100', () => {
    expect(clampPageSize(100)).toBe(100);
  });

  it('clamps 101 down to the maximum of 100', () => {
    expect(clampPageSize(101)).toBe(100);
  });

  it('clamps very large values down to 100', () => {
    expect(clampPageSize(10_000)).toBe(100);
  });

  it('floors non-integer values within range', () => {
    expect(clampPageSize(20.9)).toBe(20);
  });
});
