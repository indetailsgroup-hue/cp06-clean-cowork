# Master AI Prompt Package Integration

เอกสารนี้อธิบายวิธีใช้ `Master AI Prompt Package` ที่ผู้ใช้ให้มาเป็น `canonical agent prompt contract` โดยไม่ทำให้สับสนกับ runtime source of truth ของระบบ

## 1. สถานะของ prompt package นี้

package นี้ควรถูกใช้เป็น `authoring + reasoning contract` สำหรับ AI agent และทีมที่สร้างเอกสาร ไม่ใช่ให้ใช้แทน `release_projections` หรือ `knowledge_packages` โดยตรง

สรุปง่าย ๆ:

1. AI ใช้ package นี้เพื่อไม่หลุด hard constraints
2. knowledge/review/release system ใช้ package/review/projection เป็น workflow source of truth
3. runtime app ยังคงอ่านเฉพาะ released projection ตาม architecture เดิม

## 2. สิ่งที่ package นี้เพิ่มจาก docs เดิม

| กลุ่ม | คุณค่าที่เพิ่ม |
| --- | --- |
| `hard_constraints` | ทำให้ temperature, HACCP, ice-bath, batch size, และ label rules อยู่ในรูป machine-readable |
| `compound_accuracy` | lock ชื่อ compound และข้อห้ามเรื่องการสลับความหมาย |
| `recipe_code_system` | lock CP/CB code semantics และ cross-reference ในระดับ prompt |
| `sop_document_structure` | บังคับส่วนประกอบขั้นต่ำของ SOP ที่ AI สร้าง |
| `output_format_docx` | แยก presentation contract สำหรับ DOCX generation ออกจาก food-science logic |
| `escalation_rules` | บอกชัดว่าอะไร stop-and-ask, อะไร notify-first, อะไร proceed ได้ |
| `agent_workflow` | บังคับ read-before-write และ validation checklist ก่อน output |

## 3. สิ่งที่ตรงกับ architecture ปัจจุบันแล้ว

สิ่งที่ package นี้สอดคล้องกับสิ่งที่มีใน repo แล้ว:

1. knowledge package / review / release model
2. quality evidence schema และ batch evidence layer
3. gap analysis เทียบ SQF / ISO / BRC mindset
4. franchise-grade delta และ phase-2 execution object set
5. auth/RLS role model แบบ branch / central / reviewer / release authority

## 4. Drift ที่พบใน repo ณ ตอนผนวก package นี้

มี fact drift บางจุดที่ package นี้ทำให้เห็นชัดขึ้น:

1. AI SOP knowledge base ใช้ `Danger Zone: 4–60°C` แต่ prompt package นี้ยึด `5–60°C`
2. AI SOP reference ใช้ `Blast Chill 5°C / 90 min` แต่ prompt package นี้ยึด `Ice Bath → core ≤ 5°C ภายใน 60 นาที`
3. AI SOP knowledge base ใช้ wording `ขมิ้นชันอายุ ≥ 9 เดือน` แต่ package นี้ยึด `ขมิ้นอายุ 8–12 เดือน + COA verify ทุก lot`
4. AI SOP sous vide reference เดิมรวม `ปลา/กุ้ง` เป็นแถวเดียว แต่ package นี้แยก `ปลา` ออกจาก `กุ้ง` และให้ `กุ้ง` มี Residue Heat rule ชัดเจน

รอบนี้ได้อัปเดต AI SOP reference layer แล้วใน:

1. [src/components/tabs/ai-sop/aiSopKnowledgeBase.ts](src/components/tabs/ai-sop/aiSopKnowledgeBase.ts)
2. [src/components/tabs/ai-sop/aiSopReferenceData.ts](src/components/tabs/ai-sop/aiSopReferenceData.ts)

## 5. Drift ที่ยังไม่ auto-fix ในรอบนี้

ยังมีบางจุดที่ intentionally ยังไม่แก้ทันที เพราะกระทบ source data กว้างกว่า reference text:

1. core curry-paste data และ ingredient naming หลายจุดยังใช้คำ `ขมิ้นชันสด`
2. บาง catalog/seed rows ยัง encode age rule แบบ `≥ 9 เดือน`
3. reference app ที่แนบมาในโฟลเดอร์เก่ายังมี wording เดิมหลายจุด

เหตุผลที่ยังไม่แก้ทันที:

1. จุดเหล่านี้เริ่มแตะ source data และ seed data หลายไฟล์
2. แม้ package ใหม่มีน้ำหนักสูง แต่การ normalize คำเรียก ingredient และ CCP wording ทั้งระบบควรทำเป็น curated change set ไม่ใช่แก้กระจายทีละบรรทัด

## 6. คำแนะนำเชิงปฏิบัติ

1. ใช้ [docs/MASTER_AI_PROMPT_PACKAGE_V1.json](docs/MASTER_AI_PROMPT_PACKAGE_V1.json) เป็น canonical prompt artifact สำหรับ agent / RAG / documentation workflows
2. ถ้า AI สร้าง SOP หรือ DOCX ให้ validate against package นี้ก่อน แล้วค่อยผ่าน review/release flow ปกติ
3. ถ้าจะ normalize `ขมิ้น` vs `ขมิ้นชัน`, `8–12 เดือน` vs `≥ 9 เดือน`, หรือ danger-zone wording ทั่วทั้ง repo ให้ทำเป็น curated fact-alignment pass รอบแยก
4. ถ้าจะใช้ package นี้สร้างเอกสาร DS-01 รายสูตร / รายเมนู ให้ใช้เป็น `authoring contract` คู่กับ [docs/DS01_MENU_DOSSIER_TEMPLATE_TH.md](docs/DS01_MENU_DOSSIER_TEMPLATE_TH.md) และบันทึกผลเป็น draft knowledge ก่อน ไม่ใช่ runtime truth
5. ถ้าจะใช้ Obsidian + Claude เป็น external-brain workflow ให้ถือว่า prompt package นี้เป็น canonical constraint set สำหรับ note synthesis, prompt library, และ draft export เช่นกัน แต่ผลลัพธ์ยังต้องเข้า review/release flow ตามเดิม ดูเพิ่มที่ [docs/OBSIDIAN_EXTERNAL_BRAIN_INTEGRATION_TH.md](docs/OBSIDIAN_EXTERNAL_BRAIN_INTEGRATION_TH.md)

### 6.1 กฎพิเศษสำหรับ DS-01 รายเมนู

สำหรับเอกสารแบบ menu dossier ที่รวมสูตร, SOP, CCP, packaging, shelf life, และ cultural context ไว้ในไฟล์เดียว ให้ถือว่า prompt package นี้ช่วยคุมรูปแบบการเขียนและ hard constraints เท่านั้น แต่ยังไม่สามารถยกข้อความเหล่านั้นขึ้นเป็นข้อกำหนด runtime ได้เอง

สิ่งที่ต้องคงสถานะเป็น draft claim จนกว่าจะ review ผ่าน:

1. pH / a_w basis
2. F0, thermal lethality, หรือ internal temp ที่อ้างเป็น CCP
3. chilled shelf-life, retort claim, หรือ reduced-oxygen packaging claim
4. phytochemical, antioxidant, anti-inflammatory, หรือ clinical-adjacent statement

## 7. Files ที่เกี่ยวข้อง

1. [docs/MASTER_AI_PROMPT_PACKAGE_V1.json](docs/MASTER_AI_PROMPT_PACKAGE_V1.json)
2. [docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md](docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md)
3. [docs/DS01_MENU_DOSSIER_TEMPLATE_TH.md](docs/DS01_MENU_DOSSIER_TEMPLATE_TH.md)
4. [src/components/tabs/ai-sop/aiSopKnowledgeBase.ts](src/components/tabs/ai-sop/aiSopKnowledgeBase.ts)
5. [src/components/tabs/ai-sop/aiSopReferenceData.ts](src/components/tabs/ai-sop/aiSopReferenceData.ts)
6. [src/components/tabs/ai-sop/aiSopData.test.ts](src/components/tabs/ai-sop/aiSopData.test.ts)