# GitHub Dependabot Setup

เอกสารนี้ใช้สำหรับอธิบายว่า repo นี้ใช้ Dependabot อย่างไร เพื่อจัดการ npm dependencies และ GitHub Actions ให้ไม่ drift ไปจากเวอร์ชันที่ควร review

## ตอนนี้ repo นี้ตั้งอะไรไว้แล้ว

repo นี้มี config ที่ `.github/dependabot.yml` โดยเปิด version updates สำหรับ 2 ecosystem:

- `npm` ที่ root ของโปรเจกต์
- `github-actions` ที่ root ของ repo

แนวทางที่ใช้เป็นแบบ conservative:

- รันสัปดาห์ละครั้ง
- จับ npm production dependencies เป็นกลุ่มเดียว
- จับ npm development dependencies เป็นอีกกลุ่มหนึ่ง
- จับ GitHub Actions updates เป็นอีกกลุ่มหนึ่ง
- จำกัดจำนวน PR ที่เปิดค้างพร้อมกันเพื่อลด review noise

## ทำไมใช้วิธีนี้

repo นี้มี protected main, CI, PR template, CODEOWNERS, label sync, PR auto-labeler, และ stale hygiene อยู่แล้ว ดังนั้นงาน dependency maintenance ควรไหลเข้า PR flow เดิม แทนการรอให้ action runtime หรือ npm packages drift จนค่อยตามแก้ทีหลัง

การ group updates ช่วยลดจำนวน PR แต่ยังแยกความเสี่ยงหลักออกเป็น 3 ก้อนที่ review ได้ง่าย:

- production npm dependencies
- development/test/build dependencies
- GitHub Actions versions

## PR ที่ได้จะหน้าตาอย่างไร

Dependabot จะเปิด pull request เข้า `main` ตาม schedule ใน `.github/dependabot.yml`

ใน repo นี้ PR เหล่านั้นจะถูกคุมด้วยระบบเดิม:

- branch protection
- required CI
- PR template
- CODEOWNERS
- PR auto-labeler

PR ที่แตะ `.github/workflows/` จะได้ labels ฝั่ง workflow/CI อัตโนมัติอยู่แล้ว ส่วน PR ที่แตะ `package.json` หรือ `package-lock.json` จะได้ `area:runtime-ui` จาก rules ใน `.github/pr-label-rules.json`

## ค่าที่ตั้งไว้ตอนนี้

### npm

- schedule: ทุกวันจันทร์ 04:00 `Asia/Bangkok`
- open PR limit: 5
- groups:
  - `npm-production`
  - `npm-development`

### GitHub Actions

- schedule: ทุกวันจันทร์ 04:30 `Asia/Bangkok`
- open PR limit: 3
- groups:
  - `github-actions`

## สิ่งที่ควร review เมื่อ PR มา

1. ดูว่า dependency update เป็น major, minor, หรือ patch
2. รัน CI ตาม flow ปกติของ repo
3. ถ้าเกี่ยวกับ runtime library สำคัญ เช่น React, Vite, Playwright, Supabase, ให้ดู release notes เพิ่ม
4. ถ้าเกี่ยวกับ GitHub Actions runtime ให้ดูว่ามี breaking changes กับ runner หรือ syntax หรือไม่

## การปรับแต่งภายหลัง

จุดที่ปรับได้ใน `.github/dependabot.yml` มีเช่น:

- ความถี่ของ schedule
- การแบ่งกลุ่ม updates
- จำนวน PR ค้างสูงสุด
- การ ignore package บางตัวหรือบาง major version

ถ้า PR เยอะเกินไป ให้ลดความถี่หรือเพิ่ม grouping ก่อน

ถ้า PR รวมกันกว้างเกินไปจน review ยาก ให้แยกกลุ่ม npm เพิ่มทีหลัง

## Recommended GitHub Settings

ถ้าต้องการให้ security side ครบขึ้นอีก ให้เปิดใน GitHub settings เมื่อสิทธิ์ repo อนุญาต:

- Dependabot alerts
- Dependabot security updates

ส่วนนี้อยู่นอก repo config และไม่ได้ถูกบังคับจากไฟล์ในโปรเจกต์โดยตรง

ถ้าต้องการภาพรวมของ security posture ฝั่ง GitHub ทั้งชุด ให้ดู `docs/GITHUB_SECURITY_AUTOMATION_TH.md`

## อ้างอิงที่เกี่ยวข้อง

- `.github/dependabot.yml`
- `.github/pr-label-rules.json`
- `SECURITY.md`
- `docs/GITHUB_SECURITY_AUTOMATION_TH.md`
- `.github/workflows/control-plane-ci.yml`
- `.github/workflows/pr-labeler.yml`
- `docs/BRANCH_PROTECTION_SETUP_TH.md`