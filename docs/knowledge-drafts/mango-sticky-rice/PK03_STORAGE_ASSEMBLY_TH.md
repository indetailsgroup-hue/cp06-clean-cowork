# PK03: Pandan Mango Sticky Rice Storage / Service / Label Draft

## 1. Document Metadata

| Field | Draft Value |
| --- | --- |
| Family code | `PF-DESSERT-PANDAN-MANGO-STICKY-RICE` |
| Package version | `KP-DESSERT-PANDAN-MANGO-STICKY-RICE-2026.04-R1` |
| Doc code | `PK03` |
| Document type | `qa` + `branch` |
| Projection scope | `reference_only` |

## 2. Storage Matrix Draft From Source

จาก quick reference card และ storage wording ที่อ่านได้จาก source มี draft windows ดังนี้:

| Item | Draft limit from source | Status |
| --- | --- | --- |
| Coconut topping in bain marie | >4 hours not allowed | draft claim |
| Sticky rice at room temperature | >4 hours not allowed | draft claim |
| Cut mango without acid support | >4 hours not allowed | draft claim |
| Assembled set | >2 hours not allowed | draft claim |
| Roasted topping | >48 hours not allowed | draft claim |

ค่าพวกนี้มีประโยชน์มากในฐานะ station draft แต่ยังไม่ควรถูกใช้เป็น official release rule จนกว่าจะมี reviewer sign-off

## 3. Service Model Draft

source แสดงแนวคิดที่ชัดเจนว่า dessert line นี้ควรทำงานแบบ:

1. module prep ล่วงหน้า
2. assembler finish within 90 seconds
3. seal and label before rider handoff

รูปแบบนี้มีศักยภาพสูงในการ map เป็น branch playbook ภายหลัง แต่ในรอบปัจจุบันยังควรอยู่ใน `reference_only`

## 4. Label Draft Fields

ขั้นต่ำที่ควรเตรียมไว้:

1. product name
2. packed time or assembly time
3. storage instruction
4. use-by statement ตาม window ที่ validate แล้ว
5. batch reference ของข้าวและกะทิ module

## 5. Draft Statements That Need Qualification

1. `ห้ามหั่นมะม่วงล่วงหน้า >4 ชม. ไม่มีกรด`
2. `SET assembled >2 ชม.`
3. `SEAL + Label + Rider` เป็นปลายทางที่เพียงพอสำหรับ quality retention

ควรเขียนในภาษาระดับ draft เช่น `service-window candidate` หรือ `freshness-control candidate` จนกว่าจะมี validation จริง

## 6. Recommended Next Step

1. ทำ import รอบสองเพื่อดึง ingredient list และ troubleshooting text ให้ครบ
2. แยก storage matrix ไปเป็น `scientific_claims` หรือ `quality review checklist`
3. ค่อยตัดสินหลัง review ว่า dessert line นี้พร้อมขึ้น `runtime_manual` หรือควรอยู่เป็น reference draft ต่อ