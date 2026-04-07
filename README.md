# Thai Curry Cloud Kitchen Manual

React 19 + TypeScript สำหรับระบบปฏิบัติการหน้างานครัวที่รวม ingredient catalog, menu costing, recipe CRUD, เครื่องแกงและ master sauce, รายงาน, และ workflow ฝั่งครัวไว้ในโปรเจกต์เดียว

## สิ่งที่มีในแอปปัจจุบัน

- Dashboard ที่ใช้ข้อมูลจริงจากยอดขาย, ต้นทุน, เมนู, และชุดเครื่องแกง เพื่อดู `GP ≥ 62%` guardrail, food cost, สต๊อกวิกฤต, และสถานะการผลิตของ CP
- Dashboard มี `Portfolio Snapshot` ที่ดึงแนวคิดจาก reference app มาสรุปเมนูผ่านเกณฑ์, เมนูเสี่ยง, เมนูที่ยังไม่เชื่อมสูตร, และ orphan recipes พร้อม filter/search ในหน้าเดียว
- `Portfolio Snapshot` รองรับ selection workflow และ local-first workspace presets สำหรับจำ filter/search/sort/selection ไว้เรียกใช้ซ้ำในเครื่องเดิม
- `AI Agents & Control Plane` สำหรับดู specialist agents, workflow templates, permission matrix, และ control-plane RPCs ที่ผูกกับเอกสาร orchestration/migration ล่าสุด
- ถ้ามี Supabase config อยู่แล้ว แท็บ `AI Agents & Control Plane` สามารถ sign in / sign out Supabase session ได้จากในแอป, sync สถานะ session อัตโนมัติเมื่อ auth เปลี่ยน, และเมื่อมี governance access ก็จะดู live runs/handoffs/artifacts, execute next live step ผ่าน control-plane RPCs เดิม, approve หรือ reject artifact, promote execution-lane artifact, upsert knowledge package จาก approved `knowledge_package_candidate` พร้อม optional review seeding, submit review-task decision จาก approved `review_packet`, upsert knowledge document จาก approved `document_draft`, และ activate release projection จาก approved `runtime_patch` / `validation_report` ผ่าน RPC จริงได้
- ศูนย์กลาง เครื่องแกง & Master Sauce ที่รวมทั้ง science view ของ `CP_DATABASE` และ kitchen workflow สำหรับค้นหา, ดู BOM, แก้ไข, และลบสูตร master sauce ในแท็บเดียว
- เมื่อมี Supabase config และ active `master_sauce_reference_bundle` สำหรับ `runtime_key = master_sauce_reference_layer` ใน `release_projections` แล้ว แท็บ Master Sauce จะใช้ released selector/science/timer/sweetener/chili snapshot เป็น runtime source โดยยัง fallback กลับไป local reference bundle ได้
- เมื่อมี Supabase config และ active `production_manual_bundle` ใน `release_projections` แล้ว หน้า Ultimate Master Manual ของ Master Sauce จะใช้ released bundle snapshot เป็น base runtime source ก่อน merge local override ใน browser
- เมื่อมี Supabase config และ active `ai_sop_runtime_bundle` สำหรับ `runtime_key = ai_sop_reference_layer` ใน `release_projections` แล้ว แท็บ AI SOP จะใช้ released knowledge/reference snapshot เป็น runtime source สำหรับ opening message, answer map, sous-vide table, safety limits, และ PDI assets โดยยังมี local fallback เหมือนเดิม
- เมื่อมี Supabase config และ active `lab_analysis_reference_bundle` สำหรับ `runtime_key = lab_analysis_reference_layer` ใน `release_projections` แล้ว แท็บ Lab Analysis จะใช้ released yield-standard snapshot เป็น runtime source สำหรับตัวเลือก yield, true-cost calculation, และ control reference card โดยยัง fallback กลับไป local reference data ได้
- เมื่อมี Supabase config และ active `dashboard_reference_bundle` สำหรับ `runtime_key = dashboard_reference_layer` ใน `release_projections` แล้ว แท็บ Dashboard และ Reports จะใช้ released sales/KPI snapshot เดียวกันเป็น runtime source และยัง fallback กลับไป local sales bundle ได้
- เมื่อมี Supabase config และ active `ingredient_taxonomy_reference_bundle` สำหรับ `runtime_key = ingredient_taxonomy_reference_layer` ใน `release_projections` แล้ว ingredient overview จะใช้ released taxonomy/integration snapshot เป็น runtime source โดยยัง fallback กลับไป local reference bundle ได้
- CRUD tabs สำหรับวัตถุดิบ, เมนู, สูตรอาหาร, ซื้อ/รับเข้า, สต๊อก, ยอดขาย, ค่าใช้จ่าย, รายงาน, และ config
- AI SOP / Lab Analysis / Reports สำหรับงานอ้างอิงเชิงกระบวนการและการวิเคราะห์หน้างาน

## คำสั่งใช้งาน

ข้อกำหนดเบื้องต้น: Node.js

ถ้าต้องการเปิด live Supabase adapter สำหรับแท็บ `AI Agents & Control Plane` ให้กำหนดค่าเพิ่มใน `.env`:

```bash
VITE_SUPABASE_URL="https://your-project.supabase.co"
VITE_SUPABASE_PUBLISHABLE_KEY="your-publishable-key"
# or legacy fallback
VITE_SUPABASE_ANON_KEY="your-anon-key"
```

1. ติดตั้ง dependency

```bash
npm install
```

2. เปิด dev server

```bash
npm run dev
```

3. รัน test suite

```bash
npm test
```

4. รัน live Supabase auth smoke test หลัง bootstrap users แล้ว

```bash
npm run supabase:smoke-auth
```

5. รัน live control-plane smoke test เพื่อสร้าง workflow/run/artifact จริงใน Supabase

```bash
npm run supabase:smoke-control-plane
```

6. preview smoke workflows ที่สร้างไว้ และถ้าจำเป็นค่อยลบด้วย `--apply`

```bash
npm run supabase:cleanup-control-plane-smoke
node scripts/cleanupSupabaseControlPlaneSmoke.mjs --apply
```

7. preview หรือลบ live workflows ที่เริ่มจากปุ่มใน UI (`AWF-LIVE-*`) ถ้าต้องการให้กระดานโล่ง

```bash
npm run supabase:cleanup-control-plane-live
node scripts/cleanupSupabaseControlPlaneLiveWorkflows.mjs --apply
```

8. รัน focused control-plane regression suite ก่อนแตะ live browser flow

```bash
npm run test:control-plane
```

9. เช็ก env prerequisite สำหรับ live smoke หรือ browser e2e ก่อนถ้าต้องการ fail fast

```bash
npm run preflight:control-plane:smoke
npm run preflight:control-plane:e2e
```

10. รัน live browser e2e สำหรับ AI control plane

ต้องมีอย่างน้อย `VITE_SUPABASE_URL`, publishable/anon key อย่างใดอย่างหนึ่ง, secret/service-role key อย่างใดอย่างหนึ่ง, และ `SUPABASE_BOOTSTRAP_USER_PASSWORD` ใน environment เดียวกัน

```bash
npm run e2e:control-plane
```

ถ้าต้องการ rerun แค่ flow เดียวระหว่าง debug:

```bash
npm run e2e:control-plane:happy
npm run e2e:control-plane:linked
```

11. ถ้าต้องการตรวจทั้ง lint + focused tests + live browser flow + cleanup ในคำสั่งเดียว

```bash
npm run verify:control-plane
```

ถ้าต้องการรวม live smoke ด้วย:

```bash
npm run verify:control-plane:full
```

12. ตรวจ TypeScript

```bash
npm run lint
```

13. สร้าง production build

```bash
npm run build
```

## CI สำหรับ live control-plane

- repository variable ที่ต้องมีสำหรับ live jobs:
	- `CI_ENABLE_LIVE_CONTROL_PLANE=true`
- repository variable ที่ optional และมี default fallback:
	- `SUPABASE_BOOTSTRAP_SITE_CODE` (default `BKK-SILOM-01`)
	- `SUPABASE_SMOKE_GOVERNANCE_SITE_CODE` (default `BKK-HQ-01`)
- repository secrets อย่างน้อยดังนี้:
	- `VITE_SUPABASE_URL`
	- `VITE_SUPABASE_PUBLISHABLE_KEY` หรือ `VITE_SUPABASE_ANON_KEY`
	- `SUPABASE_SECRET_KEY` หรือ `SUPABASE_SERVICE_ROLE_KEY`
	- `SUPABASE_BOOTSTRAP_USER_PASSWORD`
- optional secret:
	- `SUPABASE_SMOKE_ADMIN_EMAIL`

ถ้า variable/secrets ยังไม่ครบ workflow จะยังรัน lint + focused Vitest ตามปกติ แต่จะ skip live Playwright matrix ทั้งสอง flow ให้เอง

เมื่อ live jobs เริ่มรันแล้ว workflow จะเรียก `npm run supabase:bootstrap-auth-users` อัตโนมัติก่อน smoke/e2e เพื่อ upsert auth personas ที่ browser flow ใช้ sign in ตาม `SUPABASE_BOOTSTRAP_SITE_CODE`

ถ้ากด `workflow_dispatch` บน GitHub Actions ตอนนี้สามารถเลือก `live_flow` เป็น `all`, `happy-path`, หรือ `linked-flows` เพื่อ rerun แค่ flow ที่ต้อง debug ได้ และเปิด `include_smoke=true` เมื่ออยากให้รัน live Supabase smoke job เพิ่มก่อน/คู่กับ browser e2e

ถ้าต้องการลำดับกดใน GitHub UI แบบละเอียด ดู `docs/GITHUB_ACTIONS_REPOSITORY_SETUP_TH.md`

## Reference App ที่แนบมาใน repo

โฟลเดอร์ `thai-curry-dashboard-full-2026-04-04` เป็น reference prototype ที่โฟกัสงาน pricing cockpit และ master sauce PDI โดยเฉพาะ ปัจจุบันโปรเจกต์หลักนี้ยืมแนวคิดจาก reference ชุดนั้นมาใช้แล้วใน 2 จุดหลัก:

- dashboard guardrail metrics ที่ใช้ `GP ≥ 62%` และ food cost ceiling เป็นมุมมองสรุประดับผู้จัดการ
- ภาษาและ workflow ของแท็บ master sauce ที่ทำให้ดูสูตร, BOM, และสถานะหน้างานได้แน่นขึ้นในจอเดียว

## คู่มือใช้งาน

- [คู่มือพนักงานครัว](docs/KITCHEN_USER_GUIDE_TH.md)
- [SOP ผู้จัดการครัว](docs/MANAGER_SHIFT_SOP_TH.md)
- [Supabase Auth Bootstrap](docs/SUPABASE_AUTH_BOOTSTRAP_TH.md)
- [Control Plane Verification & CI](docs/CONTROL_PLANE_VERIFICATION_TH.md)
- [GitHub Repository Setup For Control Plane CI](docs/GITHUB_ACTIONS_REPOSITORY_SETUP_TH.md)
- [GitHub Branch Protection Setup](docs/BRANCH_PROTECTION_SETUP_TH.md)
- [GitHub Dependabot Setup](docs/GITHUB_DEPENDABOT_SETUP_TH.md)
- [GitHub Security Automation Setup](docs/GITHUB_SECURITY_AUTOMATION_TH.md)
- [GitHub Issue Intake And Label Setup](docs/GITHUB_ISSUE_TRIAGE_SETUP_TH.md)

หน้า `Issues` ของ repo นี้รองรับ issue forms และ label taxonomy แบบจัดการได้จาก repo แล้ว โดย labels ถูกนิยามใน `.github/labels.json`, sync ผ่าน workflow `Repository Label Sync`, และ prune default labels ที่ซ้ำความหมายกับ taxonomy ของ repo

pull request ก็รองรับ auto-label เช่นกันผ่าน workflow `Pull Request Labeler` และ rules ใน `.github/pr-label-rules.json` เพื่อเติม `status:in-review` และ labels ตามพื้นที่งานโดยอัตโนมัติ

repo นี้ยังมี workflow `Stale And Triage Hygiene` ใน `.github/workflows/stale-triage.yml` เพื่อเติม `status:stale` ให้ issue/PR ที่ไม่มี activity ตาม policy, ปิดเฉพาะ issue ที่ stale ต่อเนื่อง, และเตือน PR โดยไม่ปิดอัตโนมัติในรอบแรก

dependency drift ก็ถูกจัดการใน repo แล้วผ่าน `.github/dependabot.yml` โดยให้ Dependabot เปิด PR รายสัปดาห์สำหรับ npm และ GitHub Actions แบบ grouped updates เพื่อให้ flow review อยู่ใน protected-main + CI เดิม

ถ้าต้องการลำดับการตั้งค่าและ tuning ของ Dependabot แบบละเอียด ดู `docs/GITHUB_DEPENDABOT_SETUP_TH.md`

security disclosure policy ของ repo อยู่ใน `SECURITY.md` และสรุปชั้น automation/security settings ที่ควรเปิดไว้ใน `docs/GITHUB_SECURITY_AUTOMATION_TH.md`

workflow actions ใน `.github/workflows/` ก็ถูก pin เป็น immutable commit SHA แล้วเพื่อลด workflow supply-chain risk โดยยังปล่อยให้ Dependabot ช่วยอัปเดต SHA เหล่านี้ผ่าน PR ได้ตามปกติ

ตอนนี้ Dependabot alerts/security updates/malware alerts เปิดแล้วที่ระดับ repo และขั้นถัดไปที่คุ้มสุดคือ `Secret Protection` พร้อม `Push protection` เมื่อสิทธิ์/plan อนุญาต

## หมายเหตุ

- ตัวแอปหลักใน workspace นี้เป็น local-first workflow app ข้อมูลหลักอยู่ใน state/seed data ภายในโปรเจกต์
- ถ้าต้องการอ่านต้นแบบ pricing cockpit แบบแยก repo ให้ดูที่ `thai-curry-dashboard-full-2026-04-04/README.md`
