// src/features/architecture-review/__tests__/ciIntegration.property.test.ts
// Property-based tests for CI Integration (Properties 16 & 17)
// **Validates: Requirements 10.3, 10.4**

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  resolveLayerFromFilePath,
  detectMigrationEnvironmentDrift,
  correlateFailureToLayers,
} from '../computations/ciIntegration';
import type { EnvironmentMigrationsInput } from '../computations/ciIntegration';
import type { ArchitectureLayerId } from '../types';
import { ARCHITECTURE_LAYER_IDS } from '../constants';
import { FILE_PATH_TO_LAYER } from '../layerMapping';

// ===== Shared Arbitraries =====

const layerIdArb: fc.Arbitrary<ArchitectureLayerId> = fc.constantFrom(
  ...ARCHITECTURE_LAYER_IDS,
);

/** Generates a path-like string using lowercase letters, digits, slashes, dots, underscores. */
const pathSuffixArb = fc.stringMatching(/^[a-z][a-z0-9/._-]{0,29}$/);

/** Generates a non-empty file path prefix string suitable for mapping keys. */
const pathPrefixArb = fc.stringMatching(/^[a-z][a-z0-9/_.]{1,20}$/);

/** Generates a migration identifier (e.g., "20240315_007_create_table"). */
const migrationIdArb = fc
  .tuple(
    fc.integer({ min: 20200101, max: 20251231 }),
    fc.integer({ min: 1, max: 999 }),
    fc.stringMatching(/^[a-z][a-z_]{2,15}$/),
  )
  .map(([date, seq, name]) => `${date}_${String(seq).padStart(3, '0')}_${name}`);

/** Generates a set of unique migration IDs. */
const migrationSetArb = fc
  .array(migrationIdArb, { minLength: 0, maxLength: 20 })
  .map((ids) => [...new Set(ids)]);

/**
 * Property 16: File Path to Architecture Layer Mapping
 *
 * For any file path that starts with a registered prefix in the mapping,
 * `resolveLayerFromFilePath()` SHALL return the layer associated with the
 * longest matching prefix. For file paths that don't match any prefix,
 * the function SHALL return null. When multiple prefixes could match,
 * the longest prefix takes precedence.
 *
 * **Validates: Requirement 10.3**
 */
describe('Feature: system-architecture-review, Property 16: File Path to Architecture Layer Mapping', () => {
  it('should return a valid layer ID for any file path matching a known prefix', () => {
    const knownPrefixes = Object.keys(FILE_PATH_TO_LAYER);

    fc.assert(
      fc.property(
        fc.constantFrom(...knownPrefixes),
        pathSuffixArb,
        (prefix, suffix) => {
          const filePath = prefix + suffix;
          const result = resolveLayerFromFilePath(filePath, FILE_PATH_TO_LAYER);

          // Must resolve to a valid layer (not null)
          expect(result).not.toBeNull();
          expect(ARCHITECTURE_LAYER_IDS).toContain(result);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should return null for file paths that do not match any registered prefix', () => {
    const knownPrefixes = Object.keys(FILE_PATH_TO_LAYER);

    fc.assert(
      fc.property(
        fc.stringMatching(/^[A-Z][A-Z0-9]{4,25}$/),
        (randomPath) => {
          // Uppercase-only paths will never match the lowercase prefixes
          const matchesAny = knownPrefixes.some(
            (prefix) => randomPath.startsWith(prefix) || randomPath.includes(prefix),
          );

          if (!matchesAny) {
            const result = resolveLayerFromFilePath(randomPath, FILE_PATH_TO_LAYER);
            expect(result).toBeNull();
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should resolve to the longest matching prefix when multiple prefixes match', () => {
    fc.assert(
      fc.property(
        pathPrefixArb,
        fc.stringMatching(/^[a-z][a-z0-9_]{2,10}$/),
        layerIdArb,
        layerIdArb,
        fc.stringMatching(/^[a-z][a-z0-9]{0,8}$/),
        (shortPrefix, extension, shortLayer, longLayer, suffix) => {
          // Construct a longer prefix that contains the shorter one
          const longPrefix = shortPrefix + extension;
          const filePath = longPrefix + suffix;

          // Create a mapping with both short and long prefixes pointing to different layers
          const mapping: Record<string, ArchitectureLayerId> = {
            [shortPrefix]: shortLayer,
            [longPrefix]: longLayer,
          };

          const result = resolveLayerFromFilePath(filePath, mapping);

          // The longest matching prefix (longPrefix) should win
          expect(result).toBe(longLayer);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should return a consistent result regardless of mapping insertion order', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...Object.keys(FILE_PATH_TO_LAYER)),
        pathSuffixArb,
        (prefix, suffix) => {
          const filePath = prefix + suffix;

          // Create a reversed mapping (different insertion order)
          const entries = Object.entries(FILE_PATH_TO_LAYER);
          const reversedMapping = Object.fromEntries(
            [...entries].reverse(),
          ) as Record<string, ArchitectureLayerId>;

          const result1 = resolveLayerFromFilePath(filePath, FILE_PATH_TO_LAYER);
          const result2 = resolveLayerFromFilePath(filePath, reversedMapping);

          // Both should resolve to the same layer regardless of insertion order
          expect(result1).toBe(result2);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should correlate changed files to unique affected layers only', () => {
    const knownPrefixes = Object.keys(FILE_PATH_TO_LAYER);

    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...knownPrefixes), { minLength: 1, maxLength: 20 }),
        fc.array(pathSuffixArb, { minLength: 1, maxLength: 20 }),
        (prefixes, suffixes) => {
          // Build file paths from prefixes + suffixes
          const changedFiles = prefixes.map(
            (prefix, i) => prefix + (suffixes[i % suffixes.length] || 'file.ts'),
          );

          const result = correlateFailureToLayers(changedFiles, FILE_PATH_TO_LAYER);

          // Result should contain no duplicates
          const unique = new Set(result);
          expect(result.length).toBe(unique.size);

          // Every returned layer must be a valid layer ID
          for (const layer of result) {
            expect(ARCHITECTURE_LAYER_IDS).toContain(layer);
          }

          // Result should have at most as many entries as there are distinct layers
          expect(result.length).toBeLessThanOrEqual(ARCHITECTURE_LAYER_IDS.length);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should return empty array for empty file list', () => {
    const result = correlateFailureToLayers([], FILE_PATH_TO_LAYER);
    expect(result).toEqual([]);
  });
});

/**
 * Property 17: Environment Migration Drift Detection
 *
 * For any set of migration identifiers distributed across local, staging, and production
 * environments, `detectMigrationEnvironmentDrift()` SHALL flag drift for any environment
 * that is missing migrations present in a higher-precedence environment
 * (production > staging > local). If all environments have identical sets, no drift is reported.
 *
 * **Validates: Requirement 10.4**
 */
describe('Feature: system-architecture-review, Property 17: Environment Migration Drift Detection', () => {
  it('should report no drift when all environments have identical migration sets', () => {
    fc.assert(
      fc.property(migrationSetArb, (migrations) => {
        const input: EnvironmentMigrationsInput = {
          local: [...migrations],
          staging: [...migrations],
          production: [...migrations],
        };

        const results = detectMigrationEnvironmentDrift(input);

        // All environments should report no drift
        for (const env of results) {
          expect(env.hasDrift).toBe(false);
          expect(env.missingFromHigher).toEqual([]);
        }
      }),
      { numRuns: 200 },
    );
  });

  it('should never flag production as having drift (highest precedence)', () => {
    fc.assert(
      fc.property(
        migrationSetArb,
        migrationSetArb,
        migrationSetArb,
        (localMigrations, stagingMigrations, productionMigrations) => {
          const input: EnvironmentMigrationsInput = {
            local: localMigrations,
            staging: stagingMigrations,
            production: productionMigrations,
          };

          const results = detectMigrationEnvironmentDrift(input);
          const productionResult = results.find((r) => r.environment === 'production');

          expect(productionResult).toBeDefined();
          expect(productionResult!.hasDrift).toBe(false);
          expect(productionResult!.missingFromHigher).toEqual([]);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should flag staging drift when production has migrations absent from staging', () => {
    fc.assert(
      fc.property(
        migrationSetArb,
        migrationSetArb.filter((arr) => arr.length > 0),
        (stagingMigrations, productionOnlyMigrations) => {
          // Ensure productionOnly contains migrations NOT in staging
          const stagingSet = new Set(stagingMigrations);
          const genuinelyMissing = productionOnlyMigrations.filter(
            (m) => !stagingSet.has(m),
          );

          // Skip if no genuinely missing migrations
          fc.pre(genuinelyMissing.length > 0);

          const input: EnvironmentMigrationsInput = {
            local: [...stagingMigrations, ...genuinelyMissing],
            staging: stagingMigrations,
            production: [...stagingMigrations, ...genuinelyMissing],
          };

          const results = detectMigrationEnvironmentDrift(input);
          const stagingResult = results.find((r) => r.environment === 'staging');

          expect(stagingResult).toBeDefined();
          expect(stagingResult!.hasDrift).toBe(true);
          expect(stagingResult!.missingFromHigher.length).toBeGreaterThan(0);

          // Every missing migration should be one from production not in staging
          for (const missing of stagingResult!.missingFromHigher) {
            expect(genuinelyMissing).toContain(missing);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should flag local drift when higher environments have migrations absent from local', () => {
    fc.assert(
      fc.property(
        migrationSetArb,
        migrationSetArb.filter((arr) => arr.length > 0),
        (localMigrations, higherOnlyMigrations) => {
          const localSet = new Set(localMigrations);
          const genuinelyMissing = higherOnlyMigrations.filter(
            (m) => !localSet.has(m),
          );

          fc.pre(genuinelyMissing.length > 0);

          const input: EnvironmentMigrationsInput = {
            local: localMigrations,
            staging: [...localMigrations, ...genuinelyMissing],
            production: [...localMigrations, ...genuinelyMissing],
          };

          const results = detectMigrationEnvironmentDrift(input);
          const localResult = results.find((r) => r.environment === 'local');

          expect(localResult).toBeDefined();
          expect(localResult!.hasDrift).toBe(true);
          expect(localResult!.missingFromHigher.length).toBeGreaterThan(0);

          // Every missing migration should be one not in local but present in higher envs
          for (const missing of localResult!.missingFromHigher) {
            expect(genuinelyMissing).toContain(missing);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should not flag drift for migrations only in lower-precedence environments', () => {
    fc.assert(
      fc.property(
        migrationSetArb,
        migrationSetArb.filter((arr) => arr.length > 0),
        (sharedMigrations, localOnlyMigrations) => {
          const sharedSet = new Set(sharedMigrations);
          const genuinelyLocalOnly = localOnlyMigrations.filter(
            (m) => !sharedSet.has(m),
          );

          fc.pre(genuinelyLocalOnly.length > 0);

          // Local has extra migrations not in staging/production
          const input: EnvironmentMigrationsInput = {
            local: [...sharedMigrations, ...genuinelyLocalOnly],
            staging: sharedMigrations,
            production: sharedMigrations,
          };

          const results = detectMigrationEnvironmentDrift(input);

          // Staging and production should NOT be flagged because of local-only migrations
          const stagingResult = results.find((r) => r.environment === 'staging');
          const productionResult = results.find((r) => r.environment === 'production');

          expect(productionResult!.hasDrift).toBe(false);
          expect(stagingResult!.hasDrift).toBe(false);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should always return exactly 3 environment results', () => {
    fc.assert(
      fc.property(
        migrationSetArb,
        migrationSetArb,
        migrationSetArb,
        (local, staging, production) => {
          const input: EnvironmentMigrationsInput = { local, staging, production };
          const results = detectMigrationEnvironmentDrift(input);

          expect(results.length).toBe(3);

          const envNames = results.map((r) => r.environment).sort();
          expect(envNames).toEqual(['local', 'production', 'staging']);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should handle duplicate migrations within an environment by deduplicating', () => {
    fc.assert(
      fc.property(
        migrationSetArb.filter((arr) => arr.length > 0),
        (migrations) => {
          // Double every migration to simulate duplicates
          const duplicated = [...migrations, ...migrations];

          const input: EnvironmentMigrationsInput = {
            local: duplicated,
            staging: duplicated,
            production: duplicated,
          };

          const results = detectMigrationEnvironmentDrift(input);

          // Should still report no drift since sets are identical after dedup
          for (const env of results) {
            expect(env.hasDrift).toBe(false);
            expect(env.missingFromHigher).toEqual([]);
          }

          // Applied migrations should be deduplicated
          for (const env of results) {
            const unique = new Set(env.appliedMigrations);
            expect(env.appliedMigrations.length).toBe(unique.size);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should report hasDrift=true if and only if missingFromHigher is non-empty', () => {
    fc.assert(
      fc.property(
        migrationSetArb,
        migrationSetArb,
        migrationSetArb,
        (local, staging, production) => {
          const input: EnvironmentMigrationsInput = { local, staging, production };
          const results = detectMigrationEnvironmentDrift(input);

          for (const env of results) {
            if (env.missingFromHigher.length > 0) {
              expect(env.hasDrift).toBe(true);
            } else {
              expect(env.hasDrift).toBe(false);
            }
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should handle empty migration sets without errors', () => {
    const input: EnvironmentMigrationsInput = {
      local: [],
      staging: [],
      production: [],
    };

    const results = detectMigrationEnvironmentDrift(input);

    expect(results.length).toBe(3);
    for (const env of results) {
      expect(env.hasDrift).toBe(false);
      expect(env.missingFromHigher).toEqual([]);
      expect(env.appliedMigrations).toEqual([]);
    }
  });
});
