// src/features/recipe-bom-management/schemas/publishSchema.ts
// Zod validation schema for the publish_recipe_version RPC / publish form
// Validates: Requirements 2.3, 3.5

import { z } from 'zod';

// Calendar-date format YYYY-MM-DD (the RecipeVersion.effective_date shape).
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Returns today's calendar date (local) as a YYYY-MM-DD string. Comparing
 * zero-padded ISO date strings lexicographically is equivalent to comparing the
 * dates, so we avoid timezone-sensitive Date math.
 */
const todayIso = (): string => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Schema for publishing a draft RecipeVersion (Req 2.3).
 * - recipe_version_id: the draft version being published, as a UUID.
 * - effective_date: a YYYY-MM-DD calendar date that must be on or after today
 *   (no earlier than the current date). The single-active / overlap enforcement
 *   (Req 3.1–3.6) and the readiness gate (Req 9) are applied server-side in
 *   `publish_recipe_version` — this schema only enforces the lower date bound.
 */
export const publishSchema = z
  .object({
    recipe_version_id: z
      .string()
      .uuid('Recipe version ID must be a valid UUID'),
    effective_date: z
      .string()
      .regex(DATE_REGEX, 'Effective date must be a calendar date (YYYY-MM-DD)'),
  })
  .refine((data) => data.effective_date >= todayIso(), {
    message: 'Effective date must be on or after today',
    path: ['effective_date'],
  });

export type PublishFormInput = z.infer<typeof publishSchema>;
