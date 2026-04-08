# Intake Note: DS-01 ข้าวเหนียวมะม่วงใบเตย

## 1. Source Intake

- Source type: external DOCX example
- Source path: `C:\Users\thai3\Downloads\DS-01_MangkoStickyRice_SOP.docx`
- Working title: `DS-01 ข้าวเหนียวมะม่วงใบเตย`
- Candidate family code: `PF-DESSERT-PANDAN-MANGO-STICKY-RICE`
- Candidate domain: `dessert_line`
- Initial package status: `ai_draft`
- Initial projection scope: `reference_only`
- Risk note: มี thermal, shelf-life, และ assembly timing หลายจุดที่มีผลต่อ quality และ safety หากนำไปใช้จริงโดยไม่ validate

## 2. สิ่งที่อ่านได้จากต้นทาง

เอกสารต้นทางแสดงโครงสร้างแบบ modular ชัดเจนและเหมาะกับการแตกเอกสารเป็น package draft ได้ทันที โดยมีแกนหลักดังนี้:

1. Scientific foundation ของแป้งข้าวเหนียวและ emulsion stability ของน้ำกะทิ
2. Module A: ข้าวเหนียวใบเตย
3. Module B: น้ำกะทิราด
4. Module C: การคัดและหั่นมะม่วง
5. Module D: topping และ storage
6. Module E: 90-second assembly system แบบ decoupled production
7. Module F: GP calculation และ quick reference card หน้างาน

## 3. Suggested Document Split

### `PK01` Product / Formulation

ควรเก็บเรื่องต่อไปนี้:

1. product identity ของ dessert line นี้
2. สูตรฐานของข้าวเหนียวใบเตย
3. สูตรน้ำกะทิราด
4. มาตรฐานคัดมะม่วง
5. allergen และ ingredient disclosure ของกะทิ, ถั่วทอง, และ ingredient อื่น

### `PK02` Process / Thermal / Assembly

ควรเก็บเรื่องต่อไปนี้:

1. SOP ของข้าวเหนียว 5 steps
2. SOP น้ำกะทิราด 5 steps
3. operating window เช่น กะทิร้อน 60°C, ห้ามต้มกะทิเกิน 72°C, ห้ามนึ่งข้าวเกิน 28 นาที
4. 90-second assembly timeline
5. troubleshooting ของ texture, phase separation, และ freshness loss

### `PK03` Storage / Label / Service Context

ควรเก็บเรื่องต่อไปนี้:

1. shelf-life matrix จาก source
2. quick reference card สำหรับ station
3. storage window ของข้าว, กะทิ, มะม่วง, ถั่วทอง, และ assembled set
4. packaging และ dispatch wording ที่จะใช้จริงในอนาคต

## 4. Claims ที่ต้อง review ก่อนใช้จริง

จาก source ที่อ่านได้ มีหลายข้อความที่ควรเก็บเป็น `draft claim` ก่อน ไม่ควร promote เข้า runtime ตรง ๆ:

1. `Shelf life เพิ่มขึ้น 30%` จาก NaCl-starch-lipid complex
2. `ถ้าไม่ใส่แป้ง ไขมันลอยแยกชั้นภายใน 30 นาที`
3. `ห้ามเทกะทิ <50°C ลงข้าวร้อน`
4. `ห้ามต้มกะทิราด >72°C`
5. `มะม่วงหั่น >4 ชม. ไม่มีกรด`
6. storage matrix ทุกตัวที่ผูกกับเวลาใช้งานจริง

ข้อความเหล่านี้มีค่าเชิง authoring สูง แต่ยังไม่ควรถือเป็น operational limit หรือ CCP จริง จนกว่าจะมี method, monitoring, corrective action, และ validation evidence รองรับ

## 5. Runtime Boundary

ห้ามนำเอกสารตัวอย่างนี้ไปเขียนทับไฟล์ต่อไปนี้ตรง ๆ:

1. `src/components/tabs/ai-sop/aiSopKnowledgeBase.ts`
2. `src/components/tabs/ai-sop/aiSopReferenceData.ts`
3. `src/data/master-sauce-science/productionManualData.ts`

ถ้าจะใช้ต่อ ควรเริ่มที่ `knowledge_documents` และ `document_sections` ก่อน แล้วแตก claim เป็น review queue แยก

## 6. Recommended Next Step

1. สร้าง package draft `KP-DESSERT-PANDAN-MANGO-STICKY-RICE-2026.04-R1`
2. แตก source เป็น `PK01`, `PK02`, `PK03`
3. mark thermal / shelf-life / station timing เป็น `draft scientific claims`
4. ค่อยตัดสินหลัง review ว่าบางส่วนจะขึ้น `runtime_manual` ได้หรือควรค้างอยู่ `reference_only`

## 7. Current Draft Package Files

package draft ชุดแรกถูกสร้างแล้วที่:

1. [docs/knowledge-drafts/mango-sticky-rice/PACKAGE_OVERVIEW_TH.md](docs/knowledge-drafts/mango-sticky-rice/PACKAGE_OVERVIEW_TH.md)
2. [docs/knowledge-drafts/mango-sticky-rice/PK01_PRODUCT_FORMULATION_TH.md](docs/knowledge-drafts/mango-sticky-rice/PK01_PRODUCT_FORMULATION_TH.md)
3. [docs/knowledge-drafts/mango-sticky-rice/PK02_PROCESS_VALIDATION_TH.md](docs/knowledge-drafts/mango-sticky-rice/PK02_PROCESS_VALIDATION_TH.md)
4. [docs/knowledge-drafts/mango-sticky-rice/PK03_STORAGE_ASSEMBLY_TH.md](docs/knowledge-drafts/mango-sticky-rice/PK03_STORAGE_ASSEMBLY_TH.md)