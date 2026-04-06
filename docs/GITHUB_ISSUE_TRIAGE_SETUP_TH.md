# GitHub Issue Intake And Label Setup

เอกสารนี้ใช้สำหรับทำให้หน้า `Issues` ของ repo มีรูปแบบการรับงานและการ triage ที่สม่ำเสมอขึ้น โดยแยกเป็น 2 ส่วน:

- issue forms ใน `.github/ISSUE_TEMPLATE/`
- label taxonomy ที่แนะนำให้สร้างบน GitHub UI

## ตอนนี้มีอะไรเพิ่มใน repo แล้ว

มี issue forms 3 แบบ:

- `Bug report`
- `Change request`
- `Governance or CI request`

และมี config ให้บังคับใช้ฟอร์มแทน blank issue ตามค่าเริ่มต้น

## ผู้ใช้จะเห็นอะไรบน GitHub

เมื่อกด `New issue` ใน repo นี้ GitHub จะให้เลือก form ตามประเภทงานแทนการพิมพ์ issue ว่างๆ ทันที

สิ่งนี้ช่วยลดปัญหา:

- issue ขาดข้อมูลสำคัญ
- triage ยากเพราะไม่รู้พื้นที่ที่กระทบ
- reviewer ไม่รู้ว่าควรตรวจอะไรบ้าง

## Labels ที่แนะนำให้สร้าง

GitHub ไม่สร้าง labels ให้จากไฟล์ใน repo โดยอัตโนมัติ ดังนั้นให้สร้าง labels เหล่านี้ใน UI ก่อน:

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

## วิธีสร้าง labels บน GitHub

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
7. เมื่อเปิด PR ให้เปลี่ยนเป็น `status:in-review`
8. ถ้าติด dependency ให้เปลี่ยนเป็น `status:blocked`

## คำแนะนำสำหรับ repo นี้ตอนนี้

เพราะ repo นี้ยังเป็นทีมขนาดเล็ก ให้ใช้ taxonomy แบบเรียบง่ายก่อน อย่าเริ่มจาก labels จำนวนมากเกินจำเป็น

จุดสำคัญคือให้ type, area, และ priority ชัดเจนก่อน ส่วน labels ระดับลึกค่อยเพิ่มภายหลัง

## อ้างอิงที่เกี่ยวข้อง

- `.github/ISSUE_TEMPLATE/config.yml`
- `.github/ISSUE_TEMPLATE/bug_report.yml`
- `.github/ISSUE_TEMPLATE/change_request.yml`
- `.github/ISSUE_TEMPLATE/governance_request.yml`
- `.github/pull_request_template.md`
- `.github/CODEOWNERS`
- `docs/BRANCH_PROTECTION_SETUP_TH.md`