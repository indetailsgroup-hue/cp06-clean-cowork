// src/features/recipe-bom-management/__tests__/unit/schemas.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the six Recipe / BOM Management Zod schemas.
// In-memory, no DB. Each schema gets a valid example plus representative
// invalid examples:
//   - menuSchema       (name 1-200, brand_scope uuid)            (Req 1.1)
//   - menuItemSchema   (name 1-200, recipe_id uuid)              (Req 1.2)
//   - recipeSchema     (name 1-200, yield_qty > 0, yield_uom)    (Req 2.1)
//   - bomLineSchema    (conjunctive refine: exactly one ref by   (Req 4.1)
//                       kind, positive qty, non-empty uom)
//   - packagingSchema  (sales_type, ref uuid, qty > 0, uom)      (Req 7.3)
//   - publishSchema    (effective_date >= today)                 (Req 2.3, 3.5)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { menuSchema } from '../../schemas/menuSchema';
import { menuItemSchema } from '../../schemas/menuItemSchema';
import { recipeSchema } from '../../schemas/recipeSchema';
import { bomLineSchema } from '../../schemas/bomLineSchema';
import { packagingSchema } from '../../schemas/packagingSchema';
import { publishSchema } from '../../schemas/publishSchema';

const UUID = '11111111-1111-1111-1111-111111111111';
const UUID2 = '22222222-2222-2222-2222-222222222222';

/** A calendar date `offsetDays` from today as YYYY-MM-DD (local). */
function isoDate(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

describe('menuSchema (Req 1.1)', () => {
  it('parses a valid menu', () => {
    expect(menuSchema.safeParse({ name: 'Summer Menu', brand_scope: UUID }).success).toBe(true);
  });

  it('rejects an empty name', () => {
    expect(menuSchema.safeParse({ name: '', brand_scope: UUID }).success).toBe(false);
  });

  it('rejects a name longer than 200 characters', () => {
    expect(menuSchema.safeParse({ name: 'a'.repeat(201), brand_scope: UUID }).success).toBe(false);
  });

  it('rejects a non-uuid brand_scope', () => {
    expect(menuSchema.safeParse({ name: 'Menu', brand_scope: 'not-a-uuid' }).success).toBe(false);
  });
});

describe('menuItemSchema (Req 1.2)', () => {
  it('parses a valid menu item', () => {
    expect(menuItemSchema.safeParse({ name: 'Pad Thai', recipe_id: UUID }).success).toBe(true);
  });

  it('rejects an empty name', () => {
    expect(menuItemSchema.safeParse({ name: '', recipe_id: UUID }).success).toBe(false);
  });

  it('rejects a non-uuid recipe_id', () => {
    expect(menuItemSchema.safeParse({ name: 'Pad Thai', recipe_id: 'nope' }).success).toBe(false);
  });
});

describe('recipeSchema (Req 2.1)', () => {
  it('parses a valid recipe', () => {
    expect(
      recipeSchema.safeParse({ name: 'Tom Yum Base', yield_qty: 2.5, yield_uom: 'L' }).success,
    ).toBe(true);
  });

  it('rejects a zero or negative yield_qty', () => {
    expect(recipeSchema.safeParse({ name: 'X', yield_qty: 0, yield_uom: 'L' }).success).toBe(false);
    expect(recipeSchema.safeParse({ name: 'X', yield_qty: -1, yield_uom: 'L' }).success).toBe(
      false,
    );
  });

  it('rejects a non-finite yield_qty', () => {
    expect(
      recipeSchema.safeParse({ name: 'X', yield_qty: Number.POSITIVE_INFINITY, yield_uom: 'L' })
        .success,
    ).toBe(false);
  });

  it('rejects an empty yield_uom', () => {
    expect(recipeSchema.safeParse({ name: 'X', yield_qty: 1, yield_uom: '' }).success).toBe(false);
  });
});

describe('bomLineSchema — conjunctive refine (Req 4.1)', () => {
  it('parses a valid ingredient line (exactly the ingredient_ref present)', () => {
    const result = bomLineSchema.safeParse({
      component_kind: 'ingredient',
      ingredient_ref: UUID,
      sub_recipe_id: null,
      quantity: 100,
      uom: 'g',
      sales_type: null,
      is_packaging: false,
    });
    expect(result.success).toBe(true);
  });

  it('parses a valid sub-recipe line (exactly the sub_recipe_id present)', () => {
    const result = bomLineSchema.safeParse({
      component_kind: 'sub_recipe',
      ingredient_ref: null,
      sub_recipe_id: UUID,
      quantity: 1,
      uom: 'batch',
      sales_type: 'delivery',
      is_packaging: false,
    });
    expect(result.success).toBe(true);
  });

  it('rejects an ingredient line missing its ingredient_ref', () => {
    const result = bomLineSchema.safeParse({
      component_kind: 'ingredient',
      ingredient_ref: null,
      sub_recipe_id: null,
      quantity: 100,
      uom: 'g',
      sales_type: null,
      is_packaging: false,
    });
    expect(result.success).toBe(false);
  });

  it('rejects an ingredient line that also carries a sub_recipe_id (not exactly one)', () => {
    const result = bomLineSchema.safeParse({
      component_kind: 'ingredient',
      ingredient_ref: UUID,
      sub_recipe_id: UUID2,
      quantity: 100,
      uom: 'g',
      sales_type: null,
      is_packaging: false,
    });
    expect(result.success).toBe(false);
  });

  it('rejects a sub-recipe line that also carries an ingredient_ref (not exactly one)', () => {
    const result = bomLineSchema.safeParse({
      component_kind: 'sub_recipe',
      ingredient_ref: UUID,
      sub_recipe_id: UUID2,
      quantity: 1,
      uom: 'batch',
      sales_type: null,
      is_packaging: false,
    });
    expect(result.success).toBe(false);
  });

  it('rejects a non-positive quantity even when the reference is valid', () => {
    const result = bomLineSchema.safeParse({
      component_kind: 'ingredient',
      ingredient_ref: UUID,
      sub_recipe_id: null,
      quantity: 0,
      uom: 'g',
      sales_type: null,
      is_packaging: false,
    });
    expect(result.success).toBe(false);
  });

  it('rejects an empty uom even when the reference and quantity are valid', () => {
    const result = bomLineSchema.safeParse({
      component_kind: 'ingredient',
      ingredient_ref: UUID,
      sub_recipe_id: null,
      quantity: 100,
      uom: '',
      sales_type: null,
      is_packaging: false,
    });
    expect(result.success).toBe(false);
  });
});

describe('packagingSchema (Req 7.3)', () => {
  it('parses a valid packaging spec', () => {
    const result = packagingSchema.safeParse({
      sales_type: 'delivery',
      packaging_ingredient_ref: UUID,
      quantity: 1,
      uom: 'unit',
    });
    expect(result.success).toBe(true);
  });

  it('rejects an unknown sales_type', () => {
    const result = packagingSchema.safeParse({
      sales_type: 'catering',
      packaging_ingredient_ref: UUID,
      quantity: 1,
      uom: 'unit',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a non-uuid packaging_ingredient_ref', () => {
    const result = packagingSchema.safeParse({
      sales_type: 'delivery',
      packaging_ingredient_ref: 'nope',
      quantity: 1,
      uom: 'unit',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a non-positive quantity', () => {
    const result = packagingSchema.safeParse({
      sales_type: 'delivery',
      packaging_ingredient_ref: UUID,
      quantity: -2,
      uom: 'unit',
    });
    expect(result.success).toBe(false);
  });
});

describe('publishSchema — effective_date >= today (Req 2.3, 3.5)', () => {
  it('parses today as the effective_date', () => {
    const result = publishSchema.safeParse({
      recipe_version_id: UUID,
      effective_date: isoDate(0),
    });
    expect(result.success).toBe(true);
  });

  it('parses a future effective_date', () => {
    const result = publishSchema.safeParse({
      recipe_version_id: UUID,
      effective_date: isoDate(30),
    });
    expect(result.success).toBe(true);
  });

  it('rejects an effective_date before today', () => {
    const result = publishSchema.safeParse({
      recipe_version_id: UUID,
      effective_date: isoDate(-1),
    });
    expect(result.success).toBe(false);
  });

  it('rejects a malformed (non YYYY-MM-DD) effective_date', () => {
    const result = publishSchema.safeParse({
      recipe_version_id: UUID,
      effective_date: '06/15/2026',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a non-uuid recipe_version_id', () => {
    const result = publishSchema.safeParse({
      recipe_version_id: 'nope',
      effective_date: isoDate(1),
    });
    expect(result.success).toBe(false);
  });
});
