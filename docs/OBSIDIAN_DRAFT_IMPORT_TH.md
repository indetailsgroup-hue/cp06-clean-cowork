# Obsidian Draft Import To Knowledge Drafts

เอกสารนี้อธิบายขั้นตอนแปลง output จาก `obsidian:export-draft` ให้กลายเป็น draft package folder ใต้ `docs/knowledge-drafts/` โดยยังไม่ข้าม boundary ของ review และ release

## 1. Purpose

importer นี้ทำหน้าที่เป็นสะพานระหว่าง:

1. Obsidian vault ที่เก็บ atomic notes, clusters, prompt assets, และ validation checklists
2. draft governed knowledge ใน repo ที่ทีม review, diff, และ handoff ต่อได้

## 2. Input And Output

input คือ JSON จาก [scripts/exportObsidianDraftPackage.mjs](scripts/exportObsidianDraftPackage.mjs)

output คือ folder ใต้ `docs/knowledge-drafts/<slug>/` ที่ประกอบด้วย:

1. `PACKAGE_OVERVIEW_TH.md`
2. `OBSIDIAN_NOTE_INVENTORY_TH.md`
3. `SCIENTIFIC_CLAIM_CANDIDATES_TH.md`
4. `REVIEW_CHECKLIST_CANDIDATES_TH.md`
5. `PK01_PRODUCT_FORMULATION_TH.md`
6. `PK02_PROCESS_VALIDATION_TH.md`
7. `PK03_PACKAGING_CONTEXT_TH.md`
8. `DS01_OBSIDIAN_INTAKE_NOTE_TH.md`
9. `PROMPT_LIBRARY_ASSETS_TH.md` ถ้ามี prompt notes
10. `OBSIDIAN_IMPORT_MANIFEST.json`

PK01/PK02/PK03 และ DS-01 intake note ที่ generate ขึ้นเป็น scaffold แบบ conservative:

1. importer จะจัด note เข้า bucket จาก `claim_type`, `tags`, `review_roles`, และ keyword เบื้องต้น
2. ถ้า note มี `draft_doc_buckets` importer จะใช้ค่านั้นก่อน taxonomy inference
3. language ใน scaffold ยังคงเป็น draft/candidate ไม่ยกระดับเป็น operational truth
4. ถ้า importer จัด bucket ไม่ตรงเจตนา ให้ปรับ frontmatter/tags ใน vault แล้ว export-import ใหม่

tag strategy ที่แนะนำ:

1. PK01: `formulation`, `ingredient`, `allergen`, `yield`, `costing`, `portion`
2. PK02: `process`, `thermal`, `cooling`, `ccp`, `monitoring`, `assembly`
3. PK03: `packaging`, `label`, `storage`, `shelf-life`, `dispatch`, `service`

## 3. CLI Usage

```bash
npm run obsidian:import-draft -- --input artifacts/obsidian-draft-export.json
```

ถ้าต้องการ override ชื่อ folder:

```bash
npm run obsidian:import-draft -- --input artifacts/obsidian-draft-export.json --slug cp06-cooling
```

ถ้าต้องการ preview ก่อนเขียนไฟล์:

```bash
npm run obsidian:import-draft -- --input artifacts/obsidian-draft-export.json --check
```

ถ้า folder ปลายทางมีอยู่แล้วและต้องการเขียนทับไฟล์ที่ importer สร้าง:

```bash
npm run obsidian:import-draft -- --input artifacts/obsidian-draft-export.json --overwrite
```

## 4. Safety Rules

1. importer นี้สร้างแค่ draft governed knowledge
2. importer นี้ไม่ activate `release_projections`
3. importer นี้ไม่แก้ runtime UI, AI SOP, หรือ production manual bundle โดยตรง
4. ถ้า output folder มีอยู่แล้ว ต้องใช้ `--overwrite` แบบ explicit

## 5. Recommended Workflow

1. ใช้ [docs/OBSIDIAN_FRONTMATTER_SCHEMA_TH.md](docs/OBSIDIAN_FRONTMATTER_SCHEMA_TH.md) เพื่อทำให้ notes พร้อม export
2. รัน `npm run obsidian:export-draft`
3. ตรวจ warnings ใน export JSON ก่อน
4. รัน `npm run obsidian:import-draft`
5. review generated files ใต้ `docs/knowledge-drafts/`
6. ค่อย handoff เข้าสู่ review lane ที่เกี่ยวข้อง เช่น food science, operations, finance, หรือ release QA