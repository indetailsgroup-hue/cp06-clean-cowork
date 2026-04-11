---
name: thai-curry-router
title: Thai Curry Cloud Kitchen Router
description: |
  Central routing skill for Thai Curry multi-agent system. Classifies requests to 7 specialist domains using semantic decision tree. Handles multi-domain sequencing and escalation.
  
  ตัวกำหนดเส้นทางสำหรับระบบหลายตัวแทนของ Thai Curry Cloud Kitchen — ใช้เมื่อไม่แน่ใจว่าคำขอจะไปที่ schema, governance, runtime, food science, QA, franchise, หรือต้องการวัฒนาหลายโดเมนพร้อมกัน
  
user-invocable: true
trigger-keywords:
  schema: ["PostgreSQL", "RLS", "migration", "column", "table", "Supabase", "schema design", "โครงสร้างฐานข้อมูล"]
  system: ["orchestration", "workflow", "sequencing", "integration", "pipeline", "multi-domain", "การไหล"]
  knowledge: ["blueprint", "contract", "governance", "gate", "SOP", "validation", "prompt review", "ข้อตกลง"]
  runtime: ["React", "component", "UI", "operator", "tab", "interface", "dashboard", "render"]
  release: ["regression", "test", "readiness", "validation", "release", "pass/fail", "test case"]
  franchise: ["branch", "override", "training cert", "supplier", "COA", "certificate", "สาขา"]
  food-science: ["HACCP", "CCP", "OPRP", "pH", "temperature", "allergen", "safety", "ความปลอดภัย"]
---

# Thai Curry Router

## When to Use This Skill

- You are **uncertain** which skill owns a request (schema vs. runtime vs. knowledge?)
- The task **spans 2+ domains** (e.g., design schema + document it + test it)
- You need **safe execution order** that respects source-of-truth boundaries
- You encounter **ambiguous or hybrid requests** that need clarification

---

## Decision Tree

```
REQUEST RECEIVED
│
├─ PRIMARY KEYWORD MATCH?
│
├─ [PostgreSQL | RLS | migration | table | column | Supabase schema]
│  └─> ROUTE: schema-orchestration
│      └─ Example: "Create temperature log table with RLS for branch isolation"
│
├─ [workflow | orchestration | sequencing | integration | multi-domain | pipeline]
│  └─> ROUTE: system-orchestration
│      └─ Example: "Wire schema deployment → knowledge gate → runtime release"
│
├─ [blueprint | contract | gate | governance | prompt review | SOP docs]
│  └─> ROUTE: knowledge-governance
│      └─ Example: "Create validation gate for CCP parameter changes"
│
├─ [React | component | operator | UI | dashboard | tab | render | interface]
│  └─> ROUTE: runtime-playbook
│      └─ Example: "Add 'Temperature Alert' tab to operator dashboard"
│
├─ [regression | test | readiness | validation | release | pass/fail]
│  └─> ROUTE: release-qa
│      └─ Example: "Regression suite for SOP tab changes before shipping"
│
├─ [branch | override | training cert | supplier | COA | franchise authority]
│  └─> ROUTE: franchise-execution
│      └─ Example: "Branch 3 needs local supplier approval override"
│
├─ [HACCP | CCP | OPRP | pH | temperature limit | allergen | food safety]
│  └─> ROUTE: food-science-review
│      └─ Example: "Update CCP 3 cooling from 4°C to 2°C — allergen impact?"
│
└─ MULTIPLE DOMAINS DETECTED?
   ├─ YES: Identify PRIMARY + SUPPORTING, choose sequencing pattern (see below)
   └─ NO CLEAR MATCH: Escalate (see Fallback section)
```

---

## Worked Examples

### Example 1: Multi-Domain with Sequencing (Schema → Knowledge → QA)

**User Request:**  
"We need to create a `branch_overrides` table in PostgreSQL to let franchises approve local suppliers without HQ review. Design the RLS rules so branch operators can only see/edit their own overrides. Then document the approval workflow in a governance blueprint, and finally test it before release."

**Keywords Detected:**  
- PostgreSQL, RLS, table (→ schema-orchestration)
- blueprint, approval workflow, governance (→ knowledge-governance)
- test, release (→ release-qa)

**Routing Sequence:**
1. **Primary:** `schema-orchestration` — Design `branch_overrides` table + RLS policy
2. **Secondary:** `knowledge-governance` — Create approval gate & prompt contract for override flows
3. **Tertiary:** `release-qa` — Run regression tests on operator permission model

**Handoff Order:** Schema design → Knowledge gates → QA validation

---

### Example 2: Runtime + Food Science (Parallel)

**User Request:**  
"Add a 'Food Safety Dashboard' tab to the operator UI that shows real-time CCP violations (pH, temperature trends). The tab should pull from HACCP logs and flag when limits are breached."

**Keywords Detected:**  
- Tab, operator UI, dashboard, render (→ runtime-playbook)
- HACCP, CCP, pH, temperature (→ food-science-review)

**Routing Sequence:**
1. **Primary:** `runtime-playbook` — Build new Food Safety Dashboard tab + connect data layer
2. **Parallel:** `food-science-review` — Validate CCP breach thresholds & HACCP rules

**Execution:** Can run in parallel; `runtime-playbook` confirms with `food-science-review` on threshold values before merge.

---

### Example 3: Single Domain (Food Science Only)

**User Request:**  
"HACCP review required: Update CCP 3 (cooling phase) from 4°C to 2°C. Does this affect our OPRP for allergen cross-contact, or is it safe?"

**Keywords Detected:**  
- HACCP, CCP, OPRP, temperature, allergen (→ food-science-review only)

**Routing Decision:** `food-science-review` (no secondary domains needed)

---

### Example 4: Franchise Execution Only

**User Request:**  
"Bangkok branch (Branch 3) needs authority to approve their local supplier's Certificate of Analysis (COA) without waiting for HQ certification team. Set up override config."

**Keywords Detected:**  
- branch, override, supplier, COA, authority (→ franchise-execution only)

**Routing Decision:** `franchise-execution` (no secondary domains)

---

## Multi-Domain Sequencing Patterns

| Pattern | Domains | Trigger | Sequence |
|---------|---------|---------|----------|
| **A. Build → Document → Test** | schema → knowledge → release-qa | New table + governance needed | Schema design → Write gate contract → QA validation |
| **B. Design & Deploy** | system-orchestration | "Wire these skills together" | Orchestration sequencing → child skill execution |
| **C. UI + Safety Rules** | runtime-playbook + food-science-review | UI displays safety limits | Runtime builds + Food Science validates thresholds in parallel |
| **D. Compliance → Training** | food-science-review → franchise-execution | Policy change cascades to branches | Food Science approves → Franchise pushes training certs to branches |
| **E. Release + Franchise** | release-qa + franchise-execution | Shipping changes to multiple branches | QA approves → Franchise rolls out branch overrides |

---

## Escalation & Fallback

### When to Escalate

**Scenario 1: 3+ Domains Detected**  
Request: *"Redesign entire cold chain: update schema, rebuild operator UI, re-train food science limits, push to all branches, and test everything."*

- **Action:** Clarify scope with user:
  - "This is a 5-domain project. Which is the **blocker** (what must ship first)?"
  - Route to **`system-orchestration`** with full scope, then sequence children
  - Document multi-domain dependency graph for audit trail

**Scenario 2: Ambiguous Hybrid Keywords**  
Request: *"Update the schema AND restructure our SOP docs at the same time."*

- **Action:** Ask clarifying question:
  - "Are you (A) changing data structure with doc updates, or (B) primarily refreshing documentation?"
  - Route to primary domain once confirmed
  - Flag secondary domain as dependent

**Scenario 3: Conflict with Existing Gates**  
Request: *"I want to change CCP 3 temperature limits without going through the HACCP review gate."*

- **Action:** Route to `knowledge-governance` to review gate rules
  - Gate may be policy or safety-critical; escalate to supervisor if override needed
  - Document exception in audit trail

### Fallback Response Template

```
I cannot confidently route your request. Let me clarify:

**Your request:** [repeat user's words]

**Possible interpretations:**
1. Are you primarily concerned with **data structure** (schema)?
2. Or **process/workflow** (how tasks flow)?
3. Or **documentation** (what gets approved)?
4. Or **user interface** (operator experience)?
5. Or **quality/testing** (before shipping)?
6. Or **branch operations** (franchise control)?
7. Or **food safety** (HACCP/CCP rules)?

**Available Skills:**
- schema-orchestration → PostgreSQL, RLS, migrations
- system-orchestration → Cross-domain sequencing
- knowledge-governance → Blueprints, contracts, gates
- runtime-playbook → React UI, operator tabs
- release-qa → Regression, readiness
- franchise-execution → Branch ops, training
- food-science-review → HACCP, CCP, allergens

**Next step:** Pick your primary concern (1-7 above), and I'll route you to the right skill.
```

---

## Validation Checklist

Before finalizing routing, verify:

- [ ] **Domain match?** Request contains at least one keyword from decision tree
- [ ] **Single or multi-domain?** Count domains with keywords
- [ ] **Sequencing needed?** If multi-domain, is order important (e.g., design before test)?
- [ ] **Gate conflict?** Does change violate existing knowledge-governance gates?
- [ ] **Audit trail?** Log which skill owns each part of request
- [ ] **Unclear?** If no keyword matches, use Fallback template above

---

## Notes for Operators

**สำหรับผู้ปฏิบัติงาน (For Operators):**

ระบบนี้ออกแบบมาเพื่อให้แน่ใจว่า:
- ✓ สาขาแต่ละสาขา (branch) เห็นเพียงข้อมูลของตัวเอง (RLS)
- ✓ ความปลอดภัยอาหารได้รับการตรวจสอบก่อนการทดลอง (HACCP gate)
- ✓ การเปลี่ยนแปลง UI ทุกครั้งต้องผ่านการทดสอบ (QA validation)
- ✓ ไม่มีสาขาใดสามารถปฏิเสธการอัปเดตความปลอดภัยได้ (food science authority)
- ✓ ทราบชัดเจนว่าคำขอใดไปที่ skill ใด (audit trail)

---

## Quick Reference: Keyword → Skill Mapping

| Keyword | Skill | Priority |
|---------|-------|----------|
| PostgreSQL, RLS, migration, table | schema-orchestration | Primary |
| Orchestration, workflow, integration | system-orchestration | Primary |
| Blueprint, contract, gate, governance | knowledge-governance | Primary |
| React, component, UI, operator, tab | runtime-playbook | Primary |
| Regression, test, readiness | release-qa | Primary |
| Branch, override, supplier, COA | franchise-execution | Primary |
| HACCP, CCP, OPRP, pH, temperature | food-science-review | Primary |
