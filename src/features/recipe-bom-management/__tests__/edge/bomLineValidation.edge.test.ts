// src/features/recipe-bom-management/__tests__/edge/bomLineValidation.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for the CONJUNCTIVE BomLine validity boundaries
// (schemas/bomLineSchema.ts). PURE, in-memory (no DB). A BomLine is accepted
// only WHERE all rules hold together (Req 4.1, and the 1.6-style conjunctive
// boundary): exactly one reference matching the component_kind, a strictly
// positive quantity, and a non-empty UOM. Each test below holds every other
// field valid and violates exactly ONE rule, so the rejection is attributable
// to that single boundary. Existence/convertibility and cycle prevention are
// re-checked server-side (add_bom_line, 20260607000006) and are NOT modeled here.
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { bomLineSchema } from '../../schemas/bomLineSchema';

const UUID = '11111111-1111-1111-1111-111111111111';
const UUID2 = '22222222-2222-2222-2222-222222222222';

/** A fully-valid ingredient BomLine; tests override one field to violate a rule. */
const validIngredientLine = {
  component_kind: 'ingredient' as const,
  ingredient_ref: UUID,
  sub_recipe_id: null,
  quantity: 100,
  uom: 'g',
  sales_type: null,
  is_packaging: false,
};

describe('missing reference (Req 4.1)', () => {
  it('rejects an ingredient line with no ingredient_ref', () => {
    const result = bomLineSchema.safeParse({ ...validIngredientLine, ingredient_ref: null });
    expect(result.success).toBe(false);
  });

  it('rejects a sub_recipe line with no sub_recipe_id', () => {
    const result = bomLineSchema.safeParse({
      ...validIngredientLine,
      component_kind: 'sub_recipe',
      ingredient_ref: null,
      sub_recipe_id: null,
    });
    expect(result.success).toBe(false);
  });
});

describe('wrong-kind reference (Req 4.1)', () => {
  it('rejects an ingredient line that also carries a sub_recipe_id', () => {
    const result = bomLineSchema.safeParse({ ...validIngredientLine, sub_recipe_id: UUID2 });
    expect(result.success).toBe(false);
  });

  it('rejects a sub_recipe line that carries an ingredient_ref instead', () => {
    const result = bomLineSchema.safeParse({
      ...validIngredientLine,
      component_kind: 'sub_recipe',
      ingredient_ref: UUID,
      sub_recipe_id: null,
    });
    expect(result.success).toBe(false);
  });

  it('rejects a sub_recipe line that carries BOTH references', () => {
    const result = bomLineSchema.safeParse({
      ...validIngredientLine,
      component_kind: 'sub_recipe',
      ingredient_ref: UUID,
      sub_recipe_id: UUID2,
    });
    expect(result.success).toBe(false);
  });
});

describe('non-positive quantity (Req 4.1)', () => {
  it('rejects a zero quantity even when reference and uom are valid', () => {
    const result = bomLineSchema.safeParse({ ...validIngredientLine, quantity: 0 });
    expect(result.success).toBe(false);
  });

  it('rejects a negative quantity', () => {
    const result = bomLineSchema.safeParse({ ...validIngredientLine, quantity: -0.001 });
    expect(result.success).toBe(false);
  });
});

describe('empty UOM (Req 4.1)', () => {
  it('rejects an empty-string uom', () => {
    const result = bomLineSchema.safeParse({ ...validIngredientLine, uom: '' });
    expect(result.success).toBe(false);
  });

  it('rejects a whitespace-only uom (trimmed to empty)', () => {
    const result = bomLineSchema.safeParse({ ...validIngredientLine, uom: '   ' });
    expect(result.success).toBe(false);
  });
});

describe('conjunctive accept (Req 4.1)', () => {
  it('accepts a line only when reference, positive quantity, and uom ALL hold', () => {
    expect(bomLineSchema.safeParse(validIngredientLine).success).toBe(true);
  });
});
