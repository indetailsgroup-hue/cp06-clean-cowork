# PK01: Mu Hong Phuket Product / Formulation Draft

## 1. Document Metadata

| Field | Draft Value |
| --- | --- |
| Family code | `PF-MU-HONG-PHUKET` |
| Package version | `KP-MU-HONG-PHUKET-2026.04-R1` |
| Doc code | `PK01` |
| Document type | `science` + `yield` |
| Projection scope | `reference_only` |

## 2. Product Identity

| Field | Draft Value |
| --- | --- |
| Product name TH | หมูฮ้องภูเก็ตสูตรต้นตำรับ |
| Product name EN | Phuket Pork Belly Stew |
| Product class | braised pork belly rice-based menu family |
| Intended channel | SME / Cloud Kitchen / premium heritage menu line |

## 3. Normalized Ingredient Table

ตารางนี้คือจุดที่ควรเก็บใน `knowledge_documents` และ later map ไป `yield_models` ได้ แต่ยังไม่ใช่ released BOM

| Code | Ingredient | Draft amount per raw pork 10 kg | Draft note |
| --- | --- | --- | --- |
| `MAT-01` | หมูสามชั้น | 10,000 g | target fat layer 30-40% |
| `MAT-02` | น้ำตาลมะพร้าวแท้ | 800 g | reducing sugar for browning and sweetness body |
| `MAT-03` | กระเทียมไทยโขลก | 400 g | top-note and pre-process antimicrobial rationale draft |
| `MAT-04` | พริกไทยดำบุบ | 150 g | piperine-driven pungency and aroma draft |
| `MAT-05` | รากผักชีโขลก | 120 g | earthy note and local identity |
| `MAT-06` | ซีอิ๊วขาวพรีเมียม | 600 ml | umami and salt phase |
| `MAT-07` | ซีอิ๊วดำหวาน | 350 ml | color and viscosity support |
| `MAT-08` | อบเชยแท่ง | 50 g | cinnamaldehyde-bearing spice |
| `MAT-09` | โป๊ยกั๊ก | 30 g | anethole-bearing spice |
| `MAT-10` | เกลือสมุทร | 40 g | protein stability and seasoning support |

## 4. Flavor Architecture Mapping

ส่วนนี้ควรอยู่ใน `document_sections` และบางประโยคอาจแยกเป็น `scientific_claims`

| Layer | Draft compounds | Function in narrative |
| --- | --- | --- |
| Base note | cinnamaldehyde, anethole | long-tail spice body |
| Middle note | gelatin exuded, lauric-acid-linked fat body | gloss and mouthfeel |
| Top note | piperine, allicin | first-hit aroma and off-odor suppression rationale |

## 5. Claims ที่ต้อง review ก่อน promote

1. gelatin and lauric acid wording ใน middle-note section
2. sugar-driven osmotic explanation ใน early braise stage
3. medicinal or metabolic benefit wording ของ cinnamon, star anise, black pepper, and garlic
4. all statements that imply initial food-safety uplift from the marinade alone

## 6. Allergen / Regulatory Draft

ขั้นต่ำที่ต้องเปิด review:

1. soy allergen จาก soy sauces
2. wheat allergen candidate ขึ้นกับ commercial soy sauce spec
3. labeling language ถ้าจะทำพร้อมข้าวและ garnish เป็น ready meal

## 7. Yield / Cost Hooks

ข้อมูล cost ใน source ทำให้ document นี้ควร bind ไป `yield_models` ภายหลังอย่างน้อย 2 scope:

1. stew batch yield
2. menu portion costing with rice and packaging

แต่ในรอบปัจจุบันให้เก็บเป็น draft costing assumption ก่อน