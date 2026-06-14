// src/features/architecture-review/__tests__/driftDetection.property.test.ts
// Property-based tests for drift detection (Properties 2 & 3)
// **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5**

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  computeSetDrift,
  classifyDriftSeverity,
  buildDriftFinding,
  computeSetDriftFindings,
  truncateDescription,
  type EntityType,
} from '../computations/driftDetection';
import type { ArchitectureLayerId, DriftSeverity, DriftType } from '../types';
import { ARCHITECTURE_LAYER_IDS, MAX_DRIFT_DESCRIPTION_LENGTH } from '../constants';

// ===== Arbitraries =====

const entityIdArb = fc.string({ minLength: 1, maxLength: 80 }).filter((s) => s.trim().length > 0);

const entitySetArb = fc.array(entityIdArb, { minLength: 0, maxLength: 30 });

const entityTypeArb: fc.Arbitrary<EntityType> = fc.oneof(
  fc.constant('auth' as EntityType),
  fc.constant('runtime' as EntityType),
  fc.constant('docs' as EntityType),
);

const layerIdArb: fc.Arbitrary<ArchitectureLayerId> = fc.constantFrom(...ARCHITECTURE_LAYER_IDS);

const driftTypeArb: fc.Arbitrary<DriftType> = fc.constantFrom(
  'missing_in_target',
  'missing_in_source',
  'value_mismatch',
);

const descriptionArb = fc.string({ minLength: 0, maxLength: 400 });

/**
 * Property 2: Drift Detection Set Comparison Correctness
 *
 * For any two sets of entity identifiers (source and target), the computeSetDrift function
 * SHALL return exactly the symmetric difference split into:
 * - missingInTarget: entities in source but not in target
 * - missingInSource: entities in target but not in source
 *
 * Additionally:
 * - No entity that exists in both sets shall appear in either result list (zero false positives)
 * - Every entity in the symmetric difference shall appear in exactly one result list (zero false negatives)
 * - Duplicate entries within a set are deduplicated (set semantics)
 */
describe('Feature: system-architecture-review, Property 2: Drift Detection Set Comparison Correctness', () => {
  it('missingInTarget contains exactly those entities in source but not in target', () => {
    fc.assert(
      fc.property(entitySetArb, entitySetArb, (sourceEntities, targetEntities) => {
        const result = computeSetDrift(sourceEntities, targetEntities);

        const sourceSet = new Set(sourceEntities);
        const targetSet = new Set(targetEntities);

        // Every item in missingInTarget must be in source and NOT in target
        for (const entity of result.missingInTarget) {
          expect(sourceSet.has(entity)).toBe(true);
          expect(targetSet.has(entity)).toBe(false);
        }

        // Every item in source that is not in target must be in missingInTarget
        const missingInTargetSet = new Set(result.missingInTarget);
        for (const entity of sourceSet) {
          if (!targetSet.has(entity)) {
            expect(missingInTargetSet.has(entity)).toBe(true);
          }
        }
      }),
      { numRuns: 200 },
    );
  });

  it('missingInSource contains exactly those entities in target but not in source', () => {
    fc.assert(
      fc.property(entitySetArb, entitySetArb, (sourceEntities, targetEntities) => {
        const result = computeSetDrift(sourceEntities, targetEntities);

        const sourceSet = new Set(sourceEntities);
        const targetSet = new Set(targetEntities);

        // Every item in missingInSource must be in target and NOT in source
        for (const entity of result.missingInSource) {
          expect(targetSet.has(entity)).toBe(true);
          expect(sourceSet.has(entity)).toBe(false);
        }

        // Every item in target that is not in source must be in missingInSource
        const missingInSourceSet = new Set(result.missingInSource);
        for (const entity of targetSet) {
          if (!sourceSet.has(entity)) {
            expect(missingInSourceSet.has(entity)).toBe(true);
          }
        }
      }),
      { numRuns: 200 },
    );
  });

  it('produces zero false positives — no entity present in both sets appears in results', () => {
    fc.assert(
      fc.property(entitySetArb, entitySetArb, (sourceEntities, targetEntities) => {
        const result = computeSetDrift(sourceEntities, targetEntities);

        const sourceSet = new Set(sourceEntities);
        const targetSet = new Set(targetEntities);

        // Entities in both sets should NOT appear in either result
        for (const entity of result.missingInTarget) {
          expect(sourceSet.has(entity) && targetSet.has(entity)).toBe(false);
        }
        for (const entity of result.missingInSource) {
          expect(sourceSet.has(entity) && targetSet.has(entity)).toBe(false);
        }
      }),
      { numRuns: 200 },
    );
  });

  it('produces zero false negatives — every entity in symmetric difference is reported', () => {
    fc.assert(
      fc.property(entitySetArb, entitySetArb, (sourceEntities, targetEntities) => {
        const result = computeSetDrift(sourceEntities, targetEntities);

        const sourceSet = new Set(sourceEntities);
        const targetSet = new Set(targetEntities);

        // Compute the expected symmetric difference
        const expectedMissingInTarget = [...sourceSet].filter((e) => !targetSet.has(e));
        const expectedMissingInSource = [...targetSet].filter((e) => !sourceSet.has(e));

        // Results should match expected (as sets, order irrelevant)
        expect(new Set(result.missingInTarget)).toEqual(new Set(expectedMissingInTarget));
        expect(new Set(result.missingInSource)).toEqual(new Set(expectedMissingInSource));
      }),
      { numRuns: 200 },
    );
  });

  it('handles duplicate entries within a set using set semantics', () => {
    fc.assert(
      fc.property(entitySetArb, entitySetArb, (sourceEntities, targetEntities) => {
        // Add duplicates to source and target
        const sourceWithDupes = [...sourceEntities, ...sourceEntities];
        const targetWithDupes = [...targetEntities, ...targetEntities];

        const resultWithDupes = computeSetDrift(sourceWithDupes, targetWithDupes);
        const resultWithoutDupes = computeSetDrift(sourceEntities, targetEntities);

        // Results should be identical regardless of duplicates
        expect(new Set(resultWithDupes.missingInTarget)).toEqual(new Set(resultWithoutDupes.missingInTarget));
        expect(new Set(resultWithDupes.missingInSource)).toEqual(new Set(resultWithoutDupes.missingInSource));
      }),
      { numRuns: 200 },
    );
  });

  it('returns empty results when source and target are identical', () => {
    fc.assert(
      fc.property(entitySetArb, (entities) => {
        const result = computeSetDrift(entities, [...entities]);

        expect(result.missingInTarget).toHaveLength(0);
        expect(result.missingInSource).toHaveLength(0);
      }),
      { numRuns: 200 },
    );
  });

  it('returns all source entities as missingInTarget when target is empty', () => {
    fc.assert(
      fc.property(entitySetArb, (sourceEntities) => {
        const result = computeSetDrift(sourceEntities, []);

        const sourceSet = new Set(sourceEntities);
        expect(new Set(result.missingInTarget)).toEqual(sourceSet);
        expect(result.missingInSource).toHaveLength(0);
      }),
      { numRuns: 200 },
    );
  });

  it('returns all target entities as missingInSource when source is empty', () => {
    fc.assert(
      fc.property(entitySetArb, (targetEntities) => {
        const result = computeSetDrift([], targetEntities);

        const targetSet = new Set(targetEntities);
        expect(result.missingInTarget).toHaveLength(0);
        expect(new Set(result.missingInSource)).toEqual(targetSet);
      }),
      { numRuns: 200 },
    );
  });
});

/**
 * Property 3: Drift Severity Classification
 *
 * For any entity type, the classifyDriftSeverity function SHALL assign severity as:
 * - 'auth' (RLS policies, RPC guards, JWT claims) → 'critical'
 * - 'runtime' (release projections, operator config, feature flags) → 'warning'
 * - 'docs' (documentation references, agent md files) → 'info'
 *
 * Additionally, buildDriftFinding SHALL:
 * - Always produce a description of at most 200 characters
 * - Always assign the correct severity based on entity type
 * - Preserve sourceLayer, targetLayer, entityId, and driftType unchanged
 */
describe('Feature: system-architecture-review, Property 3: Drift Severity Classification', () => {
  it('auth entity type always maps to critical severity', () => {
    expect(classifyDriftSeverity('auth')).toBe('critical');
  });

  it('runtime entity type always maps to warning severity', () => {
    expect(classifyDriftSeverity('runtime')).toBe('warning');
  });

  it('docs entity type always maps to info severity', () => {
    expect(classifyDriftSeverity('docs')).toBe('info');
  });

  it('severity classification is deterministic for any entity type', () => {
    fc.assert(
      fc.property(entityTypeArb, (entityType) => {
        const first = classifyDriftSeverity(entityType);
        const second = classifyDriftSeverity(entityType);
        expect(first).toBe(second);
      }),
      { numRuns: 200 },
    );
  });

  it('no finding receives a severity lower than its entity type mandates', () => {
    const severityOrder: Record<DriftSeverity, number> = {
      critical: 3,
      warning: 2,
      info: 1,
    };

    const expectedSeverity: Record<EntityType, DriftSeverity> = {
      auth: 'critical',
      runtime: 'warning',
      docs: 'info',
    };

    fc.assert(
      fc.property(entityTypeArb, (entityType) => {
        const severity = classifyDriftSeverity(entityType);
        const expected = expectedSeverity[entityType];

        expect(severityOrder[severity]).toBeGreaterThanOrEqual(severityOrder[expected]);
      }),
      { numRuns: 200 },
    );
  });

  it('buildDriftFinding always truncates description to at most 200 characters', () => {
    fc.assert(
      fc.property(
        layerIdArb,
        layerIdArb,
        entityIdArb,
        driftTypeArb,
        entityTypeArb,
        descriptionArb,
        (sourceLayer, targetLayer, entityId, driftType, entityType, description) => {
          const finding = buildDriftFinding({
            sourceLayer,
            targetLayer,
            entityId,
            driftType,
            entityType,
            description,
          });

          expect(finding.description.length).toBeLessThanOrEqual(MAX_DRIFT_DESCRIPTION_LENGTH);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('buildDriftFinding preserves sourceLayer, targetLayer, entityId, and driftType unchanged', () => {
    fc.assert(
      fc.property(
        layerIdArb,
        layerIdArb,
        entityIdArb,
        driftTypeArb,
        entityTypeArb,
        descriptionArb,
        (sourceLayer, targetLayer, entityId, driftType, entityType, description) => {
          const finding = buildDriftFinding({
            sourceLayer,
            targetLayer,
            entityId,
            driftType,
            entityType,
            description,
          });

          expect(finding.sourceLayer).toBe(sourceLayer);
          expect(finding.targetLayer).toBe(targetLayer);
          expect(finding.entityId).toBe(entityId);
          expect(finding.driftType).toBe(driftType);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('buildDriftFinding assigns severity consistent with classifyDriftSeverity', () => {
    fc.assert(
      fc.property(
        layerIdArb,
        layerIdArb,
        entityIdArb,
        driftTypeArb,
        entityTypeArb,
        descriptionArb,
        (sourceLayer, targetLayer, entityId, driftType, entityType, description) => {
          const finding = buildDriftFinding({
            sourceLayer,
            targetLayer,
            entityId,
            driftType,
            entityType,
            description,
          });

          expect(finding.severity).toBe(classifyDriftSeverity(entityType));
        },
      ),
      { numRuns: 200 },
    );
  });

  it('truncateDescription preserves descriptions at or below 200 chars unchanged', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 0, maxLength: MAX_DRIFT_DESCRIPTION_LENGTH }),
        (description) => {
          const result = truncateDescription(description);
          expect(result).toBe(description);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('truncateDescription appends ellipsis for descriptions exceeding 200 chars', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: MAX_DRIFT_DESCRIPTION_LENGTH + 1, maxLength: 500 }),
        (description) => {
          const result = truncateDescription(description);
          expect(result.length).toBe(MAX_DRIFT_DESCRIPTION_LENGTH);
          expect(result.endsWith('...')).toBe(true);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('computeSetDriftFindings produces correct finding count matching symmetric difference size', () => {
    fc.assert(
      fc.property(
        layerIdArb,
        layerIdArb,
        entitySetArb,
        entitySetArb,
        entityTypeArb,
        (sourceLayer, targetLayer, sourceEntities, targetEntities, entityType) => {
          const findings = computeSetDriftFindings({
            sourceLayer,
            targetLayer,
            sourceEntities,
            targetEntities,
            entityType,
          });

          const sourceSet = new Set(sourceEntities);
          const targetSet = new Set(targetEntities);

          const expectedMissingInTarget = [...sourceSet].filter((e) => !targetSet.has(e)).length;
          const expectedMissingInSource = [...targetSet].filter((e) => !sourceSet.has(e)).length;

          expect(findings.length).toBe(expectedMissingInTarget + expectedMissingInSource);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('computeSetDriftFindings assigns correct drift types to findings', () => {
    fc.assert(
      fc.property(
        layerIdArb,
        layerIdArb,
        entitySetArb,
        entitySetArb,
        entityTypeArb,
        (sourceLayer, targetLayer, sourceEntities, targetEntities, entityType) => {
          const findings = computeSetDriftFindings({
            sourceLayer,
            targetLayer,
            sourceEntities,
            targetEntities,
            entityType,
          });

          const sourceSet = new Set(sourceEntities);
          const targetSet = new Set(targetEntities);

          for (const finding of findings) {
            if (finding.driftType === 'missing_in_target') {
              expect(sourceSet.has(finding.entityId)).toBe(true);
              expect(targetSet.has(finding.entityId)).toBe(false);
            } else if (finding.driftType === 'missing_in_source') {
              expect(targetSet.has(finding.entityId)).toBe(true);
              expect(sourceSet.has(finding.entityId)).toBe(false);
            }
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('computeSetDriftFindings assigns uniform severity based on entity type', () => {
    fc.assert(
      fc.property(
        layerIdArb,
        layerIdArb,
        entitySetArb,
        entitySetArb,
        entityTypeArb,
        (sourceLayer, targetLayer, sourceEntities, targetEntities, entityType) => {
          const findings = computeSetDriftFindings({
            sourceLayer,
            targetLayer,
            sourceEntities,
            targetEntities,
            entityType,
          });

          const expectedSeverity = classifyDriftSeverity(entityType);

          for (const finding of findings) {
            expect(finding.severity).toBe(expectedSeverity);
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});
