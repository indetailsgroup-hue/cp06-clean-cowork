# รายการตัดขอบเขต Phase-2B สำหรับ Pilot สาขาแรก ประเทศไทย

เอกสารนี้ใช้ตัดสินว่า phase-2b objects ตัวใดต้องทำก่อน pilot, ตัวใด defer ได้หลัง pilot, และตัวใดควรอยู่นอก pilot รอบแรก แม้ schema foundation บางส่วนจะมีอยู่แล้วก็ตาม

## 1. หลักเกณฑ์การจัดชั้น

### 1.1 Must-do before pilot

ต้องเข้า pilot ถ้า:

1. กระทบ safety, compliance, หรือ release gate ของ pilot โดยตรง
2. ไม่มีทางใช้ของ phase-1/phase-2 เดิม bridge ได้อย่างปลอดภัย
3. ถ้าไม่ทำจะทำให้ branch runtime ต้องกลับไปใช้ manual control ที่เสี่ยงเกินไป

### 1.2 Defer after pilot

defer ได้ถ้า:

1. มีคุณค่าจริงแต่ยังไม่ใช่ blocker ต่อ 1 branch + 1 HQ + `th` only pilot
2. ใช้ manual governance หรือ existing evidence path bridge ได้ชั่วคราว
3. การเพิ่มเข้า pilot จะเพิ่ม complexity มากกว่าความคุ้มค่า

### 1.3 Not in pilot

อยู่นอก pilot ถ้า:

1. ต้องการ model precision, override path, หรือ policy ที่ยังไม่พิสูจน์
2. เป็น optimization layer มากกว่า go-live control
3. ต้องการ multi-market, multi-site, หรือ external trust path ที่ยังไม่อยู่ใน rollout รอบแรก

## 2. Must-Do Before Pilot

| Item | Status target | เหตุผล | Dependencies | Owner |
| --- | --- | --- | --- | --- |
| `approved_vendors` แบบ MVP | ต้องพร้อมก่อน pilot | HQ ต้องมี vendor truth สำหรับ raw materials ที่ critical ต่อ pilot | role mapping ของ `food_science`/`finance`/`qa_release`, vendor master ขั้นต้น, `set_vendor_approval_status(...)` | Franchise Execution Designer + Schema Orchestrator |
| `supplier_coa_records` แบบ MVP | ต้องพร้อมก่อน pilot | ต้องมี objective raw-material gate โดยไม่ให้ branch แก้ governance truth เอง | `approved_vendors`, `source_lots`, minimum COA template, `record_supplier_coa(...)`, `verify_supplier_coa(...)` | Franchise Execution Designer + Schema Orchestrator |

หมายเหตุ:

1. pilot นี้ควรจำกัดเฉพาะวัตถุดิบแปรปรวนสูงหรือมีผลต่อคุณภาพหลักจริง ไม่ควรบังคับทุกวัตถุดิบพร้อมกัน
2. branch runtime อ่านผลที่ผ่าน governance gate แล้วเท่านั้น ไม่ใช้เป็น authoring surface

## 3. Defer After Pilot

| Item | เหตุผลที่ defer | ใช้อะไร bridge ระหว่าง pilot | Dependencies เมื่อจะ reopen | Owner หลักเมื่อกลับมาทำ |
| --- | --- | --- | --- | --- |
| `phytochem_specs` แบบ relational catalog เต็ม | รอบแรกยังใช้ `quality_specs` + `marker_results_json` bridge ได้ | ใช้ COA JSON + central review | recurring cross-vendor queries และหลาย ingredient family จริง | Food Science Reviewer + Schema Orchestrator |
| `sensory_panel_sessions`, `sensory_scores`, `objective_sensory_measurements` | เป็น calibration/optimization มากกว่า go-live blocker | manual sensory QA log ภายนอกระบบ | assessor roster, session SOP, instrument path ที่นิ่ง | Franchise Execution Designer + Food Science Reviewer |
| CAPA owner / SLA orchestration | current main มี shared cross-trigger queue, owner prefill จาก `employee_code`, due-at suggestion/attention heuristics, และ manual owner reassignment + due-date retiming แล้ว แต่ยังไม่มี owner roster automation, SLA timers, หรือ escalation policy engine | `capa_dashboard` + environmental linked-case workspace + manual HQ review | HQ owner roster, SLA policy, escalation contract | Franchise Execution Designer + Knowledge Curator |
| CAPA analytics / aging dashboard | current main มี due-at attention cards/badges ระดับ lightweight แล้ว แต่ pilot ยังไม่ต้องมี aging report, workload balancing, หรือ severity heatmap เต็มรูปแบบ | `capa_dashboard` + QA incident review | HQ reporting contract และ severity model | Franchise Execution Designer + Knowledge Curator |
| write path สำหรับ `training_modules` | phase-2 เดิมมี `training_verifications` กับ `station_certifications` พอสำหรับ operator gate รอบแรก | freeze training catalog ชั่วคราวแล้วใช้ verification path เดิม | training taxonomy ที่ freeze แล้วและ release packaging path ชัด | Franchise Execution Designer + Schema Orchestrator |
| consumer-facing digital label rendering | current main มี governance/runtime preview บน `digital_labels` แล้ว แต่ branch/customer presentation layer เต็มรูปแบบยัง defer ได้ | approved runtime labels + manual review | content owner TH, approved template, consumer/runtime consumption path | Knowledge Curator + Runtime Playbook Builder |
| `geographical_origins`, `lot_origin_claims` | pilot นี้ยังไม่ขาย promise ด้าน origin governance ผ่านระบบ | manual commercial/review path | vendor onboarding discipline และ verified origin evidence | Franchise Execution Designer + Food Science Reviewer |

## 4. Not In Pilot

| Item | เหตุผลที่ไม่เอาเข้า pilot | สิ่งที่ต้องพร้อมก่อนกลับมาทำ | Owner หลัก |
| --- | --- | --- | --- |
| `verification_events` / AIQC / computer vision blended audit | false positive handling, reviewer override, และ disposition policy ยังไม่พร้อมสำหรับ production pilot รอบแรก | evidence pipeline, override governance, acceptance threshold ที่พิสูจน์แล้ว | Franchise Execution Designer + Food Science Reviewer |
| `waste_events` | pilot เน้น control, release discipline, และ traceability ไม่ใช่ optimization analytics | event completeness หลายสัปดาห์และ costing baseline ที่นิ่ง | Franchise Execution Designer + Runtime Playbook Builder |
| market-aware label policy เต็มรูปแบบ | pilot จำกัด `th` only | market ที่สองและ compliance wording ที่ต่างกันจริง | Knowledge Curator + Food Science Reviewer |
| sensor/model auto-blocking ที่ตัดสิน runtime เอง | pilot ต้องยังเป็น human-authorized path ผ่าน release/QA/branch authority | model precision, override path, และ audit acceptance ที่พิสูจน์แล้ว | Food Science Reviewer + Release QA Reviewer |

## 5. Cut List สำหรับ Week 1 Sign-Off

### 5.1 ต้อง approve ให้ชัดใน Week 1

1. pilot จะใช้ `approved_vendors` กับ `supplier_coa_records` เฉพาะ raw materials ใดบ้าง
2. วัตถุดิบใดถือเป็น compliance-critical ของ pilot
3. HQ role ใดเป็น final approver ของ vendor/COA ใน pilot

### 5.2 อนุญาตให้ defer ได้ใน Week 1

1. sensory + CAPA automation/analytics full lifecycle
2. training module authoring path
3. consumer-facing digital label rendering
4. origin claims runtime path

### 5.3 ห้ามดึงเข้ามาเงียบ ๆ ระหว่าง pilot

1. AIQC auto-blocking
2. waste optimization analytics
3. multi-market label policy
4. automated runtime denial จาก model verdict โดยไม่มี human authorization

## 6. Reopen Rule

item ที่อยู่ใน `defer` หรือ `not in pilot` จะยกกลับเข้ามาได้ต่อเมื่ออย่างน้อยข้อใดข้อหนึ่งเป็นจริง:

1. มีผลต่อ safety หรือ compliance gate ของ pilot โดยตรง
2. HQ/QA sign-off ว่า bridge path ที่ใช้ชั่วคราวไม่เพียงพอแล้ว
3. branch runtime ไม่สามารถทำงานได้ภายใต้ boundary ที่ตรึงไว้ใน [docs/PILOT_SCOPE_SHEET_TH.md](docs/PILOT_SCOPE_SHEET_TH.md)

## 7. Related Files

1. [docs/PILOT_SCOPE_SHEET_TH.md](docs/PILOT_SCOPE_SHEET_TH.md)
2. [docs/AUTH_CLAIM_MATRIX_TH.md](docs/AUTH_CLAIM_MATRIX_TH.md)
3. [docs/FRANCHISE_EXECUTION_PHASE2B_COVERAGE_TH.md](docs/FRANCHISE_EXECUTION_PHASE2B_COVERAGE_TH.md)
4. [docs/FRANCHISE_GRADE_DELTA_TH.md](docs/FRANCHISE_GRADE_DELTA_TH.md)