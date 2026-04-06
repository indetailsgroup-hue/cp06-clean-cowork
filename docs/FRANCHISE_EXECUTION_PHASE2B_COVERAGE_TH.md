# Franchise Execution Phase 2B Coverage

เอกสารนี้สรุป schema wave ถัดจาก [docs/FRANCHISE_EXECUTION_PHASE2_SCHEMA_TH.md](docs/FRANCHISE_EXECUTION_PHASE2_SCHEMA_TH.md) โดยตั้งใจเพิ่มเฉพาะ object ที่ยังขาดจริงจาก supplier compliance, sensory evidence, hygiene evidence, CAPA, training catalog, digital label governance, และ origin claims

## 1. สิ่งที่มีอยู่ก่อน phase-2b

ก่อน migration รอบนี้ repo มี foundation สำคัญอยู่แล้ว:

1. knowledge/review/release stack จาก phase-1 (`knowledge_packages`, `review_tasks`, `release_projections`)
2. quality evidence หลัก (`quality_specs`, `production_batches`, `batch_measurements`, `batch_dispositions`, `source_lots`, `delivery_profiles`)
3. execution controls รอบแรก (`operational_override_requests`, `training_verifications`, `station_certifications`, `dispatch_handover_events`)

ดังนั้น phase-2b นี้ไม่ใช่การแทน schema เดิม แต่เป็นการเติม object ที่ยังไม่มี life cycle ของตัวเอง

## 2. สิ่งที่ phase-2b เพิ่มเข้ามา

### 2.1 Supplier Qualification + COA

เพิ่ม:

1. `approved_vendors`
2. `source_lots.approved_vendor_id`
3. `supplier_coa_records`
4. `phytochem_specs`

เหตุผล:

1. แยก vendor qualification ออกจาก lot evidence ทำให้ approval, suspension, และ risk state มี owner ชัด
2. ใช้ `supplier_coa_records.marker_results_json` เก็บผล marker หลายแบบโดยไม่ hardcode schema ตามสมุนไพรชนิดเดียว
3. ใช้ `phytochem_specs` เป็น relational catalog สำหรับ marker band ที่ต้อง query ซ้ำจริง เช่น curcumin, citral, SHU

### 2.2 Sensory + Environmental Evidence

เพิ่ม:

1. `sensory_panel_sessions`
2. `sensory_scores`
3. `objective_sensory_measurements`
4. `environmental_checks`

เหตุผล:

1. sensory panel ต้องมี session header ของตัวเอง ไม่ควรยัดทั้งหมดลง `batch_measurements`
2. panel score กับ objective instrument reading มี granularity ต่างกัน จึงแยก child table คนละแบบ
3. hygiene / sanitation / ATP evidence ควรมี event model ของตัวเองเพื่อให้โยงเข้า CAPA ได้ตรง

### 2.3 CAPA + Training Catalog

เพิ่ม:

1. `capa_cases`
2. `capa_evidence`
3. `training_modules`
4. nullable `training_verifications.module_id`

เหตุผล:

1. `training_verifications` และ `station_certifications` มีอยู่แล้วและถูกใช้งานผ่าน RPC จึงไม่ควรถูก duplicate
2. `training_modules` ถูกเพิ่มเป็น catalog layer เพื่อผูก See it / Try it / Check it เข้ากับ module มาตรฐาน โดยไม่ทำลาย contract เดิม
3. CAPA แยกเป็น case + evidence เพื่อให้ follow-up เป็น append-only ได้และใช้กับหลาย trigger type

### 2.4 Label + Origin Governance

เพิ่ม:

1. `digital_labels`
2. `geographical_origins`
3. `lot_origin_claims`

เหตุผล:

1. label governance ต้องมี artifact state ของตัวเอง แยกจาก `release_projections`
2. origin claim ต้องผูกทั้ง catalog ระดับ region/claim และ lot-level verification evidence

### 2.5 Phase-2B First-Wave RPC + RLS

รอบถัดจาก schema foundation ได้เพิ่ม transaction/RLS ชุดแรกแล้วสำหรับ object ที่พร้อมใช้งานจริง:

1. `set_vendor_approval_status(...)`
2. `record_supplier_coa(...)`
3. `verify_supplier_coa(...)`
4. `record_sensory_panel_session(...)`
5. `record_environmental_check(...)`
6. `open_capa_case(...)`
7. `append_capa_evidence(...)`
8. `transition_capa_case(...)`
9. `set_digital_label_status(...)`

พร้อมกับ select-only RLS สำหรับ phase-2b tables ที่พร้อมเปิดอ่านได้อย่างปลอดภัย เช่น site-scoped reads สำหรับ sensory/environmental/CAPA และ governance-or-live-release reads สำหรับ `training_modules` กับ `digital_labels`

## 3. สิ่งที่ตั้งใจไม่ทำซ้ำ

phase-2b นี้ตั้งใจไม่เพิ่ม table ซ้ำกับของเดิม:

1. ไม่เพิ่ม `training_verifications` ใหม่
2. ไม่เพิ่ม `station_certifications` ใหม่
3. ไม่ย้าย `pH` หรือ `a_w` ออกจาก `quality_specs` และ `batch_measurements`

เหตุผลคือ object เหล่านี้มี runtime contract อยู่แล้ว และค่าพวกนี้ยังเหมาะกับ quality spec + batch evidence model เดิมมากกว่า

## 4. สิ่งที่ยังคงเป็น backlog

ยังไม่ถูกเพิ่มในรอบนี้:

1. `verification_events` แบบรวมศูนย์สำหรับ AIQC/computer vision
2. `waste_events`
3. write path สำหรับ `training_modules`
4. write path สำหรับ `lot_origin_claims` และ market-aware label policy

ลำดับที่เหมาะสมหลังจากนี้คือเพิ่ม `verification_events`, `waste_events`, แล้วค่อยปิด phase-2b ส่วนที่ intentionally defer เพราะ schema ยังไม่พอทำ fine-grained policy ได้ดี

## 5. Files ที่เกี่ยวข้อง

1. [docs/FRANCHISE_GRADE_DELTA_TH.md](docs/FRANCHISE_GRADE_DELTA_TH.md)
2. [docs/FRANCHISE_EXECUTION_PHASE2_SCHEMA_TH.md](docs/FRANCHISE_EXECUTION_PHASE2_SCHEMA_TH.md)
3. [supabase/migrations/20260404150000_franchise_execution_phase2_foundation.sql](supabase/migrations/20260404150000_franchise_execution_phase2_foundation.sql)
4. [supabase/migrations/20260404160000_franchise_execution_phase2b_quality_compliance_foundation.sql](supabase/migrations/20260404160000_franchise_execution_phase2b_quality_compliance_foundation.sql)
5. [supabase/migrations/20260404162000_franchise_execution_phase2b_rpcs_and_rls.sql](supabase/migrations/20260404162000_franchise_execution_phase2b_rpcs_and_rls.sql)