# PK02: Dongpo Pork Process / Thermal / CCP Candidate Draft

## 1. Document Metadata

| Field | Draft Value |
| --- | --- |
| Family code | `PF-DONGPO-PORK` |
| Package version | `KP-DONGPO-PORK-2026.04-R1` |
| Doc code | `PK02` |
| Document type | `process` |
| Projection scope | `reference_only` |

## 2. Process Flow Draft

process flow ที่ normalize จาก dossier ตัวอย่าง:

1. raw pork receive and trim
2. skin cleaning and singeing
3. blanching / impurity removal
4. caramel coat and rapid browning
5. cut, tie, and vessel assembly
6. slow braise
7. separate and steam-defat
8. cool, pouch, and store according to validated packaging path

## 3. Operating Window Candidate Table

ค่าทั้งหมดด้านล่างเป็น `reference target` สำหรับ review เท่านั้น

| Step | Draft operating window | Intended effect | Status |
| --- | --- | --- | --- |
| Surface prep and blanch | 100°C for 15-20 min | remove blood / impurities and clean skin surface | candidate |
| Surface browning | 170-180°C for ~1 min | rapid browning / caramel and Maillard contribution | candidate |
| Slow braise | sauce hold around 80-85°C for 120-150 min | collagen softening and flavor integration | candidate |
| Steam-defat | 100°C steam for 30-45 min | render excess surface fat without aggressive boil | candidate |
| Rapid chill | pass through danger zone 5-60°C and reach <=4°C within validated limit | spoilage and pathogen control | candidate |

## 4. Hazard / Control Candidate Matrix

ตารางนี้ intentionally ใช้คำว่า `candidate` เพื่อหลีกเลี่ยงการ lock CCP เร็วเกินไป

| Step | Hazard focus | Draft control type | Monitoring draft | Corrective action draft |
| --- | --- | --- | --- | --- |
| Raw pork receiving | temperature abuse / poor raw quality | prerequisite program | supplier lot, receiving temp, odor / appearance | reject lot or hold for QA review |
| Blanch and braise sequence | under-processed pork | thermal-process candidate | time, vessel temp, center-temp verification plan | extend process or hold batch pending QA review |
| Post-braise handling | contamination after cook | hygiene / separation candidate | utensil separation, clean transfer, exposure time | rework only if validated, otherwise reject |
| Cooling | time in danger zone | CCP-candidate | cooling log, core temp checkpoints | reject if cooling window exceeded |
| Packaging | reduced-oxygen misuse or seal failure | packaging-safety candidate | seal integrity, package type, storage assignment | hold product, reclassify, or reject |

## 5. Canonical Guardrails For This Repo

เพื่อให้สอดคล้องกับ authoring contract ปัจจุบันของ repo หากจะ promote กระบวนการนี้ในอนาคต ต้องใช้ wording ที่ตรวจวัดได้ เช่น:

1. pork line ต้องมี internal-temp verification ที่สอดคล้องกับเกณฑ์ `>=71°C` สำหรับจุดที่ทีม review ตกลงกัน
2. cooling wording ต้องใช้กรอบ danger zone `5-60°C` ตาม canonical prompt ไม่ใช่ prose แบบกว้าง
3. หากมี CCP จริง ต้องมี critical limit, monitoring method, corrective action, และ record owner ครบ

## 6. Thermal / Texture Claims To Review

ข้อความต่อไปนี้ควรลง `scientific_claims` หรือ `document_sections.structured_payload` แยก review:

1. `low and slow` ทำให้ collagen -> gelatin ได้อย่างคงที่ใน window ที่ระบุ
2. caramel + rapid fry ช่วยสร้าง ruby-brown appearance ที่เสถียรพอสำหรับ commercialization
3. final steaming step ช่วยลดเลี่ยนโดยไม่ทำให้โครงสร้างพัง
4. sauce simmer 80-85°C เพียงพอสำหรับ process repeatability ใน vessel ขนาดต่างกันหรือไม่

## 7. Not Yet Ready For Runtime Manual

PK02 ฉบับนี้ยังไม่พร้อมถูก map เป็น `operational_modules.payload_json` เพราะยังขาดอย่างน้อย:

1. validated center-temp plan
2. cooling-curve evidence สำหรับ package form แต่ละแบบ
3. decision ที่ชัดว่าขั้นตอนไหนเป็น CCP, OPRP, หรือ prerequisite program
4. packaging-path-specific handling หลังจบ cook

## 8. Recommended Validation Worklist

1. ทำ center-temp mapping หลายตำแหน่งต่อชิ้นหมูและต่อ vessel size
2. ทำ cooling study สำหรับแต่ละ package form ที่จะใช้จริง
3. สร้าง batch record สำหรับ browning, braise, steam, chill, and pack-out
4. แยก process ที่ใช้กับ chilled vacuum pouch ออกจาก retort candidate path อย่างเด็ดขาด