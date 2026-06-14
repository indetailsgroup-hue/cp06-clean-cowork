// src/features/channel-profitability/schemas/postSnapshotSchema.ts
// Zod validation schema for the post_profitability_snapshot RPC.
// Validates: Requirements 5.1

import { z } from 'zod';

/**
 * Schema for posting a draft ProfitabilitySnapshot (Req 5.1). The draft→posted
 * transition, actor resolution, posted_at stamping, and immutability thereafter
 * are enforced server-side in `post_profitability_snapshot`; this schema only
 * validates that the target snapshot id is a well-formed UUID.
 *
 * - snapshot_id: the UUID of the draft snapshot to post.
 */
export const postSnapshotSchema = z.object({
  snapshot_id: z.string().uuid('Snapshot ID must be a valid UUID'),
});

export type PostSnapshotInput = z.infer<typeof postSnapshotSchema>;
