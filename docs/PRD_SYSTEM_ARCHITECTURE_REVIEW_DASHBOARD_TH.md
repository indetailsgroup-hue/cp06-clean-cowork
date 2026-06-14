---
type: prd
status: implementation-complete
version: v1.0
revision: r1
created: 2026-06-10
last_patched: 2026-06-10
parent_modules:
  - "A16 — Governance / Approval / Audit"
  - "C13 — Observability & Control Tower"
  - "D1 — Knowledge Base (consistency rule retrieval)"
supersedes: null
author: thai3 (orchestrator) + Kiro (implementation scribe)
scope: "System Architecture Review Dashboard — cross-layer health, drift, auth coverage, promotion, release readiness, workflows, compliance, consistency, CI integration"
master_table_ref: "[[PRD-Master-Table-v2.0]]"
v1_1_refs:
  - "M03 HACCP & CCP Governance (health signals for QA layer)"
  - "M14 Regulatory & Compliance (auth coverage → regulatory tables)"
  - "M16 Agent Ecosystem (workflow metrics, access control, agent orchestration layer)"
blueprints_touched:
  - "A — A16 (governance gate, approval audit, role/RLS)"
  - "C — C13 (observability, health monitoring, stuck-flow detection, CI correlation)"
  - "D — D1 (consistency rule definitions retrieval, documentation freshness)"
phase: "Phase 2 Growth (per Master Table v2.0 — C13 is Phase 2)"
wave: "Wave 2 Backlog"
priority: Must
tags: [prd, tcck, architecture-review, dashboard, observability, governance, c13, a16, d1, deep-prd]
implementation_status:
  total_tasks: 60
  completed: 60
  test_count: 213
  test_status: all-passing
evidence_source:
  - ".kiro/specs/system-architecture-review/requirements.md"
  - ".kiro/specs/system-architecture-review/design.md"
  - ".kiro/specs/system-architecture-review/tasks.md"
---

# 🏗 System Architecture Review Dashboard — Deep PRD

> **Feature-level deep PRD** สำหรับ System Architecture Review Dashboard  
> อยู่ภายใต้ Master Table v2.0 modules: **A16 Governance** · **C13 Observability & Control Tower** · **D1 Knowledge Base**  
> Implementation status: **✅ Complete** (60/60 tasks, 213 tests passing)

> **Lifecycle status:** `implementation-complete` — code landed, tests passing, feature-flag gated for progressive rollout.

---

## 📍 Position in Master Table v2.0

```
PRD Master Table v2.0 (platform-level, 55 modules)
├── Blueprint A — Core Operations ERP
│   └── A16 Governance / Approval / Audit ← access control, audit trail, role/RLS
├── Blueprint C — Integration & Scale
│   └── C13 Observability & Control Tower ← health monitoring, drift, CI correlation
├── Blueprint D — Shared Platform
│   └── D1 Knowledge Base ← consistency rules, documentation freshness
│
└── THIS DOCUMENT (deep PRD)
    └── System Architecture Review Dashboard
        ├── 11 Requirements (acceptance criteria)
        ├── Technical Design (interfaces, components, data models)
        ├── 18 Correctness Properties (PBT)
        ├── 60 Implementation Tasks
        └── 213 Tests (unit + PBT + integration + E2E)
```

### Crosswalk to Master Table v2.0

| Master Table Module | What this feature inherits | Classification |
|---|---|---|
| **A16** Governance / Approval / Audit | Role-based access control, JWT claim validation, session expiry handling, audit events for dashboard access | `reuse` |
| **C13** Observability & Control Tower | Layer health monitoring, stuck-flow detection (stalled workflows), CI failure correlation, proactive alerting | `reuse` + `extend` |
| **D1** Knowledge Base (Shared) | Consistency rule definitions, documentation freshness signals, knowledge_packages lifecycle checks | `consume` |
| **C12** Security & Access Federation | JWT/RLS enforcement, governance role scoping, branch site filtering | `reuse` |
| **C5** Event Bus / Event Contracts | Health status change events, drift detection triggers | `consume` |

### Crosswalk to v1.1 (food-science vertical)

| v1.1 Module | Relationship | Notes |
|---|---|---|
| **M03** HACCP & CCP Governance | Health signals from QA layer include CCP monitoring pass rates | `consume` |
| **M14** Regulatory & Compliance | Auth coverage analysis includes regulatory tables in RLS scan | `consume` |
| **M16** Agent Ecosystem | Workflow metrics from agent orchestration; R-02 guardrail check on dashboard AI assistance | `consume` + `reuse` |

---

## 1. บทสรุปผู้บริหาร (Executive Summary)

**System Architecture Review Dashboard** คือ "Control Tower" สำหรับ governance roles ของระบบ TCCK — ให้การมองเห็นแบบ real-time ข้ามทั้ง 10 architecture layers จากหน้าจอเดียว

Dashboard นี้ตอบ 9 คำถามหลักของทีม governance:

| # | คำถาม | Module ที่ตอบ |
|---|---|---|
| 1 | ระบบสุขภาพดีไหม? | Layer Health Overview |
| 2 | Layers เชื่อมกันอย่างไร? | Dependency Graph |
| 3 | มี drift ระหว่าง layers ไหม? | Drift Detection |
| 4 | Auth/RLS ครอบคลุมครบไหม? | Auth Coverage Analyzer |
| 5 | Artifact promotions ติดตรงไหน? | Promotion Boundary Tracker |
| 6 | พร้อม release ไหม? | Release Readiness Aggregator |
| 7 | Agent workflows มีประสิทธิภาพไหม? | Workflow Monitor |
| 8 | แต่ละสาขา comply ไหม? | Franchise Compliance |
| 9 | CI/CD สถานะเป็นยังไง? | CI Integration |

---

## 2. ปัญหาและโอกาส (Problem Statement)

### ปัญหาที่แก้ไข

ระบบ TCCK มี 10 architecture layers ที่เชื่อมโยงกันซับซ้อน ปัจจุบัน governance roles ต้อง:

1. **เข้าหลายหน้าจอ** เพื่อตรวจสอบสถานะแต่ละ layer
2. **ตรวจจับ drift ด้วยมือ** — ความไม่สอดคล้องถูกค้นพบหลังเกิดปัญหาแล้ว
3. **รวบรวมข้อมูล release readiness จากหลายแหล่ง** ด้วยมือ
4. **ตรวจ auth gaps ไม่ครบ** — tables/RPCs ใหม่อาจไม่มี RLS/guards
5. **รอรายงาน compliance แบบ batch** — ไม่เรียลไทม์

### เป้าหมาย

ลดเวลาตรวจสอบจาก "เข้าหลายที่" → "ดูจากหน้าจอเดียวภายใน 5 วินาที" + automated alerting

### Business Value (aligned with Master Table KPIs)

| Master Table KPI | Dashboard Contribution |
|---|---|
| C13: MTTD (Mean Time to Detect) | Health polling 30s + drift detection = ลด MTTD จากชั่วโมงเป็นวินาที |
| C13: MTTR (Mean Time to Recover) | Failure correlation → affected layers → targeted fix |
| C13: stuck-order count | Stalled workflow detection (>30min) surfaces stuck orders |
| A16: approval cycle time | Auth coverage gaps flagged proactively |
| A16: audit completeness % | Full audit trail of dashboard access + role checks |

---

## 3. ผู้ใช้เป้าหมาย (Target Users)

### Primary Users — Full Dashboard Access (Governance Roles)

| Role | ความต้องการหลัก | Master Table Module |
|---|---|---|
| `qa_release` | Release readiness, drift, CI status | A16 |
| `executive_owner` | Health overview, go/no-go decisions | A16 |
| `knowledge_curator` | Consistency rules, promotion pipelines | D1 |
| `admin` | Full system overview, access verification | C12 |
| `operations` | Franchise compliance, workflow efficiency | A16 |
| `central_operator` | Cross-site compliance comparison | A16 |
| `food_science` | Quality evidence layer health | v1.1 M03/M06 |
| `finance` | Release risk assessment | A15 |

### Secondary Users — Limited Access

| Role | สิ่งที่เห็น | เหตุผล |
|---|---|---|
| `branch_manager` | Franchise compliance (เฉพาะ site ตัวเอง) + Health aggregate | C12 site_codes filtering |

### Denied Users

| Role | ผลลัพธ์ | เหตุผล |
|---|---|---|
| `branch_operator` | Access denied | ไม่มี governance scope |
| Unauthenticated | Redirect to auth page (<2s) | C12 enforcement |

---

## 4. 10 Architecture Layers

| # | Layer ID | ชื่อ | Master Table Coverage |
|---|---|---|---|
| 1 | `governance_authoring` | Governance/Authoring | A16, D1 |
| 2 | `knowledge_package` | Knowledge Package | D1 |
| 3 | `review_approval` | Review/Approval | A16 |
| 4 | `release_projection` | Release Projection | A16 |
| 5 | `runtime_operator` | Runtime/Operator Surfaces | B1..B22 (runtime) |
| 6 | `quality_evidence` | Quality Evidence | A13, v1.1 M03/M06 |
| 7 | `franchise_execution` | Franchise Execution | A1, A7, A12 |
| 8 | `agent_orchestration` | Agent Orchestration | v1.1 M16, C11 |
| 9 | `external_brain` | External Brain (Obsidian) | D1 |
| 10 | `master_data` | Master Data / DevOps/CI | A2, C13 |

---

## 5. Functional Requirements (11 Modules)

### 5.1 Layer Health Overview

**Master Table alignment:** C13 Observability & Control Tower (health boards)

**User Story:** As a governance role user, I want to see real-time health status of all 10 architecture layers in a single dashboard.

**Acceptance Criteria:**

1. Load health status for all 10 layers within 5 seconds — display `healthy` / `warning` / `critical` / `unknown`
2. Auto-refresh within 30 seconds on status change without full page reload
3. Compute health using worst-case severity across 4 signals:

| Signal | Healthy | Warning | Critical |
|---|---|---|---|
| RLS Coverage | ≥ 90% | 70–89% | < 70% |
| Workflow Failure Rate | ≤ 5% | 6–15% | > 15% |
| Release Projection Age | ≤ 7 days | 8–14 days | > 14 days |
| Schema Migration Delta | 0 | 1–2 | > 2 |

4. Display "unknown" + last successful check timestamp on fetch failure
5. Apply worst-case severity rule: critical > warning > healthy

### 5.2 Cross-Layer Dependency Visualization

**Master Table alignment:** C1 Domain Ownership Model (integration boundaries)

**User Story:** As a schema_orchestrator or system_orchestrator, I want to visualize how architecture layers depend on each other.

**Acceptance Criteria:**

1. Display 10 nodes + directed edges showing data flow and dependencies
2. Node click → highlight upstream/downstream within 500ms
3. Edge hover → tooltip within 300ms showing dependency type + up to 5 entity names
4. Promotion boundary edges: dashed line + distinct color
5. Display "no upstream" / "no downstream" labels when appropriate
6. Error fallback: error message + retain previous graph state

**Dependency Types:** `data_flow` · `auth_dependency` · `release_gate` · `promotion_boundary`

### 5.3 Drift Detection Between Layers

**Master Table alignment:** C13 (stuck-flow detection) + A16 (audit completeness)

**User Story:** As a release_qa_reviewer, I want the system to automatically detect inconsistencies between layers.

**Comparisons performed:**
1. Schema migrations ↔ Documentation references
2. JWT claim keys ↔ RPC guard implementations
3. Agent definitions registry ↔ `.agent.md` files
4. Active release projections ↔ Runtime reference data

**Severity Classification:**
- `critical` — drift affects RPC guard / RLS enforcement
- `warning` — drift affects runtime data availability
- `info` — drift affects documentation only

**Output per finding:** source layer, target layer, entity ID, drift type (`missing_in_target` / `missing_in_source` / `value_mismatch`), severity, description (≤ 200 chars)

**Error handling:** Skip unavailable source + include warning finding + continue processing

### 5.4 Auth and RLS Coverage Analysis

**Master Table alignment:** C12 Security & Access Federation + A16 Governance

**User Story:** As a security-focused governance user, I want to verify all tables/RPCs have appropriate RLS policies and auth guards.

**Capabilities:**
- Enumerate public schema tables → RLS enabled + policy count per operation (SELECT/INSERT/UPDATE/DELETE)
- Check security definer functions → canonical claim path references (`app_metadata.roles`, `.site_codes`, `.capabilities`)
- Cross-reference 10 canonical roles against RLS policies → identify gaps
- Detect new tables from migrations without RLS (critical gap)
- Support allowlist for intentionally unprotected tables
- Complete within 30 seconds for ≤ 100 tables + 50 functions

**10 Canonical Roles:** `branch_operator` · `branch_manager` · `central_operator` · `knowledge_curator` · `food_science` · `operations` · `finance` · `qa_release` · `executive_owner` · `admin`

### 5.5 Promotion Boundary and Data Flow Tracking

**Master Table alignment:** Agent Orchestration (v1.1 M16) — artifact promotion pipelines

**User Story:** As a knowledge_curator, I want to track which agent outputs have been promoted to business tables.

**Capabilities:**
- Display artifact counts per status: `proposed` · `attached` · `approved` · `rejected` · `superseded` · `emitted`
- Show full/partial promotion path per artifact
- Visualize boundary: agent_artifacts → dispatcher RPCs → business tables
- Compute average time-to-promotion per artifact_type (30-day window, ≥ 3 samples required)
- Render within 3 seconds for ≤ 10,000 artifacts

**Target business tables:** `operational_override_requests` · `training_verifications` · `dispatch_handover_events` · `knowledge_packages` · `review_tasks` · `release_projections`

### 5.6 Release Readiness Across Layers

**Master Table alignment:** A16 (release-qa gate equivalent from v1.1 M16)

**User Story:** As a qa_release or executive_owner, I want consolidated release readiness for go/no-go decisions.

**Readiness Score (0–100) per layer from:**
- Schema migration consistency (zero conflicts = full)
- RLS coverage % (tables with RLS / total public tables)
- Agent workflow completion rate (7-day window)
- Documentation freshness (updated within 30 days of related migration)
- Test pass rate (latest CI run)

**Critical Cap Rule:** Any layer with critical blocking issue → overall score capped at 70

**Recommendation Classification:**

| Overall Score | Critical Issues | Recommendation |
|---|---|---|
| ≥ 90 | 0 | `go` |
| 70–89 | 0 | `conditional` |
| < 70 | any | `no-go` |
| any | > 0 | `no-go` |

**Critical Blocking Issues:** RLS < 80% · workflow completion < 60% · test pass < 70% · unresolved migration conflict

### 5.7 Agent Workflow Efficiency Monitoring

**Master Table alignment:** v1.1 M16 (Agent Ecosystem) + C13 (stuck-flow detection)

**Metrics (7-day trailing window):**
- Average run duration per agent_key (minutes, 1 decimal)
- Handoff acceptance rate (%)
- Failure rate by error_summary category
- Human escalation frequency (%)

**Bottleneck Detection:** runs in `blocked`/`awaiting_human_input` > configurable threshold (default 24h, range 1–168h)

**Failure Chain View:** error_summary + failed agent_key + run_sequence + handoff chain

**Artifact Promotion Success Rate:** per agent_key (30-day): emitted / (rejected + superseded) %

### 5.8 Franchise Execution Compliance Per Site

**Master Table alignment:** A1 (topology) + A7 (branch execution) + A12 (replenishment) + C12 (RLS realm)

**Compliance Score (0–100) = 4 equally weighted dimensions:**

| Dimension | Weight | Source |
|---|---|---|
| Override Health | 25% | % active overrides not expired |
| Training Completion | 25% | % training_verifications passed |
| Certification Validity | 25% | % station_certifications active + valid |
| Dispatch Compliance | 25% | % dispatch events (handed_over + seal pass + temp OK, 30 days) |

**Access Control:**
- Governance roles → all sites
- Branch roles → only sites matching `app_metadata.site_codes`

**Warning indicators:** expired-but-active overrides and certifications

**Performance:** Display within 3 seconds for ≤ 50 sites

### 5.9 Consistency Validation Rules Engine

**Master Table alignment:** D1 (rule definitions as retrievable knowledge) + C13 (validation monitoring)

**Rule format:** JSON/TypeScript declarative config — source layer, target layer, comparison logic, severity (`error`/`warning`/`info`), description

**Built-in rules:**
1. `knowledge_packages` lifecycle vs `review_tasks` completion status
2. Active `release_projections` count per `runtime_key` = exactly 1
3. `agent_definitions.is_active` vs `.github/agents/` file existence
4. RPC function signatures vs docs/ references

**Limits:** max 200 rules per validation run

**Error handling:** Rule timeout (>30s) → `inconclusive` + continue · Invalid rule file → reject at load + report malformed field

### 5.10 DevOps and CI Layer Integration

**Master Table alignment:** C13 Observability & Control Tower (CI health boards)

**Displays:**
- Build pass/fail, TypeScript type-check, unit test pass rate %, E2E per job
- E2E results grouped by feature domain (pass/fail/skip)
- Migration environment drift (local vs staging vs production)
- Stalled workflows (>30min) → "stalled" status
- Failure correlation → map changed files → affected architecture layers

**Auto-refresh:** every 5 minutes

**Error fallback:** API unavailable → last cached + warning indicator

### 5.11 Dashboard Access Control

**Master Table alignment:** C12 Security & Access Federation + A16 Governance

| Condition | Result |
|---|---|
| Governance role in JWT | Full dashboard access (all 10 modules) |
| `branch_manager` only | Limited: Compliance (filtered) + Health aggregate |
| `branch_operator` only | Access denied |
| No valid JWT | Redirect to auth page (< 2s) |
| Session expired | Re-evaluate within 30s, clear cached data, redirect |

**Security principles:**
- Use authenticated session token (never service_role)
- Leverage existing RLS policies for all data queries
- Auto-clear cross-layer data on JWT expiry/change

---

## 6. Non-Functional Requirements

### 6.1 Performance Targets

| Metric | Target | Measurement |
|---|---|---|
| Initial dashboard load | < 5 seconds | Time to first meaningful paint (all 10 health cards visible) |
| Health status refresh | 30-second polling | Interval between successive health RPC calls |
| CI data refresh | 5-minute polling | Interval between GitHub API fetches |
| Auth coverage analysis | < 30s | Trigger to results render for 100 tables + 50 functions |
| Promotion boundary render | < 3s | Page load to full artifact table for 10,000 artifacts |
| Franchise compliance render | < 3s | Page load to site table for 50 sites |
| Node highlight response | < 500ms | Click to visual highlight completion |
| Edge tooltip response | < 300ms | Hover to tooltip visible |
| Dependency graph render | < 2s | Data received to SVG rendered (10 nodes + edges) |

### 6.2 Reliability & Error Handling

| Scenario | Behavior | Recovery |
|---|---|---|
| Supabase RPC timeout (>15s) | Display last cached data + staleness warning | Auto-retry on next polling cycle |
| Layer health fetch failure | Status "unknown" + last check timestamp | Manual refresh or wait for next 30s poll |
| Drift source file missing | Skip layer + warning finding + continue others | User resolves missing file, re-runs |
| Auth coverage query error | Display partial results + error indicator | Retry button available |
| Consistency rule timeout (>30s) | Mark rule "inconclusive" + continue others | Re-run specific rule manually |
| GitHub API unavailable | Display last cached CI status + warning | Restore on next 5min poll |
| JWT expired mid-session | Re-evaluate access ≤30s + redirect if needed | User re-authenticates |
| Invalid rule file syntax | Reject at load time + specific field error | User corrects file, reloads |
| Promotion data empty | Display zero counts + empty state message | Normal state, no recovery needed |
| CI workflow stalled (>30min) | Display "stalled" instead of "in_progress" | SRE investigates workflow |

### 6.3 Security Requirements

| Requirement | Implementation | Master Table Ref |
|---|---|---|
| RLS-enforced queries | All RPCs use authenticated session token | C12 |
| No service_role bypass | Backend service never uses service_role key | C12 |
| Role-based module visibility | Access gate checks JWT claims before render | A16 |
| Session invalidation | Auto-clear cached data on token expiry | C12 |
| Audit trail | Dashboard access logged via existing audit_events | A16 |
| Feature-flag gated | Progressive rollout via feature flag | C11 |

### 6.4 Scalability Considerations

| Concern | Current Design | Scale Path (per C11) |
|---|---|---|
| RPC load from polling | 30s health + 5min CI = ~2 RPC/min/user | Add server-side event push if >100 concurrent users |
| Large schema scan | 100 tables + 50 RPCs within 30s | Materialized view + incremental update |
| Artifact volume | 10,000 artifacts within 3s render | Virtual scrolling + pagination |
| Multi-site compliance | 50 sites within 3s | Pre-computed scores in materialized view |
| Consistency rules | 200 rules max per run | Parallel execution with worker pool |

### 6.5 Observability (Meta — dashboard monitoring itself)

| Signal | How Monitored | Alert Threshold |
|---|---|---|
| Dashboard load time | Client-side timing → C13 metrics | > 10s |
| RPC error rate | Supabase function logs → C13 | > 5% in 5min window |
| Polling failures | Redux error state → client log | 3 consecutive failures |
| Access denial rate | Audit events → C13 alert rule | Spike > 10 denials/min |

---

## 7. Technical Architecture

### 7.1 Tech Stack

| Layer | Technology | Master Table Ref |
|---|---|---|
| Frontend | React + Vite + TypeScript | Runtime surfaces pattern |
| State Management | Redux Toolkit (slice pattern) | App convention |
| Backend | Supabase (RPCs + RLS + views) | C4, C12 |
| Charts | Recharts | — |
| Schema Validation | Zod | — |
| Testing: Unit/PBT | Vitest + fast-check | C13 (quality evidence) |
| Testing: E2E | Playwright | C13 |
| CI Integration | GitHub Actions API | C13 |

### 7.2 Architecture Layers (Implementation)

```
┌─────────────────────────────────────────────────────────────┐
│  UI Components (30+ React components)                        │
│  ├── ArchReviewAccessGate (C12 enforcement)                  │
│  ├── 10 Panel components (one per dashboard module)          │
│  └── Shared: cards, charts, tables, tooltips                 │
├─────────────────────────────────────────────────────────────┤
│  Redux Toolkit Store (architectureReviewStore.ts)            │
│  ├── 10 async thunks (one per data source)                   │
│  ├── Loading / error / lastRefreshedAt per module            │
│  └── Polling orchestration (30s health, 5min CI)             │
├─────────────────────────────────────────────────────────────┤
│  Pure Computation Functions (10 modules in computations/)    │
│  ├── healthComputation.ts                                    │
│  ├── driftDetection.ts                                       │
│  ├── authCoverage.ts                                         │
│  ├── promotionBoundary.ts                                    │
│  ├── releaseReadiness.ts                                     │
│  ├── workflowMetrics.ts                                      │
│  ├── franchiseCompliance.ts                                  │
│  ├── consistencyValidator.ts                                 │
│  ├── ciIntegration.ts                                        │
│  └── accessControl.ts                                        │
├─────────────────────────────────────────────────────────────┤
│  Backend Service (architectureReviewBackend.ts)              │
│  ├── Supabase RPC calls with 15s timeout                     │
│  ├── Retry logic for transient failures                      │
│  └── Cached data fallback on timeout                         │
├─────────────────────────────────────────────────────────────┤
│  Supabase (8 new RPCs + existing RLS policies)              │
│  ├── get_architecture_layer_health()                         │
│  ├── get_drift_report()                                      │
│  ├── get_auth_coverage_report()                              │
│  ├── get_promotion_boundary_snapshot()                       │
│  ├── get_release_readiness_signals()                         │
│  ├── get_agent_workflow_metrics(window_days)                  │
│  ├── get_site_compliance_scores(site_filter)                 │
│  └── get_migration_environment_status()                      │
└─────────────────────────────────────────────────────────────┘
```

### 7.3 Design Decisions

| Decision | Rationale | Alternative Considered | Why Rejected |
|---|---|---|---|
| Supabase RPC + Views | Leverage existing RLS + reduce client exposure | Direct table queries | Would bypass RLS or require complex client-side joins |
| Pure computation functions | Testable with PBT, no mocking needed | Compute in Redux reducer | Harder to test, mixed concerns |
| Redux Toolkit slice | Consistent with app patterns | React Query / SWR | Team already uses Redux; switching adds migration cost |
| Feature-flag gated | Progressive rollout | Direct deployment | Risk of exposing unfinished dashboard to all users |
| Polling (30s/5min) | Balance freshness vs server load | WebSocket / Realtime | Overhead for 10+ concurrent data streams; polling adequate for governance dashboard |
| fast-check for PBT | Strong ecosystem, Vitest integration | jqwik / Hypothesis | TypeScript-native; no polyglot tooling needed |
| Zod for rule validation | Runtime + static type inference | Yup / Joi | Zod generates TS types; already in project deps |

### 7.4 API Contracts (Supabase RPCs)

| RPC | Input | Output | Access | Timeout |
|---|---|---|---|---|
| `get_architecture_layer_health()` | none | `LayerHealth[]` | Governance roles | 15s |
| `get_drift_report()` | none | `DriftReport` | Governance roles | 15s |
| `get_auth_coverage_report()` | none | `AuthCoverageReport` | Governance roles | 30s |
| `get_promotion_boundary_snapshot()` | none | `PromotionBoundarySnapshot` | Governance roles | 15s |
| `get_release_readiness_signals()` | none | `ReleaseReadinessReport[]` | Governance roles | 15s |
| `get_agent_workflow_metrics(window_days int)` | `window_days` (default 7) | `AgentWorkflowMetrics[]` | Governance roles | 15s |
| `get_site_compliance_scores(site_filter text[])` | `site_filter` (null = all) | `SiteComplianceScore[]` | Governance + Branch (filtered) | 15s |
| `get_migration_environment_status()` | none | `MigrationEnvironmentStatus[]` | Governance roles | 15s |

### 7.5 Data Model (Core TypeScript Interfaces)

```typescript
// ===== Layer Health =====
type ArchitectureLayerId = 'governance_authoring' | 'knowledge_package' | 'review_approval'
  | 'release_projection' | 'runtime_operator' | 'quality_evidence' | 'franchise_execution'
  | 'agent_orchestration' | 'external_brain' | 'master_data';

type LayerHealthStatus = 'healthy' | 'warning' | 'critical' | 'unknown';

interface LayerHealth {
  layerId: ArchitectureLayerId;
  status: LayerHealthStatus;
  signals: { rlsCoveragePercent: number | null; agentWorkflowFailureRate: number | null;
    releaseProjectionDaysSinceUpdate: number | null; schemaMigrationDelta: number | null; };
  lastCheckedAt: string;
}

// ===== Drift =====
type DriftType = 'missing_in_target' | 'missing_in_source' | 'value_mismatch';
type DriftSeverity = 'critical' | 'warning' | 'info';

interface DriftFinding {
  sourceLayer: ArchitectureLayerId; targetLayer: ArchitectureLayerId;
  entityId: string; driftType: DriftType; severity: DriftSeverity;
  description: string; // max 200 chars
}

// ===== Auth Coverage =====
interface AuthCoverageReport {
  analyzedAt: string; totalTableCount: number; totalRpcCount: number;
  unguardedTables: TableCoverage[]; unguardedRpcs: RpcCoverage[];
  uncoveredRoleTableCombinations: RoleCoverageGap[];
  criticalGaps: { tableName: string; migrationFile: string }[];
  allowlistedTables: TableCoverage[];
}

// ===== Release Readiness =====
type ReadinessRecommendation = 'go' | 'conditional' | 'no-go';

interface ReleaseReadinessReport {
  projectionId: string; runtimeKey: string; releaseStatus: string;
  overallScore: number; // 0-100, capped at 70 if any critical
  recommendation: ReadinessRecommendation;
  layers: LayerReadinessScore[]; prerequisites: ReleasePrerequisiteCheck[];
  isIncomplete: boolean;
}

// ===== Franchise Compliance =====
interface SiteComplianceScore {
  siteCode: string; overallScore: number; // 0-100
  dimensions: { overrideHealth: number; trainingCompletion: number;
    certificationValidity: number; dispatchCompliance: number; };
  expiredActiveOverrides: number; expiredActiveCertifications: number;
  hasWarning: boolean;
}

// ===== Dashboard State =====
interface ArchitectureReviewState {
  layerHealth: LayerHealth[]; dependencyGraph: DependencyGraph | null;
  driftReport: DriftReport | null; authCoverage: AuthCoverageReport | null;
  promotionBoundary: PromotionBoundarySnapshot | null;
  releaseReadiness: ReleaseReadinessReport[]; workflowMetrics: AgentWorkflowMetrics[];
  workflowFailures: WorkflowFailureDetail[]; siteCompliance: SiteComplianceScore[];
  consistencyResults: ConsistencyRuleResult[]; ciStatus: CIPipelineStatus | null;
  migrationStatus: MigrationEnvironmentStatus[];
  loading: Record<string, boolean>; errors: Record<string, string | null>;
  lastRefreshedAt: Record<string, string>;
}
```

---

## 8. Correctness Properties (18 Formal Properties)

ระบบนี้ออกแบบด้วย formal correctness properties ตรวจสอบด้วย Property-Based Testing (fast-check, ≥100 iterations per property):

| # | Property | ตรวจสอบ | Validates Requirements | Master Table Ref |
|---|---|---|---|---|
| 1 | Health Status Worst-Case Severity | ใช้ status ที่ severe ที่สุดจากทุก signals | 1.3, 1.5 | C13 health |
| 2 | Drift Set Comparison Correctness | Symmetric difference ถูกต้อง ไม่มี false positive/negative | 3.1–3.4 | C13 drift |
| 3 | Drift Severity Classification | Auth→critical, Runtime→warning, Docs→info | 3.5 | C13 |
| 4 | Auth Coverage Detection | ตรวจจับ functions ไม่มี role guard ได้ครบ | 4.2–4.4 | C12 |
| 5 | Allowlist Exclusion | Allowlisted tables ไม่ปรากฏใน unguarded findings | 4.6 | C12 |
| 6 | Artifact Status Grouping | Sum of groups = total artifacts | 5.1 | v1.1 M16 |
| 7 | Time-to-Promotion Average | Arithmetic mean ถูกต้อง, null ถ้า <3 samples | 5.6, 5.7 | v1.1 M16 |
| 8 | Release Readiness Critical Cap | Overall score cap ที่ 70 เมื่อมี critical issue | 6.1, 6.3 | A16 |
| 9 | Go/No-Go Classification | ≥90+0critical=go, 70-89=conditional, <70=no-go | 6.6 | A16 |
| 10 | Workflow Metrics + Bottleneck | Threshold detection + mean duration ถูกต้อง | 7.1, 7.2, 7.4 | v1.1 M16 |
| 11 | Franchise Compliance Weighted Score | 4 dimensions × 25% = [0,100] | 8.1 | A1/A7 |
| 12 | Site Visibility by Role | Governance=all, Branch=site_codes only | 8.2, 8.3 | C12 |
| 13 | Expired-but-Active Detection | Flag ทุก resource ที่ expired แต่ยัง active | 8.4, 8.5 | A7 |
| 14 | Rule Definition Validation | Validate required fields + reject malformed | 9.1, 9.6 | D1 |
| 15 | Rule Execution Completeness | K pass/fail + (N-K) inconclusive = N total | 9.3, 9.5 | D1 |
| 16 | File Path to Layer Mapping | Longest-prefix match, null if no match | 10.3 | C13 |
| 17 | Environment Migration Drift | Flag env missing migrations from higher env | 10.4 | C13 |
| 18 | Access Control by Role | Governance=full, branch_manager=limited, operator=denied | 11.1, 11.2, 11.5 | C12/A16 |

---

## 9. Component Structure (Full File Tree)

```
src/features/architecture-review/
├── types.ts                              ← TypeScript interfaces (all domain types)
├── constants.ts                          ← Layer IDs, thresholds, polling intervals, canonical roles
├── layerMapping.ts                       ← File path → layer mapping config (C13 correlation)
├── consistencyRules.ts                   ← Zod schemas + built-in rules (D1 retrieval)
├── architectureReviewBackend.ts          ← Supabase RPC service (C4 command pattern)
├── architectureReviewStore.ts            ← Redux Toolkit slice (10 thunks + state)
│
├── computations/
│   ├── healthComputation.ts              ← Property 1: worst-case severity
│   ├── driftDetection.ts                 ← Properties 2-3: set comparison + severity
│   ├── authCoverage.ts                   ← Properties 4-5: guard detection + allowlist
│   ├── promotionBoundary.ts              ← Properties 6-7: grouping + time-to-promotion
│   ├── releaseReadiness.ts               ← Properties 8-9: critical cap + go/no-go
│   ├── workflowMetrics.ts                ← Property 10: bottleneck detection
│   ├── franchiseCompliance.ts            ← Properties 11-13: weighted score + visibility + expiry
│   ├── consistencyValidator.ts           ← Properties 14-15: validation + execution completeness
│   ├── ciIntegration.ts                  ← Properties 16-17: file mapping + migration drift
│   └── accessControl.ts                  ← Property 18: role-based access
│
├── components/
│   ├── ArchitectureReviewTab.tsx          ← Main container (polling orchestration)
│   ├── ArchReviewAccessGate.tsx           ← C12 role gate implementation
│   ├── LayerHealthOverview.tsx            ← 10-layer health grid
│   ├── LayerHealthCard.tsx                ← Individual layer status card
│   ├── DependencyGraphPanel.tsx           ← Graph container
│   ├── DependencyGraphCanvas.tsx          ← SVG rendering (10 nodes + edges)
│   ├── DriftDetectionPanel.tsx            ← Drift findings container
│   ├── DriftFindingsList.tsx              ← Severity-filtered list + detail drawer
│   ├── AuthCoveragePanel.tsx              ← Auth analysis container
│   ├── TableCoverageGrid.tsx              ← RLS status per table
│   ├── RpcGuardList.tsx                   ← Guard status per function
│   ├── CoverageGapAlerts.tsx              ← Critical gap alerts
│   ├── PromotionBoundaryPanel.tsx         ← Artifact promotion container
│   ├── ArtifactStatusSummary.tsx          ← Counts per status
│   ├── PromotionPathView.tsx              ← Full/partial path display
│   ├── TimeToPromotionChart.tsx           ← Recharts time chart
│   ├── ReleaseReadinessPanel.tsx          ← Release readiness container
│   ├── ReadinessScoreCard.tsx             ← Per-layer score
│   ├── GoNoGoRecommendation.tsx           ← go/conditional/no-go display
│   ├── BlockingIssuesList.tsx             ← Max 50 issues per layer
│   ├── AgentWorkflowMonitorPanel.tsx      ← Workflow container
│   ├── WorkflowMetricsCards.tsx           ← Per-agent metrics
│   ├── BottleneckAlerts.tsx               ← Configurable threshold (1-168h)
│   ├── FailureChainView.tsx              ← Handoff chain on failure
│   ├── FranchiseCompliancePanel.tsx       ← Compliance container
│   ├── SiteComplianceTable.tsx            ← Per-site scores
│   ├── ComplianceDimensionBreakdown.tsx   ← 4 weighted dimensions
│   ├── ExpiredResourceAlerts.tsx          ← Warning indicators
│   ├── ConsistencyValidatorPanel.tsx      ← Rules engine container
│   ├── RuleConfigEditor.tsx               ← Rule management
│   ├── ValidationResultsList.tsx          ← Pass/fail/inconclusive grouped
│   ├── CIStatusPanel.tsx                  ← CI container
│   ├── PipelineStatusCards.tsx            ← Build/typecheck/test status
│   ├── TestResultsDomainGrid.tsx          ← Feature domain grouping
│   └── MigrationDriftIndicator.tsx        ← Environment comparison
│
└── __tests__/
    ├── healthComputation.property.test.ts
    ├── driftDetection.property.test.ts
    ├── authCoverage.property.test.ts
    ├── promotionBoundary.property.test.ts
    ├── releaseReadiness.property.test.ts
    ├── workflowMetrics.property.test.ts
    ├── franchiseCompliance.property.test.ts
    ├── consistencyValidator.property.test.ts
    ├── ciIntegration.property.test.ts
    ├── accessControl.property.test.ts
    ├── architectureReviewStore.test.ts     ← 54 unit tests
    └── integration.test.ts                 ← 14 integration tests

e2e/
└── architectureReview.spec.ts              ← 5 E2E tests (Playwright)

supabase/migrations/
└── *_architecture_review_rpcs.sql          ← 8 RPC functions + RLS
```

---

## 10. Testing Strategy

### 10.1 Test Pyramid

```
              ╭───────────────────╮
              │  E2E (5 tests)     │  ← Playwright: role access, health, drift
              ╰────────┬──────────╯
          ╭────────────┴────────────╮
          │  Integration (14 tests)  │  ← Backend → Store → Component data flow
          ╰────────────┬────────────╯
     ╭─────────────────┴─────────────────╮
     │  Unit + Property (194 tests)       │  ← 18 PBT properties + Redux store
     ╰───────────────────────────────────╯
```

**Total: 213 tests — ALL PASSING ✅**

### 10.2 Test Breakdown

| Category | Files | Tests | Tool | Coverage Focus |
|---|---|---|---|---|
| Property-Based | 10 | ~130 | Vitest + fast-check | 18 formal properties, ≥100 iterations each |
| Redux Store Unit | 1 | 54 | Vitest | Thunk state transitions, error handling |
| Integration | 1 | 14 | Vitest | Backend mock → store → component render |
| E2E | 1 | 5 | Playwright | Role access, health display, drift trigger |

### 10.3 Test Principles

- **Pure computation functions** separated from UI/backend → testable via PBT without mocks
- **Property-based testing** generates arbitrary inputs (≥100 iterations) → discovers edge cases humans miss
- **Integration tests** mock Supabase backend → verify full data flow through Redux → component
- **E2E tests** verify user-facing behavior: role access control, health indicator rendering, drift detection UI

### 10.4 Quality Metrics

| Metric | Target | Actual |
|---|---|---|
| All tests passing | ✅ | ✅ (213/213) |
| PBT minimum iterations | ≥ 100 per property | ✅ |
| Critical path coverage | Health + Access Control + Drift | ✅ |
| E2E role scenarios | governance + branch_manager + branch_operator | ✅ |

---

## 11. Deployment & Rollout Strategy

### 11.1 Feature Flag Gate

```typescript
// Feature flag: architecture_review_dashboard
// Controlled via existing feature flag system
if (!featureFlags.architecture_review_dashboard) {
  return null; // Tab not rendered
}
```

### 11.2 Progressive Rollout Plan

| Phase | Audience | Duration | Success Criteria |
|---|---|---|---|
| Phase A | `admin` + `qa_release` (internal QA) | 1 week | Zero critical bugs, <5s load time |
| Phase B | All governance roles | 2 weeks | Error rate <1%, user feedback positive |
| Phase C | `branch_manager` limited view | 1 week | Compliance view accurate vs manual audit |
| Phase D | General availability (flag removed) | — | Stable for 30 days |

### 11.3 Rollback Strategy

| Trigger | Action | Impact |
|---|---|---|
| Critical bug in production | Disable feature flag | Tab disappears, zero user impact |
| Performance degradation (>10s load) | Disable flag + investigate RPCs | No data loss, cached state discarded |
| Security vulnerability (data leak) | Immediate flag disable + audit | Clear all client-side cached data |
| RPC failure cascade | Circuit breaker in backend service | Graceful degradation to cached data |

### 11.4 Monitoring Post-Deploy (via C13)

| Signal | Alert | Owner |
|---|---|---|
| Dashboard load > 10s P95 | PagerDuty warning | Platform Team |
| RPC error rate > 5% | PagerDuty critical | Platform Team |
| Access denial spike | Security review | Security Team |
| Polling failure > 3 consecutive | Dashboard warning indicator | Self-healing (retry) |

---

## 12. Stakeholder Sign-off Checklist

| Stakeholder | Concern | Sign-off Status |
|---|---|---|
| Security Team (C12 owner) | RLS enforcement, no service_role bypass | ⬜ Pending |
| Platform Team (C13 owner) | RPC performance, observability integration | ⬜ Pending |
| Governance Lead (A16 owner) | Role matrix accuracy, access control correctness | ⬜ Pending |
| QA Lead | Test coverage adequacy, PBT property completeness | ⬜ Pending |
| Product Owner | Feature completeness vs requirements | ⬜ Pending |
| Data Team (D1 owner) | Consistency rule integration, knowledge freshness signals | ⬜ Pending |

---

## 13. Dependencies & Integration Points

### 13.1 Upstream Dependencies (consumed by this feature)

| System | Integration | Master Table Ref |
|---|---|---|
| Supabase | RPCs, RLS policies, schema introspection | C4, C12 |
| GitHub Actions | CI pipeline status API | C13 |
| Existing Auth Model | JWT claims, canonical roles, site_codes | C12 |
| Agent Orchestration | agent_workflows, runs, handoffs, artifacts | v1.1 M16 |
| Franchise Execution | overrides, training, certifications, dispatch | A1, A7, A12 |
| Knowledge Governance | knowledge_packages, review_tasks | D1 |
| Release Control | release_projections | A16 |
| File System | `.github/agents/`, `supabase/migrations/`, `docs/` | C13 |

### 13.2 Downstream Consumers (produced by this feature)

| Consumer | What They Get | Master Table Ref |
|---|---|---|
| Release-QA process | Go/no-go recommendation as input for release decision | A16 |
| Audit trail | Dashboard access events logged to audit_events | A16 |
| Alerting system (future) | Health status change events could feed C13 alerts | C13 |
| Feedback Dispatcher (future) | Drift findings could emit signals to D3 lanes | D3 |

### 13.3 Event Contracts (aligned with C5)

| Event | Producer | Consumers | Schema |
|---|---|---|---|
| `LayerHealthChanged` | Health polling | C13 alert rules (future) | `{ layerId, oldStatus, newStatus, timestamp }` |
| `DriftDetected` | Drift engine | D3 dispatcher (future) | `{ finding: DriftFinding, detectedAt }` |
| `ReleaseReadinessComputed` | Readiness aggregator | Release-QA workflow | `{ projectionId, score, recommendation }` |

---

## 14. Risks & Mitigations

| # | Risk | Impact | Probability | Mitigation | Residual Risk |
|---|---|---|---|---|---|
| 1 | Supabase RPC performance degradation under load | Dashboard slowdown | Medium | 15s timeout + cached fallback + materialized views | Low |
| 2 | GitHub API rate limiting | CI data stale (up to 5min) | Medium | 5-min polling + cached display + conditional requests | Low |
| 3 | Large schema (100+ tables) scanning | Auth analysis slow | Low | 30s timeout + partial results + incremental scan | Low |
| 4 | Complex dependency graph rendering | UI lag on low-end devices | Low | SVG optimization + memoization + lazy rendering | Very Low |
| 5 | JWT expiry during active session | Potential data exposure window | Medium | 30s re-evaluation + auto-clear + redirect | Low |
| 6 | False positive drift findings | Alert fatigue | Medium | Configurable severity + allowlists + "info" level | Low |
| 7 | Consistency rule timeout cascade | All rules marked inconclusive | Low | Per-rule 30s timeout + parallel execution | Very Low |
| 8 | Feature flag misconfiguration | Unintended exposure | Low | Flag defaults to OFF + deployment checklist | Very Low |

---

## 15. Success Metrics & KPIs

| Metric | Target | Measurement Method | Baseline |
|---|---|---|---|
| Time to identify layer issues | < 5 seconds | Dashboard load → first issue visible | Currently: minutes (manual checking) |
| Drift detection coverage | 100% of cross-layer entities | Automated comparison count / total entities | Currently: 0% (no automation) |
| Auth coverage blind spots | 0 undetected gaps | Post-deployment audit comparison | Currently: unknown |
| Release decision time | 50% reduction | Go/no-go availability vs manual aggregation | Currently: hours |
| Franchise compliance visibility | Real-time (< 5 min freshness) | Data staleness measurement | Currently: batch (daily) |
| False positive rate | < 5% | User-reported false findings / total findings | — |
| Dashboard adoption | > 80% of governance users weekly | Feature flag analytics | — |
| Mean Time to Detect (MTTD) | Reduction by 60% | C13 alerting metrics comparison | Baseline TBD |

---

## 16. Glossary

| คำ | ความหมาย | Master Table Ref |
|---|---|---|
| Architecture Layer | หนึ่งใน 10 ชั้นของระบบ TCCK | C13 |
| Drift | ความไม่สอดคล้องระหว่าง expected state ของ layer หนึ่งกับ actual state ของอีก layer | C13 |
| RLS (Row-Level Security) | กลไก Supabase/Postgres ที่ควบคุมการเข้าถึง rows ตาม policy | C12 |
| Promotion Boundary | ขอบเขตระหว่าง agent staging data กับ business operational tables | v1.1 M16 |
| Governance Role | Roles ที่มีสิทธิ์เห็นข้อมูลทั้งระบบ (7 roles + admin) | C12, A16 |
| Property-Based Testing (PBT) | วิธีทดสอบด้วย formal properties + random input generation | — |
| Consistency Rule | กฎที่ตรวจสอบความสอดคล้องระหว่าง 2 layers | D1 |
| Critical Cap | กฎที่ limit overall score ≤ 70 เมื่อพบ critical issue | A16 |
| Site Code | Identifier ของ branch site เช่น BKK-SILOM-01 | A1 |
| Canonical Claim Path | JWT path ที่ระบบใช้ตรวจสิทธิ์: `app_metadata.roles`, `.site_codes`, `.capabilities` | C12 |
| Stalled Workflow | CI workflow ที่ run > 30 min without completing | C13 |
| Materialized View | Pre-computed query result cached at database level | C7 |

---

## 17. Data Flow Diagrams

### 17.1 Dashboard Load Sequence

```mermaid
sequenceDiagram
    participant U as User
    participant AG as AccessGate (C12)
    participant Tab as ArchReviewTab
    participant Store as Redux Store
    participant BE as Backend Service
    participant DB as Supabase RPCs
    participant GH as GitHub API

    U->>AG: Open Architecture Review tab
    AG->>AG: Check JWT claims (governance role?)
    alt No governance role
        AG-->>U: Redirect / deny
    else Has governance role
        AG->>Tab: Render dashboard
        Tab->>Store: dispatch(loadAllModules())
        par Parallel data loading
            Store->>BE: loadLayerHealthSnapshot()
            BE->>DB: rpc('get_architecture_layer_health')
            DB-->>BE: LayerHealth[]
            BE-->>Store: update layerHealth state
        and
            Store->>BE: loadDriftReport()
            BE->>DB: rpc('get_drift_report')
            DB-->>BE: DriftReport
            BE-->>Store: update driftReport state
        and
            Store->>GH: fetchCIStatus()
            GH-->>Store: CIPipelineStatus
        end
        Store-->>Tab: render all panels
    end

    loop Every 30 seconds
        Tab->>Store: dispatch(loadLayerHealth())
    end

    loop Every 5 minutes
        Tab->>Store: dispatch(loadCIStatus())
    end
```

### 17.2 Access Control Decision

```mermaid
flowchart TD
    A[User opens tab] --> B{Valid JWT?}
    B -->|No| C[Redirect to auth page < 2s]
    B -->|Yes| D{Has governance role?}
    D -->|Yes| E[Full dashboard — 10 modules]
    D -->|No| F{Has branch_manager?}
    F -->|Yes| G[Limited view: Compliance + Health aggregate]
    F -->|No| H{Has branch_operator?}
    H -->|Yes| I[Access Denied — insufficient permissions]
    H -->|No| C

    E --> J[Poll health 30s + CI 5min]
    G --> K[Poll compliance + health only]

    style I fill:#f66,color:#fff
    style C fill:#f96,color:#fff
    style E fill:#6f6,color:#000
    style G fill:#ff6,color:#000
```

### 17.3 Drift Detection Pipeline

```mermaid
flowchart LR
    subgraph Sources
        S1[Schema Migrations]
        S2[Documentation]
        S3[JWT Claim Keys]
        S4[RPC Guards]
        S5[Agent Registry]
        S6[.agent.md Files]
        S7[Release Projections]
        S8[Runtime References]
    end

    subgraph Engine
        DD[Drift Detector]
    end

    subgraph Output
        R[Drift Report]
        CR[Critical findings]
        WR[Warning findings]
        IR[Info findings]
    end

    S1 & S2 --> DD
    S3 & S4 --> DD
    S5 & S6 --> DD
    S7 & S8 --> DD

    DD --> R
    R --> CR
    R --> WR
    R --> IR

    CR -->|"Auth/RLS affected"| Alert[C13 Alert]
    WR -->|"Runtime affected"| Review[Manual Review]
    IR -->|"Docs only"| Backlog[Backlog item]
```

### 17.4 Release Readiness Flow

```mermaid
flowchart TD
    subgraph Signals per layer
        M1[Migration consistency]
        M2[RLS coverage %]
        M3[Workflow completion rate]
        M4[Doc freshness]
        M5[Test pass rate]
    end

    M1 & M2 & M3 & M4 & M5 --> SC[Compute Layer Score 0-100]
    SC --> CC{Any critical issue?}
    CC -->|Yes| CAP[Cap overall at 70]
    CC -->|No| AGG[Weighted aggregate]
    CAP --> REC
    AGG --> REC

    REC{Recommendation}
    REC -->|"≥90 + 0 critical"| GO[✅ GO]
    REC -->|"70-89 + 0 critical"| COND[⚠️ CONDITIONAL]
    REC -->|"<70 or critical>0"| NOGO[❌ NO-GO]

    style GO fill:#6f6,color:#000
    style COND fill:#ff6,color:#000
    style NOGO fill:#f66,color:#fff
```

---

## 18. Implementation Summary

### 18.1 Status: ✅ Implementation Complete

| Phase | Tasks | Sub-tasks | Status |
|---|---|---|---|
| Core Types & Config | 1 | 2 | ✅ |
| Computation Engines | 8 | 18 | ✅ |
| Checkpoints | 3 | 3 | ✅ |
| Supabase Backend | 1 | 2 | ✅ |
| Redux Store | 1 | 2 | ✅ |
| UI Components | 4 | 10 | ✅ |
| Tab Registration | 1 | 2 | ✅ |
| E2E Tests | 1 | 1 | ✅ |
| **Total** | **20** | **60** | **✅ All complete** |

### 18.2 Implementation Approach

- **Bottom-up:** Types → Pure computation → Backend → Redux → UI → Access control → E2E
- **Wave-based parallelism:** Up to 10 parallel tasks per wave via dependency graph
- **Checkpoint gates:** Verify all tests pass before advancing to next layer
- **Property-first:** Write PBT properties → implement computation → verify property holds

### 18.3 Wave Execution Summary

| Wave | Tasks | Description |
|---|---|---|
| 0 | 1.1 | Core types + constants |
| 1 | 1.2, 2.1 | Layer mapping + health computation |
| 2 | 2.2, 3.1, 4.1, 5.1, 5.3, 7.1, 7.3, 8.1, 8.3, 9.1 | All computation engines (parallel) |
| 3 | 3.2, 4.2, 5.2, 5.4, 7.2, 7.4, 8.2, 8.4, 9.2 | All property tests (parallel) |
| 4 | 11.1 | Supabase RPC migrations |
| 5 | 11.2 | Backend service module |
| 6 | 12.1 | Redux store slice |
| 7 | 12.2, 13.1 | Store tests + tab container |
| 8 | 13.2–16.2 | All UI components (parallel, 10 tasks) |
| 9 | 18.1 | Tab registration + wiring |
| 10 | 18.2, 19.1 | Integration tests + E2E tests |

---

## 📎 Appendix B — Crosswalk to Old 14 PRDs (per Master Table v2.0 §A.3)

This feature consumes data from several old-PRD domains. For teams migrating from old PRD references:

| Old PRD # | Old PRD Name | What this dashboard consumes from it |
|---|---|---|
| 2 | HACCP Monitoring & CCP Enforcement | Health signals for quality_evidence layer |
| 6 | Release / QA Gate | Release readiness signals, go/no-go prerequisite checks |
| 8 | Supplier & Procurement | Auth coverage scan includes procurement tables |
| 10 | Inventory & Yield | Drift detection compares inventory schema vs docs |
| 11 | Feedback Dispatcher | Consistency rules check D3 lane taxonomy alignment |
| 12 | Knowledge Base | Consistency rules check knowledge_packages lifecycle |
| 13 | Franchise Operations | Franchise compliance scoring per site |
| 14 | AI Assistant | Workflow metrics from agent orchestration layer |

---

## 📎 Appendix C — R-02 Gate Applicability

Per v1.1 M16 / M03 / M14, any change that affects:
- pH · Brix · temperature · time · F₀ · a_w · HACCP limits

**must route through v1.1 gate logic**, even if the v2.0 epic is labeled `A13` or `A16`.

**This dashboard feature does NOT modify R-02-bound data.** It only *reads* and *reports on* such data. Therefore:
- No R-02 gate review is required for this feature
- No food-science-reviewer sign-off is required
- The dashboard *surfaces* R-02 status (e.g., QA layer health) but does not *change* it

---

## 📁 Related Documents

- [[PRD-Master-Table-v2.0]] — platform root artifact (55 modules)
- [[PRD-Master-Table-v1.1]] — food-science vertical detail (16 modules, preserved)
- `.kiro/specs/system-architecture-review/requirements.md` — detailed acceptance criteria
- `.kiro/specs/system-architecture-review/design.md` — technical design + interfaces
- `.kiro/specs/system-architecture-review/tasks.md` — implementation task breakdown
- `docs/RELEASE-BOUNDARY-POLICY.md` — lifecycle status vocabulary
- `docs/OPERATIONAL-STATE-POLICY.md` — runtime state vocabulary

---

*สร้างโดย Kiro · อ้างอิงจาก spec files ใน `.kiro/specs/system-architecture-review/` + PRD Master Table v2.0*
