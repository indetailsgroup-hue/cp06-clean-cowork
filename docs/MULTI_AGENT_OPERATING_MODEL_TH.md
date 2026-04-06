# Multi-Agent Operating Model

เอกสารนี้กำหนด baseline สำหรับการแยก AI agents ในระบบ Thai Curry Cloud Kitchen เพื่อให้เราทำงานต่อเนื่องแบบยาว ๆ ได้โดยไม่ให้ role ปนกัน

## 1. หลักคิด

แยก agent ได้ และควรแยก เพราะระบบของเรามีอย่างน้อย 5 layer ที่ไม่ควรให้ AI ตัวเดียวตีความปนกัน:

1. `agent prompt / authoring contract`
2. `knowledge_packages / review_tasks / release_projections`
3. `quality evidence / batch / disposition`
4. `runtime UI / operator reference surfaces`
5. `franchise execution controls`

เอกสารนี้โฟกัส `workspace AI operating model` สำหรับการพัฒนา/รีวิวใน repo นี้ ส่วน control plane สำหรับระบบจริงที่เก็บ workflow/run/handoff/artifact อยู่ที่ [docs/AGENT_ORCHESTRATION_CONTROL_PLANE_TH.md](docs/AGENT_ORCHESTRATION_CONTROL_PLANE_TH.md)

การแยก agent ไม่ได้แปลว่าแยก source of truth

source of truth ยังเหมือนเดิม:

1. prompt rules อยู่ที่ [docs/MASTER_AI_PROMPT_PACKAGE_V1.json](docs/MASTER_AI_PROMPT_PACKAGE_V1.json)
2. governance architecture อยู่ที่ [docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md](docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md)
3. runtime truth อยู่ที่ `release_projections.release_status = active`
4. observed execution truth อยู่ที่ batch/evidence/override/training/handover tables

## 2. Agent Set ที่แนะนำ

| Agent | หน้าที่หลัก | ใช้เมื่อ | ไม่ควรทำ |
| --- | --- | --- | --- |
| `System Orchestrator` | route งานไป specialist ที่ถูกตัว | งานหลายโดเมน, task กว้าง, ต้องแตก sub-work | อย่าทำงานเชิงลึกแทน specialist |
| `Knowledge Curator` | docs blueprint, prompt contract, lifecycle, review/release rules | แก้ architecture docs, prompt integration, governance model | อย่าแก้ runtime UI โดยไม่จำเป็น |
| `Food Science Reviewer` | review fact drift, HACCP, FDA temp, compound accuracy | review/critique scientific text, SOP, reference data | อย่า auto-fix ถ้า user ขอแค่ review |
| `Schema Orchestrator` | schema, migrations, RLS, RPCs, claim helpers | เปลี่ยน SQL, Supabase, RLS, orchestration | อย่าแก้ frontend นอกจาก contract sync |
| `Runtime Playbook Builder` | React UI, AI SOP, master sauce, access control, runtime surfaces | แก้ frontend/operator reference | อย่า bypass release boundary |
| `Franchise Execution Designer` | overrides, training, station auth, dispatch proof, COA/waste roadmap | งาน branch-scale execution control | อย่ารวม temporary override กับ permanent standard |
| `Release QA Reviewer` | review regressions, tests, release readiness | ก่อน merge/release หรือขอ review | อย่า rewrite implementation ถ้าไม่ได้ขอ fix |

workspace agent files ถูกวางไว้ที่:

1. [.github/agents/system-orchestrator.agent.md](.github/agents/system-orchestrator.agent.md)
2. [.github/agents/knowledge-curator.agent.md](.github/agents/knowledge-curator.agent.md)
3. [.github/agents/food-science-reviewer.agent.md](.github/agents/food-science-reviewer.agent.md)
4. [.github/agents/schema-orchestrator.agent.md](.github/agents/schema-orchestrator.agent.md)
5. [.github/agents/runtime-playbook.agent.md](.github/agents/runtime-playbook.agent.md)
6. [.github/agents/franchise-execution.agent.md](.github/agents/franchise-execution.agent.md)
7. [.github/agents/release-qa.agent.md](.github/agents/release-qa.agent.md)

## 3. การ map agent เข้ากับ architecture ปัจจุบัน

### 3.1 Governance / Authoring

- `Knowledge Curator` รับผิดชอบ [docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md](docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md), [docs/MASTER_AI_PROMPT_PACKAGE_V1.json](docs/MASTER_AI_PROMPT_PACKAGE_V1.json), [docs/MASTER_AI_PROMPT_PACKAGE_INTEGRATION_TH.md](docs/MASTER_AI_PROMPT_PACKAGE_INTEGRATION_TH.md)
- งานกลุ่มนี้ห้ามข้ามไปแก้ runtime truth โดยตรง

### 3.2 Schema / Auth / Release Control

- `Schema Orchestrator` รับผิดชอบ migration chain เช่น [supabase/migrations/20260404143000_knowledge_quality_foundation.sql](supabase/migrations/20260404143000_knowledge_quality_foundation.sql) และ migration RLS/RPC ที่ตามมา
- agent นี้ต้องยึดกติกาเดิมว่า runtime อ่านเฉพาะ active projection

### 3.3 Runtime / Operator Surfaces

- `Runtime Playbook Builder` ดูแล [src/components/tabs/ai-sop/aiSopKnowledgeBase.ts](src/components/tabs/ai-sop/aiSopKnowledgeBase.ts), [src/components/tabs/ai-sop/aiSopReferenceData.ts](src/components/tabs/ai-sop/aiSopReferenceData.ts), [src/data/master-sauce-science/productionManualData.ts](src/data/master-sauce-science/productionManualData.ts), และ [src/data/accessControl.ts](src/data/accessControl.ts)
- ใช้เมื่อเราต้อง align operator-facing text หรือ frontend contract กับ canonical docs

### 3.4 Scientific Audit

- `Food Science Reviewer` เอาไว้จับ drift ระหว่าง prompt contract, docs, และ app reference data ก่อนปล่อยเปลี่ยนแปลง
- เหมาะกับงานแบบ findings-first มากกว่างานแก้ทันที

### 3.5 Franchise Execution Layer

- `Franchise Execution Designer` map เข้ากับ [docs/FRANCHISE_GRADE_DELTA_TH.md](docs/FRANCHISE_GRADE_DELTA_TH.md), [docs/FRANCHISE_EXECUTION_PHASE2_SCHEMA_TH.md](docs/FRANCHISE_EXECUTION_PHASE2_SCHEMA_TH.md), และ phase-2 migrations
- ใช้เวลาจะต่อยอด `approved_vendors`, `supplier_coa_records`, `verification_events`, `waste_events`

### 3.6 Final Review Gate

- `Release QA Reviewer` ใช้ตรวจ regression, validation gaps, policy drift, และ missing tests ก่อนถือว่าพร้อม merge/release

## 4. Handoff Pattern ที่แนะนำ

ใช้ pattern นี้จะไม่มั่ว role:

1. `System Orchestrator` รับโจทย์กว้าง
2. ส่งให้ `Knowledge Curator` ถ้าเป็นเรื่อง policy / docs / prompt contract
3. ส่งให้ `Food Science Reviewer` ถ้าต้องตรวจ fact correctness ก่อนแก้
4. ส่งให้ `Schema Orchestrator` ถ้าแตะ DB / RLS / RPC
5. ส่งให้ `Runtime Playbook Builder` ถ้าแตะ frontend หรือ operator-facing reference
6. ส่งให้ `Franchise Execution Designer` ถ้าเป็น branch execution controls
7. ปิดท้ายด้วย `Release QA Reviewer` เมื่อ task นั้นมีความเสี่ยงพอจะต้อง review

## 5. ตัวอย่างการใช้งานจริงกับงานของเรา

### กรณี A: ผู้ใช้ส่ง JSON prompt package ใหม่มา

1. `Knowledge Curator` ผนวก package เข้าระบบ
2. `Food Science Reviewer` ตรวจ fact drift
3. `Runtime Playbook Builder` แก้ AI SOP/reference surfaces ที่ drift แบบ low-risk
4. `Release QA Reviewer` ตรวจ targeted tests

### กรณี B: จะเพิ่ม `supplier_coa_records`

1. `Franchise Execution Designer` ออกแบบ control flow และ relationship
2. `Schema Orchestrator` เพิ่ม schema/RPC/RLS
3. `Knowledge Curator` update docs blueprint / roadmap / integration notes
4. `Release QA Reviewer` ตรวจ migration consistency

### กรณี C: พบว่า SOP ในแอปขัดกับ hard constraints

1. `Food Science Reviewer` ระบุ mismatch
2. `Runtime Playbook Builder` แก้ UI/reference layer
3. ถ้ากระทบ policy จริง ให้ `Knowledge Curator` แก้ docs ต้นทางด้วย

## 6. สิ่งที่ baseline นี้แก้ให้เราได้ทันที

1. ลด context pollution เพราะแต่ละ agent มีขอบเขตงานชัด
2. ลดโอกาสที่ AI จะเอา prompt contract ไปเขียนทับ runtime truth
3. ทำให้งาน review, schema, frontend, และ franchise execution เดินคู่กันได้ง่ายขึ้น
4. ทำให้ onboarding งานรอบถัดไปชัดว่า task ไหนควรเข้ามือ agent ไหน

## 7. ข้อจำกัดที่ยังต้องรู้

1. custom agents ช่วยแยก workflow ได้ แต่ไม่ได้แทน role/permission จริงใน database
2. ถ้าจะให้ระบบ production runtime เรียกหลาย agent จริง ๆ แบบอัตโนมัติในแอป ยังต้องมี orchestration layer เพิ่มเองใน backend หรือ external workflow runner
3. ตอนนี้ชุดนี้เป็น `workspace AI operating model` สำหรับงานพัฒนา/ออกแบบ/รีวิวใน repo นี้ก่อน

## 8. Baseline ที่สร้างแล้วในรอบนี้

1. [.github/copilot-instructions.md](.github/copilot-instructions.md)
2. custom agents 7 ตัวใน `.github/agents/`
3. เอกสาร operating model ฉบับนี้สำหรับใช้อ้างอิงร่วมกัน