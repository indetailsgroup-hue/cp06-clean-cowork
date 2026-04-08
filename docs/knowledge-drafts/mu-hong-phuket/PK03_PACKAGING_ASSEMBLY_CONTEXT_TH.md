# PK03: Mu Hong Phuket Packaging / Shelf-Life / Assembly / Context Draft

## 1. Document Metadata

| Field | Draft Value |
| --- | --- |
| Family code | `PF-MU-HONG-PHUKET` |
| Package version | `KP-MU-HONG-PHUKET-2026.04-R1` |
| Doc code | `PK03` |
| Document type | `qa` + `branch` |
| Projection scope | `reference_only` |

## 2. Sections From The User Input That Belong Here

หัวข้อต่อไปนี้ควรอยู่ใน PK03 ไม่ใช่ปะปนกับ formulation หรือ process core:

1. food anthropology and Hokkien migration context
2. symbolism and Peranakan identity narrative
3. preservation and shelf-life statements
4. Cloud Kitchen decoupled modules and 90-second assembly
5. portion economics and GP framing

## 3. Shelf-Life Matrix Placement

ตัวเลข shelf-life จากข้อความผู้ใช้ควรถูกเก็บใน PK03 เป็น `draft claim table` แบบนี้:

| Storage path | Draft value from source | Current status |
| --- | --- | --- |
| Normal pack at room temp | 2-4 hours | draft claim |
| Chilled 0-4°C | 3-5 days | draft claim |
| Frozen -18°C | 3-6 months | draft claim |
| Chilled vacuum pack 2-4°C | 14-21 days | draft claim |

ค่าเหล่านี้ยังไม่ควรถูก copy ไป release layer โดยไม่มี validation record ของสูตรและ package form นี้โดยเฉพาะ

## 4. Assembly Path Placement

section E ของ source ชัดเจนว่ามี cloud-kitchen assembly model แล้ว แต่ในระบบควรเก็บก่อนใน PK03 เพราะยังเป็น draft operational design

Module split ที่ควรเก็บ:

1. Module A: Mu Hong stew portion pack
2. Module B: steamed jasmine rice hold line
3. Module C: fresh garnish hold line

Assembly timeline ที่ควรเก็บเป็น draft section:

1. 0-30 sec regenerate Mu Hong pouch
2. 30-50 sec portion rice 150 g
3. 50-75 sec sauce distribution or compartment placement
4. 75-90 sec garnish and final seal

หลัง review ผ่าน ค่อยพิจารณาว่าส่วนนี้จะถูก promote เป็น `branch_playbook` หรือแค่ `runtime_manual` บางส่วน

## 5. Anthropology Boundary

ส่วนประวัติศาสตร์และอัตลักษณ์ เช่น Hokkien migration, Peranakan identity, ritual-food meaning, และ preservation tradition มีที่อยู่ในระบบแล้วในฐานะ `document_sections` และ `context note`

แต่ยังไม่ควรถูกใช้เป็นหลักฐานสำหรับ:

1. shelf-life truth
2. food-safety adequacy
3. packaging approval

## 6. Costing Placement

section F ของ source ไม่ควรไปอยู่ใน prose อย่างเดียว ควรแตกภายหลังไป `yield_models` ด้วย โดยเฉพาะ:

1. cooked pork cost per 150 g
2. sauce and spice allocation
3. rice portion cost
4. energy cost
5. packaging cost
6. target retail and GP

แต่ในรอบนี้ยังควรอยู่ใน PK03 ในฐานะ draft economics table ก่อน

## 7. Direct Answer To Placement Question

ถ้าผู้ใช้ส่ง Mu Hong แบบนี้เข้าระบบ ให้ใส่ตรงนี้ก่อน:

1. family ใหม่ใน `package_families`
2. package ใหม่ใน `knowledge_packages`
3. เอกสาร 3 ใบใน `knowledge_documents` คือ PK01, PK02, PK03
4. หัวข้อย่อยแตกลง `document_sections`
5. claim เสี่ยงแตกลง `scientific_claims`
6. costing ที่พร้อมคำนวณค่อย map ต่อไป `yield_models`

ไม่ควรใส่ก่อนใน:

1. runtime manual bundle
2. AI SOP answer map
3. productionManualData fallback
4. release projection activation flow