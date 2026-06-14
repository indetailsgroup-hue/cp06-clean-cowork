# Design Document: System Architecture Review Dashboard

## Overview

เอกสารนี้ออกแบบ **System Architecture Review Dashboard** — feature ที่ให้ governance roles สามารถตรวจสอบ health, drift, consistency, และ release readiness ข้าม 10 architecture layers ของระบบ TCCK ได้จากหน้าจอเดียว

Dashboard นี้ทำหน้าที่เป็น "control tower" ที่รวบรวม signals จาก Knowledge Governance, Auth & Security, Franchise Execution, Agent Orchestration, Runtime Surfaces, Quality & Compliance, Release Control, Multi-Agent Workspace, External Brain, และ DevOps/CI เพื่อให้ qa_release, executive_owner, และ governance roles อื่นๆ สามารถ:

1. ดู real-time health ของแต่ละ layer
2. Visualize cross-layer dependencies
3. ตรวจจับ drift ระหว่าง layers อัตโนมัติ
4. วิเคราะห์ auth/RLS coverage gaps
5. ติดตาม artifact promotion pipelines
6. ประเมิน release readiness แบบ consolidated
7. Monitor agent workflow efficiency
8. ตรวจ franchise compliance per site
9. รัน consistency validation rules
10. ดู CI/DevOps integration status
11. บังคับ role-based access control

### Design Decisions

| Decision | Rationale |
|----------|-----------|
| ใช้ Supabase RPC + Views สำหรับ aggregation | เพื่อ leverage RLS ที่มีอยู่แล้ว และลด client-side data exposure |
| แยก computation logic เป็น pure functions | เพื่อให้ test ได้ด้วย property-based testing โดยไม่ต้อง mock Supabase |
| ใช้ Redux Toolkit slice สำหรับ dashboard state | สอดคล้องกับ pattern ของ app ปัจจุบัน |
| Feature-flag gated | ให้ rollout แบบค่อยๆ เปิดได้ |
| Polling interval 30s สำหรับ health, 5min สำหรับ CI | Balance ระหว่าง freshness กับ load |

---

## Architecture

### System Context Diagram

```mermaid
graph TB
    subgraph "Frontend (React + Vite)"
        ARD[Architecture Review Dashboard Tab]
        ARD --> HC[Health Computation Engine]
        ARD --> DD[Drift Detection Engine]
        ARD --> ACA[Auth Coverage Analyzer]
        ARD --> PBT[Promotion Boundary Tracker]
        ARD --> RRA[Release Readiness Aggregator]
        ARD --> AWM[Agent Workflow Monitor]
        ARD --> FCC[Franchise Compliance Checker]
        ARD --> CV[Consistency Validator]
        ARD --> DGR[Dependency Graph Renderer]
        ARD --> CIS[CI Status Integration]
    end

    subgraph "Data Layer"
        BE[architectureReviewBackend.ts]
        ST[architectureReviewStore.ts]
        BE --> SUP[Supabase Client]
    end

    subgraph "Supabase Backend"
        RPC[Architecture Review RPCs]
        VW[Materialized Views / Aggregates]
        RLS[RLS Policies]
    end

    subgraph "External"
        GH[GitHub Actions API]
        FS[File System Introspection]
    end

    HC --> BE
    DD --> BE
    ACA --> BE
    PBT --> BE
    RRA --> BE
    AWM --> BE
    FCC --> BE
    CV --> BE
    CIS --> GH
    ARD --> ST
    BE --> RPC
    RPC --> VW
    RPC --> RLS
```

### Data Flow Architecture

```mermaid
sequenceDiagram
    participant User
    participant Dashboard as ArchReview Tab
    participant Store as Redux Store
    participant Backend as architectureReviewBackend
    participant Supabase as Supabase (RPC + RLS)
    participant GitHub as GitHub API

    User->>Dashboard: เปิด Architecture Review Tab
    Dashboard->>Store: dispatch(loadArchitectureReview())
    Store->>Backend: loadLayerHealthSnapshot()
    Backend->>Supabase: rpc('get_architecture_layer_health')
    Supabase-->>Backend: health signals per layer
    Backend-->>Store: LayerHealthSnapshot
    Store-->>Dashboard: render health indicators

    Note over Dashboard,GitHub: Parallel loading
    Store->>Backend: loadDriftReport()
    Store->>Backend: loadAuthCoverageReport()
    Store->>Backend: loadPromotionBoundarySnapshot()
    Store->>GitHub: fetchCIStatus()
```

### Access Control Flow

```mermaid
flowchart TD
    A[User accesses tab] --> B{JWT has governance role?}
    B -->|Yes| C[Full dashboard view]
    B -->|No| D{Has branch_manager?}
    D -->|Yes| E[Limited view: Compliance + Health aggregate]
    D -->|No| F{Has branch_operator?}
    F -->|Yes| G[Access denied]
    F -->|No, unauthenticated| H[Redirect to auth page]

    C --> I[All 10 modules visible]
    E --> J[Franchise Compliance filtered by site_codes]
    E --> K[Health overview aggregate only]
```

---

## Components and Interfaces

### Component Hierarchy

```
ArchitectureReviewTab (main tab component)
├── ArchReviewAccessGate (access control wrapper)
├── LayerHealthOverview
│   ├── LayerHealthCard (×10)
│   └── HealthLegend
├── DependencyGraphPanel
│   ├── DependencyGraphCanvas (recharts/custom SVG)
│   ├── NodeTooltip
│   └── EdgeTooltip
├── DriftDetectionPanel
│   ├── DriftFindingsList
│   ├── DriftSeverityFilter
│   └── DriftDetailDrawer
├── AuthCoveragePanel
│   ├── TableCoverageGrid
│   ├── RpcGuardList
│   └── CoverageGapAlerts
├── PromotionBoundaryPanel
│   ├── ArtifactStatusSummary
│   ├── PromotionPathView
│   └── TimeToPromotionChart
├── ReleaseReadinessPanel
│   ├── ReadinessScoreCard (×10 layers)
│   ├── BlockingIssuesList
│   └── GoNoGoRecommendation
├── AgentWorkflowMonitorPanel
│   ├── WorkflowMetricsCards
│   ├── BottleneckAlerts
│   └── FailureChainView
├── FranchiseCompliancePanel
│   ├── SiteComplianceTable
│   ├── ComplianceDimensionBreakdown
│   └── ExpiredResourceAlerts
├── ConsistencyValidatorPanel
│   ├── RuleConfigEditor
│   ├── ValidationResultsList
│   └── RuleExecutionStatus
└── CIStatusPanel
    ├── PipelineStatusCards
    ├── TestResultsDomainGrid
    └── MigrationDriftIndicator
```

### Core Interfaces

```typescript
// src/features/architecture-review/types.ts

// ===== Layer Health =====
type ArchitectureLayerId =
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

type LayerHealthStatus = 'healthy' | 'warning' | 'critical' | 'unknown';

interface LayerHealthSignals {
  rlsCoveragePercent: number | null;
  agentWorkflowFailureRate: number | null;
  releaseProjectionDaysSinceUpdate: number | null;
  schemaMigrationDelta: number | null;
}

interface LayerHealth {
  layerId: ArchitectureLayerId;
  status: LayerHealthStatus;
  signals: LayerHealthSignals;
  lastCheckedAt: string;
}

// ===== Dependency Graph =====
type DependencyType = 'data_flow' | 'auth_dependency' | 'release_gate' | 'promotion_boundary';

interface DependencyEdge {
  sourceLayer: ArchitectureLayerId;
  targetLayer: ArchitectureLayerId;
  dependencyType: DependencyType;
  entities: string[]; // max 5 entity names
  isPromotionBoundary: boolean;
}

interface DependencyGraph {
  nodes: ArchitectureLayerId[];
  edges: DependencyEdge[];
}

// ===== Drift Detection =====
type DriftType = 'missing_in_target' | 'missing_in_source' | 'value_mismatch';
type DriftSeverity = 'critical' | 'warning' | 'info';

interface DriftFinding {
  sourceLayer: ArchitectureLayerId;
  targetLayer: ArchitectureLayerId;
  entityId: string;
  driftType: DriftType;
  severity: DriftSeverity;
  description: string; // max 200 chars
}

interface DriftReport {
  findings: DriftFinding[];
  analyzedAt: string;
  skippedLayers: { layerId: ArchitectureLayerId; reason: string }[];
}

// ===== Auth Coverage =====
type RlsOperationType = 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE';

interface TableCoverage {
  tableName: string;
  rlsEnabled: boolean;
  policyCounts: Record<RlsOperationType, number>;
  isUnguarded: boolean;
  isAllowlisted: boolean;
}

interface RpcCoverage {
  functionName: string;
  isSecurityDefiner: boolean;
  hasRoleGuard: boolean;
  referencedClaims: string[];
}

interface RoleCoverageGap {
  role: string;
  tableName: string;
  hasExplicitPolicyPath: boolean;
}

interface AuthCoverageReport {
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
type ArtifactStatusGroup = 'proposed' | 'attached' | 'approved' | 'rejected' | 'superseded' | 'emitted';

interface PromotionPathNode {
  step: string;
  detail: string;
  timestamp: string | null;
}

interface ArtifactPromotionSummary {
  artifactId: string;
  artifactType: string;
  status: ArtifactStatusGroup;
  promotionPath: PromotionPathNode[];
  linkedEntityType: string | null;
  linkedEntityId: string | null;
}

interface TimeToPromotionMetric {
  artifactType: string;
  averageHours: number | null; // null if insufficient data (<3)
  sampleCount: number;
}

interface PromotionBoundarySnapshot {
  statusCounts: Record<ArtifactStatusGroup, number>;
  artifacts: ArtifactPromotionSummary[];
  timeToPromotion: TimeToPromotionMetric[];
}

// ===== Release Readiness =====
type ReadinessRecommendation = 'go' | 'conditional' | 'no-go';

interface LayerReadinessScore {
  layerId: ArchitectureLayerId;
  score: number; // 0-100
  blockingIssues: string[];
  hasCriticalIssue: boolean;
}

interface ReleaseReadinessReport {
  projectionId: string;
  runtimeKey: string;
  releaseStatus: string;
  overallScore: number; // 0-100, capped at 70 if any critical
  recommendation: ReadinessRecommendation;
  layers: LayerReadinessScore[];
  prerequisites: ReleasePrerequisiteCheck[];
  isIncomplete: boolean;
}

interface ReleasePrerequisiteCheck {
  name: string;
  passed: boolean;
  detail: string;
}

// ===== Agent Workflow Monitor =====
interface AgentWorkflowMetrics {
  agentKey: string;
  averageRunDurationMinutes: number;
  handoffAcceptanceRate: number; // percentage
  failureRate: number; // percentage
  humanEscalationRate: number; // percentage
  bottleneckedRunCount: number;
  artifactPromotionSuccessRate: number; // percentage
}

interface WorkflowFailureDetail {
  workflowId: string;
  failedAgentKey: string;
  runSequence: number;
  errorSummary: string;
  handoffChain: { source: string; target: string }[];
}

// ===== Franchise Compliance =====
interface SiteComplianceScore {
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
type RuleSeverity = 'error' | 'warning' | 'info';
type RuleResult = 'pass' | 'fail' | 'inconclusive';

interface ConsistencyRule {
  id: string;
  sourceLayer: ArchitectureLayerId;
  targetLayer: ArchitectureLayerId;
  comparisonLogic: string; // function reference or expression
  severity: RuleSeverity;
  description: string;
}

interface ConsistencyRuleResult {
  ruleId: string;
  result: RuleResult;
  severity: RuleSeverity;
  affectedEntities: string[];
  mismatchDescription: string | null;
  errorDetail: string | null;
}

// ===== CI Status =====
type CIJobStatus = 'pass' | 'fail' | 'stalled' | 'in_progress' | 'unknown';

interface CIPipelineStatus {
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

interface MigrationEnvironmentStatus {
  environment: 'local' | 'staging' | 'production';
  appliedMigrations: string[];
  missingFromHigher: string[];
  hasDrift: boolean;
}

// ===== Dashboard Store State =====
interface ArchitectureReviewState {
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
```

### Backend Service Interface

```typescript
// src/features/architecture-review/architectureReviewBackend.ts

interface ArchitectureReviewBackend {
  // Health
  loadLayerHealthSnapshot(): Promise<LayerHealth[]>;

  // Drift
  runDriftDetection(): Promise<DriftReport>;

  // Auth Coverage
  runAuthCoverageAnalysis(): Promise<AuthCoverageReport>;

  // Promotion
  loadPromotionBoundarySnapshot(): Promise<PromotionBoundarySnapshot>;

  // Release Readiness
  loadReleaseReadinessReports(): Promise<ReleaseReadinessReport[]>;

  // Workflow Monitor
  loadWorkflowMetrics(windowDays: number): Promise<AgentWorkflowMetrics[]>;
  loadWorkflowFailures(windowDays: number): Promise<WorkflowFailureDetail[]>;

  // Franchise Compliance
  loadSiteCompliance(siteCodes: string[] | null): Promise<SiteComplianceScore[]>;

  // Consistency
  runConsistencyValidation(rules: ConsistencyRule[]): Promise<ConsistencyRuleResult[]>;

  // CI
  loadCIStatus(): Promise<CIPipelineStatus | null>;
  loadMigrationEnvironmentStatus(): Promise<MigrationEnvironmentStatus[]>;
}
```

---

## Data Models

### Supabase Views (read-only aggregates สำหรับ dashboard)

```sql
-- View: architecture_layer_health_signals
-- รวม signals จากหลาย tables เพื่อคำนวณ health ฝั่ง client
CREATE OR REPLACE VIEW public.architecture_layer_health_signals AS
SELECT
  layer_id,
  rls_coverage_percent,
  agent_workflow_failure_rate_7d,
  days_since_release_projection_update,
  schema_migration_doc_delta
FROM (
  -- sub-queries per layer aggregating from:
  -- information_schema.tables + pg_policies
  -- agent_runs (last 7 days)
  -- release_projections
  -- supabase/migrations/ vs docs/ reference counts
);
```

### Supabase RPCs (new)

| RPC Name | Purpose | Access |
|----------|---------|--------|
| `get_architecture_layer_health()` | Return health signals for all layers | governance roles |
| `get_drift_report()` | Compare cross-layer entities and return drift findings | governance roles |
| `get_auth_coverage_report()` | Introspect schema for RLS/RPC coverage | governance roles |
| `get_promotion_boundary_snapshot()` | Aggregate artifact statuses and promotion paths | governance roles |
| `get_release_readiness_signals()` | Gather readiness signals per release_projection | governance roles |
| `get_agent_workflow_metrics(window_days int)` | Compute workflow stats over time window | governance roles |
| `get_site_compliance_scores(site_filter text[])` | Compute compliance per site | governance + branch (filtered) |
| `get_migration_environment_status()` | Compare applied migrations across envs | governance roles |

### Integration with Existing Tables

```mermaid
erDiagram
    architecture_layer_health_signals ||--o{ agent_runs : "failure rate from"
    architecture_layer_health_signals ||--o{ release_projections : "freshness from"
    architecture_layer_health_signals ||--o{ information_schema_tables : "RLS coverage from"

    drift_report ||--o{ agent_definitions : "compares"
    drift_report ||--o{ knowledge_packages : "compares"
    drift_report ||--o{ release_projections : "compares"

    auth_coverage ||--o{ pg_policies : "reads"
    auth_coverage ||--o{ pg_proc : "reads"

    promotion_boundary ||--o{ agent_artifacts : "groups"
    promotion_boundary ||--o{ agent_runs : "links"
    promotion_boundary ||--o{ agent_workflows : "context"

    release_readiness ||--o{ release_projections : "evaluates"
    release_readiness ||--o{ review_tasks : "checks"
    release_readiness ||--o{ knowledge_packages : "checks"

    workflow_metrics ||--o{ agent_workflows : "aggregates"
    workflow_metrics ||--o{ agent_runs : "aggregates"
    workflow_metrics ||--o{ agent_handoffs : "aggregates"

    site_compliance ||--o{ operational_override_requests : "checks"
    site_compliance ||--o{ training_verifications : "checks"
    site_compliance ||--o{ station_certifications : "checks"
    site_compliance ||--o{ dispatch_handover_events : "checks"
```

### File Path to Layer Mapping Configuration

```typescript
// src/features/architecture-review/layerMapping.ts

const FILE_PATH_TO_LAYER: Record<string, ArchitectureLayerId> = {
  'src/data/agentOrchestration': 'agent_orchestration',
  'src/data/agentControlPlane': 'agent_orchestration',
  'supabase/migrations/': 'master_data',
  'src/lib/featureFlags': 'runtime_operator',
  'src/data/accessControl': 'governance_authoring',
  'src/data/workspaceAudience': 'governance_authoring',
  'docs/': 'external_brain',
  '.github/': 'master_data',
  'e2e/': 'quality_evidence',
  'src/components/tabs/': 'runtime_operator',
  'src/features/governance/': 'governance_authoring',
  'src/features/ops/': 'franchise_execution',
  'src/features/security/': 'governance_authoring',
};

export function resolveLayerFromFilePath(
  filePath: string,
  mapping: Record<string, ArchitectureLayerId>
): ArchitectureLayerId | null {
  for (const [prefix, layer] of Object.entries(mapping)) {
    if (filePath.startsWith(prefix) || filePath.includes(prefix)) {
      return layer;
    }
  }
  return null;
}
```

### Consistency Rule Configuration Schema

```typescript
// src/features/architecture-review/consistencyRules.ts
import { z } from 'zod';

export const ConsistencyRuleSchema = z.object({
  id: z.string().min(1),
  sourceLayer: z.enum([
    'governance_authoring', 'knowledge_package', 'review_approval',
    'release_projection', 'runtime_operator', 'quality_evidence',
    'franchise_execution', 'agent_orchestration', 'external_brain', 'master_data',
  ]),
  targetLayer: z.enum([
    'governance_authoring', 'knowledge_package', 'review_approval',
    'release_projection', 'runtime_operator', 'quality_evidence',
    'franchise_execution', 'agent_orchestration', 'external_brain', 'master_data',
  ]),
  comparisonLogic: z.string().min(1),
  severity: z.enum(['error', 'warning', 'info']),
  description: z.string().min(1).max(500),
});

export const ConsistencyRuleFileSchema = z.object({
  version: z.literal(1),
  rules: z.array(ConsistencyRuleSchema).max(200),
});
```

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Health Status Computation with Worst-Case Severity

*For any* set of layer health signals (RLS coverage percent, workflow failure rate, days since release update, schema migration delta), the computed health status SHALL equal the most severe classification among all individual signal classifications, where critical > warning > healthy.

**Validates: Requirements 1.3, 1.5**

### Property 2: Drift Detection Set Comparison Correctness

*For any* two sets of entity identifiers (source set and target set), the drift detection engine SHALL report exactly the symmetric difference — entities in source but not target as `missing_in_target`, and entities in target but not source as `missing_in_source` — with zero false positives and zero false negatives.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4**

### Property 3: Drift Severity Classification

*For any* drift finding with known affected entity characteristics, the severity SHALL be classified as "critical" if the drift affects auth/RLS logic, "warning" if it affects runtime data, and "info" if it affects documentation only — and no finding SHALL receive a severity lower than its entity characteristics mandate.

**Validates: Requirements 3.5**

### Property 4: Auth Coverage Detection

*For any* set of function source texts and a list of canonical claim path patterns, the auth coverage analyzer SHALL correctly identify all functions that reference zero claim paths as "missing role guard" and all functions that reference at least one claim path as guarded, with no false classifications.

**Validates: Requirements 4.2, 4.3, 4.4**

### Property 5: Allowlist Exclusion from Findings

*For any* table name present in the configured allowlist, that table SHALL NOT appear in the "unguarded tables" findings and SHALL appear separately in the "acknowledged unprotected" list. Conversely, tables NOT in the allowlist that lack RLS policies SHALL always appear in unguarded findings.

**Validates: Requirements 4.6**

### Property 6: Artifact Status Grouping and Counts

*For any* list of artifacts with assigned statuses, the grouping function SHALL produce exactly one group per defined status, where the count of each group equals the number of artifacts with that status, and the sum of all group counts equals the total number of input artifacts.

**Validates: Requirements 5.1**

### Property 7: Time-to-Promotion Average Computation

*For any* set of emitted artifacts with valid created_at and updated_at timestamps within the 30-day window, the computed average time-to-promotion SHALL equal the arithmetic mean of (updated_at - created_at) in hours, rounded to 1 decimal place. If fewer than 3 artifacts exist for an artifact_type, the result SHALL be null.

**Validates: Requirements 5.6, 5.7**

### Property 8: Release Readiness Score with Critical Cap

*For any* set of layer readiness signals, the overall score SHALL be computed from the weighted signal formula, AND if any layer contains at least one critical blocking issue, the overall score SHALL be capped at a maximum of 70 regardless of the computed value.

**Validates: Requirements 6.1, 6.3**

### Property 9: Go/No-Go Recommendation Classification

*For any* overall readiness score and critical blocking issue count, the recommendation SHALL be "go" if and only if score ≥ 90 AND critical issues = 0, "no-go" if score < 70 OR critical issues > 0, and "conditional" for all remaining cases (score 70-89 AND critical issues = 0).

**Validates: Requirements 6.6**

### Property 10: Workflow Metrics and Bottleneck Detection

*For any* set of agent_runs within a time window and a bottleneck threshold in hours, the computed metrics SHALL correctly identify runs exceeding the threshold as bottlenecked, compute the average run duration as arithmetic mean of all completed runs, and compute the handoff acceptance rate as accepted / total proposed handoffs.

**Validates: Requirements 7.1, 7.2, 7.4**

### Property 11: Franchise Compliance Weighted Score

*For any* four dimension values (override health, training completion, certification validity, dispatch compliance) each in range [0, 100], the overall compliance score SHALL equal (dim1 × 0.25 + dim2 × 0.25 + dim3 × 0.25 + dim4 × 0.25) rounded to the nearest integer, and SHALL always be in range [0, 100].

**Validates: Requirements 8.1**

### Property 12: Site Visibility Filtering by Role

*For any* user claims, if the user has a governance role then ALL sites SHALL be visible. If the user has only branch_manager/branch_operator role, then ONLY sites matching app_metadata.site_codes SHALL be visible. The visible set SHALL never be a superset of the authorized set.

**Validates: Requirements 8.2, 8.3**

### Property 13: Expired-but-Active Resource Detection

*For any* set of operational_override_requests or station_certifications where effective_until/valid_until is in the past AND status remains "active", the compliance checker SHALL flag every such resource — the count of flagged resources SHALL equal the count of resources matching both conditions.

**Validates: Requirements 8.4, 8.5**

### Property 14: Rule Definition Validation

*For any* rule definition object, if all required fields are present with valid values (sourceLayer and targetLayer are valid layer IDs, severity is one of "error"/"warning"/"info", id and description are non-empty strings), validation SHALL pass. If any field is missing, has wrong type, or references a non-existent layer, validation SHALL reject with a specific error indicating the malformed field.

**Validates: Requirements 9.1, 9.6**

### Property 15: Rule Execution Engine Completeness

*For any* set of N valid consistency rules where K rules complete successfully and (N-K) rules fail with errors or timeout, the engine SHALL report exactly K pass/fail results plus (N-K) "inconclusive" results, and the total result count SHALL always equal N.

**Validates: Requirements 9.3, 9.5**

### Property 16: File Path to Architecture Layer Mapping

*For any* file path and a mapping configuration, the resolver SHALL return the layer corresponding to the longest matching prefix in the configuration. If no prefix matches, the resolver SHALL return null.

**Validates: Requirements 10.3**

### Property 17: Environment Migration Drift Detection

*For any* three sets of migration identifiers (local, staging, production), the drift detector SHALL flag an environment as drifted if and only if it is missing at least one migration that has been applied to a higher-precedence environment (production > staging > local).

**Validates: Requirements 10.4**

### Property 18: Dashboard Access Control by Role

*For any* user JWT claims, if no governance role exists in `app_metadata.roles`, the full dashboard view SHALL be denied. If branch_manager is present without any governance role, only the limited view (compliance + health aggregate) SHALL be allowed. If only branch_operator is present, access SHALL be denied entirely.

**Validates: Requirements 11.1, 11.2, 11.5**

---

## Error Handling

| Scenario | Behavior |
|----------|----------|
| Supabase RPC timeout (>15s) | แสดง last cached data + staleness warning |
| Layer health fetch failure | แสดง status "unknown" + timestamp of last success |
| Drift source file missing | Skip layer + include "warning" finding + continue |
| Auth coverage query error | แสดง partial results + error indicator |
| Consistency rule timeout (>30s) | Mark rule "inconclusive" + continue others |
| GitHub API unavailable | แสดง last cached CI status + warning |
| JWT expired during session | Re-evaluate access within 30s + redirect if needed |
| Invalid rule file syntax | Reject at load time + display validation error |
| Promotion data empty | Display zero counts + empty state message |
| CI workflow stalled (>30min) | Display status "stalled" instead of "in_progress" |

### Error State Type

```typescript
interface ArchReviewError {
  module: string;
  message: string;
  timestamp: string;
  isRecoverable: boolean;
  lastSuccessfulData: unknown | null;
}
```

---

## Testing Strategy

### Property-Based Testing (PBT)

Feature นี้มี pure computation logic จำนวนมากที่เหมาะกับ property-based testing:

- **Library**: `fast-check` (via vitest)
- **Minimum iterations**: 100 per property
- **Tag format**: `Feature: system-architecture-review, Property {N}: {title}`

PBT จะใช้กับ:
- Health status computation (Property 1)
- Drift set comparison (Property 2)
- Severity classification (Property 3)
- Auth coverage detection (Property 4)
- Allowlist filtering (Property 5)
- Artifact grouping (Property 6)
- Time-to-promotion math (Property 7)
- Readiness score + cap (Property 8)
- Go/no-go classification (Property 9)
- Workflow metrics (Property 10)
- Compliance weighted score (Property 11)
- Site visibility filtering (Property 12)
- Expired resource detection (Property 13)
- Rule validation (Property 14)
- Rule execution completeness (Property 15)
- File path mapping (Property 16)
- Migration drift (Property 17)
- Access control (Property 18)

### Unit Tests (Example-Based)

- Dependency graph node selection + highlight logic
- Promotion path assembly for specific artifact statuses
- Specific CI failure correlation examples
- Built-in consistency rules (knowledge_packages vs review_tasks, active projection count, etc.)
- Empty state displays

### Integration Tests

- Supabase RPC calls with test data
- RLS enforcement verification (governance role sees all, branch sees filtered)
- End-to-end dashboard load with authenticated session
- GitHub API integration with mocked responses

### E2E Tests (Playwright)

- Dashboard access for governance role
- Dashboard denial for branch_operator
- Branch_manager limited view
- Health indicator updates
- Drift detection run and result display

### Test File Structure

```
src/features/architecture-review/
├── __tests__/
│   ├── healthComputation.property.test.ts
│   ├── driftDetection.property.test.ts
│   ├── authCoverage.property.test.ts
│   ├── promotionBoundary.property.test.ts
│   ├── releaseReadiness.property.test.ts
│   ├── workflowMetrics.property.test.ts
│   ├── franchiseCompliance.property.test.ts
│   ├── consistencyValidator.property.test.ts
│   ├── ciIntegration.property.test.ts
│   ├── accessControl.property.test.ts
│   └── dependencyGraph.unit.test.ts
e2e/
└── architectureReview.spec.ts
```
