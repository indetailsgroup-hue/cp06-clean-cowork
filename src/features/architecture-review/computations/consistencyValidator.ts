// src/features/architecture-review/computations/consistencyValidator.ts
// Consistency Validator Engine
// Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.5, 9.6

import { ConsistencyRuleFileSchema } from '../consistencyRules';
import { CONSISTENCY_RULE_TIMEOUT_MS } from '../constants';
import type {
  ConsistencyRule,
  ConsistencyRuleResult,
} from '../types';

// ===== Types =====

/**
 * Per-field validation error returned when a rule file fails schema validation.
 */
export interface ValidationError {
  path: string;
  message: string;
  code: string;
}

/**
 * Result of validating a rule configuration file.
 */
export interface ValidateRuleFileResult {
  valid: boolean;
  rules?: ConsistencyRule[];
  errors?: ValidationError[];
}

/**
 * A rule executor function that takes a rule and returns a result.
 * This type allows dependency injection for testing — callers can provide
 * custom executors without coupling to the DataProvider interface.
 */
export type RuleExecutor = (rule: ConsistencyRule) => Promise<ConsistencyRuleResult>;

/**
 * Abstraction over data fetching for rule execution.
 * Built-in rules call these methods to retrieve cross-layer data.
 */
export interface DataProvider {
  /** Get knowledge packages with their lifecycle status */
  getKnowledgePackages(): Promise<
    { id: string; lifecycle_status: string }[]
  >;

  /** Get review tasks with their completion status and linked package ID */
  getReviewTasks(): Promise<
    { id: string; completion_status: string; knowledge_package_id: string }[]
  >;

  /** Get release projections with status and runtime key */
  getReleaseProjections(): Promise<
    { id: string; release_status: string; runtime_key: string }[]
  >;

  /** Get agent definitions with active flag and agent key */
  getAgentDefinitions(): Promise<
    { agent_key: string; is_active: boolean }[]
  >;

  /** Get list of .agent.md filenames (without extension) found in .github/agents/ */
  getAgentFiles(): Promise<string[]>;

  /** Get RPC function signatures from migrations */
  getRpcSignatures(): Promise<
    { function_name: string; signature: string }[]
  >;

  /** Get documented RPC entries from docs/ */
  getDocumentedRpcs(): Promise<
    { function_name: string }[]
  >;
}

// ===== Rule File Validation =====

/**
 * Validates a rule configuration file against the ConsistencyRuleFileSchema.
 * Returns per-field errors on failure.
 *
 * @param input - Unknown input to validate (typically parsed JSON)
 * @returns Validation result with parsed rules on success, or field-level errors on failure
 */
export function validateRuleFile(input: unknown): ValidateRuleFileResult {
  const result = ConsistencyRuleFileSchema.safeParse(input);

  if (result.success) {
    return {
      valid: true,
      rules: result.data.rules as ConsistencyRule[],
    };
  }

  const errors: ValidationError[] = result.error.issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
    code: issue.code,
  }));

  return {
    valid: false,
    errors,
  };
}

// ===== Rule Execution Engine =====

/**
 * Executes all consistency rules using the provided executor and returns exactly N results
 * (one per rule). Rules that timeout (30s) or throw errors get result 'inconclusive'.
 * Total results SHALL always equal rules.length.
 *
 * @param rules - Array of consistency rules to execute
 * @param executor - A RuleExecutor function for dependency injection
 * @returns Promise resolving to exactly N results matching the input rules
 */
export async function executeConsistencyRules(
  rules: ConsistencyRule[],
  executor: RuleExecutor,
): Promise<ConsistencyRuleResult[]> {
  const results = await Promise.all(
    rules.map((rule) => executeRuleWithTimeout(rule, executor)),
  );
  return results;
}

/**
 * Executes a single rule with a timeout. Returns 'inconclusive' if it times out or errors.
 */
async function executeRuleWithTimeout(
  rule: ConsistencyRule,
  executor: RuleExecutor,
): Promise<ConsistencyRuleResult> {
  try {
    const result = await promiseWithTimeout(
      executor(rule),
      CONSISTENCY_RULE_TIMEOUT_MS,
    );
    return result;
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : 'Unknown error';
    return {
      ruleId: rule.id,
      result: 'inconclusive',
      severity: rule.severity,
      affectedEntities: [],
      mismatchDescription: null,
      errorDetail: errorMessage,
    };
  }
}

/**
 * Wraps a promise with a timeout. Rejects with a timeout error if not resolved within ms.
 */
function promiseWithTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Rule execution timed out after ${ms}ms`));
    }, ms);

    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

// ===== Built-in Rule Executor Factory =====

/**
 * Internal executor type used by built-in rule implementations.
 * These receive both the rule and a DataProvider for cross-layer data access.
 */
type BuiltInRuleExecutor = (
  rule: ConsistencyRule,
  dataProvider: DataProvider,
) => Promise<ConsistencyRuleResult>;

/**
 * Creates a RuleExecutor from a DataProvider by routing rules to their
 * appropriate built-in executors based on comparisonLogic.
 *
 * This is the bridge between the simple RuleExecutor interface used by
 * executeConsistencyRules() and the DataProvider-backed built-in rules.
 *
 * @param dataProvider - Data provider for cross-layer data access
 * @returns A RuleExecutor function that can be passed to executeConsistencyRules()
 */
export function createBuiltInExecutor(dataProvider: DataProvider): RuleExecutor {
  return async (rule: ConsistencyRule): Promise<ConsistencyRuleResult> => {
    const builtIn = BUILT_IN_RULE_EXECUTORS[rule.comparisonLogic];

    if (builtIn) {
      return builtIn(rule, dataProvider);
    }

    // For custom/unknown comparison logic, return inconclusive
    return {
      ruleId: rule.id,
      result: 'inconclusive',
      severity: rule.severity,
      affectedEntities: [],
      mismatchDescription: null,
      errorDetail: `No executor found for comparisonLogic: ${rule.comparisonLogic}`,
    };
  };
}

// ===== Built-in Rule Implementations =====

/**
 * Rule: knowledge_packages lifecycle vs review_tasks completion.
 * Packages with lifecycle_status "approved" or "released" must have
 * a corresponding review_task with completion_status "completed".
 */
async function compareKnowledgePackageLifecycleVsReviewTasks(
  rule: ConsistencyRule,
  dataProvider: DataProvider,
): Promise<ConsistencyRuleResult> {
  const packages = await dataProvider.getKnowledgePackages();
  const reviewTasks = await dataProvider.getReviewTasks();

  const approvedOrReleased = packages.filter(
    (pkg) =>
      pkg.lifecycle_status === 'approved' || pkg.lifecycle_status === 'released',
  );

  const completedReviewPackageIds = new Set(
    reviewTasks
      .filter((task) => task.completion_status === 'completed')
      .map((task) => task.knowledge_package_id),
  );

  const mismatched = approvedOrReleased.filter(
    (pkg) => !completedReviewPackageIds.has(pkg.id),
  );

  if (mismatched.length === 0) {
    return {
      ruleId: rule.id,
      result: 'pass',
      severity: rule.severity,
      affectedEntities: [],
      mismatchDescription: null,
      errorDetail: null,
    };
  }

  return {
    ruleId: rule.id,
    result: 'fail',
    severity: rule.severity,
    affectedEntities: mismatched.map((pkg) => pkg.id),
    mismatchDescription: `${mismatched.length} package(s) marked approved/released without a completed review task`,
    errorDetail: null,
  };
}

/**
 * Rule: Active projection count per runtime_key must be exactly 1.
 * Multiple active projections for the same runtime_key is a consistency violation.
 */
async function checkActiveProjectionCountPerRuntimeKey(
  rule: ConsistencyRule,
  dataProvider: DataProvider,
): Promise<ConsistencyRuleResult> {
  const projections = await dataProvider.getReleaseProjections();

  const activeProjections = projections.filter(
    (p) => p.release_status === 'active',
  );

  // Group by runtime_key
  const countByRuntimeKey = new Map<string, number>();
  for (const proj of activeProjections) {
    const current = countByRuntimeKey.get(proj.runtime_key) ?? 0;
    countByRuntimeKey.set(proj.runtime_key, current + 1);
  }

  // Find runtime_keys with != 1 active projection (>1 is a violation)
  const violations: string[] = [];
  for (const [runtimeKey, count] of countByRuntimeKey.entries()) {
    if (count !== 1) {
      violations.push(runtimeKey);
    }
  }

  if (violations.length === 0) {
    return {
      ruleId: rule.id,
      result: 'pass',
      severity: rule.severity,
      affectedEntities: [],
      mismatchDescription: null,
      errorDetail: null,
    };
  }

  return {
    ruleId: rule.id,
    result: 'fail',
    severity: rule.severity,
    affectedEntities: violations,
    mismatchDescription: `${violations.length} runtime_key(s) have multiple active release projections`,
    errorDetail: null,
  };
}

/**
 * Rule: agent_definitions is_active flag vs .github/agents/ file existence.
 * Active agents must have a corresponding .agent.md file, and no orphan files
 * should exist without a registry entry.
 */
async function compareAgentDefinitionsVsAgentFiles(
  rule: ConsistencyRule,
  dataProvider: DataProvider,
): Promise<ConsistencyRuleResult> {
  const agentDefs = await dataProvider.getAgentDefinitions();
  const agentFiles = await dataProvider.getAgentFiles();

  const activeAgentKeys = new Set(
    agentDefs.filter((a) => a.is_active).map((a) => a.agent_key),
  );
  const fileAgentKeys = new Set(agentFiles);

  const affectedEntities: string[] = [];

  // Active agents without a corresponding file
  for (const key of activeAgentKeys) {
    if (!fileAgentKeys.has(key)) {
      affectedEntities.push(`missing_file:${key}`);
    }
  }

  // Orphan files without a registry entry
  const allAgentKeys = new Set(agentDefs.map((a) => a.agent_key));
  for (const key of fileAgentKeys) {
    if (!allAgentKeys.has(key)) {
      affectedEntities.push(`orphan_file:${key}`);
    }
  }

  if (affectedEntities.length === 0) {
    return {
      ruleId: rule.id,
      result: 'pass',
      severity: rule.severity,
      affectedEntities: [],
      mismatchDescription: null,
      errorDetail: null,
    };
  }

  return {
    ruleId: rule.id,
    result: 'fail',
    severity: rule.severity,
    affectedEntities,
    mismatchDescription: `${affectedEntities.length} discrepancy(ies) between agent registry and .agent.md files`,
    errorDetail: null,
  };
}

/**
 * Rule: RPC function signatures vs docs/ documentation entries.
 * Flags undocumented RPCs and docs referencing non-existent functions.
 */
async function compareRpcSignaturesVsDocs(
  rule: ConsistencyRule,
  dataProvider: DataProvider,
): Promise<ConsistencyRuleResult> {
  const rpcSignatures = await dataProvider.getRpcSignatures();
  const documentedRpcs = await dataProvider.getDocumentedRpcs();

  const rpcNames = new Set(rpcSignatures.map((r) => r.function_name));
  const docNames = new Set(documentedRpcs.map((d) => d.function_name));

  const affectedEntities: string[] = [];

  // RPCs without documentation
  for (const name of rpcNames) {
    if (!docNames.has(name)) {
      affectedEntities.push(`undocumented:${name}`);
    }
  }

  // Docs referencing non-existent RPCs
  for (const name of docNames) {
    if (!rpcNames.has(name)) {
      affectedEntities.push(`doc_orphan:${name}`);
    }
  }

  if (affectedEntities.length === 0) {
    return {
      ruleId: rule.id,
      result: 'pass',
      severity: rule.severity,
      affectedEntities: [],
      mismatchDescription: null,
      errorDetail: null,
    };
  }

  return {
    ruleId: rule.id,
    result: 'fail',
    severity: rule.severity,
    affectedEntities,
    mismatchDescription: `${affectedEntities.length} mismatch(es) between RPC signatures and documentation`,
    errorDetail: null,
  };
}

// ===== Built-in Rule Executor Registry =====

/**
 * Registry mapping comparisonLogic strings to their built-in executor functions.
 * These are used by createBuiltInExecutor() to route rules to implementations.
 */
export const BUILT_IN_RULE_EXECUTORS: Record<string, BuiltInRuleExecutor> = {
  compareKnowledgePackageLifecycleVsReviewTasks,
  checkActiveProjectionCountPerRuntimeKey,
  compareAgentDefinitionsVsAgentFiles,
  compareRpcSignaturesVsDocs,
};
