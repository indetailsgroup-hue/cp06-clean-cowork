# Package Overview: Pandan Mango Sticky Rice Draft Knowledge Package

## 1. Package Metadata

| Field | Draft Value |
| --- | --- |
| Family code | `PF-DESSERT-PANDAN-MANGO-STICKY-RICE` |
| Package version | `KP-DESSERT-PANDAN-MANGO-STICKY-RICE-2026.04-R1` |
| Domain | `dessert_line` |
| Package status | `ai_draft` |
| Projection intent | `reference_only` |
| Risk level | `medium` |
| Source channel | `lab_import` + `human_authored` candidate |

## 2. Objective

ทำให้เอกสาร DS-01 ข้าวเหนียวมะม่วงใบเตยที่อยู่ในรูป DOCX กลายเป็น package draft ที่ review ได้จริง โดยไม่ให้ข้อมูลใน source ไหลเข้า runtime surface เร็วเกินไป

จุดเด่นของ package นี้คือเป็น dessert line ที่มีทั้ง:

1. food-science rationale เรื่อง starch gelatinization และ coconut emulsion
2. modular production split ระหว่างข้าว, กะทิ, มะม่วง, และ topping
3. decoupled assembly model ที่ใช้พนักงานในบทบาท assembler ไม่ใช่ cook

## 3. Deliverables ใน package นี้

1. [docs/knowledge-drafts/mango-sticky-rice/PK01_PRODUCT_FORMULATION_TH.md](docs/knowledge-drafts/mango-sticky-rice/PK01_PRODUCT_FORMULATION_TH.md)
2. [docs/knowledge-drafts/mango-sticky-rice/PK02_PROCESS_VALIDATION_TH.md](docs/knowledge-drafts/mango-sticky-rice/PK02_PROCESS_VALIDATION_TH.md)
3. [docs/knowledge-drafts/mango-sticky-rice/PK03_STORAGE_ASSEMBLY_TH.md](docs/knowledge-drafts/mango-sticky-rice/PK03_STORAGE_ASSEMBLY_TH.md)

## 4. Scope Boundary

package นี้ทำ:

1. normalize โครงสร้างจาก source DOCX
2. แยก process window และ storage window เป็น draft claims
3. เตรียมพื้นฐานสำหรับ `knowledge_documents`, `document_sections`, และ `scientific_claims`

package นี้ยังไม่ทำ:

1. ไม่แปลงเป็น live dessert station SOP
2. ไม่เขียนเข้า AI SOP runtime bundle
3. ไม่ปล่อย branch assembly playbook จริง
4. ไม่รับรอง shelf life หรือ service hold limit เป็น official standard

## 5. Known Gaps From First Extraction Pass

source ที่สกัดรอบแรกให้ข้อมูลเชิงโครงสร้างและ operating windows ชัดมาก แต่ยังไม่เห็น ingredient amounts รายบรรทัดทั้งหมดในข้อความที่ดึงออกมา ดังนั้น PK01 ถูกทำเป็น structured draft พร้อมช่องว่างที่ต้องเติมจากการ import รอบถัดไป

## 6. Review Gates Needed Later

1. food science review สำหรับ starch behavior, coconut sauce heating limit, และ freshness windows
2. operations review สำหรับ 90-second assembly feasibility ต่อ station จริง
3. QA review สำหรับ labeling, chilled holding, และ service-time assumptions