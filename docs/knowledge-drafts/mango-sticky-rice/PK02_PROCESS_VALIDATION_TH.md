# PK02: Pandan Mango Sticky Rice Process / Thermal / Assembly Draft

## 1. Document Metadata

| Field | Draft Value |
| --- | --- |
| Family code | `PF-DESSERT-PANDAN-MANGO-STICKY-RICE` |
| Package version | `KP-DESSERT-PANDAN-MANGO-STICKY-RICE-2026.04-R1` |
| Doc code | `PK02` |
| Document type | `process` |
| Projection scope | `reference_only` |

## 2. Process Architecture From Source

source บอกชัดว่า line นี้ถูกออกแบบแบบ decoupled production:

1. upstream prep แยก module ล่วงหน้า
2. front station ทำหน้าที่ assembly ไม่ใช่ cooking เต็มรูปแบบ
3. set เป้าหมาย assembly time ที่ 90 วินาทีต่อ portion

## 3. Operating Window Draft

ค่าด้านล่างเป็น `reference targets` จาก source เท่านั้น

| Window | Draft value from source | Intended outcome |
| --- | --- | --- |
| Sticky rice gelatinization range | 58-78°C | starch behavior reference |
| Coconut add-back to rice | around 60°C | re-swell starch and maintain soft texture |
| Maximum steam time | not over 28 minutes | prevent texture breakdown |
| Coconut topping heat ceiling | do not exceed 72°C | protect emulsion stability |
| No boil warning | avoid full boil around 100°C | reduce oil split and phase separation |

## 4. 90-Second Assembly Timeline

timeline นี้ถูกอ่านได้จาก quick reference card ใน source:

1. 0-20 sec: ตักข้าว 150 g
2. 20-40 sec: ราดกะทิ 50 ml ที่อุณหภูมิประมาณ 60°C
3. 40-70 sec: หั่นหรือจัดมะม่วง
4. 70-80 sec: โรยถั่ว
5. 80-90 sec: seal + label + rider handoff

## 5. Hazard / Control Candidate Matrix

| Step | Hazard focus | Draft control type | Monitoring draft |
| --- | --- | --- | --- |
| Rice steaming | undercook / overcook / texture collapse | process-control candidate | time, texture checkpoint, batch record |
| Coconut topping hold | emulsion split / quality drift | process-control candidate | sauce temperature and visual stability |
| Mango cutting | oxidation / freshness loss / time abuse | freshness-control candidate | cut time and service window |
| Final assembly | long ambient exposure | service-window candidate | assembly start-end time |

## 6. Not Yet A Runtime SOP

แม้ source จะมี wording แบบ station card พร้อมใช้ แต่ PK02 ฉบับนี้ยังไม่ควรถูกยกเป็น runtime SOP เพราะยังขาด:

1. critical limits ที่ reviewer ยืนยันแล้ว
2. monitoring method ที่ชัดเจนว่าใครวัด, วัดที่ไหน, และบันทึกอย่างไร
3. corrective action ที่ระบุได้เมื่อ rice, sauce, หรือ mango หลุด window

## 7. Draft Claims To Review

1. `พนักงาน = assembler ไม่ใช่ cook` เหมาะกับ station design จริงหรือไม่
2. `90-second assembly` ทำได้จริงทุกช่วง peak hour หรือเป็น target เชิง design เท่านั้น
3. `coconut topping >72°C` ควรเป็น hard limit, advisory limit, หรือ quality threshold