# GitHub Branch Protection Setup

เอกสารนี้ใช้สำหรับเปลี่ยน `Control Plane CI` ที่ผ่านจริงแล้วให้กลายเป็นกติกาบังคับก่อน merge เข้าสู่ `main`

## เป้าหมาย

สำหรับ repo นี้ แนะนำให้ตั้ง branch protection หรือ ruleset เพื่อให้:

- push ตรงเข้า `main` ทำไม่ได้ตามปกติ
- การเปลี่ยนแปลงต้องผ่าน Pull Request
- ต้องมี review approval ก่อน merge
- ต้องผ่าน CI checks หลักก่อน merge

ผลลัพธ์คือ `main` จะสะท้อนสถานะที่ผ่าน quality gate และ live control-plane browser verification แล้วเสมอ

## ไปตั้งตรงไหนใน GitHub

ถ้า GitHub repo ของคุณใช้หน้า settings แบบใหม่ ให้เข้า:

1. `Settings`
2. `Rules`
3. `Rulesets`
4. `New ruleset`
5. เลือก `New branch ruleset`

ถ้า repo ยังใช้หน้า branch protection แบบเดิม ให้เข้า:

1. `Settings`
2. `Branches`
3. `Add branch protection rule`

ตั้งค่าได้ทั้งสองทาง แต่ถ้าเลือกได้ แนะนำ `Rulesets` เพราะยืดหยุ่นกว่าและขยายต่อได้ง่ายกว่า

## ค่าที่แนะนำสำหรับ `main`

### Target branches

- branch name pattern: `main`

### Restrict updates

เปิดใช้กติกาเหล่านี้:

- `Require a pull request before merging`
- `Require approvals`

ค่าแนะนำ:

- ถ้ามี maintainer คนเดียว: required approvals = `0`
- ถ้ามี reviewer ที่มี write access อย่างน้อย 2 คน: required approvals = `1`
- เปิด `Dismiss stale pull request approvals when new commits are pushed`

เหตุผลคือ repo แบบ single-maintainer จะติด deadlock ทันทีถ้าบังคับ `1` approval แต่ไม่มี reviewer คนอื่นให้ approve PR ได้

### Require status checks

เปิด `Require status checks to pass before merging`

เลือก required checks เหล่านี้:

- `Lint And Focused Tests`
- `Gate Live Browser E2E`
- `Live Browser E2E (happy-path)`
- `Live Browser E2E (linked-flows)`

ยังไม่แนะนำให้บังคับ `Live Supabase Smoke` เป็น required check สำหรับ merge ทุกครั้ง เพราะเหมาะกับ manual full verification มากกว่า และใช้เวลารันเพิ่มโดยไม่จำเป็นสำหรับทุก PR

### Additional protections ที่แนะนำ

ถ้ามีตัวเลือกเหล่านี้ ให้เปิดเพิ่ม:

- `Require conversation resolution before merging`
- `Block force pushes`
- `Block deletions`

ถ้าต้องการเข้มขึ้นอีกชั้น ค่อยเปิด:

- `Require branches to be up to date before merging`

ข้อนี้ช่วยลด merge surprise ได้ แต่จะเพิ่มจำนวน rerun CI บน PR

## ค่าที่ยังไม่ต้องเปิดตอนนี้

เพื่อไม่ให้ทีมติด friction เกินจำเป็นในรอบแรก ยังไม่จำเป็นต้องเปิด:

- code owner review required
- signed commits required
- smoke job เป็น required status check
- deployment gate

พอ workflow เริ่มนิ่งและมีคนร่วมแก้หลายคนค่อยเพิ่มได้

หมายเหตุ: repo นี้มี `.github/CODEOWNERS` และ pull request template แล้ว แต่ยังไม่จำเป็นต้องเปิด code-owner review จนกว่าจะมี reviewer มากกว่า 1 คนจริง

## ลำดับใช้งานที่แนะนำ

1. สร้าง branch ruleset สำหรับ `main`
2. บังคับ PR
3. ตั้ง required approvals ตามขนาดทีม
4. ใส่ required status checks 4 ตัวของ control-plane CI
5. บันทึก ruleset
6. ลองเปิด PR ทดลองหนึ่งครั้งเพื่อยืนยันว่า GitHub บล็อก merge จนกว่า checks จะผ่าน

## ชุด checks ที่ยืนยันแล้วว่าใช้ได้จริง

ชุด checks นี้ผ่านจริงบน GitHub แล้วจาก workflow `Control Plane CI`:

- `Lint And Focused Tests`
- `Gate Live Browser E2E`
- `Live Browser E2E (happy-path)`
- `Live Browser E2E (linked-flows)`
- `Live Supabase Smoke`

แต่สำหรับ merge gate แนะนำบังคับเพียง 4 ตัวแรกก่อน

หมายเหตุเพิ่มเติม: workflow `Control Plane CI` ถูกตั้งให้ live browser matrix รันบน `pull_request`, `workflow_dispatch`, และ `push` บน `main` เท่านั้น เพื่อหลีกเลี่ยง duplicate verification จากทั้ง `push` และ `pull_request` บน branch เดียวกัน

## ถ้า GitHub หา check ไม่เจอ

สาเหตุที่พบบ่อย:

- ยังไม่เคยมี workflow run ล่าสุดที่สร้าง check ชื่อนั้นบน default branch
- พยายามเลือกชื่อ job แทนชื่อ check ที่ GitHub แสดงจริง

ถ้า check list ยังไม่ขึ้น ให้เปิด workflow ที่เพิ่งผ่านล่าสุดบน `main` แล้วกลับมาหน้า ruleset อีกครั้ง

## อ้างอิงที่เกี่ยวข้อง

- `README.md`
- `docs/GITHUB_ACTIONS_REPOSITORY_SETUP_TH.md`
- `.github/workflows/control-plane-ci.yml`