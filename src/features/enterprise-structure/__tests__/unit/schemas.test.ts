// src/features/enterprise-structure/__tests__/unit/schemas.test.ts
// Unit tests (example-based) for Enterprise Structure Zod validation schemas.
// Validates: Requirements 1.3, 2.1, 3.1, 3.6, 5.1

import { describe, expect, it } from 'vitest';
import { companySchema } from '../../schemas/companySchema';
import { brandSchema } from '../../schemas/brandSchema';
import { locationSchema } from '../../schemas/locationSchema';
import { kitchenNodeSchema } from '../../schemas/kitchenNodeSchema';
import { assignmentSchema } from '../../schemas/assignmentSchema';

// A stable, valid UUID used across reference-field tests.
const VALID_UUID = '11111111-1111-4111-8111-111111111111';
const VALID_UUID_2 = '22222222-2222-4222-8222-222222222222';

describe('companySchema', () => {
  const validCompany = {
    company_name: 'TCCK Holdings Co., Ltd.',
    tax_id: '1234567890123',
    contact_email: 'admin@tcck.example.com',
  };

  it('accepts a fully valid company', () => {
    const result = companySchema.safeParse(validCompany);
    expect(result.success).toBe(true);
  });

  // Boundary: company_name at 1 and 200 chars (Requirement 1.3)
  it('accepts company_name at the lower boundary (1 char)', () => {
    const result = companySchema.safeParse({ ...validCompany, company_name: 'A' });
    expect(result.success).toBe(true);
  });

  it('accepts company_name at the upper boundary (200 chars)', () => {
    const result = companySchema.safeParse({
      ...validCompany,
      company_name: 'A'.repeat(200),
    });
    expect(result.success).toBe(true);
  });

  it('rejects an empty company_name (0 chars)', () => {
    const result = companySchema.safeParse({ ...validCompany, company_name: '' });
    expect(result.success).toBe(false);
  });

  it('rejects company_name over the upper boundary (201 chars)', () => {
    const result = companySchema.safeParse({
      ...validCompany,
      company_name: 'A'.repeat(201),
    });
    expect(result.success).toBe(false);
  });

  // Invalid format: non-numeric / wrong-length tax_id
  it('rejects a non-numeric tax_id', () => {
    const result = companySchema.safeParse({ ...validCompany, tax_id: 'ABCDEFGHIJKLM' });
    expect(result.success).toBe(false);
  });

  it('rejects a tax_id with fewer than 13 digits', () => {
    const result = companySchema.safeParse({ ...validCompany, tax_id: '123456789012' });
    expect(result.success).toBe(false);
  });

  it('rejects a tax_id with more than 13 digits', () => {
    const result = companySchema.safeParse({ ...validCompany, tax_id: '12345678901234' });
    expect(result.success).toBe(false);
  });

  it('rejects an invalid contact_email', () => {
    const result = companySchema.safeParse({ ...validCompany, contact_email: 'not-an-email' });
    expect(result.success).toBe(false);
  });
});

describe('brandSchema', () => {
  const validBrand = {
    brand_name: 'Thai Curry Cloud Kitchen',
    brand_code: 'TCCK',
    company_id: VALID_UUID,
    description: 'Flagship brand',
  };

  it('accepts a fully valid brand', () => {
    const result = brandSchema.safeParse(validBrand);
    expect(result.success).toBe(true);
  });

  // Boundary: brand_code at 3 and 10 chars (Requirement 2.1)
  it('accepts brand_code at the lower boundary (3 chars)', () => {
    const result = brandSchema.safeParse({ ...validBrand, brand_code: 'ABC' });
    expect(result.success).toBe(true);
  });

  it('accepts brand_code at the upper boundary (10 chars)', () => {
    const result = brandSchema.safeParse({ ...validBrand, brand_code: 'ABCDEFGHIJ' });
    expect(result.success).toBe(true);
  });

  it('rejects brand_code below the lower boundary (2 chars)', () => {
    const result = brandSchema.safeParse({ ...validBrand, brand_code: 'AB' });
    expect(result.success).toBe(false);
  });

  it('rejects brand_code above the upper boundary (11 chars)', () => {
    const result = brandSchema.safeParse({ ...validBrand, brand_code: 'ABCDEFGHIJK' });
    expect(result.success).toBe(false);
  });

  it('rejects lowercase brand_code (must be uppercase alphanumeric)', () => {
    const result = brandSchema.safeParse({ ...validBrand, brand_code: 'tcck' });
    expect(result.success).toBe(false);
  });

  it('rejects brand_code with non-alphanumeric characters', () => {
    const result = brandSchema.safeParse({ ...validBrand, brand_code: 'TC-CK' });
    expect(result.success).toBe(false);
  });

  // Boundary: brand_name at 1 and 100 chars
  it('accepts brand_name at the lower boundary (1 char)', () => {
    const result = brandSchema.safeParse({ ...validBrand, brand_name: 'A' });
    expect(result.success).toBe(true);
  });

  it('accepts brand_name at the upper boundary (100 chars)', () => {
    const result = brandSchema.safeParse({ ...validBrand, brand_name: 'A'.repeat(100) });
    expect(result.success).toBe(true);
  });

  it('rejects brand_name over the upper boundary (101 chars)', () => {
    const result = brandSchema.safeParse({ ...validBrand, brand_name: 'A'.repeat(101) });
    expect(result.success).toBe(false);
  });

  it('rejects an invalid company_id UUID', () => {
    const result = brandSchema.safeParse({ ...validBrand, company_id: 'not-a-uuid' });
    expect(result.success).toBe(false);
  });

  // Null handling for optional description field
  it('accepts a null description (optional field)', () => {
    const result = brandSchema.safeParse({ ...validBrand, description: null });
    expect(result.success).toBe(true);
  });

  it('accepts an omitted description (optional field)', () => {
    const { description: _omitted, ...withoutDescription } = validBrand;
    const result = brandSchema.safeParse(withoutDescription);
    expect(result.success).toBe(true);
  });
});

describe('locationSchema', () => {
  const validLocation = {
    location_name: 'Silom Branch Kitchen',
    site_code: 'BKK-SILOM-01',
    location_type: 'branch_kitchen' as const,
    company_id: VALID_UUID,
    address_line: '123 Silom Rd',
    district: 'Bang Rak',
    province: 'Bangkok',
    postal_code: '10500',
  };

  it('accepts a fully valid location', () => {
    const result = locationSchema.safeParse(validLocation);
    expect(result.success).toBe(true);
  });

  // Boundary: location_name at 1 and 200 chars (Requirement 3.1)
  it('accepts location_name at the lower boundary (1 char)', () => {
    const result = locationSchema.safeParse({ ...validLocation, location_name: 'A' });
    expect(result.success).toBe(true);
  });

  it('accepts location_name at the upper boundary (200 chars)', () => {
    const result = locationSchema.safeParse({
      ...validLocation,
      location_name: 'A'.repeat(200),
    });
    expect(result.success).toBe(true);
  });

  it('rejects location_name over the upper boundary (201 chars)', () => {
    const result = locationSchema.safeParse({
      ...validLocation,
      location_name: 'A'.repeat(201),
    });
    expect(result.success).toBe(false);
  });

  // Invalid format: site_code
  it('rejects a site_code with the wrong format (missing sequence)', () => {
    const result = locationSchema.safeParse({ ...validLocation, site_code: 'BKK-SILOM' });
    expect(result.success).toBe(false);
  });

  it('rejects a site_code with a non-3-letter city prefix', () => {
    const result = locationSchema.safeParse({ ...validLocation, site_code: 'BK-SILOM-01' });
    expect(result.success).toBe(false);
  });

  it('rejects a site_code with a non-2-digit sequence', () => {
    const result = locationSchema.safeParse({ ...validLocation, site_code: 'BKK-SILOM-1' });
    expect(result.success).toBe(false);
  });

  it('rejects an invalid location_type', () => {
    const result = locationSchema.safeParse({
      ...validLocation,
      location_type: 'rooftop_bar',
    });
    expect(result.success).toBe(false);
  });

  // Invalid format: postal_code 4-digit / 6-digit (Requirement 3.6)
  it('rejects a 4-digit postal_code', () => {
    const result = locationSchema.safeParse({ ...validLocation, postal_code: '1050' });
    expect(result.success).toBe(false);
  });

  it('rejects a 6-digit postal_code', () => {
    const result = locationSchema.safeParse({ ...validLocation, postal_code: '105000' });
    expect(result.success).toBe(false);
  });

  it('rejects a non-numeric postal_code', () => {
    const result = locationSchema.safeParse({ ...validLocation, postal_code: 'ABCDE' });
    expect(result.success).toBe(false);
  });

  // Null handling for optional address fields (Requirement 3.1)
  it('accepts null values for optional address fields', () => {
    const result = locationSchema.safeParse({
      ...validLocation,
      address_line: null,
      district: null,
      province: null,
      postal_code: null,
    });
    expect(result.success).toBe(true);
  });

  it('accepts omitted optional address fields', () => {
    const result = locationSchema.safeParse({
      location_name: validLocation.location_name,
      site_code: validLocation.site_code,
      location_type: validLocation.location_type,
      company_id: validLocation.company_id,
    });
    expect(result.success).toBe(true);
  });
});

describe('kitchenNodeSchema', () => {
  const validNode = {
    location_id: VALID_UUID,
    node_name: 'Wok Station 1',
    node_type: 'cook_station' as const,
    capacity_units: 4,
    sort_order: 0,
  };

  it('accepts a fully valid kitchen node', () => {
    const result = kitchenNodeSchema.safeParse(validNode);
    expect(result.success).toBe(true);
  });

  // Boundary: node_name at 1 and 100 chars (Requirement 5.1)
  it('accepts node_name at the lower boundary (1 char)', () => {
    const result = kitchenNodeSchema.safeParse({ ...validNode, node_name: 'A' });
    expect(result.success).toBe(true);
  });

  it('accepts node_name at the upper boundary (100 chars)', () => {
    const result = kitchenNodeSchema.safeParse({ ...validNode, node_name: 'A'.repeat(100) });
    expect(result.success).toBe(true);
  });

  it('rejects an empty node_name (0 chars)', () => {
    const result = kitchenNodeSchema.safeParse({ ...validNode, node_name: '' });
    expect(result.success).toBe(false);
  });

  it('rejects node_name over the upper boundary (101 chars)', () => {
    const result = kitchenNodeSchema.safeParse({ ...validNode, node_name: 'A'.repeat(101) });
    expect(result.success).toBe(false);
  });

  it('rejects an invalid node_type', () => {
    const result = kitchenNodeSchema.safeParse({ ...validNode, node_type: 'grill_station' });
    expect(result.success).toBe(false);
  });

  // capacity_units must be a positive integer
  it('rejects capacity_units of 0 (must be positive)', () => {
    const result = kitchenNodeSchema.safeParse({ ...validNode, capacity_units: 0 });
    expect(result.success).toBe(false);
  });

  it('rejects a non-integer capacity_units', () => {
    const result = kitchenNodeSchema.safeParse({ ...validNode, capacity_units: 2.5 });
    expect(result.success).toBe(false);
  });

  // sort_order must be a non-negative integer
  it('rejects a negative sort_order', () => {
    const result = kitchenNodeSchema.safeParse({ ...validNode, sort_order: -1 });
    expect(result.success).toBe(false);
  });

  it('rejects an invalid location_id UUID', () => {
    const result = kitchenNodeSchema.safeParse({ ...validNode, location_id: 'not-a-uuid' });
    expect(result.success).toBe(false);
  });
});

describe('assignmentSchema', () => {
  const validAssignment = {
    brand_id: VALID_UUID,
    location_id: VALID_UUID_2,
    effective_from: '2025-01-01',
    effective_until: '2025-12-31',
  };

  it('accepts a fully valid assignment', () => {
    const result = assignmentSchema.safeParse(validAssignment);
    expect(result.success).toBe(true);
  });

  it('rejects an invalid brand_id UUID', () => {
    const result = assignmentSchema.safeParse({ ...validAssignment, brand_id: 'not-a-uuid' });
    expect(result.success).toBe(false);
  });

  it('rejects a malformed effective_from date', () => {
    const result = assignmentSchema.safeParse({ ...validAssignment, effective_from: '01/01/2025' });
    expect(result.success).toBe(false);
  });

  it('rejects effective_until earlier than effective_from', () => {
    const result = assignmentSchema.safeParse({
      ...validAssignment,
      effective_from: '2025-06-01',
      effective_until: '2025-01-01',
    });
    expect(result.success).toBe(false);
  });

  it('accepts effective_until equal to effective_from', () => {
    const result = assignmentSchema.safeParse({
      ...validAssignment,
      effective_from: '2025-01-01',
      effective_until: '2025-01-01',
    });
    expect(result.success).toBe(true);
  });

  // Null handling for optional effective_until field
  it('accepts a null effective_until (optional field)', () => {
    const result = assignmentSchema.safeParse({ ...validAssignment, effective_until: null });
    expect(result.success).toBe(true);
  });

  it('accepts an omitted effective_until (optional field)', () => {
    const { effective_until: _omitted, ...withoutUntil } = validAssignment;
    const result = assignmentSchema.safeParse(withoutUntil);
    expect(result.success).toBe(true);
  });
});
