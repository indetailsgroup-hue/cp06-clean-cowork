# PK01: Dongpo Pork Product / Formulation Draft

## 1. Document Metadata

| Field | Draft Value |
| --- | --- |
| Family code | `PF-DONGPO-PORK` |
| Package version | `KP-DONGPO-PORK-2026.04-R1` |
| Doc code | `PK01` |
| Document type | `science` + `yield` |
| Projection scope | `reference_only` |

## 2. Product Identity

| Field | Draft Value |
| --- | --- |
| Product name TH | หมูตงปอตุ๋นสมุนไพร |
| Product name EN | Premium Braised Dongpo Pork |
| Product class | ready-to-eat braised pork belly line |
| Candidate commercial form | chilled vacuum pouch / frozen pouch / retort candidate |
| Intended market | premium SME / OTOP / ready meal line |

## 3. Product Narrative

เมนูนี้ถูกวางเป็น protein-line draft ที่เชื่อมระหว่าง:

1. Chinese braising heritage และ food anthropology
2. controlled low-and-slow pork process
3. industrial packaging path ที่ต้องแยก review ภายหลัง

historical context เช่น Su Shi, Hangzhou, และความหมายเชิงวัฒนธรรมของหมูในงานเลี้ยง ควรเก็บเป็น explanatory context ใน `document_sections` แต่ไม่ใช้แทน validation evidence

## 4. Normalized Draft Formulation Candidate

ตารางนี้ normalize จาก dossier ตัวอย่างเพื่อใช้เป็น authoring draft เท่านั้น ยังไม่ใช่ released standard

| Code | Ingredient | Weight % | Batch target | Draft QC note |
| --- | --- | --- | --- | --- |
| `MAT-01` | หมูสามชั้นติดหนัง | 50.0% | 5.0 kg | pH raw pork candidate 5.6-6.0, กลิ่นสะอาด, fat:lean ใกล้ 1:1 |
| `MAT-02` | ซีอิ๊วขาว + ซีอิ๊วดำ | 10.0% | 1.0 L | allergen: soy, possible wheat depending on product spec |
| `MAT-03` | สุราเส้าซิง | 6.0% | 0.6 L | ABV candidate ~15%, cooking-use lot verification required |
| `MAT-04` | น้ำตาลกรวด / น้ำตาลทรายแดง | 5.0% | 0.5 kg | ใช้ทั้ง caramel development และ body balancing |
| `MAT-05` | เครื่องเทศสด: ต้นหอม กระเทียม ขิง | 8.5% | 0.85 kg | cleanliness, soil-load, and prep consistency required |
| `MAT-06` | เครื่องเทศแห้ง: โป๊ยกั๊ก ผงพะโล้ | 0.5% | 0.05 kg | aroma identity only, not a validated preservation claim |
| `MAT-07` | น้ำสะอาด | 20.0% | 2.0 L | process water standard required |

## 5. Allergen / Regulatory Draft Disclosure

ขั้นต่ำที่ควรถูก mark ใน draft:

1. soy allergen จาก soy sauce
2. wheat allergen candidate ถ้า soy sauce ที่ใช้มี wheat-based fermentation
3. alcohol-processing note จาก Shaoxing wine

ยังไม่ควร lock ฉลากสุดท้ายจนกว่าจะรู้ commercial ingredient spec จริงของ sauce blend ที่เลือกใช้

## 6. Raw Material Acceptance Draft

### Pork belly

1. ต้องเป็น skin-on pork belly ที่มีโครงสร้างหนังและชั้นไขมันชัด
2. ต้องไม่มีกลิ่นผิดปกติหรือ boar taint รุนแรง
3. ต้องมี lot traceability ก่อนเข้าสาย braise

### Aromatics and spices

1. ginger, garlic, scallion ต้องผ่านการคัดสิ่งสกปรกและลด soil contamination
2. star anise และ five-spice blend เป็น identity ingredient ไม่ใช่ safety claim
3. Shaoxing wine ต้องมี product spec ชัดว่าใช้เพื่อ process flavor ไม่ใช่ preserve-by-default

## 7. Portion / Commercialization Draft

ตัวอย่าง dossier เดิมกล่าวถึง serving ขนาดค่อนข้างใหญ่และ energy สูง ดังนั้นในรอบ package draft ควรเปิดทางเลือกอย่างน้อย 2 ขนาด:

1. retail ready-meal portion
2. foodservice bulk pouch สำหรับ retherm and plate

ยังไม่ควรล็อกน้ำหนัก portion สุดท้ายจนกว่าจะมี cost, sensory, และ packaging study

## 8. Claims ที่ต้องลง `scientific_claims`

ข้อความต่อไปนี้ควรถูกแยกเป็น claim review โดยไม่ promote เข้า runtime ทันที:

1. low-and-slow collagen conversion ทำให้ fork-tender อย่างคงที่
2. soy + sugar + wine ให้ melanoidin and ester profile ที่คงเสถียรใน shelf life
3. ginger / garlic / scallion ช่วยลด oxidation หรือ off-odor ได้ระดับใด
4. สูตรตั้งต้นนี้รองรับ chilled, frozen, หรือ retort path ได้จริงเพียงใด

## 9. Projection Ceiling

PK01 ฉบับนี้ยังมีเพดานสูงสุดที่ `reference_only` เท่านั้น ไม่ควร transform เป็น live formulation หรือ released BOM จนกว่าจะมี reviewer sign-off ครบ