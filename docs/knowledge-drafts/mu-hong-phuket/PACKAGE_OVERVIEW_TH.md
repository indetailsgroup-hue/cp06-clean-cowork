# Package Overview: Mu Hong Phuket Draft Knowledge Package

## 1. Package Metadata

| Field | Draft Value |
| --- | --- |
| Family code | `PF-MU-HONG-PHUKET` |
| Package version | `KP-MU-HONG-PHUKET-2026.04-R1` |
| Recommended domain | `menu_family` |
| Package status | `ai_draft` |
| Projection intent | `reference_only` |
| Risk level | `high` |
| Source channel | `hybrid` |

## 2. ทำไมเมนูนี้ควรอยู่ตรงนี้ของระบบ

สำหรับ Mu Hong Phuket แบบที่ผู้ใช้ส่งมา จุดเริ่มต้นที่ถูกต้องไม่ใช่ runtime manual, AI SOP reference, หรือ master sauce tab โดยตรง แต่คือชั้น draft knowledge package เพราะ source เดียวมีทั้ง:

1. scientific foundation
2. phytochemical and anthropology narrative
3. standardized ingredients and process windows
4. CCP candidate and shelf-life statements
5. cloud-kitchen assembly and financial model

ดังนั้นระบบควรรับเข้าผ่าน sequence นี้:

1. `package_families` เป็น family ใหม่
2. `knowledge_packages` เป็น package draft รอบนี้
3. `knowledge_documents` แตกเป็น `PK01`, `PK02`, `PK03`
4. `document_sections` แตกหัวข้อย่อยที่ review ได้
5. `scientific_claims` แยก claim เสี่ยงออกจาก prose

## 3. ทำไมแนะนำ `menu_family`

เอกสาร Mu Hong ชุดนี้ไม่ใช่แค่สูตรโปรตีน แต่มี final assembly กับข้าวหอมมะลิ, garnish, 90-second serving line, และ portion economics ครบ จึงเหมาะเริ่มที่ `menu_family`

หมายเหตุ:

1. ถ้าภายหลังต้องการใช้ `Mu Hong Stew` เป็น core reusable module หลายเมนู ค่อยแตก family ลูกแบบ `protein_line`
2. แต่ input รอบแรกควรยึด final dish logic ก่อน เพื่อไม่ทำให้ section E และ costing หลุดจากบริบท

## 4. Deliverables ใน package นี้

1. [docs/knowledge-drafts/mu-hong-phuket/PK01_PRODUCT_FORMULATION_TH.md](docs/knowledge-drafts/mu-hong-phuket/PK01_PRODUCT_FORMULATION_TH.md)
2. [docs/knowledge-drafts/mu-hong-phuket/PK02_PROCESS_VALIDATION_TH.md](docs/knowledge-drafts/mu-hong-phuket/PK02_PROCESS_VALIDATION_TH.md)
3. [docs/knowledge-drafts/mu-hong-phuket/PK03_PACKAGING_ASSEMBLY_CONTEXT_TH.md](docs/knowledge-drafts/mu-hong-phuket/PK03_PACKAGING_ASSEMBLY_CONTEXT_TH.md)

## 5. สิ่งที่ห้ามใส่ runtime ตรง ๆ

จากข้อความที่ผู้ใช้ให้ มีหลายส่วนที่ต้องคงอยู่ใน draft review layer ก่อน:

1. shelf-life matrix ทุกตัวเลข
2. room-temperature preservation wording
3. vacuum packaging ลด oxidation มากกว่า 60%
4. pressure cooker 115°C 20 นาทีเทียบเท่า 3 ชั่วโมง
5. phytochemical and functional-food style claims
6. microbial / regulatory wording ที่ยังไม่ได้ผูกกับ product-specific validation record

## 6. ปลายทางหลัง review

หลัง review ผ่านแล้ว Mu Hong อาจถูก promote ได้ 2 ทางเท่านั้น:

1. `runtime_manual` เฉพาะส่วนที่เป็น assembly / reheating / packaging instruction ที่ validate แล้ว
2. `reference_only` ต่อไปสำหรับส่วน cultural context, phytochemical rationale, และ exploratory financial framing

ยังไม่ควรแตะ `guarded_master_data_change` เว้นแต่จะมีการ bind เข้า master standards กลางจริง