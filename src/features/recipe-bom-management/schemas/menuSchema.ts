// src/features/recipe-bom-management/schemas/menuSchema.ts
// Zod validation schema for the create_menu RPC / menu creation form
// Validates: Requirements 1.1

import { z } from 'zod';

/**
 * Schema for creating a Menu (Req 1.1).
 * - name: 1–200 characters (trimmed).
 * - brand_scope: A1 Brand_Scope (company_id) as a UUID; its existence/activity is
 *   re-validated against `public.get_active_site_codes()` / A1 topology inside
 *   `create_menu` — this schema only enforces shape.
 */
export const menuSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Menu name is required')
    .max(200, 'Menu name must be 200 characters or fewer'),
  brand_scope: z.string().uuid('Brand scope must be a valid UUID'),
});

export type MenuFormInput = z.infer<typeof menuSchema>;
