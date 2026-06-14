// src/features/architecture-review/__tests__/consistencyValidator.property.test.ts
// Property-based tests for Consistency Validator (Properties 14 & 15)
// **Validates: Requirements 9.1, 9.3, 9.5, 9.6**

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  validateRuleFile,
  executeConsistencyRules,
  createBuiltInExecutor,
  BUILT_IN_RULE_EXECUTORS,
} from '../computations/consistencyValidator';
import type {
  RuleExecutor,
  DataProvider,
} from '../computations/consistencyValidator';
import type {
  ArchitectureLayerId,
  ConsistencyRule,
  ConsistencyRuleResult,
  RuleSeverity,
  RuleResult,
} from '../types';
import { ARCHITECTURE_LAYER_IDS } from '../constants';

// ===== Shared Arbitraries =====

const layerIdArb: fc.Arbitrary<ArchitectureLayerId> = fc.constantFrom(
  ...ARCHITECTURE_LAYER_IDS,
);

const severityArb: fc.Arbitrary<RuleSeverity> = fc.constantFrom('error', 'warning', 'info');

const ruleResultArb: fc.Arbitrary<RuleResult> = fc.constantFrom('pass', 'fail', 'inconclusive');

/** Generates a valid rule ID (non-empty string). */
const ruleIdArb = fc.stringMatching(/^[a-z][a-z0-9_-]{2,30}$/);

/** Generates a valid comparison logic string. */
const comparisonLogicArb = fc.stringMatching(/^[a-zA-Z][a-zA-Z0-9_]{3,40}$/);

/** Generates a valid description (1–500 characters). */
const descriptionArb = fc.string({ minLength: 1, maxLength: 200 });

/** Generates a valid ConsistencyRule. */
const consistencyRuleArb: fc.Arbitrary<ConsistencyRule> = fc.record({
  id: ruleIdArb,
  sourceLayer: layerIdArb,
  targetLayer: layerIdArb,
  comparisonLogic: comparisonLogicArb,
  severity: severityArb,
  description: descriptionArb,
});

/** Generates a valid rule file input object (version 1, array of rules). */
const validRuleFileArb = fc
  .array(consistencyRuleArb, { minLength: 0, maxLength: 20 })
  .map((rules) => ({
    version: 1 as const,
    rules: rules.map((r) => ({
      id: r.id,
      sourceLayer: r.sourceLayer,
      targetLayer: r.targetLayer,
      comparisonLogic: r.comparisonLogic,
      severity: r.severity,
      description: r.description,
    })),
  }));

/**
 * Property 14: Rule Definition Validation
 *
 * For any valid rule configuration file conforming to the ConsistencyRuleFileSchema
 * (version = 1, rules array with valid fields), `validateRuleFile()` SHALL return
 * `{ valid: true, rules: [...] }`. For any input missing required fields or containing
 * invalid values, it SHALL return `{ valid: false, errors: [...] }` with per-field errors.
 *
 * **Validates: Requirements 9.1, 9.5**
 */
describe('Feature: system-architecture-review, Property 14: Rule Definition Validation', () => {
  it('should accept any well-formed rule file with version 1 and valid rules', () => {
    fc.assert(
      fc.property(validRuleFileArb, (ruleFile) => {
        const result = validateRuleFile(ruleFile);

        expect(result.valid).toBe(true);
        expect(result.rules).toBeDefined();
        expect(result.rules!.length).toBe(ruleFile.rules.length);
        expect(result.errors).toBeUndefined();
      }),
      { numRuns: 200 },
    );
  });

  it('should reject inputs with invalid version numbers', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 100 }),
        fc.array(consistencyRuleArb, { minLength: 0, maxLength: 5 }),
        (badVersion, rules) => {
          const input = {
            version: badVersion,
            rules: rules.map((r) => ({
              id: r.id,
              sourceLayer: r.sourceLayer,
              targetLayer: r.targetLayer,
              comparisonLogic: r.comparisonLogic,
              severity: r.severity,
              description: r.description,
            })),
          };

          const result = validateRuleFile(input);

          expect(result.valid).toBe(false);
          expect(result.errors).toBeDefined();
          expect(result.errors!.length).toBeGreaterThan(0);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should reject rules with empty id field', () => {
    fc.assert(
      fc.property(
        layerIdArb,
        layerIdArb,
        comparisonLogicArb,
        severityArb,
        descriptionArb,
        (sourceLayer, targetLayer, logic, severity, description) => {
          const input = {
            version: 1,
            rules: [
              {
                id: '', // empty ID is invalid
                sourceLayer,
                targetLayer,
                comparisonLogic: logic,
                severity,
                description,
              },
            ],
          };

          const result = validateRuleFile(input);

          expect(result.valid).toBe(false);
          expect(result.errors).toBeDefined();
          expect(result.errors!.length).toBeGreaterThan(0);
          // Error path should reference the rules array
          const hasRuleError = result.errors!.some(
            (e) => e.path.includes('rules') || e.path.includes('0'),
          );
          expect(hasRuleError).toBe(true);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('should reject rules with invalid sourceLayer values', () => {
    fc.assert(
      fc.property(
        ruleIdArb,
        fc.stringMatching(/^invalid_layer_[a-z]{3,10}$/),
        layerIdArb,
        comparisonLogicArb,
        severityArb,
        descriptionArb,
        (id, badLayer, targetLayer, logic, severity, description) => {
          const input = {
            version: 1,
            rules: [
              {
                id,
                sourceLayer: badLayer,
                targetLayer,
                comparisonLogic: logic,
                severity,
                description,
              },
            ],
          };

          const result = validateRuleFile(input);

          expect(result.valid).toBe(false);
          expect(result.errors).toBeDefined();
          expect(result.errors!.length).toBeGreaterThan(0);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should reject rules with invalid severity values', () => {
    fc.assert(
      fc.property(
        ruleIdArb,
        layerIdArb,
        layerIdArb,
        comparisonLogicArb,
        fc.stringMatching(/^bad_severity_[a-z]{2,8}$/),
        descriptionArb,
        (id, sourceLayer, targetLayer, logic, badSeverity, description) => {
          const input = {
            version: 1,
            rules: [
              {
                id,
                sourceLayer,
                targetLayer,
                comparisonLogic: logic,
                severity: badSeverity,
                description,
              },
            ],
          };

          const result = validateRuleFile(input);

          expect(result.valid).toBe(false);
          expect(result.errors).toBeDefined();
          expect(result.errors!.length).toBeGreaterThan(0);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should reject non-object inputs', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.string(),
          fc.integer(),
          fc.boolean(),
          fc.constant(null),
          fc.constant(undefined),
          fc.array(fc.integer()),
        ),
        (badInput) => {
          const result = validateRuleFile(badInput);

          expect(result.valid).toBe(false);
          expect(result.errors).toBeDefined();
          expect(result.errors!.length).toBeGreaterThan(0);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('should provide per-field error paths that reference specific failing fields', () => {
    fc.assert(
      fc.property(
        ruleIdArb,
        layerIdArb,
        layerIdArb,
        severityArb,
        (id, sourceLayer, targetLayer, severity) => {
          // Missing comparisonLogic and description
          const input = {
            version: 1,
            rules: [
              {
                id,
                sourceLayer,
                targetLayer,
                severity,
                // comparisonLogic: missing
                // description: missing
              },
            ],
          };

          const result = validateRuleFile(input);

          expect(result.valid).toBe(false);
          expect(result.errors).toBeDefined();
          expect(result.errors!.length).toBeGreaterThan(0);

          // Each error should have a non-empty path
          for (const error of result.errors!) {
            expect(error.path).toBeDefined();
            expect(error.message).toBeDefined();
            expect(error.code).toBeDefined();
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it('should preserve all rule fields when validation succeeds', () => {
    fc.assert(
      fc.property(validRuleFileArb, (ruleFile) => {
        const result = validateRuleFile(ruleFile);

        if (result.valid && result.rules) {
          for (let i = 0; i < result.rules.length; i++) {
            const parsed = result.rules[i];
            const original = ruleFile.rules[i];

            expect(parsed.id).toBe(original.id);
            expect(parsed.sourceLayer).toBe(original.sourceLayer);
            expect(parsed.targetLayer).toBe(original.targetLayer);
            expect(parsed.comparisonLogic).toBe(original.comparisonLogic);
            expect(parsed.severity).toBe(original.severity);
            expect(parsed.description).toBe(original.description);
          }
        }
      }),
      { numRuns: 200 },
    );
  });

  it('should accept an empty rules array', () => {
    const input = { version: 1, rules: [] };
    const result = validateRuleFile(input);

    expect(result.valid).toBe(true);
    expect(result.rules).toBeDefined();
    expect(result.rules!.length).toBe(0);
  });
});

/**
 * Property 15: Rule Execution Engine Completeness
 *
 * For any set of N consistency rules provided to `executeConsistencyRules()`,
 * the engine SHALL return exactly N results — one per rule. Rules that timeout
 * (30s) or throw errors SHALL produce an 'inconclusive' result rather than
 * crashing the engine. The total results count SHALL always equal rules.length.
 *
 * **Validates: Requirements 9.3, 9.6**
 */
describe('Feature: system-architecture-review, Property 15: Rule Execution Engine Completeness', () => {
  it('should return exactly N results for N input rules (successful executors)', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(consistencyRuleArb, { minLength: 0, maxLength: 30 }),
        ruleResultArb,
        async (rules, resultType) => {
          const executor: RuleExecutor = async (rule) => ({
            ruleId: rule.id,
            result: resultType,
            severity: rule.severity,
            affectedEntities: [],
            mismatchDescription: null,
            errorDetail: null,
          });

          const results = await executeConsistencyRules(rules, executor);

          // Must return exactly N results
          expect(results.length).toBe(rules.length);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should produce inconclusive results for rules whose executor throws', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(consistencyRuleArb, { minLength: 1, maxLength: 10 }),
        fc.string({ minLength: 1, maxLength: 50 }),
        async (rules, errorMessage) => {
          const executor: RuleExecutor = async () => {
            throw new Error(errorMessage);
          };

          const results = await executeConsistencyRules(rules, executor);

          // Must still return exactly N results
          expect(results.length).toBe(rules.length);

          // All results should be 'inconclusive'
          for (const result of results) {
            expect(result.result).toBe('inconclusive');
            expect(result.errorDetail).toBeDefined();
            expect(result.errorDetail).toContain(errorMessage);
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it('should produce inconclusive results for rules that timeout', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(consistencyRuleArb, { minLength: 1, maxLength: 3 }),
        async (rules) => {
          // Executor that never resolves (simulates timeout)
          const executor: RuleExecutor = () =>
            new Promise<ConsistencyRuleResult>(() => {
              // intentionally never resolves
            });

          // Use a custom short-timeout executor wrapper to avoid waiting 30s in tests
          const shortTimeoutExecutor: RuleExecutor = async (rule) => {
            try {
              const result = await Promise.race([
                executor(rule),
                new Promise<never>((_, reject) =>
                  setTimeout(() => reject(new Error('Rule execution timed out after 50ms')), 50),
                ),
              ]);
              return result;
            } catch (error) {
              return {
                ruleId: rule.id,
                result: 'inconclusive' as const,
                severity: rule.severity,
                affectedEntities: [],
                mismatchDescription: null,
                errorDetail: error instanceof Error ? error.message : 'Unknown error',
              };
            }
          };

          const results = await executeConsistencyRules(rules, shortTimeoutExecutor);

          // Must return exactly N results
          expect(results.length).toBe(rules.length);

          // All should be inconclusive due to timeout
          for (const result of results) {
            expect(result.result).toBe('inconclusive');
            expect(result.errorDetail).toContain('timed out');
          }
        },
      ),
      { numRuns: 50 },
    );
  });

  it('should map each result ruleId back to the corresponding input rule', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(consistencyRuleArb, { minLength: 1, maxLength: 20 }),
        async (rules) => {
          const executor: RuleExecutor = async (rule) => ({
            ruleId: rule.id,
            result: 'pass' as const,
            severity: rule.severity,
            affectedEntities: [],
            mismatchDescription: null,
            errorDetail: null,
          });

          const results = await executeConsistencyRules(rules, executor);

          // Each result should correspond to the same-index rule
          for (let i = 0; i < rules.length; i++) {
            expect(results[i].ruleId).toBe(rules[i].id);
            expect(results[i].severity).toBe(rules[i].severity);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should handle mixed success and failure among executors', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(consistencyRuleArb, { minLength: 2, maxLength: 15 }),
        fc.array(fc.boolean(), { minLength: 2, maxLength: 15 }),
        async (rules, shouldFail) => {
          const executor: RuleExecutor = async (rule) => {
            const index = rules.findIndex((r) => r.id === rule.id);
            const fail = shouldFail[index % shouldFail.length];

            if (fail) {
              throw new Error(`Simulated failure for ${rule.id}`);
            }

            return {
              ruleId: rule.id,
              result: 'pass' as const,
              severity: rule.severity,
              affectedEntities: [],
              mismatchDescription: null,
              errorDetail: null,
            };
          };

          const results = await executeConsistencyRules(rules, executor);

          // Must always return exactly N results regardless of mixed outcomes
          expect(results.length).toBe(rules.length);

          // Check that failed rules get inconclusive and successful ones get pass
          for (let i = 0; i < rules.length; i++) {
            const fail = shouldFail[i % shouldFail.length];
            if (fail) {
              expect(results[i].result).toBe('inconclusive');
            } else {
              expect(results[i].result).toBe('pass');
            }
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it('should return empty array for empty rules input', async () => {
    const executor: RuleExecutor = async (rule) => ({
      ruleId: rule.id,
      result: 'pass' as const,
      severity: rule.severity,
      affectedEntities: [],
      mismatchDescription: null,
      errorDetail: null,
    });

    const results = await executeConsistencyRules([], executor);
    expect(results).toEqual([]);
  });

  it('should route built-in rules to the correct executor via createBuiltInExecutor', async () => {
    const builtInLogicNames = Object.keys(BUILT_IN_RULE_EXECUTORS);

    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...builtInLogicNames),
        ruleIdArb,
        layerIdArb,
        layerIdArb,
        severityArb,
        descriptionArb,
        async (logic, id, sourceLayer, targetLayer, severity, description) => {
          const rule: ConsistencyRule = {
            id,
            sourceLayer,
            targetLayer,
            comparisonLogic: logic,
            severity,
            description,
          };

          // Mock data provider that returns empty data
          const dataProvider: DataProvider = {
            getKnowledgePackages: async () => [],
            getReviewTasks: async () => [],
            getReleaseProjections: async () => [],
            getAgentDefinitions: async () => [],
            getAgentFiles: async () => [],
            getRpcSignatures: async () => [],
            getDocumentedRpcs: async () => [],
          };

          const executor = createBuiltInExecutor(dataProvider);
          const result = await executor(rule);

          // Result should have matching ruleId
          expect(result.ruleId).toBe(rule.id);
          // Result should be a valid result type (not inconclusive from "no executor found")
          expect(['pass', 'fail', 'inconclusive']).toContain(result.result);
          // With empty data, built-in rules should pass (no violations found)
          expect(result.result).toBe('pass');
        },
      ),
      { numRuns: 100 },
    );
  });

  it('should return inconclusive for unknown comparisonLogic via createBuiltInExecutor', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.stringMatching(/^unknown_logic_[a-z]{3,10}$/),
        ruleIdArb,
        layerIdArb,
        layerIdArb,
        severityArb,
        descriptionArb,
        async (unknownLogic, id, sourceLayer, targetLayer, severity, description) => {
          const rule: ConsistencyRule = {
            id,
            sourceLayer,
            targetLayer,
            comparisonLogic: unknownLogic,
            severity,
            description,
          };

          const dataProvider: DataProvider = {
            getKnowledgePackages: async () => [],
            getReviewTasks: async () => [],
            getReleaseProjections: async () => [],
            getAgentDefinitions: async () => [],
            getAgentFiles: async () => [],
            getRpcSignatures: async () => [],
            getDocumentedRpcs: async () => [],
          };

          const executor = createBuiltInExecutor(dataProvider);
          const result = await executor(rule);

          expect(result.ruleId).toBe(rule.id);
          expect(result.result).toBe('inconclusive');
          expect(result.errorDetail).toContain('No executor found');
        },
      ),
      { numRuns: 100 },
    );
  });

  it('should preserve severity from the rule in all result types', async () => {
    await fc.assert(
      fc.asyncProperty(
        consistencyRuleArb,
        ruleResultArb,
        async (rule, resultType) => {
          const executor: RuleExecutor = async (r) => ({
            ruleId: r.id,
            result: resultType,
            severity: r.severity,
            affectedEntities: [],
            mismatchDescription: null,
            errorDetail: null,
          });

          const results = await executeConsistencyRules([rule], executor);

          expect(results[0].severity).toBe(rule.severity);
        },
      ),
      { numRuns: 200 },
    );
  });
});
