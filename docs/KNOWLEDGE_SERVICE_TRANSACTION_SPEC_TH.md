# Knowledge Service Transaction Spec

เอกสารนี้สรุป transaction boundary ที่ควรใช้เมื่อระบบย้ายจาก local-first state ไปสู่ Supabase + RLS จริง เพื่อให้ client ส่ง intent ที่เล็ก ชัด และปลอดภัย แทนการเขียนหลายตารางตรง ๆ

## 1. หลักการ

1. client ควรส่ง action intent ไม่ใช่ object snapshot ทั้งก้อน
2. lifecycle state สำคัญต้องเปลี่ยนผ่าน RPC/service layer เท่านั้น
3. ทุก transaction สำคัญต้องสร้าง `audit_events`
4. source of truth ของ runtime ยังคงเป็น `release_projections.release_status = active` ไม่ใช่ผล review หรือ flags อื่น

## 2. Active Core RPCs

| RPC / function | actor หลัก | input หลัก | side effects |
| --- | --- | --- | --- |
| `submit_review_task_decision(...)` | reviewer ตาม role | `task_id`, `decision`, `review_notes`, `blocking_issues` | update `review_tasks`, append audit, sync `knowledge_packages.package_status` |
| `sync_package_status_from_review_tasks(...)` | `knowledge_curator`, assigned reviewer ผ่าน orchestration, `qa_release`, `executive_owner`, `admin` | `package_id` | aggregate reviewer decisions แล้วขยับ `package_status` |
| `activate_release_projection(...)` | `qa_release`, `executive_owner`, `admin` | `projection_id`, `allow_high_risk` | supersede active projection เดิม, mark package released, update family pointer, append audit |
| `rollback_release_projection(...)` | `qa_release`, `executive_owner`, `admin` | `projection_id`, optional `target_projection_id` | mark current active projection rolled_back, restore previous projection as active, update family pointer, append audit |
| `batch_release_blocker_count(...)` | authenticated / service | `batch_id` | นับ unresolved blocker specs |
| `append_batch_disposition(...)` | `branch_manager`, `central_operator`, `qa_release`, `admin` | `batch_id`, `disposition`, `reason_code`, `trigger_measurement_id`, `decision_notes` | append immutable disposition row + audit |
| `promote_agent_artifact_to_knowledge_package(...)` | governance roles / service | `artifact_id`, `target_payload` | upsert `package_families` / `knowledge_packages`, optional seed `review_tasks`, mark artifact emitted |

## 3. Detailed Flow Specs

### 3.1 `submit_review_task_decision(...)`

Actor:
reviewer role ที่ตรงกับ `review_tasks.review_role` หรือ release authority

Input:
`task_id`, `decision`, `review_notes`, `blocking_issues[]`

DB actions:
1. lock `review_tasks` row
2. ตรวจว่า caller มีสิทธิ์ review role นั้น
3. update decision / notes / blocking issues / completed timestamp
4. insert `audit_events`
5. call `sync_package_status_from_review_tasks(...)`

Guards:
1. `blocking_issues` ต้องเป็น JSON array
2. caller ต้อง match reviewer domain หรือเป็น release authority
3. task ต้องมีอยู่จริง

Output:
`task_id` และ client ควร re-fetch package status หลัง call สำเร็จ

### 3.2 `sync_package_status_from_review_tasks(...)`

Actor:
direct caller หลักคือ `knowledge_curator`, `qa_release`, `executive_owner`, `admin` และ internal orchestration หลัง `submit_review_task_decision(...)` อาจเรียกใน context ของ reviewer ที่เกี่ยวข้องได้

Input:
`package_id`

DB actions:
1. lock `knowledge_packages` row
2. aggregate review decisions หลักจาก `review_tasks`
3. เปลี่ยน `package_status` ตาม aggregation result
4. insert `audit_events` เมื่อ status เปลี่ยน

Guards:
1. package ต้องไม่อยู่ใน `released` หรือ `archived`
2. caller ต้องเป็น role ที่ได้รับมอบหมายให้ sync lifecycle หรือเป็น reviewer ที่เรียกผ่าน orchestration path ตาม policy

Output:
`package_status` ใหม่

### 3.3 `activate_release_projection(...)`

Actor:
`qa_release`, `executive_owner`, `admin`

Input:
`projection_id`, `allow_high_risk`

DB actions:
1. lock projection + package
2. validate package status และ risk level
3. supersede active projection เดิมของ `runtime_key`
4. set projection ใหม่เป็น `active`
5. set package เป็น `released`
6. update `package_families.active_package_id`
7. append audit อย่างน้อย 2 เหตุการณ์

Guards:
1. package ต้อง `approved` หรือ `released`
2. `risk_level = red_zone` ห้ามผ่านเส้นทางปกติ
3. ถ้า `risk_level = high` และใช้ explicit override ต้องเป็น `executive_owner` หรือ `admin`
4. caller ต้องเป็น release authority

Output:
`projection_id` ที่ถูก activate

### 3.4 `rollback_release_projection(...)`

Actor:
`qa_release`, `executive_owner`, `admin`

Input:
`projection_id`, optional `target_projection_id`

DB actions:
1. lock active projection row
2. resolve rollback target จาก `supersedes_projection_id` หรือ explicit target
3. mark current projection เป็น `rolled_back`
4. restore target projection เป็น `active`
5. update `package_families.active_package_id`
6. append audit อย่างน้อย 2 เหตุการณ์

Guards:
1. caller ต้องเป็น release authority
2. projection ต้นทางต้องอยู่สถานะ `active`
3. target projection ต้องมี `runtime_key` เดียวกัน
4. target projection ต้องอยู่สถานะ `superseded` หรือ `rolled_back`

Output:
`projection_id` ของ rollback target ที่ถูก restore เป็น active

### 3.5 `append_batch_disposition(...)`

Actor:
`branch_manager`, `central_operator`, `qa_release`, `admin`

Input:
`batch_id`, `disposition`, `reason_code`, `trigger_measurement_id`, `decision_notes`

DB actions:
1. lock batch row
2. ตรวจ `site_code` access ถ้า caller ไม่ใช่ governance role
3. ถ้า disposition เป็น `released` ให้ตรวจ blocker specs ก่อน
4. append row ใหม่ใน `batch_dispositions`
5. insert audit event

Guards:
1. batch ต้องมีอยู่จริง
2. caller ต้องมีสิทธิ์ระดับ disposition
3. ถ้าจะ `released` ต้องไม่มี unresolved release blockers

Output:
`disposition_id`

### 3.6 `batch_release_blocker_count(...)`

Actor:
authenticated/service

Input:
`batch_id`

DB actions:
อ่าน `quality_specs` และ latest measurement ต่อ spec เพื่อคำนวณ blocker count

Guards:
ใช้เป็น helper เท่านั้น ไม่ควรถูกตีความเป็นสถานะถาวรของ batch

Output:
จำนวน blocker ที่ยังไม่ผ่าน

### 3.7 DS-01 Menu Dossier Intake Pattern

สำหรับเอกสารเชิงลึกแบบ DS-01 ต่อสูตรหรือเมนูเดี่ยว ให้ใช้ transaction path นี้:

1. รับ artifact เป็นต้นทางในรูป `knowledge_package_candidate` หรือ `document_draft`
2. promote เข้า `package_families` / `knowledge_packages` ก่อน โดยตั้ง projection intent เป็น `reference_only`
3. สร้าง `knowledge_documents` เป็น `PK01`, `PK02`, `PK03` และแตก `document_sections` ตามหัวข้อหลัก
4. แยก claim ที่แตะ pH, a_w, F0, thermal lethality, shelf life, reduced-oxygen packaging, หรือ clinical-adjacent statement ลง `scientific_claims`
5. ห้ามเปิดทางให้ artifact ชุดนี้ activate `runtime_manual` หรือ `guarded_master_data_change` โดยตรงจนกว่าจะผ่าน review ตามบทบาทที่เกี่ยวข้อง

Guard เพิ่มสำหรับ path นี้:

1. ห้ามเขียนค่าจาก DS-01 draft ตรงเข้า `release_projections`
2. ห้าม bypass ไปแก้ local fallback runtime files เพื่อทำให้ข้อมูลดูเหมือน released แล้ว
3. ถ้ามี packaging หรือ shelf-life claim ต้องถือเป็น draft scientific claim จนกว่าจะมี validation record ระบุ product, package, และ safety basis ชัดเจน

template และ field guidance สำหรับ path นี้อยู่ที่ [docs/DS01_MENU_DOSSIER_TEMPLATE_TH.md](docs/DS01_MENU_DOSSIER_TEMPLATE_TH.md)

## 4. Recommended Next RPCs

| RPC | เหตุผล |
| --- | --- |
| `request_package_review(...)` | เปิด review tasks มาตรฐาน, validate package readiness, ย้ายสถานะเป็น `in_review` |
| `record_batch_measurement(...)` | ผูก measurement กับ `quality_spec_id`, calibration record, evidence URI และ pass/fail logic |
| `create_production_batch(...)` | คุมการสร้าง batch ให้ผูก active release projection ที่ถูกต้องตั้งแต่ต้น |
| `start_mock_recall(...)` | ดึง backward/forward trace แบบ transaction-safe สำหรับ recall exercise |
| `request_operational_override(...)` | รองรับ deviation ชั่วคราวรายวันแบบ site-scoped โดยไม่แก้ active release projection |
| `approve_operational_override_request(...)` | ทำให้ override ถูก approve/activate ภายใต้ effective window และ policy ของ site |
| `record_training_verification(...)` | เก็บผล See it / Try it / Check it พร้อม quiz/sensor/evidence |
| `issue_station_certification(...)` | เปลี่ยน verification history ให้กลายเป็นสิทธิ์เข้าประจำ station/KDS |
| `authorize_station_login(...)` | ใช้ผล `See it, Try it, Check it` เพื่อตัดสินว่า operator เข้าทำ station/KDS นี้ได้หรือไม่ |
| `record_dispatch_handover(...)` | เก็บ final temp, seal evidence, rider handover timestamp, และ delayed-dispatch decision |
| `log_verification_event(...)` | รับ AIQC / visual QC / PPE / hygiene event เข้าระบบพร้อม override path และ audit |
| `capture_waste_event(...)` | เก็บ waste evidence เพื่อ feed กลับเข้า forecasting, yield review, และ package improvement |

### 4.1 Agent Orchestration RPCs

RPC ชุดนี้ใช้กับ control plane สำหรับ multi-agent execution โดยตรง ไม่ใช่ business truth layer:

| RPC / function | actor หลัก | หน้าที่ |
| --- | --- | --- |
| `start_agent_workflow(...)` | governance roles หรือ site manager ที่มี site access | เปิด workflow orchestration และผูก context กับ package/release/batch/site |
| `queue_agent_run(...)` | governance roles / service | วาง run ของ agent ตัวถัดไปภายใต้ workflow เดียวกัน |
| `resolve_agent_handoff(...)` | governance roles / service | บันทึก handoff ระหว่าง agent และสถานะ proposed/accepted/declined |
| `complete_agent_run(...)` | governance roles / service | ปิด run พร้อม summary, structured output, error, และ optional workflow status update |
| `register_agent_artifact(...)` | governance roles / service | ผูก output ของ agent เข้ากับ draft package, validation report, SQL patch, หรือ linked business entity |
| `promote_agent_artifact_to_business_entity(...)` | governance roles / service | dispatch artifact ที่ approved แล้วเข้า business RPC ที่เหมาะสม และ mark artifact เป็น emitted |
| `promote_agent_artifact_to_knowledge_package(...)` | governance roles / service | dispatch approved `knowledge_package_candidate` เข้า `package_families` / `knowledge_packages`, optional seed `review_tasks`, แล้ว mark artifact เป็น emitted |
| `promote_agent_artifact_to_review_task_decision(...)` | governance roles / service | dispatch approved `review_packet` เข้า `submit_review_task_decision(...)` แล้ว mark artifact เป็น emitted |
| `promote_agent_artifact_to_release_projection_activation(...)` | release authority / service | dispatch approved `runtime_patch` หรือ `validation_report` เข้า `activate_release_projection(...)` แล้ว mark artifact เป็น emitted |
| `promote_agent_artifact_to_knowledge_document(...)` | governance roles / service | dispatch approved `document_draft` เข้า `knowledge_documents` และ optional `document_sections` แล้ว mark artifact เป็น emitted |

scope รอบแรกของ dispatcher นี้ intentionally แคบ:

1. `override_packet` -> `request_operational_override(...)`
2. `training_packet` -> `record_training_verification(...)`
3. `handover_report` -> `record_dispatch_handover(...)`

สิ่งที่ยัง intentionally ไม่รวมใน generic dispatcher รอบแรก:

1. `knowledge_packages`
2. `approve_operational_override_request(...)` และ `issue_station_certification(...)`

review-task promotion ตอนนี้แยกเป็น dedicated bridge แล้ว:

1. `knowledge_package_candidate` -> `promote_agent_artifact_to_knowledge_package(...)` -> `package_families` / `knowledge_packages` / optional `review_tasks`
2. `review_packet` -> `promote_agent_artifact_to_review_task_decision(...)` -> `submit_review_task_decision(...)`
3. `runtime_patch` / `validation_report` -> `promote_agent_artifact_to_release_projection_activation(...)` -> `activate_release_projection(...)`
4. `document_draft` -> `promote_agent_artifact_to_knowledge_document(...)` -> `knowledge_documents` / `document_sections`

## 5. Frontend Integration Rules

1. React client ควรเรียก RPC ผ่าน thin data-access layer ไม่ผูก SQL shape ตรงกับ component
2. หลัง RPC สำเร็จให้ refresh เฉพาะ query group ที่ได้รับผล เช่น package header, release center, batch detail
3. UI ห้าม derive permission จาก tab visibility อย่างเดียว ต้องยอมรับว่าบาง action อาจถูก RLS/RPC ปฏิเสธ
4. error message จาก RPC ควรถูก map เป็นข้อความ operational ที่ทีมใช้งานเข้าใจได้ เช่น release blocker ยังไม่ผ่าน, ไม่มีสิทธิ์สำหรับ site นี้, หรือ package ยังไม่ approved

รายละเอียดระดับ table, guard, และ migration สำหรับ phase-2 object ชุดแรกอยู่ใน [docs/FRANCHISE_EXECUTION_PHASE2_SCHEMA_TH.md](docs/FRANCHISE_EXECUTION_PHASE2_SCHEMA_TH.md)

รายละเอียดของ control plane สำหรับ multi-agent system อยู่ใน [docs/AGENT_ORCHESTRATION_CONTROL_PLANE_TH.md](docs/AGENT_ORCHESTRATION_CONTROL_PLANE_TH.md)

## 6. Files ที่เกี่ยวข้อง

1. [docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md](docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md)
2. [docs/KNOWLEDGE_AUTH_RLS_MODEL_TH.md](docs/KNOWLEDGE_AUTH_RLS_MODEL_TH.md)
3. [supabase/migrations/20260404144000_knowledge_quality_orchestration_and_rls.sql](supabase/migrations/20260404144000_knowledge_quality_orchestration_and_rls.sql)
4. [supabase/migrations/20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql](supabase/migrations/20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql)
5. [supabase/migrations/20260404150000_franchise_execution_phase2_foundation.sql](supabase/migrations/20260404150000_franchise_execution_phase2_foundation.sql)
6. [supabase/migrations/20260404151000_franchise_execution_phase2_rpcs_and_rls.sql](supabase/migrations/20260404151000_franchise_execution_phase2_rpcs_and_rls.sql)
7. [supabase/migrations/20260404152000_agent_orchestration_control_plane_foundation.sql](supabase/migrations/20260404152000_agent_orchestration_control_plane_foundation.sql)
8. [supabase/migrations/20260404153000_agent_orchestration_control_plane_rpcs_and_rls.sql](supabase/migrations/20260404153000_agent_orchestration_control_plane_rpcs_and_rls.sql)
9. [supabase/migrations/20260404154000_agent_artifact_promotion_dispatch.sql](supabase/migrations/20260404154000_agent_artifact_promotion_dispatch.sql)