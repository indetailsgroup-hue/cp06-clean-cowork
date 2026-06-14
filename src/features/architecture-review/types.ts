// src/features/architecture-review/types.ts
// Core type definitions for the System Architecture Review Dashboard

// ===== Layer Health =====

export type ArchitectureLayerId =
  | 'governance_authoring'
  | 'knowledge_package'
  | 'review_approval'
  | 'release_projection'
  | 'runtime_operator'
  | 'quality_evidence'
  | 'franchise_execution'
  | 'agent_orchestration'
  | 'external_brain'
  | 'master_data';

export type LayerHealthStatus = 'healthy' | 'warning' | 'critical' | 'unknown';

export interface LayerHealthSignals {
  rlsCoveragePercent: number | null;
  agentWorkflowFailureRate: number | null;
  releaseProjectionDaysSinceUpdate: number | null;
  schemaMigrationDelta: number | null;
}

export interface LayerHealth {
  layerId: ArchitectureLayerId;
  status: LayerHealthStatus;
  signals: LayerHealthSignals;
  lastCheckedAt: string;
}

// ===== Dependency Graph =====

export type DependencyType = 'data_flow' | 'auth_dependency' | 'release_gate' | 'promotion_boundary';

export interface DependencyEdge {
  sourceLayer: ArchitectureLayerId;
  targetLayer: ArchitectureLayerId;
  dependencyType: DependencyType;
  entities: string[]; // max 5 entity names
  isPromotionBoundary: boolean;
}

export interface DependencyGraph {
  nodes: ArchitectureLayerId[];
  edges: DependencyEdge[];
}


// ===== Drift Detection =====

export type DriftType = 'missing_in_target' | 'missing_in_source' | 'value_mismatch';
export type DriftSeverity = 'critical' | 'warning' | 'info';

export interface DriftFinding {
  sourceLayer: ArchitectureLayerId;
  targetLayer: ArchitectureLayerId;
  entityId: string;
  driftType: DriftType;
  severity: DriftSeverity;
  description: string; // max 200 chars
}

export interface DriftReport {
  findings: DriftFinding[];
  analyzedAt: string;
  skippedLayers: { layerId: ArchitectureLayerId; reason: string }[];
}

// ===== Auth Coverage =====

export type RlsOperationType = 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE';

export interface TableCoverage {
  tableName: string;
  rlsEnabled: boolean;
  policyCounts: Record<RlsOperationType, number>;
  isUnguarded: boolean;
  isAllowlisted: boolean;
}

export interface RpcCoverage {
  functionName: string;
  isSecurityDefiner: boolean;
  hasRoleGuard: boolean;
  referencedClaims: string[];
}

export interface RoleCoverageGap {
  role: string;
  tableName: string;
  hasExplicitPolicyPath: boolean;
}

export interface AuthCoverageReport {
  analyzedAt: string;
  totalTableCount: number;
  totalRpcCount: number;
  unguardedTables: TableCoverage[];
  unguardedRpcs: RpcCoverage[];
  uncoveredRoleTableCombinations: RoleCoverageGap[];
  criticalGaps: { tableName: string; migrationFile: string }[];
  allowlistedTables: TableCoverage[];
}

// ===== Promotion Boundary =====

export type ArtifactStatusGroup = 'proposed' | 'attached' | 'approved' | 'rejected' | 'superseded' | 'emitted';

export interface PromotionPathNode {
  step: string;
  detail: string;
  timestamp: string | null;
}

export interface ArtifactPromotionSummary {
  artifactId: string;
  artifactType: string;
  status: ArtifactStatusGroup;
  promotionPath: PromotionPathNode[];
  linkedEntityType: string | null;
  linkedEntityId: string | null;
}

export interface TimeToPromotionMetric {
  artifactType: string;
  averageHours: number | null;
  sampleCount: number;
}

export interface PromotionBoundarySnapshot {
  statusCounts: Record<ArtifactStatusGroup, number>;
  artifacts: ArtifactPromotionSummary[];
  timeToPromotion: TimeToPromotionMetric[];
}

// ===== Release Readiness =====

export type ReadinessRecommendation = 'go' | 'conditional' | 'no-go';

export interface LayerReadinessScore {
  layerId: ArchitectureLayerId;
  score: number; // 0-100
  blockingIssues: string[];
  hasCriticalIssue: boolean;
}

export interface ReleasePrerequisiteCheck {
  name: string;
  passed: boolean;
  detail: string;
}

export interface ReleaseReadinessReport {
  projectionId: string;
  runtimeKey: string;
  releaseStatus: string;
  overallScore: number; // 0-100, capped at 70 if any critical
  recommendation: ReadinessRecommendation;
  layers: LayerReadinessScore[];
  prerequisites: ReleasePrerequisiteCheck[];
  isIncomplete: boolean;
}

// ===== Agent Workflow Monitor =====

export interface AgentWorkflowMetrics {
  agentKey: string;
  averageRunDurationMinutes: number;
  handoffAcceptanceRate: number; // percentage
  failureRate: number; // percentage
  humanEscalationRate: number; // percentage
  bottleneckedRunCount: number;
  artifactPromotionSuccessRate: number; // percentage
}

export interface WorkflowFailureDetail {
  workflowId: string;
  failedAgentKey: string;
  runSequence: number;
  errorSummary: string;
  handoffChain: { source: string; target: string }[];
}

// ===== Franchise Compliance =====

export interface SiteComplianceScore {
  siteCode: string;
  overallScore: number; // 0-100
  dimensions: {
    overrideHealth: number;
    trainingCompletion: number;
    certificationValidity: number;
    dispatchCompliance: number;
  };
  expiredActiveOverrides: number;
  expiredActiveCertifications: number;
  hasWarning: boolean;
}

// ===== Consistency Validator =====

export type RuleSeverity = 'error' | 'warning' | 'info';
export type RuleResult = 'pass' | 'fail' | 'inconclusive';

export interface ConsistencyRule {
  id: string;
  sourceLayer: ArchitectureLayerId;
  targetLayer: ArchitectureLayerId;
  comparisonLogic: string; // function reference or expression
  severity: RuleSeverity;
  description: string;
}

export interface ConsistencyRuleResult {
  ruleId: string;
  result: RuleResult;
  severity: RuleSeverity;
  affectedEntities: string[];
  mismatchDescription: string | null;
  errorDetail: string | null;
}

// ===== CI Status =====

export type CIJobStatus = 'pass' | 'fail' | 'stalled' | 'in_progress' | 'unknown';

export interface CIPipelineStatus {
  workflowName: string;
  branch: string;
  buildStatus: CIJobStatus;
  typeCheckStatus: CIJobStatus;
  unitTestPassRate: number; // percentage
  e2eResults: {
    domain: string;
    passCount: number;
    failCount: number;
    skipCount: number;
  }[];
  runTimestamp: string;
}

export interface MigrationEnvironmentStatus {
  environment: 'local' | 'staging' | 'production';
  appliedMigrations: string[];
  missingFromHigher: string[];
  hasDrift: boolean;
}

// ===== Dashboard Store State =====

export interface ArchitectureReviewState {
  layerHealth: LayerHealth[];
  dependencyGraph: DependencyGraph | null;
  driftReport: DriftReport | null;
  authCoverage: AuthCoverageReport | null;
  promotionBoundary: PromotionBoundarySnapshot | null;
  releaseReadiness: ReleaseReadinessReport[];
  workflowMetrics: AgentWorkflowMetrics[];
  workflowFailures: WorkflowFailureDetail[];
  siteCompliance: SiteComplianceScore[];
  consistencyResults: ConsistencyRuleResult[];
  ciStatus: CIPipelineStatus | null;
  migrationStatus: MigrationEnvironmentStatus[];
  loading: Record<string, boolean>;
  errors: Record<string, string | null>;
  lastRefreshedAt: Record<string, string>;
}
