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

ถ้าทีมใช้ Obsidian + Claude เป็น `external brain` ให้ถือว่า layer นี้อยู่ก่อน knowledge/review/release flow และมีสถานะเป็น research-memory กับ draft-authoring workspace เท่านั้น ไม่ใช่ runtime authority โดยตรง ดูแนวทางใช้งานที่ [docs/OBSIDIAN_EXTERNAL_BRAIN_INTEGRATION_TH.md](docs/OBSIDIAN_EXTERNAL_BRAIN_INTEGRATION_TH.md)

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

## 2.1 Workspace Skill Set ที่ใช้อย่างเป็นทางการ

นอกจาก custom agents ตอนนี้ workspace นี้มี `workspace skills` แบบ on-demand อยู่ใน `.github/skills/` เพื่อให้ agent หรือผู้ใช้เรียก workflow แบบเฉพาะโดเมนพร้อม reference bundle ได้โดยตรง

skill layer นี้มีหน้าที่ต่างจาก custom agents:

1. custom agents ใช้สำหรับแยกบทบาท, context isolation, และ subagent routing
2. workspace skills ใช้สำหรับ workflow ที่เรียกซ้ำได้, progressive loading, และ bundle ของ reference/checklist ตามโดเมน

| Skill | หน้าที่หลัก | ใช้เมื่อ | Resources |
| --- | --- | --- | --- |
| `thai-curry-router` | route งานไป skill หรือ domain ที่ถูกต้อง | user request ยังไม่ชัดว่าเป็น governance, schema, runtime, food science, franchise execution, หรือ review | domain map |
| `system-orchestration` | ประสานงานข้ามหลายโดเมน | งานแตะหลาย layer พร้อมกัน และต้องจัดลำดับการทำงาน | routing checklist |
| `knowledge-governance` | ดูแล source-of-truth, blueprint, prompt contract, lifecycle | เปลี่ยน docs authority, package semantics, DS-01 boundary | source-of-truth map |
| `schema-orchestration` | ดูแล schema, migrations, RLS, RPCs, auth claims | เปลี่ยน Supabase schema หรือ authorization semantics | schema checklist |
| `runtime-playbook` | ดูแล runtime tabs, operator-facing references, release-backed bundles | เปลี่ยน React runtime surface หรือ runtime reference layer | runtime surfaces |
| `franchise-execution` | ดูแลงาน site execution control | เปลี่ยน override, training, station auth, dispatch, vendor, COA, CAPA | execution control map |
| `food-science-review` | ตรวจ scientific drift และ food-safety wording | review SOP, HACCP, temp limits, pH, a_w, shelf-life, CP/CB wording | scientific review checklist |
| `release-qa` | findings-first review และ release readiness | review regressions, validation gaps, missing tests, policy drift | review checklist |

workspace skill files ถูกวางไว้ที่:

1. [.github/skills/thai-curry-router/SKILL.md](.github/skills/thai-curry-router/SKILL.md)
2. [.github/skills/system-orchestration/SKILL.md](.github/skills/system-orchestration/SKILL.md)
3. [.github/skills/knowledge-governance/SKILL.md](.github/skills/knowledge-governance/SKILL.md)
4. [.github/skills/schema-orchestration/SKILL.md](.github/skills/schema-orchestration/SKILL.md)
5. [.github/skills/runtime-playbook/SKILL.md](.github/skills/runtime-playbook/SKILL.md)
6. [.github/skills/franchise-execution/SKILL.md](.github/skills/franchise-execution/SKILL.md)
7. [.github/skills/food-science-review/SKILL.md](.github/skills/food-science-review/SKILL.md)
8. [.github/skills/release-qa/SKILL.md](.github/skills/release-qa/SKILL.md)

reference bundle ที่โหลดต่อจาก skill layer ถูกวางไว้ใต้ `references/` ของแต่ละ skill เช่น:

1. [.github/skills/thai-curry-router/references/domain-map.md](.github/skills/thai-curry-router/references/domain-map.md)
2. [.github/skills/system-orchestration/references/routing-checklist.md](.github/skills/system-orchestration/references/routing-checklist.md)
3. [.github/skills/knowledge-governance/references/source-of-truth-map.md](.github/skills/knowledge-governance/references/source-of-truth-map.md)
4. [.github/skills/schema-orchestration/references/schema-checklist.md](.github/skills/schema-orchestration/references/schema-checklist.md)
5. [.github/skills/runtime-playbook/references/runtime-surfaces.md](.github/skills/runtime-playbook/references/runtime-surfaces.md)
6. [.github/skills/franchise-execution/references/execution-control-map.md](.github/skills/franchise-execution/references/execution-control-map.md)
7. [.github/skills/food-science-review/references/scientific-review-checklist.md](.github/skills/food-science-review/references/scientific-review-checklist.md)
8. [.github/skills/release-qa/references/review-checklist.md](.github/skills/release-qa/references/review-checklist.md)

ดังนั้น operating model ใน workspace นี้ไม่ใช่มีแค่ agent routing อีกต่อไป แต่เป็น `instructions + custom agents + workspace skills + canonical docs` ทำงานร่วมกันเป็นชั้น

## 2.2 Product Core And Delivery Skills

นอกเหนือจาก specialist skills ข้างบน ตอนนี้ workspace นี้มี skill เพิ่มอีก 4 ตัวที่ทำหน้าที่เป็น product-core หรือ delivery-layer โดยไม่ไปแทน specialist domains:

| Skill | หน้าที่หลัก | ใช้เมื่อ | Resources |
| --- | --- | --- | --- |
| `thai-curry-kitchen` | map runtime product core ของ ERP และ PDI เช่น Master Sauce, AI SOP, Lab Analysis, navigation, guide assets, formulas, และ 300s timer | งานกว้างที่แตะ core product surfaces หลายจุดพร้อมกัน และต้องการ file map ที่อิงของจริงใน repo | core surface map, runtime validation |
| `pdi-asset-builder` | สร้างหรือแก้ standalone PDI HTML assets | งาน `master-sop-card`, `lab-quality-report`, `haccp-smart-label`, หรือ asset HTML ที่ฝังใน workflow | PDI templates |
| `supabase-deploy` | deploy, verify, rollback ของ Supabase migrations, functions, และ environments | งาน staging/production rollout, rollback, post-deploy verification | deploy checklist |
| `operator-training` | training modules, SOP quizzes, station certification flows, onboarding packs | งานฝึกอบรม operator, certification, และ progress tracking | training modules |

workspace skill files สำหรับ product/delivery layer ถูกวางไว้ที่:

1. [.github/skills/thai-curry-kitchen/SKILL.md](.github/skills/thai-curry-kitchen/SKILL.md)
2. [.github/skills/pdi-asset-builder/SKILL.md](.github/skills/pdi-asset-builder/SKILL.md)
3. [.github/skills/supabase-deploy/SKILL.md](.github/skills/supabase-deploy/SKILL.md)
4. [.github/skills/operator-training/SKILL.md](.github/skills/operator-training/SKILL.md)

ชั้นนี้มีบทบาทดังนี้:

1. `thai-curry-kitchen` เป็น product-core skill สำหรับ map ผิวหน้า ERP/PDI จริงใน repo ก่อนตัดสินใจลง runtime, PDI, food science, หรือ schema แบบลึก
2. `pdi-asset-builder` แยกจาก `runtime-playbook` เพราะ asset HTML แบบ standalone มี pattern และ deployment boundary ของตัวเอง
3. `supabase-deploy` แยกจาก `schema-orchestration` เพราะ schema design กับ deployment/rollback เป็นคนละงาน
4. `operator-training` แยกจาก `franchise-execution` เพราะ training content, quiz, และ onboarding pack ไม่ใช่ execution control data layer โดยตรง

## 2.3 External Brain Layer

ถ้าทีมต้องการลด prompt bottleneck สำหรับงานวิจัยยาว ๆ สามารถเพิ่ม `Obsidian vault + Claude` เป็นชั้นช่วยคิดก่อนเข้า workspace agents ได้ โดยมีหลักดังนี้:

1. Obsidian ใช้เก็บ atomic notes, cluster notes, prompt library, validation checklists, และ canvas orchestration
2. Claude ใช้สังเคราะห์ cluster ที่เกี่ยวข้อง, ตรวจ conflict, และสร้าง draft package หรือ checklist draft
3. output จากชั้นนี้ต้องเข้าระบบในสถานะ draft ก่อนเสมอ เช่น `knowledge-drafts` หรือ package intake draft
4. source-of-truth ไม่เปลี่ยน: runtime ยังอ่านเฉพาะ active projection และ release gates ยังต้องอยู่กับมนุษย์

template การตั้ง vault และ frontmatter ขั้นต่ำอยู่ที่ [docs/OBSIDIAN_VAULT_TEMPLATE_TH.md](docs/OBSIDIAN_VAULT_TEMPLATE_TH.md)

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

1. ถ้า user request ยังไม่ชัดว่าเข้ากับโดเมนไหน ให้เริ่มจาก `thai-curry-router`
2. ถ้างานกว้างหรือแตะหลาย layer ให้ `System Orchestrator` จัดลำดับงาน
3. ส่งให้ `Knowledge Curator` ถ้าเป็นเรื่อง policy / docs / prompt contract
4. ส่งให้ `Food Science Reviewer` ถ้าต้องตรวจ fact correctness ก่อนแก้
5. ส่งให้ `Schema Orchestrator` ถ้าแตะ DB / RLS / RPC
6. ส่งให้ `Runtime Playbook Builder` ถ้าแตะ frontend หรือ operator-facing reference
7. ส่งให้ `Franchise Execution Designer` ถ้าเป็น branch execution controls
8. ปิดท้ายด้วย `Release QA Reviewer` เมื่อ task นั้นมีความเสี่ยงพอจะต้อง review

ในทางปฏิบัติ agent layer กับ skill layer ควรจับคู่กันแบบนี้:

1. custom agent ใช้เป็นตัวรับบทบาทหลักหรือ subagent เฉพาะทาง
2. skill ใช้เป็น workflow bundle และ reference pack ของ domain เดียวกัน
3. ถ้างานเล็กและ domain ชัด อาจเรียก skill ตรงได้โดยไม่ต้องแยก subagent
4. ถ้างานใหญ่และต้องแยก context ค่อยใช้ agent route แล้วให้แต่ละช่วงอาศัย skill/reference ของโดเมนนั้น
5. ถ้างานเป็น core ERP/PDI change ที่ยังไม่ชัดว่าจะลง runtime-playbook หรือ pdi-asset-builder หรือ even food-science-review ให้เริ่มจาก `thai-curry-kitchen` เพื่อหา surface map ก่อน
6. ถ้างานเป็น rollout หรือ rollback ของ Supabase จริง ให้ใช้ `supabase-deploy` แทนการยัดเรื่อง deployment เข้า `schema-orchestration`
7. ถ้างานเป็น training pack หรือ station certification content ให้ใช้ `operator-training` ควบคู่กับ `franchise-execution` เมื่อจำเป็น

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
3. specialist workspace skills 8 ชุดใน `.github/skills/`
4. product/delivery skills 4 ชุดใน `.github/skills/`
5. reference bundles ใต้ `references/` ของแต่ละ skill สำหรับ progressive loading
6. เอกสาร operating model ฉบับนี้สำหรับใช้อ้างอิงร่วมกัน