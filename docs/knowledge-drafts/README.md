# Knowledge Draft Examples

โฟลเดอร์นี้เก็บตัวอย่าง `draft governed knowledge` สำหรับงาน intake และ authoring เท่านั้น

สิ่งที่อยู่ในโฟลเดอร์นี้:

1. ยังไม่ใช่ runtime truth
2. ยังไม่ควรถูก copy เข้า `release_projections`, local fallback bundle, หรือ operator-facing AI/reference surface
3. ใช้เพื่อสาธิตรูปแบบการแตก package, document, section, และ claim ตาม [docs/DS01_MENU_DOSSIER_TEMPLATE_TH.md](docs/DS01_MENU_DOSSIER_TEMPLATE_TH.md)

## Obsidian Import Flow

ถ้าต้องการนำ Obsidian export เข้ามาเป็น draft package folder ในโฟลเดอร์นี้ ให้ใช้:

1. [scripts/exportObsidianDraftPackage.mjs](scripts/exportObsidianDraftPackage.mjs) เพื่อสร้าง export JSON จาก vault
2. [scripts/importObsidianDraftToKnowledgeDrafts.mjs](scripts/importObsidianDraftToKnowledgeDrafts.mjs) เพื่อแปลง JSON นั้นมาเป็น `PACKAGE_OVERVIEW_TH.md`, note inventory, claim candidates, checklist candidates, `PK01`/`PK02`/`PK03` scaffolds, DS-01 intake note, และ import manifest
3. แนวทางเต็มอยู่ที่ [docs/OBSIDIAN_DRAFT_IMPORT_TH.md](docs/OBSIDIAN_DRAFT_IMPORT_TH.md)

artifact ที่ importer สร้างในโฟลเดอร์นี้ยังคงเป็น draft governed knowledge และต้องผ่าน review ปกติก่อนเสมอ

## รายการตัวอย่างปัจจุบัน

1. [docs/knowledge-drafts/DS01_MANGO_STICKY_RICE_INTAKE_NOTE_TH.md](docs/knowledge-drafts/DS01_MANGO_STICKY_RICE_INTAKE_NOTE_TH.md)
2. [docs/knowledge-drafts/MASTER_SAUCES_60_INTAKE_NOTE_TH.md](docs/knowledge-drafts/MASTER_SAUCES_60_INTAKE_NOTE_TH.md)
3. [docs/knowledge-drafts/dongpo-pork/PACKAGE_OVERVIEW_TH.md](docs/knowledge-drafts/dongpo-pork/PACKAGE_OVERVIEW_TH.md)
4. [docs/knowledge-drafts/dongpo-pork/PK01_PRODUCT_FORMULATION_TH.md](docs/knowledge-drafts/dongpo-pork/PK01_PRODUCT_FORMULATION_TH.md)
5. [docs/knowledge-drafts/dongpo-pork/PK02_PROCESS_VALIDATION_TH.md](docs/knowledge-drafts/dongpo-pork/PK02_PROCESS_VALIDATION_TH.md)
6. [docs/knowledge-drafts/dongpo-pork/PK03_PACKAGING_CONTEXT_TH.md](docs/knowledge-drafts/dongpo-pork/PK03_PACKAGING_CONTEXT_TH.md)
7. [docs/knowledge-drafts/mango-sticky-rice/PACKAGE_OVERVIEW_TH.md](docs/knowledge-drafts/mango-sticky-rice/PACKAGE_OVERVIEW_TH.md)
8. [docs/knowledge-drafts/mango-sticky-rice/PK01_PRODUCT_FORMULATION_TH.md](docs/knowledge-drafts/mango-sticky-rice/PK01_PRODUCT_FORMULATION_TH.md)
9. [docs/knowledge-drafts/mango-sticky-rice/PK02_PROCESS_VALIDATION_TH.md](docs/knowledge-drafts/mango-sticky-rice/PK02_PROCESS_VALIDATION_TH.md)
10. [docs/knowledge-drafts/mango-sticky-rice/PK03_STORAGE_ASSEMBLY_TH.md](docs/knowledge-drafts/mango-sticky-rice/PK03_STORAGE_ASSEMBLY_TH.md)
11. [docs/knowledge-drafts/mu-hong-phuket/PACKAGE_OVERVIEW_TH.md](docs/knowledge-drafts/mu-hong-phuket/PACKAGE_OVERVIEW_TH.md)
12. [docs/knowledge-drafts/mu-hong-phuket/PK01_PRODUCT_FORMULATION_TH.md](docs/knowledge-drafts/mu-hong-phuket/PK01_PRODUCT_FORMULATION_TH.md)
13. [docs/knowledge-drafts/mu-hong-phuket/PK02_PROCESS_VALIDATION_TH.md](docs/knowledge-drafts/mu-hong-phuket/PK02_PROCESS_VALIDATION_TH.md)
14. [docs/knowledge-drafts/mu-hong-phuket/PK03_PACKAGING_ASSEMBLY_CONTEXT_TH.md](docs/knowledge-drafts/mu-hong-phuket/PK03_PACKAGING_ASSEMBLY_CONTEXT_TH.md)
15. [docs/knowledge-drafts/THAI_CHILI_FAMILY_MASTER_ONTOLOGY_FROZEN_RELEASE_WORKFLOW_TH.md](docs/knowledge-drafts/THAI_CHILI_FAMILY_MASTER_ONTOLOGY_FROZEN_RELEASE_WORKFLOW_TH.md)
16. [docs/knowledge-drafts/INDEX-THAI-CHILI-ONTOLOGY-2026-04.md](docs/knowledge-drafts/INDEX-THAI-CHILI-ONTOLOGY-2026-04.md)

## หมายเหตุสำคัญ

1. ไฟล์ Mango Sticky Rice และ Master Sauces เกิดจากการอ่านข้อความจาก `.docx` ต้นทางเพื่อนำมา map เข้า architecture เท่านั้น
2. ชุด Dongpo Pork และ Mango Sticky Rice เป็นตัวอย่าง package draft เต็มรูปแบบที่ intentionally ยังอยู่ใน `reference_only`
3. ถ้าจะ promote ต่อ ต้องผ่าน `knowledge_packages` -> `review_tasks` -> `release_projections` ตาม blueprint ปกติ
