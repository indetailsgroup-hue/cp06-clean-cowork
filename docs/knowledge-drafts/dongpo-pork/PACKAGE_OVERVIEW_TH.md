# Package Overview: Dongpo Pork Draft Knowledge Package

## 1. Package Metadata

| Field | Draft Value |
| --- | --- |
| Family code | `PF-DONGPO-PORK` |
| Package version | `KP-DONGPO-PORK-2026.04-R1` |
| Domain | `protein_line` |
| Package status | `ai_draft` |
| Projection intent | `reference_only` |
| Risk level | `high` |
| Source channel | `hybrid` |
| Human owner | `food_science` + `knowledge_curator` |

## 2. Objective

แปลง dossier ตัวอย่างของเมนู Dongpo Pork ให้เป็น knowledge package ที่ review ได้จริง โดยแยกให้ชัดระหว่าง:

1. cultural narrative
2. product/formulation draft
3. process and hazard-control candidate
4. packaging and shelf-life hypothesis

เป้าหมายของ package นี้ยังไม่ใช่การปล่อย runtime manual แต่คือการทำให้เมนูประเภท braised ready-to-eat pork line ถูก normalize เป็น entity ที่ review, trace, และ promote ต่อได้ในอนาคต

## 3. Deliverables ใน package นี้

1. [docs/knowledge-drafts/dongpo-pork/PK01_PRODUCT_FORMULATION_TH.md](docs/knowledge-drafts/dongpo-pork/PK01_PRODUCT_FORMULATION_TH.md)
2. [docs/knowledge-drafts/dongpo-pork/PK02_PROCESS_VALIDATION_TH.md](docs/knowledge-drafts/dongpo-pork/PK02_PROCESS_VALIDATION_TH.md)
3. [docs/knowledge-drafts/dongpo-pork/PK03_PACKAGING_CONTEXT_TH.md](docs/knowledge-drafts/dongpo-pork/PK03_PACKAGING_CONTEXT_TH.md)

## 4. Scope Boundary

สิ่งที่ package นี้ทำ:

1. normalize ข้อมูลสูตรและขั้นตอนจากตัวอย่างที่ผู้ใช้ให้
2. mark ตัวเลขและข้อความเสี่ยงเป็น draft claim
3. เตรียม field structure สำหรับ `knowledge_documents`, `document_sections`, `scientific_claims`, และ `yield_models`

สิ่งที่ package นี้ยังไม่ทำ:

1. ไม่ activate release projection
2. ไม่เขียนเข้า `productionManualData.ts`
3. ไม่สร้าง operator-facing branch playbook
4. ไม่รับรอง shelf life, ROP safety, หรือ retort lethality

## 5. Review Gates ที่ต้องผ่านในอนาคต

1. Food science review สำหรับ thermal path, cooling path, shelf-life basis, และ scientific claims
2. QA release review สำหรับ label, allergen, packaging path, และ validation completeness
3. Operations review สำหรับ feasibility ของ braise, chill, pouch, และ dispatch path
4. Executive or release-authority gate ถ้าจะมี path ที่แตะ retort, F0, หรือ shelf-stable claim

## 6. Draft Scientific Claim Clusters

package นี้มี claim cluster ที่ต้องแยก review อย่างน้อย 6 กลุ่ม:

1. collagen-to-gelatin conversion และ textural target
2. Maillard and caramelization contribution
3. phytochemical explanation จาก ginger, garlic, scallion, star anise, และ Shaoxing wine
4. thermal adequacy สำหรับ pork line
5. chilled / frozen / retort shelf-life hypothesis
6. vacuum or reduced-oxygen packaging safety path

## 7. Runtime Ceiling ตอนนี้

ขีดจำกัดของ package นี้ในรอบปัจจุบันคือ `reference_only` เท่านั้น ต่อให้ prose ดูสมบูรณ์ ก็ยังไม่ควรถูกแปลงเป็น:

1. live SOP
2. released production manual bundle
3. AI SOP reference answer
4. branch execution instruction

จนกว่าจะมี review และ evidence ครบตาม architecture ปัจจุบัน