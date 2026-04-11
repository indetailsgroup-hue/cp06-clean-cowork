# Obsidian External Brain Integration

เอกสารนี้อธิบายวิธีเอา Obsidian แบบ local-first มาทำงานคู่กับ Claude ในฐานะ `external brain` สำหรับ Thai Curry Cloud Kitchen โดยไม่ทำให้ draft knowledge, prompt library, หรือ note network กลายเป็น runtime truth โดยตรง

เป้าหมายหลักไม่ใช่แค่เก็บโน้ตเยอะขึ้น แต่คือการลด prompt bottleneck, ลด hallucination, ทำให้การ synthesize งานวิจัยยาว ๆ เป็นระบบ, และผูกผลลัพธ์กลับเข้ากับ knowledge/review/release model ของ repo นี้อย่างปลอดภัย

## 1. Design Intent

1. ใช้ Obsidian เป็น memory layer สำหรับ research, atomic notes, linked knowledge clusters, prompt library, และ validation checklists
2. ใช้ Claude เป็น processor สำหรับ synthesis, conflict detection, structured drafting, และ reasoning ข้าม cluster
3. ใช้ repo นี้เป็น governed system of record สำหรับ draft package, review, release, และ runtime activation
4. ทำให้การส่ง context เข้า LLM เป็น `relevant cluster` แทน prompt ยาวก้อนเดียว
5. ป้องกันไม่ให้ external note หรือ prompt template ไป bypass release gates ของระบบ

## 2. Boundary กับสถาปัตยกรรมปัจจุบัน

| Layer | Owner | ใช้ทำอะไร | Output ที่ยอมรับได้ | สิ่งที่ห้ามทำ |
| --- | --- | --- | --- | --- |
| Obsidian Vault | ทีมวิจัย / operator / curator | เก็บ raw research, atomic notes, links, canvas, prompt library | markdown notes, prompt templates, draft checklists, cluster maps | ห้ามถือเป็น runtime truth หรือ release authority |
| Claude | External processor | summarize, compare, detect conflicts, generate draft package skeleton | draft claims, SOP draft, schema candidate, review checklist draft | ห้ามปล่อย runtime projection หรือ override policy เอง |
| Repo Docs | governance owners | เก็บ canonical docs และ controlled draft artifacts | blueprint docs, integration notes, knowledge-draft exports | ห้ามอ่านเป็น runtime truth ถ้ายังไม่ผ่าน release |
| Knowledge Package / Review / Release | governed backend flow | review, approve, release, rollback | `knowledge_packages`, `review_tasks`, `release_projections` | ห้ามรับ draft note เข้าสถานะ active อัตโนมัติ |
| Runtime App | released projection only | แสดง operator-facing truth | active `release_projections` และ evidence-backed runtime surfaces | ห้ามอ่านจาก vault หรือ prompt library โดยตรง |

## 3. Source-of-Truth Precedence

ลำดับ authority ต้องชัดเจนเสมอ:

1. hard authoring constraints และ canonical prompt semantics อยู่ที่ [docs/MASTER_AI_PROMPT_PACKAGE_V1.json](docs/MASTER_AI_PROMPT_PACKAGE_V1.json)
2. governance / lifecycle / review-release semantics อยู่ที่ [docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md](docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md)
3. Obsidian vault เป็น research memory และ draft-authoring workspace เท่านั้น
4. review/release truth อยู่ที่ package, review, projection flows ที่ governed แล้ว
5. runtime truth อยู่ที่ active `release_projections`

ถ้า note ใน Obsidian ขัดกับ canonical docs ให้ถือว่า note นั้นเป็น candidate discrepancy ไม่ใช่ auto-fix signal

## 4. Recommended Workflow

### 4.1 Research Intake

1. เก็บ source documents, lab notes, ISO/SQF references, supplier COA snippets, และ operational observations ไว้ใน Obsidian
2. แยก raw dump ออกจาก normalized notes ชัดเจน
3. ใส่ source reference ทุกครั้ง เช่น URL, file path, lot, report code, reviewer, หรือ interview date

### 4.2 Atomic Notes

1. แยกข้อมูลให้จบใน note เล็ก ๆ หนึ่งเรื่องต่อหนึ่ง note
2. note หนึ่งใบควรมี claim หรือ observation หลักเพียงหนึ่งกลุ่ม เช่น `pH target`, `cooling window`, `dispatch handover proof`, `supplier residue requirement`
3. ผูก note ด้วย links เช่น `[[CP-06 Cooling Claim]]`, `[[Branch Handover Evidence]]`, `[[Runtime Alert Color Rule]]`

### 4.3 Cluster Synthesis With Claude

เวลาจะให้ Claude ช่วยคิด ให้ส่งเฉพาะ cluster ที่เกี่ยวข้อง เช่น:

1. atomic notes ที่เกี่ยวข้อง
2. cluster summary note
3. checklist หรือ constraints note
4. excerpt จาก canonical prompt package ถ้างานนั้นมี hard limits

รูปแบบนี้ทำให้ Claude ทำหน้าที่เป็น synthesizer จาก source ที่ชัด แทนการเดาจาก prompt ก้อนใหญ่

### 4.4 Draft Export เข้าระบบเรา

ผลลัพธ์จาก Claude หรือ note cluster ควรถูก export เข้า repo หรือ backend แบบนี้:

1. draft reference content ไปที่ [docs/knowledge-drafts/README.md](docs/knowledge-drafts/README.md) และไฟล์ draft ย่อยที่เกี่ยวข้อง
2. DS-01 หรือ package draft ใช้ [docs/DS01_MENU_DOSSIER_TEMPLATE_TH.md](docs/DS01_MENU_DOSSIER_TEMPLATE_TH.md) เป็น export target
3. runtime proposal หรือ schema proposal ต้องเข้า review lane ก่อน ไม่ใช่แก้ runtime truth ตรง ๆ
4. prompt templates ที่พิสูจน์แล้วให้เก็บใน vault และอ้าง [docs/MASTER_AI_PROMPT_PACKAGE_INTEGRATION_TH.md](docs/MASTER_AI_PROMPT_PACKAGE_INTEGRATION_TH.md) เพื่อไม่ให้ prompt drift จาก hard constraints
5. ถ้าต้องการแปลง export JSON ให้กลายเป็น draft package folder ใน repo ให้ใช้ [scripts/importObsidianDraftToKnowledgeDrafts.mjs](scripts/importObsidianDraftToKnowledgeDrafts.mjs) ตาม workflow ใน [docs/OBSIDIAN_DRAFT_IMPORT_TH.md](docs/OBSIDIAN_DRAFT_IMPORT_TH.md)

### 4.5 Review And Release

1. scientific claims ที่เกี่ยวกับ pH, a_w, shelf life, internal temp, CCP, หรือ reduced-oxygen packaging ต้องยังเป็น draft จนกว่าจะ review ผ่าน
2. yield, GP, และ core costing assumptions ต้องเข้า finance/operations review ก่อน
3. content ที่ผ่าน review แล้วค่อยถูก map ไปเป็น release candidate
4. runtime app ต้องอ่านเฉพาะ active projection ตามกฎเดิม

## 5. Mapping ระหว่าง Obsidian กับ Artifact ในระบบ

| Obsidian Artifact | ความหมาย | ปลายทางในระบบ |
| --- | --- | --- |
| Atomic note | fact หรือ claim ย่อยที่จบในตัว | candidate สำหรับ `document_sections` หรือ `scientific_claims` |
| Cluster note | ภาพรวมหลาย claim ที่เชื่อมกัน | candidate package overview หรือ module draft |
| Prompt note | prompt ที่ผ่านการพิสูจน์แล้ว | prompt library ใน vault, อ้างอิง integration doc |
| Validation checklist | acceptance criteria หรือ review items | candidate สำหรับ `review_tasks.checklist_json` |
| Canvas map | dependency / orchestration visualization | design aid เท่านั้น, ไม่ใช่ source of truth |
| Draft package note | package candidate จากหลาย cluster | export ไป `docs/knowledge-drafts/` หรือ package intake flow |

## 6. Guardrails ที่ต้องยึด

1. Obsidian vault ไม่มีสิทธิ์เขียน runtime projection โดยตรง
2. Claude ไม่มีสิทธิ์เป็น release authority แม้จะวิเคราะห์ได้ดี
3. prompt library เป็น reusable authoring asset ไม่ใช่ production truth
4. Canvas ใช้ดู dependency และ collision risk ได้ แต่ไม่ใช่ approval artifact
5. note ที่ไม่มี source ref หรือ verification status ต้องถือว่าเป็น `draft` เสมอ
6. เมื่อมี conflict ระหว่าง vault note กับ canonical docs ให้เปิด review task ไม่ใช่เฉลี่ยสองแหล่งเข้าหากัน

## 7. Minimal Obsidian-to-Repo Operating Pattern

ลำดับที่ pragmatic ที่สุดสำหรับ repo นี้คือ:

1. เริ่มจาก manual flow ก่อน: curate notes ใน Obsidian แล้ว export markdown เข้ามาเป็น draft docs
2. ใช้ Claude กับ note clusters เพื่อสร้าง package draft, gap analysis, และ review checklist draft
3. ให้ `knowledge-governance` หรือ `system-orchestration` เป็นตัวคุม boundary ว่าอะไรอยู่แค่ draft และอะไรเข้า implementation lane ได้
4. เมื่อ workflow นิ่งแล้วค่อยเพิ่ม exporter ที่แปลง frontmatter หรือ structured notes เป็น JSON สำหรับ package intake

## 8. Example: CP-06 Cooling Claim

ตัวอย่าง flow ที่ควรใช้:

1. Obsidian เก็บ atomic notes เรื่อง cooling target, blast chill evidence, operator observation, และ UI alert rule แยกกัน
2. Claude รับ cluster นี้พร้อม excerpt จาก [docs/MASTER_AI_PROMPT_PACKAGE_V1.json](docs/MASTER_AI_PROMPT_PACKAGE_V1.json) แล้วสรุปว่า claim ไหนเป็น hard constraint, claim ไหนยังไม่พอ evidence
3. draft output ถูก export ไป `knowledge-drafts` หรือ package draft ก่อน
4. ถ้าจะเปลี่ยน schema หรือ runtime alert จริง ค่อย handoff ไป `schema-orchestration` และ `runtime-playbook`
5. runtime change จะเกิดได้ก็ต่อเมื่อ review/release ผ่านแล้วเท่านั้น

## 9. Recommended Next Step

สำหรับทีมนี้ ถ้าจะเริ่มใช้งานจริง ควรเริ่ม 3 อย่างพร้อมกัน:

1. ใช้ vault template ใน [docs/OBSIDIAN_VAULT_TEMPLATE_TH.md](docs/OBSIDIAN_VAULT_TEMPLATE_TH.md)
2. กำหนด note taxonomy และ frontmatter ขั้นต่ำให้ตรงกับ package/review model โดยอิง [docs/OBSIDIAN_FRONTMATTER_SCHEMA_TH.md](docs/OBSIDIAN_FRONTMATTER_SCHEMA_TH.md)
3. บังคับว่า export จาก Obsidian เข้าระบบได้เพียงสถานะ draft จนกว่าจะผ่าน review โดยใช้ [scripts/exportObsidianDraftPackage.mjs](scripts/exportObsidianDraftPackage.mjs) เป็น gate ชั้นแรก
4. ประเมิน retrieval และ answer quality ด้วย [docs/OBSIDIAN_RAG_EVALUATION_TH.md](docs/OBSIDIAN_RAG_EVALUATION_TH.md) และ [scripts/evaluateObsidianRag.mjs](scripts/evaluateObsidianRag.mjs)