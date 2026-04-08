# Intake Note: Master Sauce Encyclopedia 60 สูตร

## 1. Source Intake

- Source type: external DOCX example
- Source path: `C:\Users\thai3\Downloads\master_sauces_60 (1).docx`
- Working title: `Master Sauce Encyclopedia · 60 สูตรซอสแม่`
- Candidate family code: `PF-MASTER-SAUCE-ENCYCLOPEDIA`
- Candidate domain: `master_sauce`
- Initial package status: `ai_draft`
- Initial projection scope: `reference_only`

## 2. สิ่งที่อ่านได้จากต้นทาง

source แสดงความตั้งใจเป็น encyclopedia สำหรับระบบ modular kitchen โดยมีองค์ประกอบหลักดังนี้:

1. ภาพรวม 60 master sauces และ batch production schedule
2. quality control framework ระดับระบบ เช่น batch record, reference sample, label 3 สี, temperature log, cross-contamination rule
3. series recipe blocks หลายชุด พร้อมวัตถุดิบ batch production, SOP, QC note, และ usage note
4. มีทั้งค่าที่เป็น process note และค่าที่เริ่มเข้าโซน claim เช่น Brix, pH, freezer shelf life, deviation tolerance

## 3. Architectural Recommendation

เอกสารนี้ไม่ควร import เข้า runtime เป็น bundle เดียว เพราะธรรมชาติของ source เป็นทั้ง anthology, QC policy, และสูตรราย sauce พร้อมกัน

รูปแบบที่เหมาะกว่า:

1. ใช้ package นี้เป็น `reference anthology` สำหรับ common QC / scheduling / governance layer
2. แยกสูตรแต่ละ sauce line หรือ cuisine series ออกเป็น package family ย่อยในรอบถัดไป
3. ดึงเฉพาะ common system rules ที่ review ผ่านแล้วไปสู่ runtime reference bundle ภายหลัง

## 4. Suggested Split

### Anthology-level documents

1. `PK01` Sauce taxonomy + production planning + common ingredient logic
2. `PK02` Shared process windows + QC system + measurement rules
3. `PK03` Storage, labeling, sample retention, and release discipline

### Sauce-family level drafts ที่ควรแยกทีหลัง

1. Thai sauce lines
2. Pan-Asian stir-fry sauces
3. soup concentrate lines
4. dipping sauces / cold sauces

## 5. Claims ที่ต้อง review ก่อนใช้จริง

จากข้อความที่สกัดได้ มีหลายจุดที่ต้องคงเป็น `draft claim` ก่อน:

1. `Deviation ไม่ควรเกิน 10%`
2. `ลด Food Waste ได้ 25–35% ใน 3 เดือนแรก`
3. `Sauce ทุกตัวต้องไม่เกิน 4°C ในตู้เย็น`
4. `แบ่ง 80ml/ถุง Ziploc → แช่แข็งได้ 3 เดือน`
5. `Brix ~28` และ `Brix 28–32 ใช้ Refractometer ตรวจ`
6. `pH ต้องต่ำกว่า 4.5`

แต่ละจุดนี้มีประโยชน์มากสำหรับ draft standardization ทว่าไม่ควรถูกยกไปเป็น runtime truth โดยไม่มี product-specific validation และ reviewer sign-off

## 6. Runtime Boundary

เอกสารนี้ไม่ควร replace ชุด runtime ปัจจุบันใน:

1. `src/data/master-sauce-science/curryPasteData.ts`
2. `src/data/master-sauce-science/productionManualData.ts`
3. `src/components/tabs/ai-sop/aiSopReferenceData.ts`

เพราะ source นี้รวมหลาย abstraction level เข้าด้วยกัน และบางสูตรมีค่าที่ยังอยู่ระดับ guideline เท่านั้น

## 7. Recommended Next Step

1. ทำ anthology draft ชุดแรกใน `knowledge_documents`
2. แยก common QC language ออกจากสูตรรายตัว
3. เลือก 1-2 sauce families มาทำ structured package draft เต็มรูปก่อน
4. ใช้ review board คัดเฉพาะ measurement ที่พร้อมจริงสำหรับ runtime reference layer