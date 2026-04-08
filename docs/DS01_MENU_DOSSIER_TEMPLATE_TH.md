# Template การรับเข้าเอกสาร DS-01 รายสูตร / รายเมนู

เอกสารนี้ใช้เป็น authoring template และ intake map สำหรับเอกสารเชิงลึกแบบ DS-01 ต่อสูตรหรือเมนูเดี่ยว เช่น Mango Sticky Rice, Dongpo Pork, หรือเมนู seasonal special ที่มีทั้งสูตร, SOP, CCP candidate, shelf-life note, packaging note, และ narrative เชิงวัฒนธรรมอยู่ในไฟล์เดียว

จุดประสงค์ของ template นี้คือทำให้ทีมแยกได้ชัดว่าอะไรคือ draft knowledge, อะไรคือ claim ที่ต้อง review, และอะไรที่ยังห้ามไหลเข้า runtime truth

## 1. Boundary ที่ต้องยึด

1. เอกสาร DS-01 ต่อเมนูต้องเข้า `knowledge package` ก่อนเสมอ ไม่เข้าชั้น runtime โดยตรง
2. projection intent เริ่มต้นของเอกสารชุดนี้คือ `reference_only`
3. ห้ามคัดลอกตัวเลขจากไฟล์ต้นฉบับลง `release_projections`, local fallback bundle, หรือ operator-facing manual ทันที
4. narrative ด้านประวัติศาสตร์อาหาร, cultural context, หรือ positioning ใช้เป็น explanatory context ได้ แต่ไม่ใช่หลักฐานด้าน food safety
5. claim ที่แตะ pH, a_w, thermal lethality, F0, chilled shelf life, ROP/vacuum safety, allergen, หรือ clinical effect ต้องถูกบันทึกเป็น reviewed claim พร้อม evidence เท่านั้น

## 2. วางไว้ตรงไหนใน architecture ปัจจุบัน

| Layer | ใช้ทำอะไร | สิ่งที่ห้ามทำ |
| --- | --- | --- |
| `package_families` | เปิด family ใหม่ในโดเมน `menu_family`, `protein_line`, หรือ `dessert_line` ตามประเภทสินค้า | ห้ามใช้ family นี้เป็น runtime truth เอง |
| `knowledge_packages` | เก็บ intake รอบใหม่ของเมนูนั้น เช่น `2026.04-R1` | ห้าม mark `released` โดยไม่มี review |
| `knowledge_documents` | แตกเอกสารเป็น `PK01`, `PK02`, `PK03` | ห้ามข้ามไปเขียน `release_projections` ตรง |
| `scientific_claims` | แยก claim ที่ต้องพิสูจน์ เช่น shelf-life, CCP, pH target | ห้าม treat claim draft เป็น operational limit |
| `release_projections` | ใช้หลัง review และ activation เท่านั้น | ห้าม activate จาก DS-01 raw draft |

## 3. Mapping แนะนำสำหรับ DS-01 ต่อเมนู

| Doc Code | เนื้อหาหลัก | ลงตารางอะไรบ้าง |
| --- | --- | --- |
| `PK01` | Product identity, BOM, formulation, allergen, macro spec, commercialization scope | `knowledge_documents`, `document_sections`, `yield_models` |
| `PK02` | Process flow, SOP, thermal path, cooling path, CCP candidate, corrective action candidate | `knowledge_documents`, `document_sections`, `scientific_claims`, optional `operational_modules` |
| `PK03` | Packaging, labeling, shelf-life candidate, logistics, cultural context, positioning, validation plan | `knowledge_documents`, `document_sections`, `scientific_claims` |

ถ้าเอกสารมี branch finishing step หรือ packaging workflow ที่พร้อมปล่อยจริงแล้ว ค่อยพิจารณาสร้าง `operational_modules` หรือ `branch_playbooks` หลัง review ผ่าน ไม่ใช่ตอน intake รอบแรก

## 4. กฎการเขียนที่ปลอดภัย

1. ใช้คำว่า `candidate`, `reference target`, `requires validation`, หรือ `draft claim` กับตัวเลขที่ยังไม่ validated
2. ถ้าเอกสารกล่าวถึง vacuum bag, ROP, chilled storage, retort pouch, หรือ shelf-stable ให้ระบุ safety basis ว่า `ยังไม่ยืนยัน` จนกว่าจะมี validation record
3. ถ้าเอกสารมี pH หรือ a_w ให้ระบุทั้ง measurement method, sampling point, และเหตุผลเชิง safety path มิฉะนั้นให้ถือเป็น claim draft
4. ถ้าเอกสารมี F0, lethality, internal temperature, หรือ CCP limit ให้ระบุ monitoring method และ corrective action ด้วย มิฉะนั้นยังไม่ถือเป็น CCP operational truth
5. ถ้ามี antioxidant, anti-inflammatory, nutraceutical, หรือ phytochemical benefit ให้เก็บเป็น explanatory claim ไม่ใช้เป็น marketing/runtime truth จนกว่าจะมี evidence review

## 5. โครงหัวข้อที่ควรมีใน DS-01 draft

1. Product identity และ intended market
2. Cultural context และ product narrative
3. Formulation standard และ allergen disclosure
4. Process flow diagram และ SOP
5. Hazard analysis, CCP candidate, monitoring, corrective action candidate
6. Packaging path และ shelf-life candidate
7. Labeling และ legal note
8. Validation evidence ที่ยังขาด
9. Runtime projection target หลัง review ว่าจะเป็น `reference_only`, `runtime_manual`, หรือ `guarded_master_data_change`

## 6. ภาษาที่ควรใช้ใน draft

ตัวอย่างภาษาที่ควรใช้:

- `อุณหภูมิแกนกลางนี้เป็น reference target สำหรับ review เท่านั้น ยังไม่ใช่ live operational limit`
- `chilled shelf life ที่ระบุเป็น candidate claim จนกว่าจะมี validation record ของสูตรและบรรจุภัณฑ์นี้โดยเฉพาะ`
- `ถุงสุญญากาศช่วยลดออกซิเจน แต่ไม่ถือเป็นหลักฐานความปลอดภัยแทน thermal/cooling validation`
- `ข้อความด้านพฤกษเคมีใช้เพื่ออธิบาย rationale ของสูตร ไม่ใช่ clinical claim สำหรับ runtime หรือฉลาก`

ตัวอย่างภาษาที่ไม่ควรใช้ตรง ๆ:

- `สูตรนี้ปลอดภัย 30 วันในถุงสุญญากาศ`
- `F0 = 6.0 เพียงพอแน่นอนสำหรับทุกบรรจุภัณฑ์`
- `เมนูนี้เป็น functional food ต้านอักเสบ`
- `ขั้นตอนนี้เป็น CCP` โดยไม่มี limit, monitoring, และ corrective action ที่วัดได้

## 7. ตัวอย่างการ map สำหรับ Dongpo Pork

ตัวอย่างเมนูประเภท Dongpo Pork ควรถูกแยกดังนี้:

1. `PK01`: macro spec, สูตรมาตรฐาน, BOM, allergen จาก soy/wheat, portion economics
2. `PK02`: blanching, browning, braising, cooling, packaging, thermal notes, CCP candidate, corrective actions candidate
3. `PK03`: vacuum/retort candidate path, shelf-life hypothesis, label note, cultural context, market positioning

สิ่งที่ยังไม่ควรถูก promote จากตัวอย่างนี้ตรง ๆ:

1. shelf-life ตัวเลข
2. pH / a_w basis
3. F0 หรือ retort lethality claim
4. ROP / vacuum safety statement
5. phytochemical หรือ clinical benefit statement

## 8. File Targets ที่ไม่ควรแตะตรงในรอบ intake

1. `src/data/master-sauce-science/productionManualData.ts`
2. `src/data/master-sauce-science/productionManualReleases.ts`
3. `src/components/tabs/ai-sop/aiSopKnowledgeBase.ts`
4. `src/components/tabs/ai-sop/aiSopReferenceData.ts`

ไฟล์เหล่านี้คือ runtime/reference surface ที่ต้องรับเฉพาะข้อมูลซึ่งผ่าน review และ release ตาม architecture แล้ว

## 9. Example Drafts

ตัวอย่าง draft ที่สร้างตาม template นี้แล้วใน repo:

1. [docs/knowledge-drafts/README.md](docs/knowledge-drafts/README.md)
2. [docs/knowledge-drafts/dongpo-pork/PACKAGE_OVERVIEW_TH.md](docs/knowledge-drafts/dongpo-pork/PACKAGE_OVERVIEW_TH.md)
3. [docs/knowledge-drafts/dongpo-pork/PK01_PRODUCT_FORMULATION_TH.md](docs/knowledge-drafts/dongpo-pork/PK01_PRODUCT_FORMULATION_TH.md)
4. [docs/knowledge-drafts/dongpo-pork/PK02_PROCESS_VALIDATION_TH.md](docs/knowledge-drafts/dongpo-pork/PK02_PROCESS_VALIDATION_TH.md)
5. [docs/knowledge-drafts/dongpo-pork/PK03_PACKAGING_CONTEXT_TH.md](docs/knowledge-drafts/dongpo-pork/PK03_PACKAGING_CONTEXT_TH.md)
6. [docs/knowledge-drafts/DS01_MANGO_STICKY_RICE_INTAKE_NOTE_TH.md](docs/knowledge-drafts/DS01_MANGO_STICKY_RICE_INTAKE_NOTE_TH.md)
7. [docs/knowledge-drafts/MASTER_SAUCES_60_INTAKE_NOTE_TH.md](docs/knowledge-drafts/MASTER_SAUCES_60_INTAKE_NOTE_TH.md)
8. [docs/knowledge-drafts/mango-sticky-rice/PACKAGE_OVERVIEW_TH.md](docs/knowledge-drafts/mango-sticky-rice/PACKAGE_OVERVIEW_TH.md)
9. [docs/knowledge-drafts/mango-sticky-rice/PK01_PRODUCT_FORMULATION_TH.md](docs/knowledge-drafts/mango-sticky-rice/PK01_PRODUCT_FORMULATION_TH.md)
10. [docs/knowledge-drafts/mango-sticky-rice/PK02_PROCESS_VALIDATION_TH.md](docs/knowledge-drafts/mango-sticky-rice/PK02_PROCESS_VALIDATION_TH.md)
11. [docs/knowledge-drafts/mango-sticky-rice/PK03_STORAGE_ASSEMBLY_TH.md](docs/knowledge-drafts/mango-sticky-rice/PK03_STORAGE_ASSEMBLY_TH.md)
12. [docs/knowledge-drafts/mu-hong-phuket/PACKAGE_OVERVIEW_TH.md](docs/knowledge-drafts/mu-hong-phuket/PACKAGE_OVERVIEW_TH.md)
13. [docs/knowledge-drafts/mu-hong-phuket/PK01_PRODUCT_FORMULATION_TH.md](docs/knowledge-drafts/mu-hong-phuket/PK01_PRODUCT_FORMULATION_TH.md)
14. [docs/knowledge-drafts/mu-hong-phuket/PK02_PROCESS_VALIDATION_TH.md](docs/knowledge-drafts/mu-hong-phuket/PK02_PROCESS_VALIDATION_TH.md)
15. [docs/knowledge-drafts/mu-hong-phuket/PK03_PACKAGING_ASSEMBLY_CONTEXT_TH.md](docs/knowledge-drafts/mu-hong-phuket/PK03_PACKAGING_ASSEMBLY_CONTEXT_TH.md)

## 10. Current System Readiness

คำตอบเชิงระบบสำหรับคำถามว่า "ต่อไปถ้า user มีเอกสารเมนูอื่นแบบเดียวกัน จะทำได้ไหม" คือ `ทำได้แล้วในเชิง architecture และ governance workflow` แต่ `ยังไม่ใช่ self-service one-click upload flow` ใน runtime UI ปัจจุบัน

สิ่งที่ระบบรองรับแล้ว:

1. มี canonical intake pattern สำหรับ DS-01 รายเมนู
2. มี package/document/claim model รองรับในชั้น knowledge governance
3. มีตัวอย่าง draft packages หลายเมนูให้ใช้เป็นแม่แบบ
4. มี AI Agents & Control Plane path ที่รองรับ artifact แบบ `knowledge_package_candidate` และ `document_draft` สำหรับ promote เข้าชั้น `knowledge_packages` และ `knowledge_documents`
5. มีแท็บ `DS-01 Intake Workspace` ใน runtime ส่วนกลางสำหรับสร้าง scaffold package/document รอบแรก, นำเข้า `.docx/.pdf/.png/.jpg/.jpeg/.webp/.txt/.md` เพื่อช่วยเติม scaffold, ใช้ section/module heading และ matrix-like rows จาก source เพื่อ draft PK01/PK02/PK03 ให้ตรงขึ้น เช่น operating windows, shelf-life matrix, และ assembly timeline, พร้อม surface detected cues เหล่านี้ใน preview เพื่อให้ตรวจ parser output ได้ก่อน seed workflow และ route cue กลับเข้า source highlights / PK outlines / risky claims ได้ทั้งแบบรายบรรทัด, แบบทั้ง bucket, และแบบ apply-all ข้ามทุก bucket โดยไม่ต้องคัดลอกมือ รวมถึงมีทั้งปุ่ม restore parser scaffold fields, parser alignment status ราย field, summary panel ที่นับ field ซึ่งยัง aligned หรือถูกแก้จาก parser suggestion, quick-jump จาก summary card ไปยัง textarea ของ field นั้น, และ diff preview ราย field ที่แยก current-only กับ parser-only lines พร้อมปุ่ม append parser-only lines โดยไม่ทับ current edits, รวมทั้งมี paste path สำหรับ OCR/extracted text จาก scanned PDF, image source, หรือ external source เพื่อ parse ต่อในหน้าเดียว, แจ้ง warning พร้อม extraction confidence ระดับ `ok`, `review`, หรือ `low` เมื่อ PDF text layer sparse/fragmented/broken-glyph, และเมื่อ PDF ไม่มี text layer เลยหรือ source เป็นต้นฉบับภาพ ระบบจะเข้า OCR recovery mode พร้อมปุ่ม `run embedded OCR` แบบ best-effort ในหน้าเดียว, สามารถ `cancel embedded OCR` แล้ว retry หรือ paste ข้อความเองได้, โดยยังพัก export/seed actions ไว้จนกว่า user จะ review OCR text และกดยืนยัน parser scaffold ก่อน
6. จาก `DS-01 Intake Workspace` สามารถ seed scaffold เข้า local `prompt_package_intake` workflow ได้ตรง และเมื่อมี authenticated governance session ใน Supabase ก็สามารถส่ง workflow, runs, และ DS-01 artifacts เข้า live `AI Agents & Control Plane` ได้โดยไม่ต้อง export แล้ว import เอง รวมทั้งเปิดไปยัง workflow ที่เพิ่งสร้างในแท็บ AI Agents ได้ตรงจากหน้า intake
7. ถ้า PDF ไม่มี text layer เลยหรือ source เป็นต้นฉบับภาพ ระบบจะไม่ throw หลุด flow แต่จะเปิด `OCR recovery mode` ในหน้า `DS-01 Intake Workspace`, คง file context และ title shell จากชื่อไฟล์ไว้ก่อน, ให้ user เลือกได้ทั้ง paste OCR / extracted text เองหรือกด `run embedded OCR` ในหน้าเดียว, แล้วค่อยกดยืนยัน parser scaffold เพื่อเปิด export และ AI handoff ต่อ

สิ่งที่ยังไม่มีในระบบตอนนี้:

1. หน้า upload สำหรับ user ทั่วไปโดยตรงนอก governance workspace (ปัจจุบัน embedded OCR อยู่ใน `DS-01 Intake Workspace` ฝั่งกลางเท่านั้น และยังเป็น best-effort browser path ที่ต้อง review ก่อน)
2. parser ที่แตกเอกสารต้นฉบับเป็น PK01 / PK02 / PK03 แบบละเอียดครบทุกตารางโดยอัตโนมัติ
3. self-service workflow ที่ user กดครั้งเดียวแล้วได้ released runtime bundle ทันที

ดังนั้น flow ที่ใช้ได้จริงตอนนี้คือ:

1. user ส่งเอกสารต้นฉบับเข้ามา
2. governance user หรือ curator map เอกสารเข้า draft package ตาม template นี้
3. review claims เสี่ยงในชั้น knowledge governance
4. promote เฉพาะส่วนที่ผ่าน review แล้วไปยัง runtime/reference layer ภายหลัง

ถ้าต้องการให้ user ทำเองได้ปลายทางจริง ขั้นถัดไปของระบบควรเป็นการเพิ่ม `DS-01 intake workspace` หรือ `document upload + parsing UI` โดยยังคงปล่อยเข้า `reference_only` ก่อนเสมอ