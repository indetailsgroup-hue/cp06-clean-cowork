# Knowledge Auth and RLS Model

เอกสารนี้ทำหน้าที่แปลง blueprint section 19 ให้เป็น model ที่พร้อมใช้กับ Supabase auth claims, RLS, และ RPC hardening โดยอิงกับข้อเท็จจริงของ repo ปัจจุบันที่ UI ยังมีเพียง `workspaceAudience = central | branch`

## 1. Security Principles

1. `workspaceAudience` เป็น UX state ไม่ใช่ security boundary
2. security boundary จริงต้องอยู่ที่ JWT claims + RLS + RPC guards
3. runtime branch client ต้องอ่านเฉพาะ active release payload และ batch/evidence ของ site ตัวเอง
4. draft knowledge, scientific claims, risk flags, และ review notes เป็นข้อมูล governance ไม่ใช่ข้อมูล operational runtime
5. status transition สำคัญต้องทำผ่าน `security definer` function ที่มี role/site validation ชัดเจน

## 2. JWT Claim Contract

ใช้ `app_metadata` เป็น contract กลางที่ทั้ง RLS และ frontend access model อ้างอิงร่วมกัน

| Claim path | Type | Required | ตัวอย่าง | ใช้กับอะไร |
| --- | --- | --- | --- | --- |
| `app_metadata.roles` | `text[]` | yes | `['branch_manager']` | ตรวจ app role หลัก |
| `app_metadata.workspace_audiences` | `text[]` | yes | `['branch']` | คุมว่าผู้ใช้สลับ UI audience อะไรได้ |
| `app_metadata.site_codes` | `text[]` | branch/ops | `['BKK-SILOM-01']` | จำกัดการอ่าน batch/evidence ตาม site |
| `app_metadata.capabilities` | `text[]` | no | `['batch.release_local', 'override.approve_site', 'training.verify', 'station.certify', 'dispatch.handover', 'sensory.record', 'environmental.record', 'capa.manage']` | แตก capability เฉพาะงานในอนาคต |
| `app_metadata.market_scopes` | `text[]` | no | `['th']` | ใช้กรอง label/allergen ตามตลาด |
| `app_metadata.employee_code` | `text` | recommended | `EMP-1042` | อ้างใน audit/event logs |

ตัวอย่าง payload:

```json
{
  "app_metadata": {
    "roles": ["branch_manager"],
    "workspace_audiences": ["branch"],
    "site_codes": ["BKK-SILOM-01"],
    "capabilities": ["batch.release_local", "sensory.record", "environmental.record", "capa.manage"],
    "market_scopes": ["th"],
    "employee_code": "EMP-1042"
  }
}
```

## 3. Canonical App Roles

| App role | UI audience | สิ่งที่ควรทำได้ | สิ่งที่ห้ามทำ |
| --- | --- | --- | --- |
| `branch_operator` | `branch` | อ่าน active release, ดู batch/measurement ของ site ตัวเอง, บันทึก measurement ผ่าน RPC | เห็น draft packages หรือ review notes |
| `branch_manager` | `branch` | ทำสิทธิ์ของ branch operator และ append disposition ของ site ตัวเอง | activate release projection ระดับระบบ |
| `central_operator` | `central` | เห็น operational evidence ข้าม site, จัดการ flow ครัวกลาง, ช่วย hold/rework | ปล่อย high-risk release โดยลำพัง |
| `knowledge_curator` | `central` | curate package, จัดเอกสาร, sync package status | approve แทน reviewer domain อื่นโดยไม่มี policy |
| `food_science` | `central` | review claims, pH, aw, shelf life, thermal target | ปล่อย release ตรงถ้าไม่ใช่ release authority |
| `operations` | `central` | review SOP, feasibility, branch load, process risk | override scientific decision โดยไม่มี policy |
| `finance` | `central` | review cost, yield, GP guardrail, commercial impact | mutate runtime release payload ตรง |
| `qa_release` | `central` | gate release, อ่าน audit, ตัดสิน batch release/hold | approve red-zone โดยไม่มี escalation |
| `executive_owner` | `central` | sign-off high-risk/red-zone release และ policy override | ใช้เป็น runtime operator ทั่วไป |
| `admin` | `central` หรือทั้งสอง | platform admin, emergency access, governance visibility | ใช้แทน ordinary branch identity ในงานปกติ |

## 4. Mapping กับแอปปัจจุบัน

ตอนนี้แอปมีเพียง state `central | branch` ใน [src/data/workspaceAudience.ts](src/data/workspaceAudience.ts) ซึ่งเหมาะกับการควบคุม layout และ visible tabs แต่ยังไม่พอสำหรับ production auth model

mapping ที่ควรใช้คือ:

| UI audience | role ที่พบบ่อย |
| --- | --- |
| `branch` | `branch_operator`, `branch_manager` |
| `central` | `central_operator`, `knowledge_curator`, `food_science`, `operations`, `finance`, `qa_release`, `executive_owner`, `admin` |

ถ้าผู้ใช้มีหลาย role เช่น `admin` + `branch_manager` ให้ frontend ใช้ `workspace_audiences` เป็นตัวบอกว่าควรเปิด toggle อะไรให้เลือก แต่ให้ RLS เป็นตัวตัดสินสุดท้ายเสมอ

## 5. Table Access Matrix

| Table family | Select ได้โดยใคร | Write path ที่แนะนำ |
| --- | --- | --- |
| `release_projections` ที่ `active` | authenticated ทุก role | release RPC เท่านั้น |
| `release_projections` ทั้งหมด | `central_operator`, reviewer roles, release roles, `admin` | release RPC เท่านั้น |
| `package_families`, `knowledge_packages`, `knowledge_documents`, `document_sections`, `scientific_claims`, `operational_modules`, `branch_playbooks` | central/reviewer/release roles, `admin` | backend/service หรือ curator RPC |
| `review_tasks` | matching reviewer role, release roles, `knowledge_curator`, `admin` | `submit_review_task_decision(...)` |
| `quality_specs`, `allergen_matrix`, `delivery_profiles` | active release rows ให้ runtime อ่านได้, draft rows ให้เฉพาะ governance roles | backend/service หรือ release packaging RPC |
| `production_batches`, `batch_measurements`, `batch_dispositions` | role ที่มี `site_code` ตรง หรือ governance roles | measurement/disposition RPC |
| `source_lots`, `batch_lot_links` | governance roles และ branch roles เฉพาะ lot ที่ผูกกับ site ตัวเอง | receiving / traceability RPC |
| `instrument_calibrations` | branch operational roles + governance roles | QA/backend |
| `operational_override_requests` | governance roles เห็นทั้งหมด, site manager เห็น site ของตัวเอง, branch runtime เห็น active override ของ site ตัวเอง | override RPC |
| `training_verifications`, `station_certifications` | governance roles เห็นทั้งหมด, site trainer/certifier เห็น site ของตัวเอง, พนักงานเห็น record ของตัวเอง | training/certification RPC |
| `dispatch_handover_events` | role ที่มี `site_code` ตรง หรือ governance roles | dispatch handover RPC |
| `approved_vendors`, `phytochem_specs`, `geographical_origins` | governance roles | dedicated phase-2b RPCs |
| `supplier_coa_records`, `lot_origin_claims` | governance roles และ site roles เฉพาะ lot ที่ link กลับไป site ตัวเองได้ | dedicated phase-2b RPCs |
| `sensory_panel_sessions`, `sensory_scores`, `objective_sensory_measurements`, `environmental_checks`, `capa_cases`, `capa_evidence` | governance roles หรือ role ที่มี `site_code` ตรงตาม policy | dedicated phase-2b RPCs |
| `training_modules` | governance roles เห็นทั้งหมด, runtime อ่านเฉพาะ active modules ที่ผูก active release | backend/service หรือ release packaging path |
| `digital_labels` | governance roles เห็นทั้งหมด, runtime อ่านเฉพาะ labels ที่ `released` และผูก active release | dedicated phase-2b RPCs |
| `agent_definitions` | authenticated เห็น active definitions, governance roles เห็นทั้งหมด | service / seed migration |
| `agent_workflows`, `agent_runs`, `agent_handoffs`, `agent_artifacts` | governance roles เห็นทั้งหมด, requester เห็นของตัวเอง, site roles เห็น workflow ที่ผูกกับ site ของตัวเอง | agent orchestration RPCs |
| `audit_events` | `qa_release`, `executive_owner`, `admin` | เขียนโดย orchestration functions เท่านั้น |

## 6. RPC Boundary ที่ควรยึด

| RPC | ใครเรียกได้ | ทำอะไร |
| --- | --- | --- |
| `submit_review_task_decision(...)` | reviewer role ที่ตรงกับ task, release roles, `admin` | update decision, notes, blocking issues, audit, sync package status |
| `sync_package_status_from_review_tasks(...)` | `knowledge_curator`, reviewer ที่ sync ผ่าน `submit_review_task_decision(...)`, release roles, `admin` | รวมผล reviewer 3 หลักและขยับ lifecycle |
| `activate_release_projection(...)` | `qa_release`, `executive_owner`, `admin` | ทำให้ 1 runtime key มี active projection เดียว |
| `append_batch_disposition(...)` | `branch_manager` พร้อม site access หรือ `central_operator`, `qa_release`, `admin` | append disposition row แบบ immutable |
| `batch_release_blocker_count(...)` | authenticated/service | ใช้เป็น guard/read helper |
| `request_operational_override(...)` | site manager หรือ governance role ตาม policy | เปิดคำขอ deviation ชั่วคราวแบบ site-scoped |
| `approve_operational_override_request(...)` | central ops / release roles / site manager ที่มี capability | อนุมัติและ activate override ตาม effective window |
| `record_training_verification(...)` | trainer/certifier ที่มีสิทธิ์ใน site นั้น | บันทึก See it / Try it / Check it evidence |
| `issue_station_certification(...)` | certifier ที่มีสิทธิ์ใน site นั้น | ออก certification เมื่อครบ verification steps |
| `authorize_station_login(...)` | self-check, site manager, หรือ governance role | ตรวจว่า employee เข้าสถานี/KDS นี้ได้หรือไม่ |
| `record_dispatch_handover(...)` | governance roles หรือ branch runtime ที่มี site access และ capability `dispatch.handover` | เก็บ seal/temp/rider/handover proof |
| `set_vendor_approval_status(...)` | `food_science`, `finance`, release roles, `admin` | เปลี่ยนสถานะ vendor approval พร้อม audit |
| `record_supplier_coa(...)` / `verify_supplier_coa(...)` | `food_science`, release roles, `admin` | เก็บและ verify COA ระดับ lot |
| `record_sensory_panel_session(...)` | governance roles หรือ site manager ที่มี capability `sensory.record` | บันทึก sensory session พร้อม child scores/measurements |
| `record_environmental_check(...)` | governance roles หรือ site role ที่มี capability `environmental.record` | บันทึก hygiene / ATP / environmental evidence |
| `open_capa_case(...)`, `append_capa_evidence(...)`, `transition_capa_case(...)` | governance roles หรือ branch manager ที่มี capability `capa.manage` | เปิด ติดตาม และปิด CAPA case |
| `set_digital_label_status(...)` | `knowledge_curator`, release roles, `admin` โดย release ต้องใช้ release authority | เปลี่ยนสถานะ digital label และ guard release path |
| `start_agent_workflow(...)` | governance roles หรือ site manager ที่มี site access | เปิด workflow orchestration สำหรับ multi-agent task |
| `queue_agent_run(...)` | governance roles / service | queue run ของ agent ตัวถัดไป |
| `resolve_agent_handoff(...)` | governance roles / service | บันทึก handoff และสถานะ accept/decline/escalate |
| `complete_agent_run(...)` | governance roles / service | ปิด run และอัปเดต workflow status ตามจำเป็น |
| `register_agent_artifact(...)` | governance roles / service | เก็บ output ของ agent และผูก linked business entity |
| `promote_agent_artifact_to_business_entity(...)` | governance roles / service | dispatch approved artifact เข้า business RPC ของ override/training/handover แล้ว mark artifact เป็น emitted |

## 7. Hardening Rules สำหรับ Security Definer Functions

1. derive actor จาก JWT/email/uid ก่อนเสมอ แล้วค่อย fallback เป็น parameter หรือ `system`
2. ถ้า function แตะ state สำคัญ ต้องตรวจ role ในตัว function ไม่พึ่งแค่ RLS
3. function ที่เปิดให้ client เรียกได้ควร `grant execute` แค่ `authenticated` และ `service_role`
4. function ภายในที่ไม่ควรถูกเรียกจาก client ควร `revoke execute` จาก `anon` และพิจารณาจำกัด `authenticated`
5. อย่าให้ client ส่ง payload ที่สามารถ spoof actor หรือ bypass role ได้
6. control-plane RPCs ควรให้ branch user เปิด workflow ได้เฉพาะกรณี site-scoped request แต่การ queue/complete run ควรอยู่กับ governance/service เท่านั้น
7. promotion dispatcher ควร call business RPC ที่มี guard อยู่แล้ว ไม่ควรเขียน business tables ตรงในรอบแรกของ execution-lane integration

## 8. Rollout Order ที่แนะนำ

1. ตั้ง claim contract ใน Supabase auth / custom access token hook
2. เพิ่ม helper functions สำหรับ `roles`, `workspace_audiences`, `site_codes`, และ actor resolution
3. harden orchestration functions ที่เป็น `security definer`
4. แทนที่ baseline RLS ด้วย role-aware policies
5. เพิ่ม phase-2 capability/RPC layer สำหรับ override, training, station gate, และ dispatch proof
6. เพิ่ม phase-2b capability/RPC/RLS layer สำหรับ vendor/COA/sensory/environmental/CAPA/digital label
7. เพิ่ม agent orchestration control plane ถ้าต้องให้ระบบ route งานระหว่าง AI หลายบทบาทจริง
8. ค่อยเชื่อม frontend access model ให้ใช้ claim-driven audience switch แทน local-only assumption

## 9. Files ที่เกี่ยวข้อง

1. [docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md](docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md)
2. [supabase/migrations/20260404144000_knowledge_quality_orchestration_and_rls.sql](supabase/migrations/20260404144000_knowledge_quality_orchestration_and_rls.sql)
3. [supabase/migrations/20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql](supabase/migrations/20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql)
4. [supabase/migrations/20260404150000_franchise_execution_phase2_foundation.sql](supabase/migrations/20260404150000_franchise_execution_phase2_foundation.sql)
5. [supabase/migrations/20260404151000_franchise_execution_phase2_rpcs_and_rls.sql](supabase/migrations/20260404151000_franchise_execution_phase2_rpcs_and_rls.sql)
6. [supabase/migrations/20260404162000_franchise_execution_phase2b_rpcs_and_rls.sql](supabase/migrations/20260404162000_franchise_execution_phase2b_rpcs_and_rls.sql)
7. [supabase/migrations/20260404152000_agent_orchestration_control_plane_foundation.sql](supabase/migrations/20260404152000_agent_orchestration_control_plane_foundation.sql)
8. [supabase/migrations/20260404153000_agent_orchestration_control_plane_rpcs_and_rls.sql](supabase/migrations/20260404153000_agent_orchestration_control_plane_rpcs_and_rls.sql)
9. [supabase/migrations/20260404154000_agent_artifact_promotion_dispatch.sql](supabase/migrations/20260404154000_agent_artifact_promotion_dispatch.sql)
10. [src/data/workspaceAudience.ts](src/data/workspaceAudience.ts)