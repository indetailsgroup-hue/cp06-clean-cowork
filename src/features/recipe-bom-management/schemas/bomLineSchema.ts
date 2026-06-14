// src/features/recipe-bom-management/schemas/bomLineSchema.ts
// Zod validation schema for the add_bom_line RPC / BOM line editor form
// Validates: Requirements 4.1

import { z } from 'zod';

// public.bom_component_kind — which reference a BOM line carries.
const COMPONENT_KINDS = ['ingredient', 'sub_recipe'] as const;

// public.sales_type — channel variant tag (null = untagged base line).
const SALES_TYPES = ['dine_in', 'delivery', 'takeaway'] as const;

/**
 * Schema for adding a BomLine to a draft RecipeVersion (Req 4.1).
 *
 * The acceptance criteria are CONJUNCTIVE: a BomLine is accepted only WHERE all
 * rules hold together. A candidate that satisfies the ingredient/sub-recipe
 * reference rule but fails positive-quantity or UOM (or vice versa) is invalid.
 *
 * Shape rules enforced by `.refine`:
 * - component_kind = ingredient  => ingredient_ref present (UUID) AND sub_recipe_id absent.
 * - component_kind = sub_recipe  => sub_recipe_id present (UUID) AND ingredient_ref absent.
 *   (exactly one reference, matching the kind.)
 * Field-level rules: quantity > 0, uom non-empty (enforced on the base object).
 *
 * Existence/convertibility of the ingredient/sub-recipe, UOM convertibility against
 * A2 ConversionRules, and cycle prevention are re-checked server-side in
 * `add_bom_line` (Req 4.2–4.4, 5.1–5.4).
 */
export const bomLineSchema = z
  .object({
    component_kind: z.enum(COMPONENT_KINDS, {
      errorMap: () => ({
        message: 'Component kind must be one of: ingredient, sub_recipe',
      }),
    }),
    ingredient_ref: z
      .string()
      .uuid('Ingredient reference must be a valid UUID')
      .nullable(),
    sub_recipe_id: z
      .string()
      .uuid('Sub-recipe ID must be a valid UUID')
      .nullable(),
    quantity: z
      .number({ invalid_type_error: 'Quantity must be a number' })
      .finite('Quantity must be a finite number')
      .positive('Quantity must be greater than zero'),
    uom: z.string().trim().min(1, 'UOM is required'),
    sales_type: z
      .enum(SALES_TYPES, {
        errorMap: () => ({
          message: 'Sales type must be one of: dine_in, delivery, takeaway',
        }),
      })
      .nullable(),
    is_packaging: z.boolean(),
  })
  .superRefine((data, ctx) => {
    const hasIngredient = data.ingredient_ref !== null;
    const hasSubRecipe = data.sub_recipe_id !== null;

    if (data.component_kind === 'ingredient') {
      // ingredient kind => exactly the ingredient_ref is present.
      if (!hasIngredient) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'An ingredient BOM line requires an ingredient_ref',
          path: ['ingredient_ref'],
        });
      }
      if (hasSubRecipe) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'An ingredient BOM line must not carry a sub_recipe_id',
          path: ['sub_recipe_id'],
        });
      }
    } else {
      // sub_recipe kind => exactly the sub_recipe_id is present.
      if (!hasSubRecipe) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'A sub-recipe BOM line requires a sub_recipe_id',
          path: ['sub_recipe_id'],
        });
      }
      if (hasIngredient) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'A sub-recipe BOM line must not carry an ingredient_ref',
          path: ['ingredient_ref'],
        });
      }
    }
  });

export type BomLineFormInput = z.infer<typeof bomLineSchema>;
