# Ingredient Data Taxonomy Architecture

เอกสารนี้ใช้เป็นสถาปัตยกรรมอ้างอิงสำหรับระบบบริหารจัดการฐานข้อมูลวัตถุดิบ โดยเฉพาะกรณีที่ดึงข้อมูลจากแพลตฟอร์มค้าส่งอย่าง Makro แล้วต้อง map เข้าระบบส่วนกลางให้พร้อมสำหรับ procurement, inventory, costing, recipe linkage, และ food-safety traceability

## 1. ขอบเขตของสถาปัตยกรรม

ระบบส่วนกลางต้องแยกข้อมูลออกเป็น 4 lifecycle lanes

1. `ingredients_ready_to_cook`
ใช้กับวัตถุดิบและสินค้าพร้อมปรุงที่รับจาก supplier โดยตรง และเป็น lane หลักของ Makro-aligned taxonomy

2. `work_in_progress`
ใช้กับวัตถุดิบกึ่งสำเร็จรูปที่ครัวเตรียมเอง เช่น stock, base sauce, marinated protein, prepped vegetables

3. `finished_goods`
ใช้กับเมนูขายจริงหรือ component ที่พร้อมขาย/พร้อมเสิร์ฟ และต้องผูก recipe + portion cost

4. `non_food_mro`
ใช้กับของใช้สิ้นเปลืองและอุปกรณ์ เช่น cleaning supplies, packaging, office supplies, PPE, sanitizers

Makro 11 หมวดหลักถูกใช้เป็น taxonomy lane สำหรับ `ingredients_ready_to_cook` เท่านั้น ส่วน `non_food_mro` แยกเป็น lifecycle ต่างหากเพื่อไม่ให้ระบบบิดของใช้ให้กลายเป็นวัตถุดิบอาหาร

## 2. Taxonomy Standard

runtime contract ใช้ 3 ระดับ + 1 attribute

- `Main Category (L1)`
- `Sub-Category L1 (L2)`
- `Specific Type L2 (L3)`
- `Storage Condition` เป็น attribute แยก ไม่ใช่ตัวแทน category hierarchy

ตัวอย่าง

| Lifecycle | L1 | L2 | L3 | Storage |
| --- | --- | --- | --- | --- |
| `ingredients_ready_to_cook` | เนื้อไก่และสัตว์ปีก | เนื้อไก่แช่เย็น | ชิ้นส่วนไก่แช่เย็น | `chilled` |
| `ingredients_ready_to_cook` | ผัก และผลไม้ | ผัก | ผักสด (ประเภททนทาน) | `room_temp` |
| `ingredients_ready_to_cook` | เส้นและซอส | ซอสและเครื่องปรุงรส | ซอสพริก / น้ำปลา / มายองเนส | `room_temp` |
| `non_food_mro` | วัสดุสิ้นเปลืองและอุปกรณ์ | อุปกรณ์ทำความสะอาดและของใช้ | ทำความสะอาด / ของใช้ | `room_temp` |

## 3. Makro-Aligned L1 Categories

L1 สำหรับ lane `ingredients_ready_to_cook` ยึดตามหมวดหลักที่ procurement คุ้นเคยจาก Makro

1. อาหารพร้อมปรุงพร้อมทาน
2. เนื้อหมู
3. เนื้อไก่และสัตว์ปีก
4. เนื้อวัว
5. นม ไข่และชีส
6. แซลมอน
7. อาหารทะเล
8. ผัก และผลไม้
9. วัตถุดิบเบเกอรี่ และถั่ว
10. เครื่องปรุงและเครื่องเทศ
11. เส้นและซอส

## 4. Runtime Data Dictionary

ระบบวัตถุดิบควรถือ field ระดับ operational อย่างน้อยดังนี้

| Field | Purpose |
| --- | --- |
| `id` | primary key ฝั่งแอปหรือ ERP |
| `supplierSku` | รหัสอ้างอิง supplier สำหรับ compare และ reorder |
| `name` | ชื่อสินค้าท้องถิ่น |
| `lifecycleStage` / `lifecycleCode` | lane ของสินค้าในวงจรปฏิบัติการ |
| `mainCategory`, `subCategory`, `specificType` | taxonomy 3 ชั้นสำหรับ filter และ reporting |
| `categoryHierarchyIds` | machine-readable hierarchy ids เช่น `l1:poultry`, `l2:poultry_chilled` |
| `storage` / `storageConditionCode` | ใช้จัดเก็บคลังและ FEFO/FIFO policy |
| `buyUnit`, `useUnit`, `ratio` | AP UOM, inventory/recipe UOM, conversion factor |
| `defaultYieldPct`, `refinedYieldPct` | cost engineering ระหว่าง AP กับ EP |
| `gpcBrickCode` | GS1 GPC mapping เมื่อ applicable |
| `ledgerCode` | posting ไป ledger / COGS bucket |
| `shelfLifeDays` | default shelf-life control |
| `allergenTags` | starter allergen classification ที่ต้อง refine ต่อจาก spec/COA |

## 5. Mapping Principles

1. Supplier ingestion ต้อง permissive
ห้ามมี hidden category filters บังคับโดยไม่ให้ procurement เห็น เพราะจะทำให้ endpoint ตอบกลับแต่ถูกกรองทิ้งจนดูเหมือนไม่ทำงาน

2. Category mapping ต้อง deterministic
ใช้ taxonomy definitions กลางสำหรับ classify supplier item ให้ได้ lifecycle + L1/L2/L3 + storage + ERP defaults จาก source เดียวกัน

3. Storage เป็น attribute ไม่ใช่ category replacement
L1/L2/L3 ใช้กับ procurement semantics ส่วน `storageConditionCode` ใช้กับ warehouse / shelf-life / FEFO

4. Yield และ allergen เป็น defaults ที่ refine ได้
ค่าเหล่านี้เป็น operating defaults เพื่อเริ่มต้น costing และ compliance view แต่ต้องเปิดทางให้ override ตาม COA, supplier spec, หรือ measurement จริง

## 6. Costing And Waste Logic

ระบบคำนวณ EP cost จาก AP cost ตามหลัก

$$
EP\ Cost = \frac{AP\ Cost}{Yield\ Percentage}
$$

จึงต้องเก็บ `defaultYieldPct` ตั้งแต่ตอนรับ SKU เข้าระบบ และค่อยปรับด้วย `refinedYieldPct` จากข้อมูลหน้างานจริง เช่น trimming loss, thaw loss, prep waste, หรือ batch evidence

## 7. Traceability Hooks

taxonomy นี้ต้องเชื่อมต่อกับ traceability layer ได้โดยตรง

1. `supplierSku` + lot data สำหรับ backward / forward trace
2. `allergenTags` สำหรับ label governance และ cross-contact review
3. `storageConditionCode` + `shelfLifeDays` สำหรับ receiving, zone assignment, FEFO
4. `ledgerCode` สำหรับ procurement and margin analysis

## 8. Current Runtime Alignment

ใน repo ปัจจุบัน slice หลักของสถาปัตยกรรมนี้ถูกผูกแล้วใน runtime path ดังนี้

1. reference bundle ของ taxonomy ใช้ machine-readable definition contract ร่วมกับ overview cards
2. supplier sync, local normalization, และ controller realignment ใช้ shared runtime authority เดียวกันสำหรับ classify / normalize row-level taxonomy โดย supplier sync จะ pin definition snapshot ที่ ensure ตอนเริ่มรอบไว้จนจบ run เพื่อกัน classification drift ระหว่าง async fetch/merge และถ้ามี saved source rows อยู่แล้วแต่ใช้งานไม่ได้ทั้งหมด runtime จะ fail-closed แทนการ fallback ไป default source
3. ingredient overview มี filter ถึงระดับ `specificType`, แสดง runtime authority ปัจจุบัน, และ refresh runtime taxonomy ได้โดยไม่ต้อง reload หน้า
4. ingredient rows เก็บ hierarchy ids, specific type, shelf life, และ allergen starter tags เพิ่มจากเดิม พร้อม realign เข้ากับ released taxonomy ได้อย่าง idempotent เมื่อ row มี hierarchy code อยู่แล้ว
5. Local Save snapshot / restore point จะเก็บ taxonomy runtime metadata และเมื่อ import / restore จาก snapshot คนละ authority ระบบจะ compare authority ใน preview ก่อน reconcile ingredient rows ให้ตรงกับ runtime ปัจจุบัน

## 9. Deferred Scope

หัวข้อด้านล่างยังเป็น next slice ไม่ใช่ done scope ของรอบนี้

1. ทำ stable `ingredientKey` สำหรับผูก supplier lots, COA, allergen matrix, และ release-backed quality specs ข้าม lane
2. แยก WIP และ Finished Goods ให้ใช้ taxonomy contract เดียวกันใน menu / recipe / batch execution lane
3. เพิ่ม one-time migration / repair path สำหรับ browser snapshot เก่าที่ไม่มี taxonomy metadata หรือไม่มี hierarchy code ครบ