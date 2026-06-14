// src/features/recipe-bom-management/schemas/recipeSchema.ts
// Zod validation schema for the create_recipe RPC / recipe creation form
// Validates: Requirements 2.1

import { z } from 'zod';

/**
 * Schema for creating a Recipe together with its initial draft RecipeVersion 1 (Req 2.1).
 * - name: 1–200 characters (trimmed).
 * - yield_qty: a positive, finite number (the version's yield quantity).
 * - yield_uom: a non-empty UOM; convertibility is enforced against A2 ConversionRules
 *   server-side — this schema only enforces shape.
 *
 * Brand_Scope is captured by the calling RPC (`create_recipe(p_brand_scope, ...)`)
 * and validated against A1 there, so it is not part of this form schema.
 */
export const recipeSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Recipe name is required')
    .max(200, 'Recipe name must be 200 characters or fewer'),
  yield_qty: z
    .number({ invalid_type_error: 'Yield quantity must be a number' })
    .finite('Yield quantity must be a finite number')
    .positive('Yield quantity must be greater than zero'),
  yield_uom: z
    .string()
    .trim()
    .min(1, 'Yield UOM is required'),
});

export type RecipeFormInput = z.infer<typeof recipeSchema>;
