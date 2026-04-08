# เอกสารกำหนดขอบเขต Pilot Production Rollout สาขาแรก ประเทศไทย

เอกสารนี้ใช้ตรึงขอบเขตของ Week 1 สำหรับ production pilot รอบแรก เพื่อให้การทำ schema, auth/RLS, runtime UI, data loading, QA, และ release gate เดินไปบนชุดสมมติฐานเดียวกัน

## 1. วัตถุประสงค์

1. ระบุให้ชัดว่า pilot นี้ครอบคลุม site, user roles, environments, modules, และข้อมูลชุดใดบ้าง
2. แยกให้ชัดว่าอะไรเป็น runtime truth, อะไรเป็น governance truth, และอะไรเป็น observed execution truth
3. ระบุ explicit exclusions ตั้งแต่ต้น เพื่อไม่ให้ Week 2-8 scope creep ไปเป็น franchise-wide rollout โดยไม่ตั้งใจ

## 2. Pilot Envelope

| หัวข้อ | ค่าใน pilot รอบแรก |
| --- | --- |
| Branch runtime site | `BKK-SILOM-01` |
| Governance / HQ site | `BKK-HQ-01` |
| Market scope | `th` เท่านั้น |
| Rollout type | first production rollout สำหรับ 1 สาขา |
| Runtime authority | active rows ใน `release_projections` เท่านั้น |
| Governance authority | `knowledge_packages`, `review_tasks`, `knowledge_documents`, release workflow ฝั่ง HQ |
| Operational event authority | batch, override, training, station, dispatch, และ event tables ที่ site-scoped |

## 3. Boundary Rules

### 3.1 Runtime truth

runtime truth สำหรับ branch operator และ branch manager ต้องมาจาก active release payload เท่านั้น โดยห้ามอ่าน draft governance artifacts ตรงจาก runtime surfaces

ตัวอย่าง runtime truth ใน pilot นี้:

1. active `release_projections`
2. released reference bundles ที่ runtime อ่านจาก release projection ได้
3. site-scoped operational events ของ `BKK-SILOM-01`

### 3.2 Governance truth

governance truth เป็นข้อมูลที่ HQ ใช้สร้าง ตรวจ และปล่อยของจริง แต่ยังไม่ใช่ runtime authority จนกว่าจะ activate เป็น release projection

ตัวอย่าง governance truth ใน pilot นี้:

1. `knowledge_packages`
2. `review_tasks`
3. `knowledge_documents`
4. release review notes, blocking issues, และ approval lifecycle ฝั่ง HQ

### 3.3 Observed execution truth

observed execution truth คือข้อมูลหน้างานที่บันทึกหลังเริ่มปฏิบัติการจริง และใช้พิสูจน์ traceability หรือ compliance ของ site นั้น ไม่ใช่ governance truth และไม่ควรแก้ runtime truth โดยตรง

ตัวอย่าง observed execution truth ใน pilot นี้:

1. `production_batches`
2. `batch_measurements`
3. `batch_dispositions`
4. `operational_override_requests`
5. `training_verifications`
6. `station_certifications`
7. `dispatch_handover_events`

## 4. Personas In Scope

| Persona | Scope |
| --- | --- |
| `branch_operator` | ปฏิบัติการหน้างานที่ `BKK-SILOM-01`, อ่าน active release และบันทึก event ที่ policy อนุญาต |
| `branch_manager` | ปฏิบัติการและอนุมัติ site-scoped actions ที่ `BKK-SILOM-01` ภายใต้ capability ที่กำหนด |
| `central_operator` | เห็น operational evidence ข้าม pilot sites ตาม policy และช่วยจัดการ flow ที่ HQ |
| `knowledge_curator` | จัดการ package, review flow, และเอกสาร governance |
| `food_science` | ตรวจ scientific claims, supplier COA, และ quality guardrail |
| `operations` | ตรวจ SOP feasibility, override feasibility, และ branch load |
| `finance` | ตรวจ commercial impact, vendor/cost governance, และ release impact |
| `qa_release` | gate release, audit, และ high-trust compliance actions |
| `executive_owner` | sign-off เฉพาะ escalated/high-risk decisions |
| `admin` | emergency access หรือ break-glass เท่านั้น ไม่ใช่ routine branch identity |

## 5. Modules In Scope

### 5.1 Governance surfaces

1. package/review/release workflow
2. release activation และ rollback discipline
3. AI Agents & Control Plane สำหรับ governance flows ที่เกี่ยวกับ release-backed operations

### 5.2 Runtime reference surfaces

1. Dashboard และ Reports ที่อิง release-backed bundle
2. AI SOP runtime bundle
3. Master Sauce / Production Manual runtime bundle
4. ingredient taxonomy / reference surfaces ที่ต้องใช้ใน pilot slice

### 5.3 Operational event surfaces

1. batch creation, measurement, disposition
2. override requests ที่ site-scoped
3. training verification และ station certification
4. dispatch handover evidence

## 6. Environments In Scope

| Environment | หน้าที่ |
| --- | --- |
| local | ใช้พัฒนา logic, UI, และ focused regressions |
| CI | ใช้ lint, focused tests, preflight gate, smoke/e2e readiness |
| lower environment ที่มี Supabase จริง | ใช้ prove auth claims, RLS, และ live control-plane path |
| production pilot | ใช้ active release authority เดียวสำหรับ `BKK-SILOM-01` และ `BKK-HQ-01` |

## 7. Data Boundaries

1. branch personas อ่านได้เฉพาะ runtime payload ที่ active และ event ของ site ตัวเอง
2. branch personas ห้ามเห็น draft package, reviewer notes, หรือ release work-in-progress ของ HQ
3. governance personas เห็น cross-site evidence ตาม role และ policy เท่านั้น
4. smoke/e2e namespace ไม่ใช่ production authority และต้อง cleanup หลัง verify
5. runtime fallback ไป local data ใช้ได้เฉพาะกรณี environment ไม่พร้อมหรือ non-pilot flow ที่ยอมรับได้ ไม่ใช่ production authority หลัก

## 8. Success Criteria

pilot ถือว่า ready เมื่อครบอย่างน้อย:

1. pilot personas login ได้ด้วย claims ที่ถูกต้อง
2. branch เห็นเฉพาะ `branch` audience และ site `BKK-SILOM-01`
3. HQ ปล่อย `release_projections` ได้โดยมี active projection เดียวต่อ runtime key
4. branch บันทึก batch หรือ dispatch events ผ่าน guarded RPC ได้จริง
5. ไม่มี cross-site leakage ผ่าน UI หรือ live queries
6. control-plane verification ผ่านอย่างน้อยระดับ preflight, focused tests, และ live smoke/e2e ตาม scope ที่ตกลง

## 9. Go-Live Gate

ก่อนเปิด pilot ต้องมี sign-off อย่างน้อยจาก:

1. `operations`
2. `food_science`
3. `qa_release`
4. `branch_manager` ของ `BKK-SILOM-01`

`executive_owner` ใช้เฉพาะกรณี escalation หรือ high-risk release ไม่ใช่ requirement ทุก change

## 10. Explicit Exclusions

สิ่งต่อไปนี้อยู่นอกขอบเขต pilot รอบแรก:

1. multi-branch rollout
2. multi-market support
3. digital label runtime rendering เต็มรูปแบบ
4. origin marketing claims ที่เปิดให้ branch ใช้เชิงพาณิชย์
5. AIQC auto-blocking หรือ model-driven runtime denial
6. waste feedback loop และ sensitivity analysis เต็มรูปแบบ
7. vendor self-service หรือ supplier portal
8. การใช้ `review_tasks.decision` หรือ prompt-contract text เป็น runtime truth

## 11. Rollback Principle

1. rollback ทำผ่าน release activation discipline ใน `release_projections`
2. branch ห้ามใช้ manual SQL patch เป็นวิธี rollback
3. draft governance artifact ไม่ใช่ fallback runtime authority โดยตรง
4. smoke/e2e data ต้อง cleanup ออกจาก environment ที่ใช้ prove pilot readiness

## 12. Related Files

1. [README.md](README.md)
2. [docs/KNOWLEDGE_AUTH_RLS_MODEL_TH.md](docs/KNOWLEDGE_AUTH_RLS_MODEL_TH.md)
3. [docs/CONTROL_PLANE_VERIFICATION_TH.md](docs/CONTROL_PLANE_VERIFICATION_TH.md)
4. [docs/AUTH_CLAIM_MATRIX_TH.md](docs/AUTH_CLAIM_MATRIX_TH.md)
5. [docs/FRANCHISE_EXECUTION_PHASE2B_BACKLOG_CUT_LIST_TH.md](docs/FRANCHISE_EXECUTION_PHASE2B_BACKLOG_CUT_LIST_TH.md)