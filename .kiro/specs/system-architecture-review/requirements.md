# Requirements Document

## Introduction

เอกสารนี้กำหนด requirements สำหรับ **System Architecture Review Dashboard** ซึ่งเป็น feature ที่ช่วยให้ทีมพัฒนาและ governance roles สามารถตรวจสอบ cross-layer dependencies, ตรวจจับ drift, validate consistency, และติดตาม release readiness ของระบบ Thai Curry Cloud Kitchen (TCCK) ได้แบบ end-to-end ข้าม 10 architecture layers ที่เชื่อมโยงกัน

## Glossary

- **Architecture_Review_Dashboard**: React component ที่แสดงสถานะ health, dependencies, และ drift ของ architecture layers ทั้ง 10 ชั้น
- **Layer_Health_Monitor**: module ที่ตรวจสอบสถานะความสมบูรณ์ของแต่ละ architecture layer
- **Drift_Detector**: engine ที่เปรียบเทียบ actual state กับ expected state ระหว่าง layers เพื่อค้นหาความไม่สอดคล้อง
- **Dependency_Graph_Renderer**: component ที่ visualize cross-layer dependencies เป็น interactive graph
- **Consistency_Validator**: module ที่ตรวจสอบ consistency rules ข้ามหลาย layers พร้อมกัน
- **Promotion_Boundary_Tracker**: module ที่ติดตาม data flow ข้าม promotion boundaries (agent staging → business layer)
- **Release_Readiness_Aggregator**: module ที่รวบรวมสถานะ readiness จากทุก layer เพื่อประเมิน release fitness
- **Auth_Coverage_Analyzer**: module ที่วิเคราะห์ coverage ของ RLS policies และ RPC guards เทียบกับ tables/functions ที่มี
- **Agent_Workflow_Monitor**: module ที่ติดตามประสิทธิภาพ agent workflows, run completion rate, และ artifact promotion status
- **Franchise_Compliance_Checker**: module ที่ตรวจสอบ compliance status ของแต่ละ site ตาม franchise execution controls
- **Architecture_Layer**: หนึ่งในสิบชั้นของระบบ ได้แก่ Knowledge Governance, Auth & Security, Franchise Execution, Agent Orchestration, Runtime/Operator Surfaces, Quality & Compliance, Release Control, Multi-Agent Workspace, External Brain, DevOps/CI
- **Cross_Layer_Dependency**: ความสัมพันธ์ระหว่าง entities ใน layer ที่ต่างกันที่ส่งผลต่อกัน
- **Drift**: ความไม่สอดคล้องระหว่าง expected state ของ layer หนึ่งกับ actual state ของ layer อื่นที่ควรสอดคล้องกัน
- **Governance_Role**: roles ที่มีสิทธิ์เห็นข้อมูลทั้งระบบ ได้แก่ knowledge_curator, food_science, operations, finance, qa_release, executive_owner, admin
- **Site_Code**: identifier ของ branch site เช่น BKK-SILOM-01

## Requirements

### Requirement 1: Layer Health Overview

**User Story:** As a governance role user, I want to see real-time health status of all 10 architecture layers in a single dashboard, so that I can quickly identify which layers have issues requiring attention.

#### Acceptance Criteria

1. WHEN the Architecture_Review_Dashboard loads, THE Layer_Health_Monitor SHALL retrieve health status for all 10 Architecture_Layers within 5 seconds and display each layer with a status indicator (healthy, warning, critical, unknown)
2. WHEN a layer health status changes from one state to another, THE Architecture_Review_Dashboard SHALL update the corresponding layer indicator within 30 seconds without requiring a full page reload
3. THE Layer_Health_Monitor SHALL compute health status for each Architecture_Layer by evaluating the following signals and applying these thresholds — healthy: RLS policy coverage ≥ 90%, agent workflow failure rate ≤ 5%, release projection updated within 7 days, and schema migration count matches documentation references; warning: RLS policy coverage 70–89%, agent workflow failure rate 6–15%, or release projection updated within 8–14 days; critical: RLS policy coverage < 70%, agent workflow failure rate > 15%, release projection not updated for more than 14 days, or schema migration count diverges from documentation references by more than 2
4. IF the Layer_Health_Monitor fails to retrieve status for any Architecture_Layer, THEN THE Architecture_Review_Dashboard SHALL display that layer with status "unknown" and show the timestamp of last successful check
5. IF multiple signals for a single Architecture_Layer fall into different status levels, THEN THE Layer_Health_Monitor SHALL assign the most severe status (critical > warning > healthy) as the overall layer status

### Requirement 2: Cross-Layer Dependency Visualization

**User Story:** As a schema_orchestrator or system_orchestrator agent user, I want to visualize how architecture layers depend on each other, so that I can understand impact before making changes.

#### Acceptance Criteria

1. THE Dependency_Graph_Renderer SHALL display all 10 Architecture_Layers as nodes with directed edges representing data flow and dependency relationships, where the 10 layers are: (1) Governance/Authoring, (2) Knowledge Package, (3) Review/Approval, (4) Release Projection, (5) Runtime/Operator Surfaces, (6) Quality Evidence, (7) Franchise Execution, (8) Agent Orchestration Control Plane, (9) External Brain (Obsidian), and (10) Master Data
2. WHEN a user selects a specific Architecture_Layer node, THE Dependency_Graph_Renderer SHALL highlight all upstream dependencies (layers that feed into the selected layer) and downstream dependents (layers that consume from the selected layer) by applying a visually distinct style (different fill color or increased border weight) to connected nodes and edges within 500ms of selection
3. IF a selected Architecture_Layer node has zero upstream dependencies or zero downstream dependents, THEN THE Dependency_Graph_Renderer SHALL display an inline label on the corresponding direction indicating no connections exist (e.g., "no upstream" or "no downstream")
4. WHEN a user hovers over a dependency edge, THE Dependency_Graph_Renderer SHALL display a tooltip within 300ms showing: the dependency type (data flow, auth dependency, release gate, or promotion boundary), and up to 5 entity names involved in that dependency (table names, RPC names, or artifact types that cross the boundary)
5. THE Dependency_Graph_Renderer SHALL identify and visually distinguish promotion boundaries between Agent Orchestration Control Plane and business layer tables by rendering those edges with a dashed line style and a distinct color separate from regular dependency edges
6. IF the Architecture_Layer dependency data fails to load, THEN THE Dependency_Graph_Renderer SHALL display an error message indicating the data source is unavailable and retain any previously rendered graph state without clearing the canvas

### Requirement 3: Drift Detection Between Layers

**User Story:** As a release_qa_reviewer, I want the system to automatically detect inconsistencies between layers, so that I can fix drift before it causes production issues.

#### Acceptance Criteria

1. THE Drift_Detector SHALL compare schema migrations against documentation references and report mismatches where a table or RPC function name exists in migrations but lacks a corresponding reference in any document under docs/, or where documentation references a table or RPC function name not defined in any migration file under supabase/migrations/
2. THE Drift_Detector SHALL compare JWT claim keys defined in auth helper functions (current_app_roles, current_capabilities, current_site_codes, current_workspace_audiences, current_market_scopes, current_employee_code) against RPC guard function implementations and report cases where an RPC guard checks a claim path not returned by any canonical auth helper function, or where an auth helper function defines a claim path not consumed by any RPC guard
3. THE Drift_Detector SHALL compare agent_definitions registry entries against workspace agent files in .github/agents/ and report discrepancies where an agent_key in the registry has no corresponding .agent.md file, or where a .agent.md file exists without a matching registry entry
4. THE Drift_Detector SHALL compare release_projections with release_status = 'active' against runtime reference data loaded by operator surfaces and report cases where a runtime surface references a release_projection_id that does not exist or does not have release_status = 'active'
5. WHEN drift is detected, THE Drift_Detector SHALL classify each finding as severity "critical" if the drift affects RPC guard authorization logic or RLS policy enforcement, "warning" if the drift affects runtime data availability or operator surface behavior, or "info" if the drift affects documentation completeness only
6. THE Drift_Detector SHALL produce a structured report containing for each finding: the source layer, target layer, entity identifier, drift type (missing_in_target, missing_in_source, value_mismatch), severity classification, and a human-readable description not exceeding 200 characters
7. IF a source file required for comparison is missing or cannot be parsed, THEN THE Drift_Detector SHALL skip that comparison layer, include a finding of severity "warning" indicating the unavailable source, and continue processing remaining layers without terminating the entire detection run

### Requirement 4: Auth and RLS Coverage Analysis

**User Story:** As a security-focused governance role user, I want to verify that all database tables and RPC functions have appropriate RLS policies and auth guards, so that no data access path is unprotected.

#### Acceptance Criteria

1. THE Auth_Coverage_Analyzer SHALL enumerate all tables in the public schema (excluding Supabase internal tables prefixed with `auth.`, `storage.`, `realtime.`, and `extensions.`) and report each table with: RLS enabled/disabled status, and count of attached policies per operation type (SELECT, INSERT, UPDATE, DELETE), identifying tables with zero policies on any operation type as "unguarded"
2. THE Auth_Coverage_Analyzer SHALL enumerate all RPC functions in the public schema marked as `security definer` and verify each function body contains at least one reference to the canonical JWT claim paths (`app_metadata.roles`, `app_metadata.site_codes`, or `app_metadata.capabilities`) via text pattern matching against the function source; functions with no such reference SHALL be reported as "missing role guard"
3. THE Auth_Coverage_Analyzer SHALL cross-reference the 10 canonical app roles (branch_operator, branch_manager, central_operator, knowledge_curator, food_science, operations, finance, qa_release, executive_owner, admin) against RLS policies and report which role-table combinations have no explicit policy path, where "explicit policy path" means either a policy expression that references the role name or a security definer RPC that both checks the role and operates on that table
4. IF a new migration file (determined by comparing filenames in `supabase/migrations/` against the list recorded in the previous analysis run) adds a CREATE TABLE statement without a corresponding ALTER TABLE ... ENABLE ROW LEVEL SECURITY or CREATE POLICY statement in the same or a subsequent migration file, THEN THE Auth_Coverage_Analyzer SHALL flag this table as a critical coverage gap in the analysis output
5. THE Auth_Coverage_Analyzer SHALL produce the coverage report as a structured JSON object containing: analysis timestamp, total table count, total RPC count, list of unguarded tables, list of unguarded RPCs, list of uncovered role-table combinations, and list of critical coverage gaps from new migrations
6. IF a table is listed in a configured allowlist of intentionally unprotected tables (e.g., enum or public lookup tables), THEN THE Auth_Coverage_Analyzer SHALL exclude that table from "unguarded" findings and report it separately as "acknowledged unprotected"
7. WHEN a user triggers the Auth_Coverage_Analyzer from the Architecture_Review_Dashboard, THE Auth_Coverage_Analyzer SHALL complete the analysis and render results within 30 seconds for a schema containing up to 100 tables and 50 security definer functions

### Requirement 5: Promotion Boundary and Data Flow Tracking

**User Story:** As a knowledge_curator or agent workflow operator, I want to see the current state of artifact promotion pipelines, so that I can track which agent outputs have been promoted to business tables and which are still pending.

#### Acceptance Criteria

1. THE Promotion_Boundary_Tracker SHALL display all agent_artifacts grouped by artifact_status (proposed, attached, approved, rejected, superseded, emitted) with counts per status, and SHALL render within 3 seconds of page load for up to 10,000 artifacts
2. IF no agent_artifacts exist in the system, THEN THE Promotion_Boundary_Tracker SHALL display a count of 0 for each artifact_status group and an empty-state message indicating no artifacts are available
3. WHEN a user selects a specific artifact that has been promoted (artifact_status = emitted), THE Promotion_Boundary_Tracker SHALL show the full promotion path: source agent_run (agent_key, run_sequence, finished_at) → artifact creation (artifact_type, created_at) → review decision (reviewed_by, reviewed_at from artifact_payload) → target business entity (linked_entity_type, linked_entity_id)
4. WHEN a user selects a specific artifact that has not been promoted (artifact_status in proposed, attached, approved, rejected, superseded), THE Promotion_Boundary_Tracker SHALL show the partial promotion path up to the current status and SHALL omit the target business entity section
5. THE Promotion_Boundary_Tracker SHALL visualize the boundary between agent_artifacts (staging layer) and business tables (operational_override_requests, training_verifications, dispatch_handover_events, knowledge_packages, review_tasks, release_projections) showing which promotion dispatcher RPCs (promote_agent_artifact_to_business_entity, promote_agent_artifact_to_knowledge_package, promote_agent_artifact_to_review_task_decision, promote_agent_artifact_to_release_projection_activation) connect each artifact_type to its target business table
6. THE Promotion_Boundary_Tracker SHALL compute and display average time-to-promotion per artifact_type, defined as the mean elapsed time from agent_artifacts.created_at to agent_artifacts.updated_at where artifact_status = 'emitted', filtered to artifacts whose updated_at falls within the last 30 calendar days, displayed in hours rounded to 1 decimal place
7. IF fewer than 3 emitted artifacts exist for a given artifact_type within the 30-day window, THEN THE Promotion_Boundary_Tracker SHALL display a message indicating insufficient data instead of computing the average time-to-promotion for that artifact_type

### Requirement 6: Release Readiness Across Layers

**User Story:** As a qa_release or executive_owner, I want to see a consolidated release readiness view that aggregates signals from all layers, so that I can make informed go/no-go decisions.

#### Acceptance Criteria

1. THE Release_Readiness_Aggregator SHALL compute a readiness score from 0 to 100 per Architecture_Layer based on: schema migration consistency (zero pending conflicts = full score for that signal), RLS coverage percentage (tables with RLS enabled and at least one policy / total public tables), agent workflow completion rate (successful agent_runs / total agent_runs in the last 7 days), documentation freshness (documentation updated within 30 days of the latest migration referencing the same entity), and test pass rate (passed tests / total tests in the latest CI run)
2. THE Release_Readiness_Aggregator SHALL display a consolidated release readiness report for each release_projection in pending_release or active status, listing each Architecture_Layer with its individual readiness score, overall weighted score, and a list of blocking issues per layer with maximum 50 issues displayed per layer
3. WHEN any Architecture_Layer has at least one blocking issue classified as critical (defined as: RLS coverage below 80%, agent workflow completion rate below 60%, test pass rate below 70%, or an unresolved schema migration conflict), THE Release_Readiness_Aggregator SHALL cap the overall readiness score at 70 regardless of other layer scores
4. THE Release_Readiness_Aggregator SHALL display the following activate_release_projection RPC prerequisite checks for each release_projection in pending_release status: package_status is approved or released, risk_level is not red_zone, high-risk override requirement if risk_level is high, and no other active projection exists for the same runtime_key
5. IF the Release_Readiness_Aggregator fails to retrieve signals from one or more Architecture_Layers within 15 seconds, THEN THE Release_Readiness_Aggregator SHALL display the last successfully computed score for the affected layer with a timestamp indicating staleness, and mark the overall readiness as "incomplete"
6. WHEN a user with qa_release or executive_owner role views the release readiness report, THE Release_Readiness_Aggregator SHALL display an explicit go/no-go recommendation: "go" when overall score is at or above 90 with zero critical blocking issues, "conditional" when overall score is between 70 and 89 inclusive, or "no-go" when overall score is below 70 or any critical blocking issue exists

### Requirement 7: Agent Workflow Efficiency Monitoring

**User Story:** As a system_orchestrator operator, I want to monitor agent workflow performance metrics, so that I can identify bottlenecks and improve multi-agent coordination.

#### Acceptance Criteria

1. THE Agent_Workflow_Monitor SHALL display workflow completion metrics computed over a trailing 7-day window including: average run duration per agent_key (in minutes, rounded to 1 decimal place), handoff acceptance rate (accepted handoffs / total proposed handoffs as percentage), workflow failure rate grouped by error_summary category, and human escalation frequency (workflows entering awaiting_human_input / total workflows as percentage)
2. THE Agent_Workflow_Monitor SHALL identify workflow bottlenecks by highlighting agent_runs that remain in "blocked" or "awaiting_human_input" status for longer than a configurable threshold (default: 24 hours, configurable range: 1–168 hours) and SHALL display the count of bottlenecked runs per agent_key
3. WHEN a workflow transitions to "failed" status, THE Agent_Workflow_Monitor SHALL display the error_summary from the failing agent_run, the agent_key that failed, the run_sequence position, and the ordered handoff chain (source_agent_key → target_agent_key pairs) that led to the failure
4. THE Agent_Workflow_Monitor SHALL track artifact promotion success rate per agent_key showing the ratio of artifacts reaching "emitted" status versus "rejected" or "superseded" as a percentage, computed over the trailing 30-day window
5. IF no agent_workflows exist within the configured time window, THEN THE Agent_Workflow_Monitor SHALL display an empty-state message indicating no workflow data is available for the selected period rather than showing zero-division metrics

### Requirement 8: Franchise Execution Compliance Per Site

**User Story:** As a branch_manager or central_operator, I want to see compliance status for each franchise site across all execution controls, so that I can identify sites that need attention.

#### Acceptance Criteria

1. THE Franchise_Compliance_Checker SHALL display a per-site compliance score as a numeric value from 0 to 100, calculated as the weighted average of four dimensions: (a) override health — percentage of active operational_override_requests that have NOT exceeded their effective_until date, weighted 25%; (b) training completion — percentage of training_verifications with verification_status = "passed" out of all required see_it, try_it, check_it steps for operators assigned to the site, weighted 25%; (c) certification validity — percentage of station_certifications with certification_status = "active" AND valid_until in the future out of all operator-station assignments at the site, weighted 25%; (d) dispatch compliance — percentage of dispatch_handover_events with handover_status = "handed_over" AND seal_check = "pass" AND final_temp_c within the delivery_profile threshold, out of all dispatch events for the site within the trailing 30 calendar days, weighted 25%
2. WHILE a user has governance role access (roles: central_operator, operations, qa_release, food_science, executive_owner, or admin in app_metadata.roles), THE Franchise_Compliance_Checker SHALL display compliance data for all sites in the system
3. WHILE a user has branch role access (roles: branch_manager or branch_operator in app_metadata.roles), THE Franchise_Compliance_Checker SHALL display compliance data only for sites matching the user JWT claim app_metadata.site_codes
4. IF any operational_override_request for a site has effective_until in the past but request_status remains "active", THEN THE Franchise_Compliance_Checker SHALL display that site with a visual warning indicator distinct from non-flagged sites, and include the count of expired-but-active overrides in the site compliance row
5. IF any station_certification for a site has valid_until in the past but certification_status remains "active", THEN THE Franchise_Compliance_Checker SHALL display that site with a visual warning indicator distinct from non-flagged sites, and include the count of expired-but-active certifications in the site compliance row
6. WHEN the Franchise_Compliance_Checker loads or refreshes, THE Franchise_Compliance_Checker SHALL compute all compliance scores using data no older than 5 minutes and SHALL display results within 3 seconds for up to 50 sites

### Requirement 9: Consistency Validation Rules Engine

**User Story:** As a knowledge_curator or schema_orchestrator, I want a configurable rules engine that validates consistency across layers, so that new consistency rules can be added without code changes.

#### Acceptance Criteria

1. THE Consistency_Validator SHALL support rule definitions in a declarative format (JSON or TypeScript configuration) specifying: source layer, target layer, comparison logic, severity level (one of "error", "warning", or "info"), and a human-readable rule description
2. THE Consistency_Validator SHALL support a maximum of 200 configured rules per validation run
3. WHEN a user triggers a consistency validation run, THE Consistency_Validator SHALL execute all configured rules and report results grouped by rule, with pass/fail/inconclusive status, severity level, affected entity identifiers, and a description of the mismatch for each failed check
4. THE Consistency_Validator SHALL include built-in rules for: knowledge_packages lifecycle status vs review_tasks completion status, release_projections active count per runtime_key (must be exactly 1), agent_definitions.is_active flag vs corresponding .github/agents/ file existence, and RPC function signatures vs their matching entries in the project documentation files under docs/
5. IF a consistency rule execution fails due to a query error or exceeds a 30-second timeout, THEN THE Consistency_Validator SHALL report the rule as "inconclusive" with the error detail and preserve the pass/fail results of all other rules that completed successfully
6. IF a rule definition file contains invalid syntax or references a non-existent layer, THEN THE Consistency_Validator SHALL reject the entire rule file at load time and report a validation error indicating which rule and field is malformed

### Requirement 10: DevOps and CI Layer Integration

**User Story:** As a release_qa_reviewer, I want the architecture review to incorporate CI pipeline status and test coverage signals, so that I can see the full picture of system health including build and deployment state.

#### Acceptance Criteria

1. WHEN the Architecture_Review_Dashboard loads or when 5 minutes have elapsed since the last fetch, THE Architecture_Review_Dashboard SHALL retrieve and display the CI pipeline status for the main branch from the most recent workflow run of each registered CI workflow, showing: build pass/fail, TypeScript type-check pass/fail, unit test pass rate as a percentage, and E2E test pass/fail per job
2. THE Architecture_Review_Dashboard SHALL display Playwright E2E test results grouped by feature domain (control-plane, runtime-smoke) with pass count, fail count, and skip count per domain, and SHALL indicate the workflow run timestamp for each result set
3. WHEN a CI pipeline run fails, THE Architecture_Review_Dashboard SHALL correlate the failure with affected Architecture_Layers by mapping each changed file path in the triggering commit to its owning Architecture_Layer using a maintained file-path-prefix-to-layer mapping configuration, and SHALL display the list of affected layers alongside the failure summary
4. THE Architecture_Review_Dashboard SHALL track migration deployment status by comparing the set of migration identifiers applied to each environment (local, staging, production) and SHALL flag environment drift when any environment is missing 1 or more migrations that have been applied to a higher environment (production > staging > local)
5. IF the Architecture_Review_Dashboard fails to retrieve CI pipeline data due to API unavailability or authentication failure, THEN THE Architecture_Review_Dashboard SHALL display the last successfully fetched CI status with a warning indicator showing the timestamp of last successful retrieval and an error message indicating the data source is unreachable
6. IF a CI workflow run has been in progress for longer than 30 minutes without completing, THEN THE Architecture_Review_Dashboard SHALL display that workflow with status "stalled" rather than "in progress"

### Requirement 11: Dashboard Access Control

**User Story:** As a security administrator, I want the architecture review dashboard to enforce role-based access consistent with the existing auth model, so that sensitive system health data is only visible to authorized users.

#### Acceptance Criteria

1. IF a user is not authenticated or their JWT does not contain a valid `app_metadata.roles` array with at least one governance role (central_operator, knowledge_curator, food_science, operations, finance, qa_release, executive_owner, admin), THEN THE Architecture_Review_Dashboard SHALL deny access to the full cross-layer view and redirect to the authentication page within 2 seconds without rendering any dashboard content
2. WHILE a user has branch_manager role without any governance role, THE Architecture_Review_Dashboard SHALL display only the Franchise Execution Compliance view filtered to the user's `app_metadata.site_codes` and the Layer Health Overview limited to aggregate health scores per layer, excluding per-component drift magnitude values and remediation recommendations
3. THE Architecture_Review_Dashboard SHALL enforce existing RLS policies when querying data from agent_workflows, agent_runs, agent_handoffs, agent_artifacts, release_projections, operational_override_requests, production_batches, batch_dispositions, review_tasks, and audit_events, by using the user's authenticated session token rather than bypassing security with service_role access
4. IF a user session expires or JWT claims change during an active dashboard session, THEN THE Architecture_Review_Dashboard SHALL re-evaluate access permissions within 30 seconds of token expiration, clear any cached cross-layer data from the client view, and redirect the user to the authentication page or the branch-scoped view matching their updated role without exposing previously authorized governance data
5. IF a user holds only branch_operator role without branch_manager or governance roles, THEN THE Architecture_Review_Dashboard SHALL deny access entirely and display an error indicating insufficient permissions to view the architecture review dashboard
