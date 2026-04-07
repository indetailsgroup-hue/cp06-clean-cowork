# GitHub Security Automation Setup

เอกสารนี้ใช้สำหรับสรุป security posture ฝั่ง GitHub ของ repo นี้ ว่ามีอะไรถูกจัดการจากไฟล์ใน repo แล้ว และอะไรยังต้องเปิดใน GitHub settings ด้วยมือ

## ตอนนี้มีอะไรอยู่แล้วใน repo

ตอนนี้ repo นี้มี security/governance ชั้นหลักดังนี้:

- protected `main` flow
- required CI checks
- PR template และ CODEOWNERS
- managed labels และ PR auto-labeler
- stale hygiene workflow
- Dependabot version updates ผ่าน `.github/dependabot.yml`
- Dependabot alerts, Dependabot security updates, และ Dependabot malware alerts เปิดแล้วที่ระดับ repo
- workflow actions ถูก pin เป็น immutable commit SHA
- security disclosure policy ผ่าน `SECURITY.md`

ภาพรวมคือ repo นี้สามารถรับ PR อัตโนมัติจาก dependency updates และบังคับให้ไหลผ่าน review + CI ได้แล้ว พร้อมลดความเสี่ยงจาก mutable action tags ใน workflow สำคัญ

## Dependabot ที่มาจากไฟล์ใน repo

ไฟล์ `.github/dependabot.yml` จัดการ version updates สำหรับ:

- npm dependencies
- GitHub Actions versions

สิ่งนี้ช่วยลด dependency drift แต่ยังไม่เท่ากับ security scanning ครบชุด เพราะมันไม่แทน:

- Dependabot alerts
- Dependabot security updates
- Code scanning

Dependabot ยังช่วยอัปเดต SHA ของ GitHub Actions ที่ถูก pin ไว้ใน workflow ได้ด้วย ดังนั้น repo นี้ได้ทั้งความนิ่งของ immutable reference และความสะดวกในการตาม update ผ่าน PR ปกติ

## Workflow supply-chain hardening

workflow ใน `.github/workflows/` ที่เรียกใช้ third-party actions ถูก pin เป็น full commit SHA แล้ว โดยเฉพาะ workflow ที่มีสิทธิ์ write เช่น PR labeler และ label sync

แนวทางนี้ช่วยลดความเสี่ยงจากการอ้างอิง tag แบบ mutable เช่น `@v6` หรือ `@v8` โดยตรง

เวลาต้องการอัปเดต action version ต่อไป ให้ปล่อยให้ Dependabot เปิด PR หรืออัปเดต SHA พร้อม review ตามปกติ

## GitHub Settings ที่ควรเปิดเมื่อสิทธิ์ repo อนุญาต

สิ่งที่เปิดแล้วใน repo นี้:

1. `Dependabot alerts`
2. `Dependabot security updates`
3. `Dependabot malware alerts`

สิ่งที่แนะนำให้ทำต่อเมื่อสิทธิ์และ license อนุญาต:

1. `Secret Protection`
2. `Push protection`

Dependabot controls อยู่นอก repo file config และต้องเปิดจาก GitHub UI หรือ policy ระดับองค์กร ส่วน `Secret Protection` / `Push protection` ก็เป็น settings-layer controls เช่นกัน

ถ้าเปิดได้แล้ว จะทำให้ vulnerable dependency PR ไหลเข้าระบบ review เดิมของ repo นี้ได้ทันที

ถ้าเปิด `Secret Protection` ได้ GitHub จะเริ่มทำ secret scanning alerts สำหรับ repo นี้ และถ้าเปิด `Push protection` ต่อ ก็จะช่วยบล็อกการ push secret ใหม่ก่อนเข้าประวัติ git

ถ้าไม่เห็นปุ่ม `Enable` หรือกดไม่ได้ในส่วน `Secret Protection` มักหมายถึงข้อจำกัดด้าน plan/license ฝั่งองค์กร ไม่ใช่ปัญหาจากไฟล์ใน repo

## Secret hygiene ใน repo นี้

repo นี้เตรียมพื้นฐานสำหรับ secret hygiene ไว้แล้วใน `.gitignore`:

- ignore `.env*`
- allow track เฉพาะ `.env.example`

สถานะปัจจุบันที่ตรวจแล้วคือมีเพียง `.env.example` ที่ถูก track ใน git ขณะที่ `.env` จริงไม่ถูก track

ดังนั้นถ้าเปิด `Secret Protection` ต่อ ระบบจะเน้นช่วยตรวจกรณีหลุด secret เข้า git จริง มากกว่าการเตือนจากไฟล์ env ที่ตั้งใจเก็บไว้นอก git อยู่แล้ว

## CodeQL และ code scanning

CodeQL เป็นชั้นถัดไปที่น่าสนใจ แต่สำหรับ private repositories จะขึ้นกับ plan/licensing และการเปิด GitHub Code Security ในองค์กรด้วย

ดังนั้นรอบนี้ repo นี้ยังไม่ได้บังคับ CodeQL workflow ลงไฟล์ เพื่อหลีกเลี่ยงการเพิ่ม workflow ที่อาจ fail ทันทีจากข้อจำกัด settings/licensing

ถ้าทีมยืนยันว่า repo นี้มีสิทธิ์ใช้ CodeQL แล้ว ค่อยเพิ่ม workflow code scanning ต่อได้เป็นรอบถัดไป

## SECURITY.md ใช้ทำอะไร

ไฟล์ `SECURITY.md` ใช้เป็น public-facing policy สำหรับ:

- บอกช่องทางรายงานช่องโหว่
- ห้ามรายงานรายละเอียด sensitive ผ่าน public issue/PR
- ระบุว่าการแก้จะไหลผ่าน protected `main`

ไฟล์นี้ไม่ได้แทนการสแกนหรือ alerting แต่ช่วยให้การรับรายงานภายนอกเป็นมาตรฐานขึ้น

## ลำดับที่แนะนำสำหรับทีมนี้

1. ใช้ Dependabot alerts/security updates ที่เปิดแล้วเป็น baseline สำหรับ dependency security
2. เปิด `Secret Protection` ถ้า license พร้อม
3. เปิด `Push protection` ต่อทันทีหลังจาก `Secret Protection`
4. ยืนยันว่า private vulnerability reporting พร้อมใช้ถ้าต้องการรับรายงานผ่าน GitHub โดยตรง
5. ถ้ามี GitHub Code Security แล้ว ค่อยเพิ่ม CodeQL workflow เป็นรอบถัดไป

## อ้างอิงที่เกี่ยวข้อง

- `SECURITY.md`
- `.gitignore`
- `.github/dependabot.yml`
- `.github/workflows/control-plane-ci.yml`
- `.github/workflows/label-sync.yml`
- `.github/workflows/pr-labeler.yml`
- `.github/workflows/stale-triage.yml`
- `.github/pr-label-rules.json`
- `docs/GITHUB_DEPENDABOT_SETUP_TH.md`
- `docs/BRANCH_PROTECTION_SETUP_TH.md`