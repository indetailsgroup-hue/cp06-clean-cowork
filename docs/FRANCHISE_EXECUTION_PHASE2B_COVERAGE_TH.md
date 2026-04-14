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

### 2.6 Current Runtime Surfaces

runtime ปัจจุบันมี central-only special tabs สำหรับ phase-2b บางส่วนแล้ว:

1. Supplier compliance tab แยกเป็น release-backed summary ที่อ่าน active `release_projections` ด้วย `runtime_key = supplier_compliance_reference_layer`
2. supplier compliance live governance lane อ่าน `approved_vendors`, `supplier_coa_records`, และ `source_lots` ภายใต้ authenticated session จริง โดย write path ใช้เฉพาะ `set_vendor_approval_status(...)`, `record_supplier_coa(...)`, และ `verify_supplier_coa(...)`; current main ยัง expose recent source lot intake context เพื่อ prefill vendor/certificate reference ใน COA form จาก existing lot governance link ได้, surface lots ที่ยังไม่มี visible COA หรือยัง pending verification เป็นลำดับแรก, hydrate missing vendor/source-lot context เพิ่มเมื่อ COA หรือ lot อ้างถึง row ที่อยู่นอก recent slice เพื่อไม่ให้ชื่อ vendor หรือ approved-vendor link หลุดหายกลาง runtime, เลือก latest visible COA ต่อ source lot ตาม evidence recency (`created_at`, fallback `sampled_at`) แทน timestamp ที่เปลี่ยนได้จาก verification cycle, แต่ยังไม่ claim ว่า runtime จะ auto-link `source_lots.approved_vendor_id` ให้เอง
3. Digital labels tab เปิด live read lane สำหรับ `digital_labels` ภายใต้ RLS จริง โดย runtime session เห็นเฉพาะ released rows ที่ผูก active release projection ส่วน governance roles เห็นทุกสถานะ
4. digital label status mutation ใช้เฉพาะ `set_digital_label_status(...)` สำหรับ approve, release, supersede, และ retire ตาม transition guard เดิม โดย UI จะเปิด option `released` เฉพาะเมื่อ label ยังผูก active release projection จริง ไม่ใช่แค่มี projection id เฉย ๆ
5. Environmental checks tab เปิด live site-scoped lane สำหรับ `environmental_checks` และ recent `production_batches` ภายใต้ authenticated session จริง โดย branch/governance personas เห็น rows ตาม site/governance RLS ของตัวเอง
6. environmental check write path ใช้เฉพาะ `record_environmental_check(...)` สำหรับ append hygiene evidence และ current main มี environmental-trigger CAPA linkage แล้ว โดยอ่าน `capa_cases`/`capa_evidence` ภายใต้ RLS เดิม, เปิดเคสผ่าน `open_capa_case(...)`, อัปเดต owner/due ของ linked case ผ่าน `update_capa_case_assignment(...)`, และ mutation อื่นใช้ `append_capa_evidence(...)` กับ `transition_capa_case(...)` เท่านั้น; สำหรับผล `warning` หรือ `fail` runtime และ RPC จะบังคับ `follow_up_required = true` ก่อนบันทึกเสมอ
7. Cross-trigger CAPA queue tab เปิด live read lane สำหรับ `capa_cases`, `capa_evidence`, `environmental_checks`, `dispatch_handover_events`, และ `operational_override_requests` ภายใต้ authenticated session จริง เพื่อรวม queue ของ dispatch/override/environmental triggers ในหน้ากลางเดียว และ current main ยัง expose visible dispatch/override source rows จาก paged recent-query slices เพื่อเปิด CAPA ผ่าน `open_capa_case(...)` ได้จาก dashboard เดิมโดยไม่หล่น unresolved trigger ที่อยู่นอกหน้าแรก พร้อม owner prefill จาก `employee_code` claim, due-at attention/suggestion heuristics จาก trigger severity / `due_at`, และ manual owner reassignment + due-date retiming ของเคสที่เปิดแล้วผ่าน `update_capa_case_assignment(...)` ทั้งจาก dashboard กลางและ environmental linked-case workspace; mutation อื่นยังคงใช้เฉพาะ `append_capa_evidence(...)` และ `transition_capa_case(...)`

ขอบเขตที่ตั้งใจยังไม่ claim ว่ารองรับบน current main คือ vendor master create/edit, branch-wide vendor browsing, workflow ที่สมมติว่า COA recording จะ auto-link `source_lots.approved_vendor_id` ให้ทันที, consumer-facing / branch-facing digital label rendering เต็มรูปแบบ, branch navigation expansion สำหรับ environmental lane, automatic CAPA owner roster / SLA escalation routing, และ CAPA analytics/aging dashboard เต็มรูปแบบ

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