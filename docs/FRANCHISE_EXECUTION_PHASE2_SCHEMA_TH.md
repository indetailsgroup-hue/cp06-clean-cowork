# Franchise Execution Phase 2 Schema

เอกสารนี้แปลง phase-2 object ชุดแรกจาก [docs/FRANCHISE_GRADE_DELTA_TH.md](docs/FRANCHISE_GRADE_DELTA_TH.md) ให้กลายเป็น schema และ RPC ที่พร้อมนำไป implement ต่อจาก knowledge/evidence/auth foundation ที่มีอยู่แล้ว

phase-2 รอบนี้จงใจโฟกัส 4 object เท่านั้น:

1. `operational_override_requests`
2. `training_verifications`
3. `station_certifications`
4. `dispatch_handover_events`

เหตุผลคือทั้ง 4 ตัวนี้ปิด `franchise execution gap` ที่มีผลกับหน้างานจริงมากที่สุด โดยยังไม่ทำให้ phase-1 schema บวมเกินจำเป็น

## 1. บทบาทเชิงสถาปัตยกรรม

| Object | ปัญหาที่แก้ | ทำไมไม่ใช้ table เดิมแทน |
| --- | --- | --- |
| `operational_override_requests` | deviation ชั่วคราวระดับ site/day | ไม่ควรแก้ `release_projections` เพราะไม่ได้เปลี่ยน standard ถาวร |
| `training_verifications` | หลักฐาน See it / Try it / Check it | ไม่ใช่ review task ของ package และไม่ใช่ audit event ดิบ |
| `station_certifications` | สิทธิ์เข้าประจำ station/KDS | ไม่ควร derive จาก training rows แบบ ad hoc ทุกครั้ง |
| `dispatch_handover_events` | proof of handover, seal, rider, final temp | `production_batches` กับ `batch_measurements` ยังไม่เก็บ event ที่จุดส่งออกจากครัว |

## 2. Table Design

### 2.1 `operational_override_requests`

ใช้เก็บคำขอ deviation ชั่วคราวที่มีอายุ มี site scope และมี revert path ชัดเจน

| Field | Type | ความหมาย |
| --- | --- | --- |
| `override_code` | text unique | human-readable reference เช่น `OVR-SILOM-20260404-01` |
| `site_code` | text | site ที่ได้รับผล |
| `runtime_key` | text nullable | family/menu key ที่ override เกี่ยวข้อง |
| `target_scope` | enum | `site_only`, `site_runtime_key`, `site_station`, `site_dispatch` |
| `target_key` | text nullable | target ที่ถูก override ถ้า scope ไม่ใช่ `site_only` |
| `request_type` | text | เช่น `vendor_substitution`, `packaging_substitution`, `dispatch_hold` |
| `risk_level` | `public.risk_level` | จำกัดไว้แค่ `low` หรือ `medium` สำหรับ flow นี้ |
| `requested_adjustment` | jsonb object | payload ของสิ่งที่ขอเปลี่ยน |
| `request_status` | enum | `draft`, `submitted`, `approved`, `active`, `rejected`, `cancelled`, `expired`, `reverted` |
| `effective_from` / `effective_until` | timestamptz | หน้าต่างเวลาที่ override มีผล |
| `approved_by` / `approved_at` | text / timestamptz | audit สำหรับคนอนุมัติ |

หลักการ:

1. ใช้สำหรับ Level 1 override เท่านั้น
2. ห้ามใช้กับ `risk_level = high` หรือ `red_zone`
3. 1 target เดียวกันไม่ควรมี active override ซ้อนกันแบบ conflict

### 2.2 `training_verifications`

ใช้เก็บผล verification ของโมเดล `See it, Try it, Check it`

| Field | Type | ความหมาย |
| --- | --- | --- |
| `verification_code` | text unique | reference ของรอบ verification |
| `operator_employee_code` | text | ผู้รับการประเมิน |
| `site_code` | text | site ที่ training เกิดขึ้น |
| `station_code` | text | station ที่ผูกกับ training |
| `training_step` | enum | `see_it`, `try_it`, `check_it` |
| `verification_status` | enum | `pending`, `passed`, `failed`, `waived`, `expired` |
| `release_projection_id` | uuid fk nullable | standard version ที่ถูกใช้สอน/ประเมิน |
| `quiz_score` / `target_score` | numeric nullable | ใช้กับ step ที่เป็น theory/quiz |
| `sensor_payload` | jsonb object | IoT/computer vision/manual evidence summary |
| `evidence_uri` | text nullable | รูป, วิดีโอ, file, หรือ report |
| `verified_by` / `verified_at` | text / timestamptz | assessor sign-off |

หลักการ:

1. record นี้เป็น immutable history ของ training event
2. การอนุญาตเข้าประจำ station ไม่ควรอ่านจากตารางนี้ตรง ๆ แต่ให้อ่านผ่าน `station_certifications`

### 2.3 `station_certifications`

ใช้เก็บสิทธิ์ที่ออกแล้วว่า operator คนใดเข้า station/KDS ไหนได้ภายใต้มาตรฐานใด

| Field | Type | ความหมาย |
| --- | --- | --- |
| `certification_code` | text unique | human-readable certification id |
| `operator_employee_code` | text | ผู้ได้รับสิทธิ์ |
| `site_code` | text | site ที่สิทธิ์นี้มีผล |
| `station_code` | text | station/KDS lane |
| `runtime_key` | text nullable | family/menu context ถ้ามี |
| `release_projection_id` | uuid fk nullable | standard version ที่ certification อ้างอิง |
| `certification_status` | enum | `pending`, `active`, `suspended`, `revoked`, `expired` |
| `requirements_snapshot` | jsonb object | snapshot ของ requirement/criteria ตอนออกสิทธิ์ |
| `source_verification_ids` | uuid[] | training rows ที่ใช้เป็นหลักฐาน |
| `valid_from` / `valid_until` | timestamptz | อายุของ certification |

หลักการ:

1. 1 operator/site/station มี active certification ได้ไม่เกิน 1 row
2. การออก certification ต้องอาศัย training steps ครบก่อน หรือมี policy waiver ที่ encode ใน snapshot ชัดเจน

### 2.4 `dispatch_handover_events`

ใช้เก็บ event จุดส่งออกจากครัวเพื่อปิด gap เรื่อง SWAT, seal, rider handover, และ delay proof

| Field | Type | ความหมาย |
| --- | --- | --- |
| `order_reference` | text | order หรือ ticket reference |
| `site_code` | text | site ที่ส่งออก |
| `menu_key` | text | เมนูที่ส่งออก |
| `runtime_key` | text | family/component key ที่เกี่ยวข้อง |
| `batch_id` | uuid fk | batch ที่ถูกใช้ใน order นี้ |
| `handover_status` | enum | `prepared`, `sealed`, `handed_over`, `delayed`, `returned`, `cancelled` |
| `rider_reference` | text nullable | rider / dispatch reference |
| `seal_check` | `public.measure_pass_fail` | สถานะ seal integrity |
| `final_temp_c` | numeric nullable | final temperature ตอนใกล้ handover |
| `dispatch_window_min` | integer nullable | validated window ที่อ้างอิง |
| `delay_minutes` | integer nullable | ระยะเวลาที่ delay |
| `handover_evidence_uri` | text nullable | รูป/วิดีโอ/attachment ที่จุดส่งมอบ |

หลักการ:

1. event นี้เป็น append-only log ระดับ order/handover
2. ใช้ทั้งเพื่อ audit และเพื่อเชื่อม delayed delivery decision กลับเข้า operation analytics

## 3. Views และ Constraints ที่แนะนำ

ควรมีอย่างน้อย:

1. `active_operational_override_requests`
2. `current_station_certifications`
3. `current_dispatch_handover_events`

constraints สำคัญ:

1. override active ชน target เดียวกันได้ไม่เกิน 1 row
2. station certification active ซ้อนกันที่ operator/site/station เดียวกันไม่ได้
3. `effective_until >= effective_from`
4. `valid_until >= valid_from`
5. `delay_minutes` และ `dispatch_window_min` ต้องไม่ติดลบ

## 4. RPC Boundary

| RPC | หน้าที่ | guard สำคัญ |
| --- | --- | --- |
| `request_operational_override(...)` | เปิดคำขอ override แบบ site-scoped | caller ต้องขอได้ใน site นั้น และ risk ต้องไม่เกิน medium |
| `approve_operational_override_request(...)` | approve/activate/reject override | caller ต้องมีสิทธิ์ approve และ request ต้องอยู่สถานะที่ถูกต้อง |
| `record_training_verification(...)` | บันทึก See/Try/Check result | caller ต้องเป็น trainer/certifier ใน site นั้น |
| `issue_station_certification(...)` | ออก certification | ต้องมี passed/waived steps ครบ `see_it`, `try_it`, `check_it` |
| `authorize_station_login(...)` | ตัดสินว่าเข้า station ได้หรือไม่ | caller ต้องเป็น self-check/site manager/governance role |
| `record_dispatch_handover(...)` | บันทึก seal/temp/rider proof | governance roles ทำได้ตรง ๆ; branch runtime ต้องมี site access, capability `dispatch.handover`, และ batch ต้องอยู่ site เดียวกัน |

## 5. RLS Principles

1. `operational_override_requests`: governance roles เห็นทุกอย่าง, branch manager เห็น site ตัวเอง, branch runtime เห็น active site overrides เท่านั้น
2. `training_verifications`: governance roles เห็นทั้งหมด, trainer/certifier เห็น site ตัวเอง, operator เห็นเฉพาะ record ของตัวเอง
3. `station_certifications`: governance roles เห็นทั้งหมด, certifier เห็น site ตัวเอง, operator เห็น certification ของตัวเอง
4. `dispatch_handover_events`: role ที่มี `site_code` ตรงอ่านได้, governance roles อ่านได้ทุก site

## 6. สิ่งที่ deliberately ยังไม่ใส่ในรอบนี้

ยังไม่แตกเป็น phase-2 ในรอบนี้:

1. `verification_events`
2. `approved_vendors`
3. `supplier_coa_records`
4. `waste_events`

เหตุผลคือสี่ตัวแรกด้านบนปิด gap เรื่อง execution control ทันที ส่วนกลุ่มที่เหลือยังต่อจาก phase-1 ได้โดยยังไม่บล็อกการทดสอบ workflow หลัก

## 7. Files ที่เกี่ยวข้อง

1. [docs/FRANCHISE_GRADE_DELTA_TH.md](docs/FRANCHISE_GRADE_DELTA_TH.md)
2. [docs/KNOWLEDGE_AUTH_RLS_MODEL_TH.md](docs/KNOWLEDGE_AUTH_RLS_MODEL_TH.md)
3. [docs/KNOWLEDGE_SERVICE_TRANSACTION_SPEC_TH.md](docs/KNOWLEDGE_SERVICE_TRANSACTION_SPEC_TH.md)
4. [docs/FRANCHISE_EXECUTION_PHASE2_ERD.md](docs/FRANCHISE_EXECUTION_PHASE2_ERD.md)
5. [supabase/migrations/20260404150000_franchise_execution_phase2_foundation.sql](supabase/migrations/20260404150000_franchise_execution_phase2_foundation.sql)
6. [supabase/migrations/20260404151000_franchise_execution_phase2_rpcs_and_rls.sql](supabase/migrations/20260404151000_franchise_execution_phase2_rpcs_and_rls.sql)