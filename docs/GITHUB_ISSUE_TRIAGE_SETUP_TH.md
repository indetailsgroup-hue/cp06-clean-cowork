# GitHub Issue Intake And Label Setup

เอกสารนี้ใช้สำหรับทำให้หน้า `Issues` ของ repo มีรูปแบบการรับงานและการ triage ที่สม่ำเสมอขึ้น โดยแยกเป็น 2 ส่วน:

- issue forms ใน `.github/ISSUE_TEMPLATE/`
- label taxonomy ที่เก็บไว้ใน `.github/labels.json`

และ repo นี้ยังมี PR labeler แยกต่างหากสำหรับ apply labels อัตโนมัติบน pull request ตามไฟล์ที่เปลี่ยน

นอกจากนี้ยังมี stale hygiene workflow สำหรับดูแล backlog ที่ไม่มีความเคลื่อนไหวตาม policy ของ repo

GitHub เองไม่ sync labels จากไฟล์ใน repo ให้โดยอัตโนมัติ แต่ repo นี้มี workflow `Repository Label Sync` สำหรับ create/update labels จาก manifest ดังกล่าว และ prune default labels ที่ชนความหมายกับ taxonomy ของ repo

## ตอนนี้มีอะไรเพิ่มใน repo แล้ว

มี issue forms 3 แบบ:

- `Bug report`
- `Change request`
- `Governance or CI request`

และมี config ให้บังคับใช้ฟอร์มแทน blank issue ตามค่าเริ่มต้น

นอกจากนี้ issue forms บางชุดจะใส่ default labels ให้ทันที เช่น `status:needs-triage`, `type:bug`, หรือ `type:governance`

สำหรับ pull request, workflow `Pull Request Labeler` จะใส่ `status:in-review` ให้อัตโนมัติ และเติม labels กลุ่ม `type:*` หรือ `area:*` ตามไฟล์ที่เปลี่ยน

สำหรับ issue และ pull request ที่ไม่มี activity ตามเวลาที่กำหนด, workflow `Stale And Triage Hygiene` จะใส่ `status:stale` ให้อัตโนมัติ โดย issue จะถูกปิดถ้ายังเงียบต่อเนื่อง ส่วน PR จะถูกเตือนแต่ยังไม่ปิดอัตโนมัติในรอบแรก

## ผู้ใช้จะเห็นอะไรบน GitHub

เมื่อกด `New issue` ใน repo นี้ GitHub จะให้เลือก form ตามประเภทงานแทนการพิมพ์ issue ว่างๆ ทันที

สิ่งนี้ช่วยลดปัญหา:

- issue ขาดข้อมูลสำคัญ
- triage ยากเพราะไม่รู้พื้นที่ที่กระทบ
- reviewer ไม่รู้ว่าควรตรวจอะไรบ้าง

## Labels ที่ repo ใช้

repo นี้เก็บ label taxonomy หลักไว้ใน `.github/labels.json` และตั้งใจให้ workflow `Repository Label Sync` เป็นตัวสร้างหรืออัปเดต labels บน GitHub

labels หลักมีดังนี้:

### Type labels

| Label | Purpose | Color |
| --- | --- | --- |
| `type:bug` | ปัญหาที่เป็น defect หรือ regression | `D73A49` |
| `type:feature` | ความสามารถใหม่หรือ behavior ใหม่ | `1D76DB` |
| `type:docs` | งานเอกสารหรือ reference text | `0E8A16` |
| `type:governance` | ruleset, process, template, repo policy | `5319E7` |
| `type:workflow` | GitHub Actions, CI, automation, operational flow | `BFD4F2` |

### Area labels

| Label | Purpose | Color |
| --- | --- | --- |
| `area:runtime-ui` | React runtime, tabs, operator surfaces | `FBCA04` |
| `area:supabase` | schema, RLS, RPC, backend data behavior | `0052CC` |
| `area:docs` | docs and playbooks | `C5DEF5` |
| `area:ci` | GitHub Actions and verification flows | `006B75` |
| `area:control-plane` | control-plane workflows and artifacts | `A2EEEF` |

### Priority labels

| Label | Purpose | Color |
| --- | --- | --- |
| `priority:p0` | blocker, broken main path, urgent fix | `B60205` |
| `priority:p1` | important, should be next | `D93F0B` |
| `priority:p2` | normal backlog priority | `FBCA04` |
| `priority:p3` | low priority or opportunistic | `CCCCCC` |

### Status labels

| Label | Purpose | Color |
| --- | --- | --- |
| `status:needs-triage` | เพิ่งเข้ามา ยังไม่จัดประเภทสุดท้าย | `EDEDED` |
| `status:ready` | พร้อมลงมือ | `0E8A16` |
| `status:blocked` | ติด dependency หรือการตัดสินใจ | `D93F0B` |
| `status:in-review` | อยู่ในขั้น review หรือ PR เปิดอยู่ | `5319E7` |
| `status:stale` | ไม่มี activity ตาม policy และต้องอัปเดตหรือปิด | `8A6D3B` |

## วิธีสร้าง labels บน GitHub

วิธีที่แนะนำที่สุดตอนนี้คือ:

1. merge ไฟล์ `.github/labels.json` และ `.github/workflows/label-sync.yml` เข้า `main`
2. รอ workflow `Repository Label Sync` รันบน `main` หรือกด `workflow_dispatch` เอง
3. ตรวจหน้า `Issues > Labels` ว่ามี labels ตาม taxonomy ครบ

workflow นี้จะลบ labels default ของ GitHub ที่ชนกับ taxonomy ของ repo อัตโนมัติ 3 ตัว:

- `bug`
- `documentation`
- `enhancement`

เหตุผลคือ repo นี้ใช้ `type:bug`, `type:docs`, และ `type:feature` เป็น canonical labels อยู่แล้ว การปล่อย labels default ทั้งสองชุดไว้พร้อมกันจะทำให้ triage ไม่สม่ำเสมอ

ถ้าจำเป็นต้องทำมือชั่วคราว ก็ยังสร้างผ่าน UI ได้เช่นเดิม:

1. เข้า repo
2. ไปที่ `Issues`
3. ไปที่ `Labels`
4. กด `New label`
5. เพิ่ม labels ตามตารางด้านบน

ถ้ายังไม่อยากสร้างครบทั้งหมด ให้เริ่มขั้นต่ำด้วย:

- `type:bug`
- `type:feature`
- `type:docs`
- `type:governance`
- `area:ci`
- `area:control-plane`
- `priority:p1`
- `priority:p2`
- `status:needs-triage`

## Workflow triage ที่แนะนำ

เมื่อมี issue ใหม่เข้ามา:

1. อ่าน form ให้ครบ
2. ใส่ `type:*`
3. ใส่ `area:*`
4. ใส่ `priority:*`
5. ใส่ `status:needs-triage`
6. ถ้างานชัดแล้ว เปลี่ยนเป็น `status:ready`
7. เมื่อเปิด PR ให้ตรวจว่า workflow `Pull Request Labeler` ใส่ `status:in-review` และ labels ตามพื้นที่งานให้อัตโนมัติแล้ว
8. ถ้าติด dependency ให้เปลี่ยนเป็น `status:blocked`
9. ถ้า item ถูกติด `status:stale` ให้ตัดสินใจว่าจะอัปเดต, re-scope, หรือปิดเพื่อลด backlog noise

## Stale hygiene policy

workflow `Stale And Triage Hygiene` จะรันตาม schedule และกด `workflow_dispatch` ได้เมื่อจำเป็น

policy เริ่มต้นที่ใช้ใน repo นี้:

- issue ที่ไม่มี activity 45 วัน จะถูกติด `status:stale`
- issue ที่ยังไม่มี activity ต่ออีก 14 วันหลัง stale จะถูกปิดอัตโนมัติ
- pull request ที่ไม่มี activity 30 วัน จะถูกติด `status:stale`
- pull request จะยังไม่ถูกปิดอัตโนมัติในรอบแรก
- draft PR, item ที่มี `priority:p0`, `priority:p1`, หรือ `status:blocked`, และ item ที่มี milestone จะไม่ถูก stale อัตโนมัติ

ถ้าต้องการทดสอบแบบไม่เปลี่ยน state จริง ให้กด `workflow_dispatch` พร้อมค่า `debug_only=true`

## คำแนะนำสำหรับ repo นี้ตอนนี้

เพราะ repo นี้ยังเป็นทีมขนาดเล็ก ให้ใช้ taxonomy แบบเรียบง่ายก่อน อย่าเริ่มจาก labels จำนวนมากเกินจำเป็น

จุดสำคัญคือให้ type, area, และ priority ชัดเจนก่อน ส่วน labels ระดับลึกค่อยเพิ่มภายหลัง

สำหรับ pull request ไม่จำเป็นต้องติด labels ด้วยมือทุกครั้งแล้วถ้าไฟล์ที่เปลี่ยนเข้ากับ rules ใน `.github/pr-label-rules.json`

## อ้างอิงที่เกี่ยวข้อง

- `.github/labels.json`
- `.github/workflows/label-sync.yml`
- `.github/pr-label-rules.json`
- `.github/workflows/pr-labeler.yml`
- `.github/workflows/stale-triage.yml`
- `.github/ISSUE_TEMPLATE/config.yml`
- `.github/ISSUE_TEMPLATE/bug_report.yml`
- `.github/ISSUE_TEMPLATE/change_request.yml`
- `.github/ISSUE_TEMPLATE/governance_request.yml`
- `.github/pull_request_template.md`
- `.github/CODEOWNERS`
- `docs/BRANCH_PROTECTION_SETUP_TH.md`