// src/features/enterprise-structure/__tests__/properties/schemas.property.test.ts
// Property-based tests for enterprise-structure validation schemas
// **Validates: Requirements 1.1, 1.2, 3.2, 3.6, 4.5**

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { companySchema } from '../../schemas/companySchema';
import { locationSchema } from '../../schemas/locationSchema';
import { assignmentSchema } from '../../schemas/assignmentSchema';

const NUM_RUNS = 100;

// ===== Shared Arbitraries =====

/** A valid 13-digit Thai tax id */
const validTaxId = fc
  .array(fc.integer({ min: 0, max: 9 }), { minLength: 13, maxLength: 13 })
  .map((digits) => digits.join(''));

/** A valid email address (simple, schema-acceptable form) */
const validEmail = fc
  .tuple(
    fc.stringMatching(/^[a-z0-9]{1,12}$/),
    fc.stringMatching(/^[a-z0-9]{1,12}$/),
    fc.constantFrom('com', 'co.th', 'org', 'net'),
  )
  .map(([local, domain, tld]) => `${local}@${domain}.${tld}`);

/** A valid company_name (1-200 chars, at least one non-space char) */
const validCompanyName = fc
  .string({ minLength: 1, maxLength: 200 })
  .filter((s) => s.length >= 1 && s.length <= 200);

/** A valid site_code matching ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$ */
const validSiteCode = fc
  .tuple(
    fc.stringMatching(/^[A-Z]{3}$/),
    fc.stringMatching(/^[A-Za-z0-9]{1,20}$/),
    fc.integer({ min: 0, max: 99 }).map((n) => n.toString().padStart(2, '0')),
  )
  .map(([city, area, seq]) => `${city}-${area}-${seq}`);

/** A valid UUID v4-ish string */
const validUuid = fc.uuid();

/** A date string YYYY-MM-DD from a JS Date */
const dateStringArb = fc
  .date({ min: new Date('2000-01-01'), max: new Date('2100-12-31'), noInvalidDate: true })
  .map((d) => d.toISOString().slice(0, 10));

// =====================================================================
// Property 1: Company creation produces valid record
// =====================================================================
describe('Feature: enterprise-structure-topology, Property 1: Company creation produces valid record', () => {
  it('valid company inputs always pass companySchema', () => {
    fc.assert(
      fc.property(
        validCompanyName,
        validTaxId,
        validEmail,
        (company_name, tax_id, contact_email) => {
          const result = companySchema.safeParse({
            company_name,
            tax_id,
            contact_email,
          });
          expect(result.success).toBe(true);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});

// =====================================================================
// Property 2: tax_id uniqueness enforcement (format: 13-digit)
// =====================================================================
describe('Feature: enterprise-structure-topology, Property 2: tax_id uniqueness enforcement', () => {
  it('13-digit tax_id passes validation', () => {
    fc.assert(
      fc.property(validCompanyName, validTaxId, validEmail, (name, tax_id, email) => {
        const result = companySchema.safeParse({
          company_name: name,
          tax_id,
          contact_email: email,
        });
        expect(result.success).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('non-13-digit strings fail tax_id validation', () => {
    // Strings that are not exactly 13 digits: wrong length digit strings OR contain non-digits
    const invalidTaxId = fc.oneof(
      // digit strings of wrong length (0-12 or 14-20)
      fc
        .array(fc.integer({ min: 0, max: 9 }), { minLength: 0, maxLength: 20 })
        .map((d) => d.join(''))
        .filter((s) => s.length !== 13),
      // strings containing at least one non-digit
      fc.string({ minLength: 1, maxLength: 20 }).filter((s) => !/^\d{13}$/.test(s)),
    );

    fc.assert(
      fc.property(validCompanyName, invalidTaxId, validEmail, (name, tax_id, email) => {
        const result = companySchema.safeParse({
          company_name: name,
          tax_id,
          contact_email: email,
        });
        expect(result.success).toBe(false);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

// =====================================================================
// Property 8: site_code global uniqueness (format validation)
// =====================================================================
describe('Feature: enterprise-structure-topology, Property 8: site_code global uniqueness', () => {
  const baseLocation = (site_code: string) => ({
    location_name: 'Test Location',
    site_code,
    location_type: 'central_kitchen' as const,
    company_id: '11111111-1111-4111-8111-111111111111',
  });

  it('valid site_code strings pass locationSchema', () => {
    fc.assert(
      fc.property(validSiteCode, (site_code) => {
        const result = locationSchema.safeParse(baseLocation(site_code));
        expect(result.success).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('invalid site_code strings fail locationSchema', () => {
    const invalidSiteCode = fc
      .string({ minLength: 0, maxLength: 40 })
      .filter((s) => !/^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$/.test(s));

    fc.assert(
      fc.property(invalidSiteCode, (site_code) => {
        const result = locationSchema.safeParse(baseLocation(site_code));
        expect(result.success).toBe(false);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

// =====================================================================
// Property 11: Postal code validation (5-digit only, or null)
// =====================================================================
describe('Feature: enterprise-structure-topology, Property 11: Postal code validation', () => {
  const baseLocation = (postal_code: string | null) => ({
    location_name: 'Test Location',
    site_code: 'BKK-SILOM-01',
    location_type: 'branch_kitchen' as const,
    company_id: '11111111-1111-4111-8111-111111111111',
    postal_code,
  });

  it('5-digit postal codes pass validation', () => {
    const fiveDigit = fc
      .array(fc.integer({ min: 0, max: 9 }), { minLength: 5, maxLength: 5 })
      .map((d) => d.join(''));

    fc.assert(
      fc.property(fiveDigit, (postal_code) => {
        const result = locationSchema.safeParse(baseLocation(postal_code));
        expect(result.success).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('null postal code passes validation', () => {
    const result = locationSchema.safeParse(baseLocation(null));
    expect(result.success).toBe(true);
  });

  it('non-5-digit postal codes fail validation', () => {
    const invalidPostal = fc.oneof(
      fc
        .array(fc.integer({ min: 0, max: 9 }), { minLength: 0, maxLength: 10 })
        .map((d) => d.join(''))
        .filter((s) => s.length !== 5),
      fc.string({ minLength: 1, maxLength: 10 }).filter((s) => !/^\d{5}$/.test(s)),
    );

    fc.assert(
      fc.property(invalidPostal, (postal_code) => {
        const result = locationSchema.safeParse(baseLocation(postal_code));
        expect(result.success).toBe(false);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

// =====================================================================
// Property 14: effective_until date ordering (effective_until >= effective_from)
// =====================================================================
describe('Feature: enterprise-structure-topology, Property 14: effective_until date ordering', () => {
  const baseAssignment = (effective_from: string, effective_until: string | null) => ({
    brand_id: '22222222-2222-4222-8222-222222222222',
    location_id: '33333333-3333-4333-8333-333333333333',
    effective_from,
    effective_until,
  });

  it('effective_until >= effective_from passes validation', () => {
    fc.assert(
      fc.property(fc.tuple(dateStringArb, dateStringArb), ([a, b]) => {
        const from = a <= b ? a : b;
        const until = a <= b ? b : a;
        const result = assignmentSchema.safeParse(baseAssignment(from, until));
        expect(result.success).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('null effective_until passes validation', () => {
    fc.assert(
      fc.property(dateStringArb, (from) => {
        const result = assignmentSchema.safeParse(baseAssignment(from, null));
        expect(result.success).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('effective_until < effective_from fails validation', () => {
    fc.assert(
      fc.property(
        fc.tuple(dateStringArb, dateStringArb).filter(([a, b]) => a !== b),
        ([a, b]) => {
          const from = a <= b ? b : a; // later date
          const until = a <= b ? a : b; // earlier date
          const result = assignmentSchema.safeParse(baseAssignment(from, until));
          expect(result.success).toBe(false);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
