# Implementation Plan: System Architecture Review Dashboard

## Overview

This plan implements a cross-layer architecture review dashboard for the TCCK system. The feature provides governance roles with real-time visibility into health, drift, auth coverage, promotion pipelines, release readiness, agent workflows, franchise compliance, consistency validation, and CI status across all 10 architecture layers. Implementation follows a bottom-up approach: types → pure computation → backend service → Redux store → UI components → access control → E2E tests.

## Tasks

- [x] 1. Set up feature module structure and core types
  - [x] 1.1 Create feature directory and type definitions
    - Create `src/features/architecture-review/` directory structure
    - Create `src/features/architecture-review/types.ts` with all TypeScript interfaces and type aliases from the design (ArchitectureLayerId, LayerHealth, DependencyGraph, DriftFinding, DriftReport, AuthCoverageReport, PromotionBoundarySnapshot, ReleaseReadinessReport, AgentWorkflowMetrics, WorkflowFailureDetail, SiteComplianceScore, ConsistencyRule, ConsistencyRuleResult, CIPipelineStatus, MigrationEnvironmentStatus, ArchitectureReviewState)
    - Create `src/features/architecture-review/constants.ts` with layer IDs array, health thresholds, polling intervals (30s health, 5min CI), canonical roles, canonical claim paths
    - _Requirements: 1.3, 2.1, 3.6, 4.1, 4.2, 5.1, 6.1, 7.1, 8.1, 9.1, 10.1_

  - [x] 1.2 Create layer mapping and consistency rule schemas
    - Create `src/features/architecture-review/layerMapping.ts` with FILE_PATH_TO_LAYER config and `resolveLayerFromFilePath()` function
    - Create `src/features/architecture-review/consistencyRules.ts` with zod schemas (ConsistencyRuleSchema, ConsistencyRuleFileSchema) and built-in default rules
    - _Requirements: 9.1, 9.4, 10.3_

- [x] 2. Implement health computation engine
  - [x] 2.1 Implement layer health status computation logic
    - Create `src/features/architecture-review/computations/healthComputation.ts`
    - Implement `classifySignal()` to classify individual signals by threshold (healthy/warning/critical)
    - Implement `computeLayerHealth()` that applies worst-case severity across all signals for a layer
    - Handle null signals by treating them as "unknown"
    - _Requirements: 1.3, 1.4, 1.5_

  - [x] 2.2 Write property test for health status computation
    - Create `src/features/architecture-review/__tests__/healthComputation.property.test.ts`
    - **Property 1: Health Status Computation with Worst-Case Severity**
    - Use fast-check to generate arbitrary LayerHealthSignals and verify the most severe classification is always selected
    - **Validates: Requirements 1.3, 1.5**

- [x] 3. Implement drift detection engine
  - [x] 3.1 Implement drift set comparison and severity classification
    - Create `src/features/architecture-review/computations/driftDetection.ts`
    - Implement `computeSetDrift()` for symmetric difference between source/target entity sets
    - Implement `classifyDriftSeverity()` based on entity type (auth → critical, runtime → warning, docs → info)
    - Implement `buildDriftFinding()` to produce structured findings with 200-char description cap
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7_

  - [x] 3.2 Write property tests for drift detection
    - Create `src/features/architecture-review/__tests__/driftDetection.property.test.ts`
    - **Property 2: Drift Detection Set Comparison Correctness**
    - **Property 3: Drift Severity Classification**
    - **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5**

- [x] 4. Implement auth coverage analysis engine
  - [x] 4.1 Implement auth coverage computation logic
    - Create `src/features/architecture-review/computations/authCoverage.ts`
    - Implement `detectUnguardedTables()` to identify tables with RLS disabled or zero policies
    - Implement `detectMissingRoleGuards()` to check function source for canonical claim path references
    - Implement `computeRoleCoverageGaps()` to cross-reference 10 canonical roles against RLS policies
    - Implement `filterAllowlistedTables()` to separate allowlisted tables from findings
    - _Requirements: 4.1, 4.2, 4.3, 4.5, 4.6_

  - [x] 4.2 Write property tests for auth coverage
    - Create `src/features/architecture-review/__tests__/authCoverage.property.test.ts`
    - **Property 4: Auth Coverage Detection**
    - **Property 5: Allowlist Exclusion from Findings**
    - **Validates: Requirements 4.2, 4.3, 4.4, 4.6**

- [x] 5. Implement promotion boundary and release readiness engines
  - [x] 5.1 Implement promotion boundary computation logic
    - Create `src/features/architecture-review/computations/promotionBoundary.ts`
    - Implement `groupArtifactsByStatus()` for status counting
    - Implement `computeTimeToPromotion()` for average hours per artifact_type with 3-sample minimum
    - Implement `buildPromotionPath()` for full/partial path assembly
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.6, 5.7_

  - [x] 5.2 Write property tests for promotion boundary
    - Create `src/features/architecture-review/__tests__/promotionBoundary.property.test.ts`
    - **Property 6: Artifact Status Grouping and Counts**
    - **Property 7: Time-to-Promotion Average Computation**
    - **Validates: Requirements 5.1, 5.6, 5.7**

  - [x] 5.3 Implement release readiness computation logic
    - Create `src/features/architecture-review/computations/releaseReadiness.ts`
    - Implement `computeLayerReadinessScore()` from weighted signals (migration consistency, RLS%, workflow completion, doc freshness, test pass rate)
    - Implement `computeOverallReadiness()` with critical cap at 70
    - Implement `determineRecommendation()` for go/conditional/no-go classification
    - Implement `checkReleasePrerequisites()` for activate_release_projection validation
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6_

  - [x] 5.4 Write property tests for release readiness
    - Create `src/features/architecture-review/__tests__/releaseReadiness.property.test.ts`
    - **Property 8: Release Readiness Score with Critical Cap**
    - **Property 9: Go/No-Go Recommendation Classification**
    - **Validates: Requirements 6.1, 6.3, 6.6**

- [x] 6. Checkpoint - Ensure all computation tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Implement workflow metrics and franchise compliance engines
  - [x] 7.1 Implement agent workflow metrics computation
    - Create `src/features/architecture-review/computations/workflowMetrics.ts`
    - Implement `computeWorkflowMetrics()` for average run duration, handoff acceptance rate, failure rate, human escalation rate
    - Implement `detectBottlenecks()` for identifying runs exceeding configurable threshold (default 24h)
    - Implement `computeArtifactPromotionSuccessRate()` per agent_key over 30-day window
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5_

  - [x] 7.2 Write property test for workflow metrics
    - Create `src/features/architecture-review/__tests__/workflowMetrics.property.test.ts`
    - **Property 10: Workflow Metrics and Bottleneck Detection**
    - **Validates: Requirements 7.1, 7.2, 7.4**

  - [x] 7.3 Implement franchise compliance computation
    - Create `src/features/architecture-review/computations/franchiseCompliance.ts`
    - Implement `computeSiteComplianceScore()` with 4 equally weighted dimensions (25% each)
    - Implement `detectExpiredActiveResources()` for override and certification expiry detection
    - Implement `filterSitesByUserClaims()` for governance-vs-branch visibility filtering
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6_

  - [x] 7.4 Write property tests for franchise compliance
    - Create `src/features/architecture-review/__tests__/franchiseCompliance.property.test.ts`
    - **Property 11: Franchise Compliance Weighted Score**
    - **Property 12: Site Visibility Filtering by Role**
    - **Property 13: Expired-but-Active Resource Detection**
    - **Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.5**

- [x] 8. Implement consistency validator and CI integration engines
  - [x] 8.1 Implement consistency validator engine
    - Create `src/features/architecture-review/computations/consistencyValidator.ts`
    - Implement `validateRuleFile()` using zod schema with per-field error reporting
    - Implement `executeConsistencyRules()` with 30s per-rule timeout and inconclusive handling
    - Implement built-in rules: knowledge_packages lifecycle vs review_tasks, active projection count per runtime_key, agent_definitions vs .agent.md files, RPC signatures vs docs
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6_

  - [x] 8.2 Write property tests for consistency validator
    - Create `src/features/architecture-review/__tests__/consistencyValidator.property.test.ts`
    - **Property 14: Rule Definition Validation**
    - **Property 15: Rule Execution Engine Completeness**
    - **Validates: Requirements 9.1, 9.3, 9.5, 9.6**

  - [x] 8.3 Implement CI status and migration drift detection
    - Create `src/features/architecture-review/computations/ciIntegration.ts`
    - Implement `resolveLayerFromFilePath()` with longest-prefix-match logic
    - Implement `detectMigrationEnvironmentDrift()` comparing local/staging/production sets
    - Implement `detectStalledWorkflows()` for runs > 30min without completion
    - Implement `correlateFailureToLayers()` mapping changed file paths to architecture layers
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6_

  - [x] 8.4 Write property tests for CI integration
    - Create `src/features/architecture-review/__tests__/ciIntegration.property.test.ts`
    - **Property 16: File Path to Architecture Layer Mapping**
    - **Property 17: Environment Migration Drift Detection**
    - **Validates: Requirements 10.3, 10.4**

- [x] 9. Implement access control logic
  - [x] 9.1 Implement dashboard access control computation
    - Create `src/features/architecture-review/computations/accessControl.ts`
    - Implement `determineAccessLevel()` returning 'full' | 'limited' | 'denied' based on JWT claims
    - Implement `getVisibleModules()` for governance (all modules) vs branch_manager (compliance + health aggregate)
    - Implement `isSessionExpired()` check with 30s re-evaluation window
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5_

  - [x] 9.2 Write property test for access control
    - Create `src/features/architecture-review/__tests__/accessControl.property.test.ts`
    - **Property 18: Dashboard Access Control by Role**
    - **Validates: Requirements 11.1, 11.2, 11.5**

- [x] 10. Checkpoint - Ensure all computation and property tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 11. Implement Supabase backend service
  - [x] 11.1 Create Supabase RPC migration files
    - Create migration file for `get_architecture_layer_health()` RPC
    - Create migration file for `get_drift_report()` RPC
    - Create migration file for `get_auth_coverage_report()` RPC
    - Create migration file for `get_promotion_boundary_snapshot()` RPC
    - Create migration file for `get_release_readiness_signals()` RPC
    - Create migration file for `get_agent_workflow_metrics(window_days int)` RPC
    - Create migration file for `get_site_compliance_scores(site_filter text[])` RPC
    - Create migration file for `get_migration_environment_status()` RPC
    - Apply RLS-based access control: governance roles for all RPCs, branch roles with site filter for compliance
    - _Requirements: 1.1, 3.6, 4.5, 4.7, 5.1, 6.1, 7.1, 8.1, 8.2, 8.3, 10.4, 11.3_

  - [x] 11.2 Implement backend service module
    - Create `src/features/architecture-review/architectureReviewBackend.ts`
    - Implement all methods from ArchitectureReviewBackend interface using Supabase client RPC calls
    - Add error handling: timeout detection (15s), fallback to cached data, partial result handling
    - Add retry logic for transient failures
    - _Requirements: 1.1, 1.4, 3.7, 4.7, 5.1, 6.5, 7.5, 8.6, 10.5_

- [x] 12. Implement Redux store slice
  - [x] 12.1 Create Redux Toolkit slice for architecture review
    - Create `src/features/architecture-review/architectureReviewStore.ts`
    - Define initial state matching ArchitectureReviewState interface
    - Create async thunks: loadLayerHealth, loadDriftReport, loadAuthCoverage, loadPromotionBoundary, loadReleaseReadiness, loadWorkflowMetrics, loadSiteCompliance, runConsistencyValidation, loadCIStatus, loadMigrationStatus
    - Handle loading states, error states, and lastRefreshedAt timestamps per module
    - Wire computation functions to transform raw backend responses into display-ready state
    - _Requirements: 1.1, 1.2, 2.1, 3.1, 4.7, 5.1, 6.5, 7.1, 8.6, 9.3, 10.1_

  - [x] 12.2 Write unit tests for store thunks and reducers
    - Create `src/features/architecture-review/__tests__/architectureReviewStore.test.ts`
    - Test loading, success, and error state transitions for each thunk
    - Test computation integration with store updates
    - _Requirements: 1.1, 1.4, 6.5_

- [x] 13. Implement UI components - Layer Health and Dependency Graph
  - [x] 13.1 Create ArchitectureReviewTab and ArchReviewAccessGate
    - Create `src/features/architecture-review/components/ArchitectureReviewTab.tsx` as main tab container
    - Create `src/features/architecture-review/components/ArchReviewAccessGate.tsx` implementing role-based access gate
    - Wire to Redux store, implement polling logic (30s health, 5min CI), and handle session expiry
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5_

  - [x] 13.2 Create LayerHealthOverview component
    - Create `src/features/architecture-review/components/LayerHealthOverview.tsx`
    - Create `src/features/architecture-review/components/LayerHealthCard.tsx` with status indicators (healthy/warning/critical/unknown)
    - Implement auto-refresh within 30s on status change without full page reload
    - Display last successful check timestamp for unknown layers
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_

  - [x] 13.3 Create DependencyGraphPanel component
    - Create `src/features/architecture-review/components/DependencyGraphPanel.tsx`
    - Create `src/features/architecture-review/components/DependencyGraphCanvas.tsx` rendering 10 nodes with directed edges
    - Implement node selection with upstream/downstream highlighting (within 500ms)
    - Implement edge hover tooltip (within 300ms) showing dependency type and up to 5 entity names
    - Distinguish promotion boundary edges with dashed line style and distinct color
    - Handle "no upstream"/"no downstream" inline labels
    - Handle data load failure with error message while retaining previous graph state
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_

- [x] 14. Implement UI components - Drift, Auth Coverage, Promotion
  - [x] 14.1 Create DriftDetectionPanel component
    - Create `src/features/architecture-review/components/DriftDetectionPanel.tsx`
    - Create `src/features/architecture-review/components/DriftFindingsList.tsx` with severity filtering and detail drawer
    - Display findings grouped by rule with severity indicators
    - _Requirements: 3.1, 3.5, 3.6, 3.7_

  - [x] 14.2 Create AuthCoveragePanel component
    - Create `src/features/architecture-review/components/AuthCoveragePanel.tsx`
    - Create `src/features/architecture-review/components/TableCoverageGrid.tsx` showing RLS status per table
    - Create `src/features/architecture-review/components/RpcGuardList.tsx` showing guard status per function
    - Create `src/features/architecture-review/components/CoverageGapAlerts.tsx` for critical gaps
    - Handle trigger from dashboard with 30s completion for up to 100 tables
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7_

  - [x] 14.3 Create PromotionBoundaryPanel component
    - Create `src/features/architecture-review/components/PromotionBoundaryPanel.tsx`
    - Create `src/features/architecture-review/components/ArtifactStatusSummary.tsx` with counts per status
    - Create `src/features/architecture-review/components/PromotionPathView.tsx` for full/partial promotion paths
    - Create `src/features/architecture-review/components/TimeToPromotionChart.tsx` using recharts
    - Display empty state message when no artifacts exist
    - Display "insufficient data" for artifact_types with < 3 samples
    - Render within 3s for up to 10,000 artifacts
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7_

- [x] 15. Implement UI components - Release Readiness, Workflows, Compliance
  - [x] 15.1 Create ReleaseReadinessPanel component
    - Create `src/features/architecture-review/components/ReleaseReadinessPanel.tsx`
    - Create `src/features/architecture-review/components/ReadinessScoreCard.tsx` per layer
    - Create `src/features/architecture-review/components/GoNoGoRecommendation.tsx` with go/conditional/no-go display
    - Create `src/features/architecture-review/components/BlockingIssuesList.tsx` (max 50 per layer)
    - Display prerequisite checks for pending_release projections
    - Handle staleness indicator for incomplete reports
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6_

  - [x] 15.2 Create AgentWorkflowMonitorPanel component
    - Create `src/features/architecture-review/components/AgentWorkflowMonitorPanel.tsx`
    - Create `src/features/architecture-review/components/WorkflowMetricsCards.tsx` for per-agent-key metrics
    - Create `src/features/architecture-review/components/BottleneckAlerts.tsx` with configurable threshold (1-168h)
    - Create `src/features/architecture-review/components/FailureChainView.tsx` showing handoff chain on failure
    - Display empty-state message when no workflows exist in time window
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5_

  - [x] 15.3 Create FranchiseCompliancePanel component
    - Create `src/features/architecture-review/components/FranchiseCompliancePanel.tsx`
    - Create `src/features/architecture-review/components/SiteComplianceTable.tsx` with per-site scores
    - Create `src/features/architecture-review/components/ComplianceDimensionBreakdown.tsx` showing 4 weighted dimensions
    - Create `src/features/architecture-review/components/ExpiredResourceAlerts.tsx` with warning indicators
    - Filter sites by user role (governance sees all, branch sees own site_codes)
    - Display within 3s for up to 50 sites
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6_

- [x] 16. Implement UI components - Consistency Validator and CI Status
  - [x] 16.1 Create ConsistencyValidatorPanel component
    - Create `src/features/architecture-review/components/ConsistencyValidatorPanel.tsx`
    - Create `src/features/architecture-review/components/RuleConfigEditor.tsx` for rule management
    - Create `src/features/architecture-review/components/ValidationResultsList.tsx` grouped by rule with pass/fail/inconclusive
    - Display rule loading errors with specific field indicators
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6_

  - [x] 16.2 Create CIStatusPanel component
    - Create `src/features/architecture-review/components/CIStatusPanel.tsx`
    - Create `src/features/architecture-review/components/PipelineStatusCards.tsx` with build/typecheck/test status
    - Create `src/features/architecture-review/components/TestResultsDomainGrid.tsx` grouped by feature domain
    - Create `src/features/architecture-review/components/MigrationDriftIndicator.tsx` showing env comparison
    - Auto-refresh every 5 minutes
    - Handle API unavailability with last-cached display + warning
    - Display "stalled" status for workflows >30min
    - Correlate failures to affected architecture layers
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6_

- [x] 17. Checkpoint - Ensure all unit and integration tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 18. Wire everything together and register the tab
  - [x] 18.1 Register Architecture Review tab in app navigation
    - Add ArchitectureReviewTab to the tab registry in `src/components/tabs/` or app router
    - Wire the Redux slice into the root store configuration
    - Add feature flag gate for progressive rollout
    - Ensure all sub-components connect to the Redux store correctly
    - Wire polling intervals (30s for health, 5min for CI) with cleanup on unmount
    - _Requirements: 1.1, 1.2, 10.1, 11.1_

  - [x] 18.2 Write integration tests for dashboard data flow
    - Create `src/features/architecture-review/__tests__/integration.test.ts`
    - Test full data flow from backend mock → store → component render
    - Test access control integration with mocked JWT claims
    - Test error fallback behavior (cached data display on timeout)
    - _Requirements: 1.1, 6.5, 11.1, 11.3_

- [x] 19. Write E2E tests
  - [x] 19.1 Write Playwright E2E tests for architecture review dashboard
    - Create `e2e/architectureReview.spec.ts`
    - Test governance role access → full dashboard renders
    - Test branch_operator access → denied
    - Test branch_manager access → limited view (compliance + health aggregate only)
    - Test health indicator display and status colors
    - Test drift detection trigger and results display
    - _Requirements: 11.1, 11.2, 11.5, 1.1, 3.6_

- [x] 20. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties from the design document (18 properties total)
- Unit tests validate specific examples and edge cases
- Pure computation functions are separated from UI and backend for testability
- All Supabase RPCs leverage existing RLS policies via authenticated session tokens
- Polling intervals: 30s for health status, 5min for CI/DevOps data

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "2.1"] },
    { "id": 2, "tasks": ["2.2", "3.1", "4.1", "5.1", "5.3", "7.1", "7.3", "8.1", "8.3", "9.1"] },
    { "id": 3, "tasks": ["3.2", "4.2", "5.2", "5.4", "7.2", "7.4", "8.2", "8.4", "9.2"] },
    { "id": 4, "tasks": ["11.1"] },
    { "id": 5, "tasks": ["11.2"] },
    { "id": 6, "tasks": ["12.1"] },
    { "id": 7, "tasks": ["12.2", "13.1"] },
    { "id": 8, "tasks": ["13.2", "13.3", "14.1", "14.2", "14.3", "15.1", "15.2", "15.3", "16.1", "16.2"] },
    { "id": 9, "tasks": ["18.1"] },
    { "id": 10, "tasks": ["18.2", "19.1"] }
  ]
}
```
