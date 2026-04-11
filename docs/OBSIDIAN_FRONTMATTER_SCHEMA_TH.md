# Obsidian Frontmatter Schema For Governed Draft Export

เอกสารนี้กำหนด schema ขั้นต่ำสำหรับ Obsidian notes ที่จะถูกใช้กับ Claude และ export เข้า governed draft flow ของ Thai Curry Cloud Kitchen

เป้าหมายคือทำให้ note ใน vault map เข้ากับ model ของ `knowledge_packages`, `document_sections`, `scientific_claims`, และ `review_tasks` ได้ โดยยังไม่ยกระดับ note เหล่านี้เป็น runtime truth

## 1. Boundary

1. frontmatter นี้ใช้กับ draft-authoring และ retrieval quality เท่านั้น
2. field ใน vault ไม่ได้มี authority เหนือ [docs/MASTER_AI_PROMPT_PACKAGE_V1.json](docs/MASTER_AI_PROMPT_PACKAGE_V1.json) หรือ [docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md](docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md)
3. export จาก vault ต้องออกมาเป็น draft package candidate เสมอ

## 2. Supported Note Types

| note_type | ใช้เมื่อ | map เข้าระบบ |
| --- | --- | --- |
| `source_note` | เก็บต้นทางของเอกสารหรือ observation | candidate metadata สำหรับ `knowledge_documents` |
| `atomic_note` | หนึ่ง claim หรือหนึ่ง observation ต่อหนึ่ง note | candidate สำหรับ `document_sections` หรือ `scientific_claims` |
| `cluster_note` | รวมหลาย atomic notes เป็นหัวข้อเดียว | candidate package overview หรือ module draft |
| `prompt_note` | prompt library ที่พิสูจน์แล้ว | authoring asset เท่านั้น |
| `validation_checklist` | checklist สำหรับ review/acceptance | candidate สำหรับ `review_tasks.checklist_json` |
| `draft_package` | note สรุประดับ package | candidate สำหรับ `knowledge_packages` draft summary |

## 3. Required Core Fields

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `note_type` | string enum | yes | ประเภท note |
| `truth_layer` | string enum | yes | ต้องเป็น `draft`, `reference_only`, หรือ `review_candidate` |
| `review_status` | string enum | yes | สถานะ readiness ฝั่ง review |
| `risk_level` | string enum | yes | `low`, `medium`, `high`, `red_zone` |
| `tags` | string[] | recommended | ใช้ช่วย retrieval และ grouping |
| `source_refs` | string[] | recommended | ลิงก์กลับไปยัง source evidence |
| `related_repo_docs` | string[] | recommended | canonical docs ที่ note นี้ต้องไม่ขัดโดยไม่มีเหตุผล |

ค่า enum ที่รองรับ:

1. `truth_layer`: `draft`, `reference_only`, `review_candidate`
2. `review_status`: `unreviewed`, `review_ready`, `in_review`, `blocked`, `reviewed`
3. `risk_level`: `low`, `medium`, `high`, `red_zone`

## 4. Package-Mapping Fields

field กลุ่มนี้ใช้ให้ note map เข้ากับ package model ได้ตรงขึ้น:

| Field | Required When | Meaning |
| --- | --- | --- |
| `family_code` | `atomic_note`, `cluster_note`, `validation_checklist`, `draft_package` | family ขององค์ความรู้ เช่น `PF-CP-06` |
| `package_candidate` | `atomic_note`, `cluster_note`, `validation_checklist`, `draft_package` | เวอร์ชัน draft candidate เช่น `2026.04-R1` |
| `claim_type` | `atomic_note` | เช่น `ccp`, `shelf_life`, `yield_assumption`, `operational_rule` |
| `projection_scope` | optional | `reference_only`, `runtime_manual`, `guarded_master_data_change` |
| `review_roles` | optional | reviewer roles ที่เกี่ยวข้อง เช่น `food_science`, `operations`, `finance` |
| `draft_doc_buckets` | optional | manual override ให้ importer จัด note เข้า `pk01`, `pk02`, หรือ `pk03` |
| `menu_code` | optional | ใช้กับ note ที่ผูกเมนูปลายทาง |
| `module_code` | optional | ใช้กับ note ที่ผูก module draft |
| `owner` | optional | owner ที่รับผิดชอบ note นี้ |
| `last_verified_at` | optional | วันที่ verify note ล่าสุด |
| `source_updated_at` | optional | วันที่ source ต้นทางอัปเดต |
| `linked_note_ids` | optional | ความสัมพันธ์ข้าม notes แบบ explicit |

## 5. Guardrails

1. ถ้า `risk_level = red_zone` ต้องมี `source_refs` อย่างน้อยหนึ่งรายการ
2. `truth_layer` ใน Obsidian ห้ามเป็น runtime authority
3. `prompt_note` เป็น reusable authoring asset เท่านั้น ไม่เข้า release path โดยตรง
4. ถ้า note เป็น `atomic_note` ต้องระบุ `claim_type`
5. ถ้า field ใดเกี่ยวกับ safety, yield, cost, หรือ release authority แต่ไม่มี source ref ให้ถือว่า note นั้นยังไม่พร้อม export เข้า review lane
6. ถ้าใช้ `draft_doc_buckets` ให้ถือว่าเป็น manual override สำหรับ importer และควรใช้เมื่อ taxonomy inference ไม่พอหรือ note มีหลายมิติที่ชวนสับสน

## 5.1 Importer Classification Precedence

เวลาสร้าง PK01/PK02/PK03 scaffolds importer จะใช้ลำดับนี้:

1. `draft_doc_buckets` ถ้ามี ให้ถือเป็น manual truth สำหรับ bucket assignment
2. `claim_type` เป็นตัวชี้นำหลัก เช่น `ccp` มักเข้า PK02, `shelf_life` มักเข้า PK03, `yield_assumption` มักเข้า PK01
3. `tags` และ keyword ใน title/body ใช้เป็น taxonomy inference เสริม

tag ที่แนะนำให้ใช้ถ้าต้องการให้ classifier แม่นขึ้น:

1. PK01: `product`, `formulation`, `ingredient`, `bom`, `allergen`, `yield`, `costing`, `portion`
2. PK02: `process`, `sop`, `thermal`, `cooling`, `ccp`, `hazard`, `monitoring`, `assembly`, `timeline`
3. PK03: `packaging`, `label`, `storage`, `shelf-life`, `dispatch`, `service`, `logistics`, `branch-playbook`

## 6. Mapping Example

| Obsidian Note | Draft Export | System Candidate |
| --- | --- | --- |
| `atomic_note` + `claim_type=ccp` | `scientific_claim_candidates[]` | `scientific_claims` |
| `validation_checklist` | `checklist_candidates[]` | `review_tasks.checklist_json` |
| `draft_package` | `notes[]` + summary metadata | `knowledge_packages` draft summary |
| `cluster_note` | package overview or module draft | `operational_modules` candidate payload |

## 7. Atomic Note Example

```yaml
---
note_type: atomic_note
note_id: AN-cp06-cooling-window
title: CP-06 Cooling Window
family_code: PF-CP-06
package_candidate: 2026.04-R1
truth_layer: draft
review_status: review_ready
risk_level: red_zone
claim_type: ccp
draft_doc_buckets:
  - pk02
source_refs:
  - LAB-CP06-001
  - SOP-CP06-REV4
related_repo_docs:
  - docs/MASTER_AI_PROMPT_PACKAGE_V1.json
  - docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md
tags:
  - cooling
  - ccp
  - runtime-impact
review_roles:
  - food_science
  - operations
last_verified_at: 2026-04-12
owner: knowledge-curation
---
```

## 8. Draft Package Example

```yaml
---
note_type: draft_package
note_id: PK-cp06-2026-04-r1
title: CP-06 Draft Package
family_code: PF-CP-06
package_candidate: 2026.04-R1
truth_layer: draft
review_status: review_ready
risk_level: high
source_refs:
  - PACKAGE-INTAKE-CP06-001
related_repo_docs:
  - docs/DS01_MENU_DOSSIER_TEMPLATE_TH.md
  - docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md
tags:
  - package
  - cp06
  - draft
review_roles:
  - knowledge_curator
  - food_science
  - operations
last_verified_at: 2026-04-12
owner: knowledge-curation
---
```

## 9. Export Tooling

ใช้ [scripts/exportObsidianDraftPackage.mjs](scripts/exportObsidianDraftPackage.mjs) เพื่อ validate และ export notes ที่ตรงกับ `family_code` หรือ `package_candidate`

ตัวอย่าง:

```bash
npm run obsidian:export-draft -- --vault-root ..\obsidian-vault --family-code PF-CP-06 --package-candidate 2026.04-R1 --output-markdown docs/knowledge-drafts/CP06_OBSIDIAN_EXPORT_TH.md
```

output JSON จะยังคงมี boundary เดิม:

1. `export_scope = draft_only`
2. `package_status_suggestion = human_edited`
3. `runtime_authority = forbidden`

ถ้าต้องการ import output นี้เข้ามาเป็น draft package folder ใต้ `docs/knowledge-drafts/` ให้ใช้ [docs/OBSIDIAN_DRAFT_IMPORT_TH.md](docs/OBSIDIAN_DRAFT_IMPORT_TH.md) และ [scripts/importObsidianDraftToKnowledgeDrafts.mjs](scripts/importObsidianDraftToKnowledgeDrafts.mjs)