// src/features/enterprise-structure/schemas/kitchenNodeSchema.ts
// Zod validation schema for Kitchen Node creation/update forms
// Validates: Requirements 5.1

import { z } from 'zod';

const KITCHEN_NODE_TYPES = [
  'prep_station',
  'cook_station',
  'assembly_station',
  'wash_station',
  'storage_zone',
] as const;

/**
 * Schema for creating a new Kitchen Node.
 * - location_id: valid UUID referencing the parent Location
 * - node_name: 1–100 characters
 * - node_type: one of the defined enum values
 * - capacity_units: positive integer (> 0)
 * - sort_order: non-negative integer (>= 0)
 */
export const kitchenNodeSchema = z.object({
  location_id: z
    .string()
    .uuid('Location ID must be a valid UUID'),
  node_name: z
    .string()
    .min(1, 'Node name is required')
    .max(100, 'Node name must not exceed 100 characters'),
  node_type: z.enum(KITCHEN_NODE_TYPES, {
    errorMap: () => ({
      message:
        'Node type must be one of: prep_station, cook_station, assembly_station, wash_station, storage_zone',
    }),
  }),
  capacity_units: z
    .number()
    .int('Capacity units must be an integer')
    .positive('Capacity units must be greater than 0'),
  sort_order: z
    .number()
    .int('Sort order must be an integer')
    .nonnegative('Sort order must be 0 or greater'),
});

export type KitchenNodeFormInput = z.infer<typeof kitchenNodeSchema>;
