# Agent Orchestration Control Plane

เอกสารนี้ออกแบบชั้น orchestration สำหรับกรณีที่ระบบต้องให้ AI หลายตัวทำงานต่างบทบาทกันใน flow เดียว โดยยังไม่ทำลาย source-of-truth เดิมของ `knowledge_packages`, `review_tasks`, `release_projections`, และ execution tables

## 1. วัตถุประสงค์

ชั้นนี้ต้องตอบโจทย์ 5 ข้อ:

1. แยก agent ตามหน้าที่อย่างชัดเจนในระดับ system data ไม่ใช่แค่ใน editor workflow
2. เก็บ audit ว่า request หนึ่งถูก route ผ่าน agent ตัวไหนบ้าง
3. เก็บ handoff และผลลัพธ์แต่ละช่วงให้ trace ย้อนกลับได้
4. ทำให้ output ของ AI ถูก promote เข้าสู่ business tables แบบมี boundary
5. ผูกทุก run กับ prompt-contract version เพื่อ audit hard constraints ย้อนหลังได้

## 2. สิ่งที่ชั้นนี้ไม่ควรทำ

1. ไม่แทน `review_tasks`
2. ไม่แทน `activate_release_projection(...)`
3. ไม่แทน `batch_dispositions` หรือ execution evidence
4. ไม่ให้ AI run ที่ `completed` ไปตีความว่า release ใช้งานจริงแล้ว

## 3. Conceptual Model

```text
User / System Intent
  -> agent_workflows
  -> agent_runs
  -> agent_handoffs
  -> agent_artifacts
  -> promote into business layer when approved
     - knowledge_packages / review_tasks
     - release_projections
     - operational_override_requests
     - training_verifications / station_certifications
     - dispatch_handover_events
```

## 4. Core Tables

### 4.1 `agent_definitions`

ใช้เก็บ canonical registry ของ agent ที่ระบบอนุญาตให้ route งานไปหา

fields หลัก:

1. `agent_key`
2. `display_name`
3. `responsibility_scope`
4. `input_contract_json`
5. `output_contract_json`
6. `allowed_handoff_targets`
7. `uses_prompt_package`
8. `requires_human_review`
9. `is_active`

baseline agents ที่ควร seed ตั้งแต่แรก:

1. `system_orchestrator`
2. `knowledge_curator`
3. `food_science_reviewer`
4. `schema_orchestrator`
5. `runtime_playbook_builder`
6. `franchise_execution_designer`
7. `release_qa_reviewer`

### 4.2 `agent_workflows`

ใช้แทน business-level request หนึ่งก้อน เช่น “รับ prompt package ใหม่”, “ขอ schema change”, “ตรวจ release readiness”, “วิเคราะห์ site incident”

context ที่ควรผูกได้:

1. `package_id`
2. `release_projection_id`
3. `production_batch_id`
4. `override_request_id`
5. `training_verification_id`
6. `station_certification_id`
7. `dispatch_handover_event_id`
8. `site_code`
9. `runtime_key`

workflow status แนะนำ:

1. `draft`
2. `queued`
3. `running`
4. `awaiting_human_input`
5. `awaiting_review`
6. `completed`
7. `failed`
8. `cancelled`
9. `archived`

### 4.3 `agent_runs`

ใช้เก็บการ execute ทีละช่วงของแต่ละ agent ภายใต้ workflow เดียว

run status แนะนำ:

1. `queued`
2. `running`
3. `blocked`
4. `awaiting_human_input`
5. `awaiting_review`
6. `succeeded`
7. `failed`
8. `cancelled`

ข้อมูลสำคัญ:

1. `agent_definition_id`
2. `agent_key`
3. `parent_run_id`
4. `run_sequence`
5. `input_summary` และ `input_payload`
6. `output_summary` และ `output_payload`
7. `prompt_contract_version`
8. `model_name`
9. `error_summary`

### 4.4 `agent_handoffs`

ใช้เก็บเหตุการณ์ handoff จาก agent หนึ่งไปอีก agent หนึ่งโดยไม่ต้องทำให้ทุก handoff กลายเป็น implicit state transition

สถานะที่แนะนำ:

1. `proposed`
2. `accepted`
3. `declined`
4. `superseded`
5. `expired`

เหตุผลที่ควรมีตารางนี้แยก:

1. ทำให้รู้ว่าใครเป็นคน route
2. รู้ว่า handoff ไหนถูกปฏิเสธหรือ escalate
3. ทำ analytics เรื่อง workflow efficiency ได้ภายหลัง

### 4.5 `agent_artifacts`

ใช้เก็บ output ที่มีมูลค่าเชิงระบบ เช่น draft doc, diff summary, SQL proposal, validation report, runtime patch candidate

metadata review ที่ควรเก็บเพิ่มเมื่อ artifact ถูก human gate แล้ว:

1. `review_notes`
2. `reviewed_by`
3. `reviewed_at`

artifact status แนะนำ:

1. `proposed`
2. `attached`
3. `approved`
4. `rejected`
5. `superseded`
6. `emitted`

artifact type แนะนำ:

1. `document_draft`
2. `knowledge_package_candidate`
3. `review_packet`
4. `runtime_patch`
5. `sql_migration`
6. `validation_report`
7. `override_packet`
8. `training_packet`
9. `handover_report`
10. `prompt_diff`
11. `other`

## 5. Promotion Boundary

agent output ต้อง promote เข้า business layer แบบชัดเจนเท่านั้น:

1. override packet -> `operational_override_requests`
2. training packet -> `training_verifications`
3. handover report -> `dispatch_handover_events`
4. knowledge package candidate -> `knowledge_packages` / `package_families` ผ่าน `promote_agent_artifact_to_knowledge_package(...)`
5. document draft -> `knowledge_documents` / `document_sections` ผ่าน `promote_agent_artifact_to_knowledge_document(...)`
6. review packet -> `review_tasks` ผ่าน `promote_agent_artifact_to_review_task_decision(...)` ที่ dispatch ต่อเข้า `submit_review_task_decision(...)`
7. runtime patch candidate / validation report -> `release_projections` ผ่าน `promote_agent_artifact_to_release_projection_activation(...)` ที่ dispatch ต่อเข้า `activate_release_projection(...)`

หลักการสำคัญ:

1. `agent_artifacts` เป็น staging/control-plane record
2. business table คือ record ที่มีผล operational จริง
3. promotion dispatcher รอบแรกควร dispatch เข้า business RPC ที่มีอยู่แล้ว แทนการเขียนตาราง business ตรง
4. knowledge/review/release promotion ยังควรแยกเป็น dedicated RPCs มากกว่าใช้ generic dispatcher กว้างเกินไป

## 6. RLS และ Security Principles

1. governance roles เห็นทุก workflow/run/handoff/artifact ได้
2. branch roles เห็นเฉพาะ workflow ที่ผูกกับ site ของตัวเอง หรือ workflow ที่ตัวเองร้องขอ
3. runtime app ทั่วไปไม่ควร query control-plane tables เป็น source of truth สำหรับ operator execution
4. only RPC/service layer ควรสร้างหรือปิด `agent_runs`
5. human escalation ต้องถูกบันทึกเป็น status ชัดเจน ไม่ปล่อยให้หายไปใน free text

## 7. Recommended RPCs

RPC ที่ถูก implement ในรอบนี้แล้ว:

1. `start_agent_workflow(...)`
2. `queue_agent_run(...)`
3. `resolve_agent_handoff(...)`
4. `complete_agent_run(...)`
5. `register_agent_artifact(...)`
6. `review_agent_artifact(...)`
7. `promote_agent_artifact_to_business_entity(...)`
8. `promote_agent_artifact_to_knowledge_package(...)`
9. `promote_agent_artifact_to_review_task_decision(...)`
10. `promote_agent_artifact_to_release_projection_activation(...)`
11. `promote_agent_artifact_to_knowledge_document(...)`

RPC ที่ยังควรมีในรอบถัดไป:

1. `cancel_agent_workflow(...)`
2. `escalate_agent_workflow_to_human(...)`
3. `retry_agent_run(...)`
4. dedicated review-open / review-board bootstrap RPC ถ้าต้องการแยก package upsert ออกจาก review initiation ให้ชัดกว่า `open_review=true`
5. runtime source-branch/code-release paths ที่ยังไม่ใช่ release-projection activation

## 8. Suggested First Use Cases

### 8.1 Prompt Package Intake

1. `system_orchestrator` เปิด workflow
2. `knowledge_curator` ผนวก package และเช็ก governance fit
3. `food_science_reviewer` ตรวจ hard constraints / compound drift
4. `runtime_playbook_builder` แก้ reference surfaces ที่ low-risk
5. `release_qa_reviewer` ตรวจผลและปิด workflow

### 8.2 Schema Change Request

1. `system_orchestrator` classify งาน
2. `schema_orchestrator` ออก migration และ RLS impact
3. `release_qa_reviewer` ตรวจ policy drift และ missing validation

### 8.3 Site Incident / Temporary Deviation

1. `system_orchestrator` route งานเข้า execution lane
2. `franchise_execution_designer` สร้าง override packet หรือ dispatch reasoning
3. ถ้าต้องมี schema/runtime change ค่อย handoff ต่อไป specialist อื่น

## 9. Files ที่เกี่ยวข้อง

1. [docs/MULTI_AGENT_OPERATING_MODEL_TH.md](docs/MULTI_AGENT_OPERATING_MODEL_TH.md)
2. [docs/MASTER_AI_PROMPT_PACKAGE_V1.json](docs/MASTER_AI_PROMPT_PACKAGE_V1.json)
3. [docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md](docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md)
4. [docs/KNOWLEDGE_SERVICE_TRANSACTION_SPEC_TH.md](docs/KNOWLEDGE_SERVICE_TRANSACTION_SPEC_TH.md)
5. [supabase/migrations/20260404152000_agent_orchestration_control_plane_foundation.sql](supabase/migrations/20260404152000_agent_orchestration_control_plane_foundation.sql)
6. [supabase/migrations/20260404153000_agent_orchestration_control_plane_rpcs_and_rls.sql](supabase/migrations/20260404153000_agent_orchestration_control_plane_rpcs_and_rls.sql)
7. [supabase/migrations/20260404154000_agent_artifact_promotion_dispatch.sql](supabase/migrations/20260404154000_agent_artifact_promotion_dispatch.sql)