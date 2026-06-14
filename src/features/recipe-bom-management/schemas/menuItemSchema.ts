// src/features/recipe-bom-management/schemas/menuItemSchema.ts
// Zod validation schema for the add_menu_item RPC / menu item form
// Validates: Requirements 1.2

import { z } from 'zod';

/**
 * Schema for adding a MenuItem to a Menu (Req 1.2).
 * - name: 1–200 characters (trimmed). Uniqueness within the Menu is enforced
 *   server-side in `add_menu_item` (Req 1.4) — this schema only enforces shape.
 * - recipe_id: the referenced Recipe as a UUID; Brand_Scope compatibility with the
 *   Menu is re-validated inside `add_menu_item`.
 */
export const menuItemSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Menu item name is required')
    .max(200, 'Menu item name must be 200 characters or fewer'),
  recipe_id: z.string().uuid('Recipe ID must be a valid UUID'),
});

export type MenuItemFormInput = z.infer<typeof menuItemSchema>;
