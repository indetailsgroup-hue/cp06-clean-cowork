// src/features/architecture-review/__tests__/accessControl.property.test.ts
// Property-based test for dashboard access control by role (Property 18)
// **Validates: Requirements 11.1, 11.2, 11.5**

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  determineAccessLevel,
  getVisibleModules,
  isSessionExpired,
  ALL_MODULES,
  LIMITED_ACCESS_MODULES,
  SESSION_REEVAL_BUFFER_S,
} from '../computations/accessControl';
import { GOVERNANCE_ROLES, CANONICAL_ROLES } from '../constants';

/**
 * Property 18: Dashboard Access Control by Role
 *
 * Verifies that role-based access control correctly maps JWT role arrays
 * to access levels and visible module sets:
 * - Governance roles always grant full access (all 10 modules)
 * - Branch manager without governance gets limited access (compliance + health only)
 * - Branch operator only (or no valid roles) gets denied (empty modules)
 * - Session expiry respects the 30s re-evaluation buffer
 */
describe('Feature: system-architecture-review, Property 18: Dashboard Access Control by Role', () => {
  // ===== Arbitraries =====

  /** Arbitrary that generates at least one governance role, possibly mixed with other roles */
  const rolesWithAtLeastOneGovernance = fc
    .subarray([...CANONICAL_ROLES], { minLength: 1 })
    .filter((roles) => roles.some((r) => GOVERNANCE_ROLES.includes(r as (typeof GOVERNANCE_ROLES)[number])));

  /** Arbitrary that generates roles containing branch_manager but NO governance roles */
  const branchManagerWithoutGovernance = fc
    .subarray(
      CANONICAL_ROLES.filter(
        (r) => !GOVERNANCE_ROLES.includes(r as (typeof GOVERNANCE_ROLES)[number]),
      ),
      { minLength: 1 },
    )
    .filter((roles) => roles.includes('branch_manager'));

  /** Arbitrary that generates roles with only branch_operator (no branch_manager, no governance) */
  const branchOperatorOnly = fc.constant(['branch_operator'] as string[]);

  /** Arbitrary for arbitrary strings that are NOT canonical roles (simulates invalid JWT content) */
  const invalidRoles = fc.array(
    fc.string({ minLength: 1, maxLength: 20 }).filter(
      (s) => !(CANONICAL_ROLES as readonly string[]).includes(s),
    ),
    { minLength: 0, maxLength: 5 },
  );

  // ===== Property Tests =====

  it('governance role always grants full access with all 10 modules visible', () => {
    fc.assert(
      fc.property(rolesWithAtLeastOneGovernance, (roles) => {
        const accessLevel = determineAccessLevel(roles);
        const modules = getVisibleModules(accessLevel);

        expect(accessLevel).toBe('full');
        expect(modules).toHaveLength(ALL_MODULES.length);
        expect(modules).toEqual(expect.arrayContaining([...ALL_MODULES]));
      }),
      { numRuns: 200 },
    );
  });

  it('branch manager without governance gets limited access with only compliance and health modules', () => {
    fc.assert(
      fc.property(branchManagerWithoutGovernance, (roles) => {
        const accessLevel = determineAccessLevel(roles);
        const modules = getVisibleModules(accessLevel);

        expect(accessLevel).toBe('limited');
        expect(modules).toHaveLength(LIMITED_ACCESS_MODULES.length);
        expect(modules).toEqual(expect.arrayContaining(LIMITED_ACCESS_MODULES));
      }),
      { numRuns: 200 },
    );
  });

  it('branch operator only gets denied with no modules visible', () => {
    fc.assert(
      fc.property(branchOperatorOnly, (roles) => {
        const accessLevel = determineAccessLevel(roles);
        const modules = getVisibleModules(accessLevel);

        expect(accessLevel).toBe('denied');
        expect(modules).toHaveLength(0);
      }),
      { numRuns: 200 },
    );
  });

  it('empty roles get denied access', () => {
    fc.assert(
      fc.property(fc.constant([] as string[]), (roles) => {
        const accessLevel = determineAccessLevel(roles);
        const modules = getVisibleModules(accessLevel);

        expect(accessLevel).toBe('denied');
        expect(modules).toHaveLength(0);
      }),
      { numRuns: 200 },
    );
  });

  it('session is expired when current time is within 30 seconds of token expiration', () => {
    // Generate a base expiration timestamp and an offset within the buffer window
    const baseTimeArb = fc.integer({ min: 1_700_000_000_000, max: 1_800_000_000_000 }); // realistic ms timestamps
    const bufferOffsetArb = fc.integer({ min: 0, max: SESSION_REEVAL_BUFFER_S * 1000 }); // 0 to 30s in ms

    fc.assert(
      fc.property(baseTimeArb, bufferOffsetArb, (expiresAtMs, offsetMs) => {
        const expiresAt = new Date(expiresAtMs).toISOString();
        // Set "now" to be within the buffer window (expiresAt - bufferMs <= now <= expiresAt)
        const nowMs = expiresAtMs - SESSION_REEVAL_BUFFER_S * 1000 + offsetMs;
        const now = new Date(nowMs).toISOString();

        expect(isSessionExpired(expiresAt, now)).toBe(true);
      }),
      { numRuns: 200 },
    );
  });

  it('session is NOT expired when current time is more than 30 seconds before token expiration', () => {
    const baseTimeArb = fc.integer({ min: 1_700_000_000_000, max: 1_800_000_000_000 });
    // Offset that places "now" well before the buffer window (31s to 10min before expiry)
    const safeOffsetArb = fc.integer({ min: (SESSION_REEVAL_BUFFER_S + 1) * 1000, max: 600_000 });

    fc.assert(
      fc.property(baseTimeArb, safeOffsetArb, (expiresAtMs, safeOffsetMs) => {
        const expiresAt = new Date(expiresAtMs).toISOString();
        const nowMs = expiresAtMs - safeOffsetMs;
        const now = new Date(nowMs).toISOString();

        expect(isSessionExpired(expiresAt, now)).toBe(false);
      }),
      { numRuns: 200 },
    );
  });

  it('full access modules are a superset of limited access modules', () => {
    const fullModules = getVisibleModules('full');
    const limitedModules = getVisibleModules('limited');

    // Every module in limited access should also exist in full access
    for (const mod of limitedModules) {
      expect(fullModules).toContain(mod);
    }
    // Full should have strictly more modules than limited
    expect(fullModules.length).toBeGreaterThan(limitedModules.length);
  });

  it('invalid/unrecognized roles result in denied access', () => {
    fc.assert(
      fc.property(invalidRoles, (roles) => {
        const accessLevel = determineAccessLevel(roles);
        const modules = getVisibleModules(accessLevel);

        expect(accessLevel).toBe('denied');
        expect(modules).toHaveLength(0);
      }),
      { numRuns: 200 },
    );
  });
});
