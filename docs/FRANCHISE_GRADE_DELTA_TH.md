# Franchise-Grade Delta

เอกสารนี้แปลงข้อเสนอจากรายงานผู้เชี่ยวชาญชุดล่าสุดและ gap analysis ในภาพแนบ ให้กลายเป็น `architecture delta` ต่อระบบที่มีอยู่แล้ว ไม่ใช่การเริ่มคิดใหม่จากศูนย์

## 1. Executive Reading

ข้อสรุปเชิงระบบมี 3 ข้อ:

1. ระบบปัจจุบันแข็งมากใน `phytochemistry layer`, `decoupled production`, และ `knowledge governance`
2. สิ่งที่ยังขาดไม่ใช่ “สูตร” แต่คือ `franchise execution layer` ได้แก่ temporary overrides, training authorization, handover proof, vendor/COA compliance, และ waste-feedback loop
3. ไม่ควรแตกทุกข้อเสนอเป็นตารางใหม่ทันที ต้องแยกก่อนว่าอะไรคือ knowledge artifact, อะไรคือ batch evidence, และอะไรคือ operational event ที่ต้องมี life cycle ของตัวเอง

## 2. สิ่งที่ architecture ปัจจุบันรองรับได้แล้ว

| ประเด็นจากรายงานใหม่ | สถานะในระบบปัจจุบัน | หมายเหตุ |
| --- | --- | --- |
| package/review/release governance | มีแล้ว | ใช้กับ Level 2-3 ได้ดี |
| pH, a_w, sensory, delivery as measurable controls | มีฐานผ่าน `quality_specs` + `batch_measurements` | ต้องเติม spec และ workflow ให้ครบ |
| lot traceability | มีฐานผ่าน `source_lots` + `batch_lot_links` | ต้องเพิ่ม scan workflow และ dispatch link |
| batch release / hold / quarantine | มีฐานผ่าน `batch_dispositions` | ต้องผูกเข้ากับ QA/site authorization |
| allergen control | มีฐานผ่าน `allergen_matrix` | ต้องเติม label governance และ cross-contact verification |
| delivery envelope | มีฐานผ่าน `delivery_profiles` | ต้องเพิ่ม handover evidence และ delayed rider action flow |
| instrument trust | มีฐานผ่าน `instrument_calibrations` | ต้องผูกกับ measurement path จริง |

ข้อสำคัญคือของเดิมรองรับแกนหลักหลายจุดแล้ว ดังนั้นงานรอบต่อไปควรเป็น `bridging architecture` ไม่ใช่ schema explosion

## 3. Delta ใหม่ที่ยังไม่มีจริง

### 3.1 Temporary Operational Overrides

รายงานใหม่เสนอ approval 3 ระดับ ซึ่งเผยให้เห็น gap สำคัญ: ตอนนี้ระบบมี versioned release flow แต่ยังไม่มีทางสำหรับ deviation ชั่วคราวรายวัน

สิ่งที่ควรเพิ่ม:

1. `operational_override_requests`
2. site scope, effective window, expiry, และ revert behavior
3. policy ว่า override แบบไหนห้ามเปลี่ยน runtime standard ถาวร

ตัวอย่าง use case:

1. เปลี่ยน vendor ผักสดเพราะของขาด 1 วัน
2. เปลี่ยน packaging seal ชั่วคราวระหว่างของขาดสต็อก
3. hold dispatch บาง site ชั่วคราวจาก sensor alert

สิ่งนี้ไม่ควรถูก model เป็น `knowledge_package` เพราะ intent, owner, และ lifetime คนละประเภท

### 3.2 PK01: Raw Material + Phytochemical Standardization

สิ่งที่รายงานใหม่เน้นคือมาตรฐานวัตถุดิบไม่ควรจบที่ visual receiving แต่ต้องมี marker compounds และ COA logic

สิ่งที่ควร reuse:

1. ใช้ `quality_specs` สำหรับ target bands เช่น Curcumin, Citral, SHU, หรือ moisture proxy
2. ใช้ `source_lots` เป็นแกนของ incoming material traceability

สิ่งที่ควรเพิ่ม:

1. `approved_vendors`
2. `supplier_coa_records`
3. intake review path สำหรับ lot ที่ไม่ผ่าน marker/spec
4. compensatory adjustment policy ที่ระบุชัดว่าใครมีสิทธิ์อนุมัติการชดเชยสูตร

ข้อควรระวัง:

ไม่ควรรีบสร้าง table แยกสำหรับทุก marker ถ้ายัง query ไม่ซับซ้อนพอ ให้ใช้ `quality_specs` + COA attachments ก่อน แล้วค่อยแตกเมื่อมีหลาย market / family / device path ที่ต้อง compare เชิง relational จริง

### 3.3 PK02: Process Validation, Thermal Map, และ Rheology

Herschel-Buckley, thermal processing map, และ dispenser behavior เป็นข้อเสนอที่มีคุณค่ามาก แต่ยังไม่จำเป็นต้องรีบ normalize เป็นสิบตาราง

แนวทาง pragmatic ที่ควรใช้:

1. เก็บ process model, thermal curve, และ rheology validation ใน `knowledge_documents` / `document_sections.structured_payload`
2. ทำให้ `quality_specs` เก็บเฉพาะค่าที่เอาไป gate process ได้จริง เช่น temp band, dwell time, viscosity target band
3. ถ้าในอนาคต dispenser หรือ machine controller ต้อง query model โดยตรง ค่อยแตกเป็น `process_validation_profiles`

ข้อสรุป:

knowledge artifact ควรอยู่ใน document layer ก่อน ส่วน gating variables ค่อยไหลลง evidence layer

### 3.4 PK03: SWAT, Anthropology, และ Consumer-Facing Premium Delivery

จุดที่รายงานใหม่เติมชัดคือ “premium” ต้องพิสูจน์ได้ตอนส่งมอบ ไม่ใช่แค่ตอนจบ cooking line

สิ่งที่ควร reuse:

1. `delivery_profiles` สำหรับ dispatch window, delay policy, packaging type
2. `quality_specs` สำหรับ SWAT thresholds เช่น temp, portion weight, color band
3. `batch_measurements` สำหรับค่าที่วัดจริง

สิ่งที่ยังขาด:

1. `dispatch_handover_events` สำหรับ rider, final temp, handover timestamp, seal evidence
2. `verification_events` หรือ equivalent สำหรับ visual fingerprint check ก่อนพิมพ์ label
3. premium release rule ว่า batch ผ่าน line แล้ว แต่ order ใดไม่ผ่าน SWAT ก็ยัง block label/dispatch ได้

### 3.5 Workforce Verification: See it, Try it, Check it

รายงานใหม่ชี้ว่า franchise-grade system ต้องมี station authorization ไม่ใช่แค่ SOP อยู่ในแท็บเล็ต

สิ่งที่ควรเพิ่ม:

1. `training_verifications` สำหรับ quiz, try-it evidence, assessor sign-off
2. `station_certifications` สำหรับบอกว่า operator คนใด login สถานีใดได้ถึงเมื่อไร
3. RPC หรือ policy gate แบบ `authorize_station_login(...)`

สิ่งนี้สำคัญเพราะระบบปัจจุบันเน้น package approval แต่ยังไม่ผูกความพร้อมของ “คนทำงานจริง” เข้ากับ runtime operation

### 3.6 CTE/KDE, Dispatch, และ Immutable Proof

รายงานใหม่ผลักเรื่อง CTE/KDE แบบ GS1/FSMA mindset ซึ่งเข้ากับของเดิมได้ดี แต่ยังต้องเติม event จุดสุดท้ายของ flow

สิ่งที่มีแล้ว:

1. `source_lots`
2. `batch_lot_links`
3. `audit_events`

สิ่งที่ต้องเติม:

1. receiving workflow ที่มี scan/verify จริง
2. transformation workflow ที่โยง lot เข้ากับ batch ตอนผลิต
3. `dispatch_handover_events` สำหรับ event ตอนส่งออกครัว

ข้อสรุปเชิงเทคนิค:

`blockchain` ไม่ใช่ requirement สำหรับ MVP ถ้ายังไม่มี external trust problem ระดับนั้น สิ่งที่คุ้มกว่าคือ append-only event model, object checksum, และ signed evidence links

### 3.7 AIQC, Hygiene, และ Blended Audit

รายงานใหม่เสนอ AI Computer Vision และ blended audit ซึ่งควรตีความเชิงสถาปัตยกรรมแบบนี้:

1. เริ่มจาก `verification_events` ที่เก็บ source, model/manual verdict, evidence URI, reviewer override, และ disposition impact
2. แยก `environmental_checks` สำหรับ ATP / sanitation verification ตามที่ blueprint เดิมมีแล้ว
3. อย่าให้ auto-blocking เปิดใช้งานก่อนมี false-positive handling, override path, และ CAPA loop ชัดเจน

สิ่งที่ควรเก็บได้อย่างน้อย:

1. PPE detection
2. hand-washing compliance
3. premise sanitization observation
4. final bowl / curry visual fingerprint check

### 3.8 ESG, Waste Tracking, และ Sensitivity Analysis

รายงานใหม่เพิ่มมิติที่สำคัญเชิงแบรนด์และการเงินคือ waste feedback loop

สิ่งที่ควรเพิ่ม:

1. `waste_events` สำหรับ overproduction, trim loss, spoilage, rework discard
2. link ระหว่าง waste กับ batch/menu/site/time window
3. analytic model สำหรับ sensitivity analysis ของ GP, ingredient volatility, และ acceptable phytochemical deviation

ข้อสำคัญ:

`sensitivity analysis` ควรเริ่มจาก analytic layer หรือ view ก่อน ไม่จำเป็นต้องสร้าง transactional base table ถ้ายังไม่ได้เก็บ scenario inputs จริงจากหลายรอบการตัดสินใจ

## 4. Mapping Approval Tiers สู่ระบบจริง

| Approval tier | ตัวอย่าง | ควรใช้ entity อะไร | ใครอนุมัติ |
| --- | --- | --- | --- |
| Level 1 Operational Override | เปลี่ยน vendor ผักสด 1 วัน, seal สำรองชั่วคราว | `operational_override_requests` | site manager / central ops ตาม policy |
| Level 2 Standard Knowledge Update | ปรับ SOP, เพิ่มเมนูใน line เดิม, เปลี่ยน playbook | `knowledge_packages` + `review_tasks` + `release_projections` | operations + food science + finance |
| Level 3 Critical / Red Zone | เปลี่ยน core recipe, pH basis, a_w basis, yield standard | `knowledge_packages` + validation evidence + guarded release RPC | executive owner + food science lead / release authority |

## 5. Proposed Phase 2 / 3 Objects

| Object | เหตุผล | ระยะ |
| --- | --- | --- |
| `operational_override_requests` | รองรับ low-risk temporary deviation ที่ไม่ควรแก้ live release ถาวร | phase 2 |
| `approved_vendors` | ผูก vendor qualification กับ COA และ risk | phase 2 |
| `supplier_coa_records` | เก็บ marker/spec evidence ระดับ lot | phase 2 |
| `training_verifications` | เก็บ See it / Try it / Check it | phase 2 |
| `station_certifications` | gate การเข้าทำงานจริงที่ station/KDS | phase 2 |
| `verification_events` | เก็บ AIQC/visual/hygiene compliance event แบบรวมศูนย์ | phase 2 |
| `dispatch_handover_events` | ปิด gap CTE ที่จุดส่งออกจากครัว | phase 2 |
| `waste_events` | ป้อน feedback loop กลับเข้า forecasting / package improvement | phase 3 |

## 6. Immediate Recommendations

1. อย่าแก้ migration MVP เดิมให้บวมทันที ให้ตรึง phase-1 knowledge/evidence/auth model ไว้ก่อน
2. ทำ phase-2 doc/schema draft สำหรับ `operational_override_requests`, `training_verifications`, `station_certifications`, และ `dispatch_handover_events` ก่อน เพราะสี่ตัวนี้ปิด architecture gap จริงมากที่สุด
3. ให้ COA/approved vendor และ AIQC อยู่ในรอบถัดไป แต่ต้อง encode owner, override path, และ audit logic ตั้งแต่แรก
4. ให้ ESG/waste เป็น feedback layer หลัง traceability, QA release, และ handover evidence เสถียรแล้ว

## 7. Files ที่เกี่ยวข้อง

1. [docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md](docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md)
2. [docs/KNOWLEDGE_QUALITY_SUPABASE_SCHEMA.sql](docs/KNOWLEDGE_QUALITY_SUPABASE_SCHEMA.sql)
3. [docs/KNOWLEDGE_SERVICE_TRANSACTION_SPEC_TH.md](docs/KNOWLEDGE_SERVICE_TRANSACTION_SPEC_TH.md)
4. [docs/KNOWLEDGE_AUTH_RLS_MODEL_TH.md](docs/KNOWLEDGE_AUTH_RLS_MODEL_TH.md)