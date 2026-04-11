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
- เมื่อมี Supabase config และ active `ingredient_taxonomy_reference_bundle` สำหรับ `runtime_key = ingredient_taxonomy_reference_layer` ใน `release_projections` แล้ว ingredient overview จะใช้ released taxonomy contract + integration snapshot เป็น runtime source โดยยัง fallback กลับไป local reference bundle ได้
- Local Save snapshot และ restore point ของข้อมูลปฏิบัติการจะเก็บ `ingredientTaxonomyMetadata` ไปด้วย; ถ้านำเข้า snapshot ที่สร้างจาก taxonomy authority คนละตัว ระบบจะแสดง authority comparison ใน preview และ reconcile ingredient rows ให้ตรงกับ runtime ปัจจุบันก่อนบันทึกลง browser นี้
- CRUD tabs สำหรับวัตถุดิบ, เมนู, สูตรอาหาร, ซื้อ/รับเข้า, สต๊อก, ยอดขาย, ค่าใช้จ่าย, รายงาน, และ config
- AI SOP / Lab Analysis / Reports สำหรับงานอ้างอิงเชิงกระบวนการและการวิเคราะห์หน้างาน

สถาปัตยกรรมข้อมูลวัตถุดิบ, taxonomy 3 ชั้น, และ data-dictionary ที่ใช้เป็นฐานสำหรับ supplier sync รอบใหม่ถูกสรุปไว้ที่ [docs/INGREDIENT_DATA_TAXONOMY_ARCHITECTURE_TH.md](docs/INGREDIENT_DATA_TAXONOMY_ARCHITECTURE_TH.md)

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
npm run supplier-sync:server
npm run dev
```

ถ้าจะใช้ปุ่ม `Sync ผู้จำหน่าย` ให้เปิด `npm run supplier-sync:server` ไว้อีก terminal หนึ่ง เพราะแอปจะยิงผ่าน local proxy ไปหา supplier endpoint โดยตรง แทนการยิงข้ามโดเมนจาก browser ตรง ๆ

แหล่งข้อมูล supplier ถูกอ่านจากแท็บ `config` ผ่าน row ที่ category ขึ้นต้นด้วย `supplier_sync_source:` เช่น `supplier_sync_source:makro_search_api`

- ถ้า `value` เป็น URL ล้วน ระบบจะใช้ adapter แบบ Typesense product search แบบ permissive แล้วค่อย map SKU เข้า lifecycle + L1/L2/L3 taxonomy contract ฝั่งแอป
- ถ้าต้องการ override label, request body, request query params, หรือ filters ให้ใส่ JSON object แทน URL ได้ เช่น

```json
{
	"label": "Makro Search API",
	"endpoint": "https://search.maknet.siammakro.cloud/search/api/v1/indexes/products/search",
	"request": {
		"query": {
			"page": 1
		},
		"body": {
			"q": "ไก่",
			"per_page": 50
		}
	},
	"filters": {
		"includeTitleKeywords": ["ไก่"],
		"maxItems": 25
	}
}
```

ถ้า supplier endpoint ไม่ยอมเคารพ `per_page`, `limit`, หรือ field page-size ที่ส่งไป ระบบจะใช้ค่าพวกนี้มา cap จำนวน item หลัง normalize ให้อีกชั้นหนึ่ง เพื่อให้ sync มีขนาดคาดเดาได้มากขึ้น

รูปแบบนี้ตั้งใจไว้สำหรับอนาคตที่ทีมจัดซื้อเอาลิงก์ supplier รายอื่นมาใส่เพิ่มในระบบได้ โดยไม่ต้องแก้ code flow ของ sync ใหม่ทุกครั้ง

ถ้ามี row `supplier_sync_source:*` ถูกบันทึกไว้แล้ว แต่ทุก row ถูกปิดใช้งานหรือ config ไม่ผ่าน contract ที่ระบบยอมรับ ระบบจะ fail-closed และไม่ fallback กลับไปใช้ Makro default อัตโนมัติอีกต่อไป; ต้อง enable หรือแก้ source ให้ใช้งานได้ก่อนจึงค่อย sync ได้

ระหว่าง supplier sync หนึ่งรอบ ระบบจะ pin taxonomy authority ที่ ensure ตอนเริ่มรอบไว้ทั้งรอบ เพื่อไม่ให้การ classify item เปลี่ยนกลางทางถ้า runtime bundle ถูก refresh ระหว่างที่กำลังดึงข้อมูล

3. รัน test suite

```bash
npm test
```

4. export pilot auth manifest packet สำหรับ provisioning/sign-off

```bash
npm run supabase:print-auth-manifest
```

5. สร้าง pilot rollout packet skeleton หรือ packet ที่ผูก evidence แล้ว

```bash
npm run pilot:build-rollout-packet
npm run pilot:build-rollout-packet -- --auth-smoke-report artifacts/auth-smoke-summary.json --approval-ledger artifacts/pilot-rollout-approval-ledger.json --control-plane-evidence-file artifacts/control-plane-verification-summary.json --runtime-smoke-evidence-file artifacts/runtime-tabs-smoke-summary.json
```

command นี้จะเขียน approval ledger template ออกมาด้วยที่ `artifacts/pilot-rollout-approval-ledger.template.json` เพื่อให้ทีม copy ไปกรอกเป็น ledger จริงสำหรับ go/no-go sign-off

ถ้ามีไฟล์มาตรฐานอยู่แล้วที่ `artifacts/auth-smoke-summary.json`, `artifacts/control-plane-verification-summary.json`, `artifacts/runtime-tabs-smoke-summary.json`, หรือ `artifacts/pilot-rollout-approval-ledger.json` command `npm run pilot:build-rollout-packet` แบบไม่ใส่ args จะหยิบ evidence ชุดนั้นมาแนบ packet ให้อัตโนมัติ

ถ้าต้องการ command เดียวสำหรับ lower environment verification + packet rebuild ให้ใช้

```bash
npm run pilot:verify-readiness
npm run pilot:verify-readiness -- --approval-ledger artifacts/pilot-rollout-approval-ledger.json
npm run pilot:verify-readiness -- --check-gate --gate-mode review
npm run pilot:verify-readiness -- --check-gate --gate-mode review --include-supplier-compliance
```

command นี้จะ bootstrap auth personas, รัน auth smoke พร้อม JSON report, รัน runtime browser smoke พร้อม JSON report, รัน control-plane full verification พร้อม JSON report, แล้ว rebuild pilot rollout packet จาก evidence ชุดเดียวกันโดยอัตโนมัติ

ถ้าเติม `--check-gate` command เดียวกันนี้จะอ่าน packet ที่เพิ่ง rebuild เสร็จแล้วประเมิน gate ต่อทันที โดย default ของ flow นี้เหมาะกับ lower-environment verification จึงใช้ `--gate-mode review` เป็นค่าตั้งต้นเมื่อไม่ระบุเพิ่ม และถ้าต้องการ scaffold pending approvals จาก packet รอบเดียวกันก็เติม `--updates-template-output artifacts/pending-approval-updates.json` ได้เลย

ถ้าต้องการให้ flow เดียวกันนี้ดึง supplier readiness เข้า packet ด้วย ให้เติม `--include-supplier-compliance` เพื่อรัน `npm run verify:supplier-compliance -- --report-file artifacts/supplier-compliance-readiness-summary.json` ก่อน build packet แล้วแนบ evidence file ชุดเดียวกันต่อทันที

ถ้าต้องการรัน runtime browser smoke แยกและเก็บ evidence file สำหรับ packet ให้ใช้

```bash
npm run e2e:runtime-smoke
npm run e2e:runtime-smoke -- --report-file artifacts/runtime-tabs-smoke-summary.json
```

ถ้ารอบ readiness หรือ rollout verification fail ระหว่าง env/auth/smoke/e2e/evidence/gate troubleshooting ให้ใช้ [docs/PILOT_ROLLOUT_TROUBLESHOOTING_TH.md](docs/PILOT_ROLLOUT_TROUBLESHOOTING_TH.md) เป็นทางลัดในการไล่ layer และเลือก command ถัดไปก่อนกลับมา rerun flow ใหญ่

ถ้าต้องการบันทึก sign-off ของแต่ละ role ลง approval ledger แล้ว rebuild packet ต่อทันที ให้ใช้

```bash
npm run pilot:update-approval-ledger -- --role operations --approved-by ops.lead@example.com --notes "Reviewed rollout evidence" --rebuild-packet
npm run pilot:update-approval-ledger -- --role branch_manager --approved-by branch.manager.bkk-silom-01@example.com --status pending --notes "Awaiting branch scheduling confirmation"
npm run pilot:update-approval-ledger -- --updates-file approval-updates.json --rebuild-packet
npm run pilot:update-approval-ledger -- --updates-file approval-updates.json --check-gate --gate-mode go-no-go
```

command นี้จะสร้าง `artifacts/pilot-rollout-approval-ledger.json` ให้เองถ้ายังไม่มี, รองรับ shorthand `branch_manager`, และถ้าเติม `--rebuild-packet` จะ rebuild packet จาก evidence ปัจจุบันต่อให้ทันที

ถ้าต้องการลงหลาย sign-off ในรอบเดียวให้ใช้ `--updates-file` โดยไฟล์ JSON รองรับทั้งรูปแบบ array ตรง ๆ หรือ object ที่มี `updates` array เช่น

```json
{
	"updates": [
		{ "role": "operations", "approvedBy": "ops.lead@example.com" },
		{ "role": "food_science", "approvedBy": "food.science@example.com" },
		{ "role": "qa_release", "approvedBy": "qa.release@example.com" },
		{ "role": "branch_manager", "approvedBy": "branch.manager.bkk-silom-01@example.com" }
	]
}
```

ถ้าเติม `--check-gate` command นี้จะ rebuild packet ให้อัตโนมัติแล้วประเมิน gate ต่อทันที โดย `--gate-mode` เลือกได้ระหว่าง `review` และ `go-no-go` ถ้า gate ที่เลือกยังไม่พร้อม command จะคืน exit code ไม่เป็นศูนย์แม้ ledger และ packet จะถูกอัปเดตไปแล้วเรียบร้อย

ถ้าต้องการตัดสิน readiness จาก packet ปัจจุบันแบบใช้ exit code ได้ตรง ๆ ให้ใช้

```bash
npm run pilot:check-gate -- --mode review
npm run pilot:check-gate -- --mode go-no-go
npm run pilot:check-gate -- --mode go-no-go --updates-template-output artifacts/pending-approval-updates.json
```

mode `review` จะผ่านเมื่อ evidence ครบแม้ approvals ยัง pending ได้ ส่วน mode `go-no-go` จะผ่านต่อเมื่อ evidence ครบและ required sign-off ถูก approve ครบแล้ว

ถ้าเติม `--updates-template-output` command จะเขียนไฟล์ JSON template สำหรับ approvals ที่ยังขาดอยู่ใน packet ปัจจุบันออกมาให้ด้วย เพื่อเอาไปกรอก `approvedBy` แล้วส่งต่อให้ `pilot:update-approval-ledger -- --updates-file ...` ได้ตรง ๆ

ถ้า packet มี auth manifest อยู่แล้ว template นี้จะเติม `suggestedApprovedBy` ให้ตาม persona email ใน manifest เพื่อใช้เป็น owner hint แต่ยังคงปล่อย `approvedBy` ว่างไว้จนกว่าจะมี sign-off จริง

6. รัน live Supabase auth smoke test หลัง bootstrap users แล้ว

```bash
npm run supabase:smoke-auth
```

ถ้ามี admin key อยู่ใน environment เดียวกัน command นี้จะ seed fixture ชั่วคราวและตรวจ RLS row visibility ของ `knowledge_packages`, `review_tasks`, `production_batches`, `operational_override_requests`, `training_verifications`, `station_certifications`, และ `dispatch_handover_events` เพิ่ม ก่อน cleanup ให้อัตโนมัติ

ถ้าต้องการเก็บผล run เป็น JSON สำหรับแนบ packet ให้ใช้

```bash
npm run supabase:smoke-auth -- --report-file artifacts/auth-smoke-summary.json
```

7. รัน live control-plane smoke test เพื่อสร้าง workflow/run/artifact จริงใน Supabase

```bash
npm run supabase:smoke-control-plane
```

8. preview smoke workflows ที่สร้างไว้ และถ้าจำเป็นค่อยลบด้วย `--apply`

```bash
npm run supabase:cleanup-control-plane-smoke
node scripts/cleanupSupabaseControlPlaneSmoke.mjs --apply
```

9. preview หรือลบ live workflows ที่เริ่มจากปุ่มใน UI (`AWF-LIVE-*`) ถ้าต้องการให้กระดานโล่ง

```bash
npm run supabase:cleanup-control-plane-live
node scripts/cleanupSupabaseControlPlaneLiveWorkflows.mjs --apply
```

10. รัน focused control-plane regression suite ก่อนแตะ live browser flow

```bash
npm run test:control-plane
```

11. เช็ก env prerequisite สำหรับ live smoke หรือ browser e2e ก่อนถ้าต้องการ fail fast

```bash
npm run preflight:control-plane:smoke
npm run preflight:control-plane:e2e
```

12. รัน live browser e2e สำหรับ AI control plane

ต้องมีอย่างน้อย `VITE_SUPABASE_URL`, publishable/anon key อย่างใดอย่างหนึ่ง, secret/service-role key อย่างใดอย่างหนึ่ง, และ `SUPABASE_BOOTSTRAP_USER_PASSWORD` ใน environment เดียวกัน

```bash
npm run e2e:control-plane
```

ถ้าต้องการ rerun แค่ flow เดียวระหว่าง debug:

```bash
npm run e2e:control-plane:happy
npm run e2e:control-plane:linked
npm run e2e:control-plane:rollback
```

13. ถ้าต้องการตรวจทั้ง lint + focused tests + live browser flow + cleanup ในคำสั่งเดียว

```bash
npm run verify:control-plane
```

ถ้าต้องการรวม live smoke ด้วย:

```bash
npm run verify:control-plane:full
npm run verify:control-plane:full -- --report-file artifacts/control-plane-verification-summary.json
```

command แบบมี `--report-file` จะเขียน JSON summary ที่ packet generator อ่านได้โดยตรงผ่าน `--control-plane-evidence-file`

14. ตรวจ TypeScript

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

ถ้าต้องการ workflow manual ที่ประกอบ auth smoke + runtime smoke + control-plane verification + packet rebuild + gate decision ในรอบเดียว ให้ใช้ workflow `Pilot Rollout Review` ซึ่งจะรัน `npm run pilot:verify-readiness -- --check-gate --gate-mode <mode> --updates-template-output artifacts/pending-approval-updates.json` ให้ตรง ๆ และเปิด `include_supplier_compliance=true` ได้เมื่อรอบนั้นต้องแนบ supplier readiness evidence ด้วย

workflow `Pilot Rollout Review` ใช้ชุด Supabase secrets เดียวกับ control-plane CI แต่ไม่ต้องพึ่ง `CI_ENABLE_LIVE_CONTROL_PLANE` เพราะตั้งใจให้เป็น workflow dispatch สำหรับ rollout review โดยเฉพาะ ไม่ใช่ browser matrix ที่ผูกกับ push/pull request gate

ถ้าต้องการเช็กชุด secret ขั้นต่ำเดียวกับ workflow นี้จาก local ก่อนกดบน GitHub ให้รัน `npm run preflight:pilot-rollout-review`; ตัว workflow เองก็รัน preflight นี้ก่อน `npm ci` เพื่อ block ให้เร็วเมื่อ Supabase secrets หลักยังไม่ครบ

ก่อนเริ่ม readiness/gate steps, workflow นี้จะล้าง checked-in report/artifact paths ใต้ `artifacts/`, `playwright-report`, และ `test-results/playwright` ก่อนเสมอ เพื่อให้ step summary และ uploaded artifacts สะท้อนเฉพาะ output ของ run ปัจจุบัน; ถ้า step ใด fail ก่อนสร้างไฟล์ ให้ถือว่า evidence นั้นยังไม่ถูก generate ในรอบนี้จริง ๆ ไม่ใช่ fallback ไปใช้ไฟล์เก่าจาก checkout

ถ้าต้องการลำดับกดใน GitHub UI แบบละเอียด ดู `docs/GITHUB_ACTIONS_REPOSITORY_SETUP_TH.md`

## Reference App ที่แนบมาใน repo

โฟลเดอร์ `thai-curry-dashboard-full-2026-04-04` เป็น reference prototype ที่โฟกัสงาน pricing cockpit และ master sauce PDI โดยเฉพาะ ปัจจุบันโปรเจกต์หลักนี้ยืมแนวคิดจาก reference ชุดนั้นมาใช้แล้วใน 2 จุดหลัก:

- dashboard guardrail metrics ที่ใช้ `GP ≥ 62%` และ food cost ceiling เป็นมุมมองสรุประดับผู้จัดการ
- ภาษาและ workflow ของแท็บ master sauce ที่ทำให้ดูสูตร, BOM, และสถานะหน้างานได้แน่นขึ้นในจอเดียว

## คู่มือใช้งาน

- [คู่มือพนักงานครัว](docs/KITCHEN_USER_GUIDE_TH.md)
- [SOP ผู้จัดการครัว](docs/MANAGER_SHIFT_SOP_TH.md)
- [Pilot Scope Sheet](docs/PILOT_SCOPE_SHEET_TH.md)
- [Auth Claim Matrix](docs/AUTH_CLAIM_MATRIX_TH.md)
- [Phase-2B Backlog Cut List](docs/FRANCHISE_EXECUTION_PHASE2B_BACKLOG_CUT_LIST_TH.md)
- [Pilot Persona And Site Provisioning Checklist](docs/PILOT_PERSONA_AND_SITE_PROVISIONING_CHECKLIST_TH.md)
- [Pilot Sign-Off Checklist](docs/PILOT_SIGNOFF_CHECKLIST_TH.md)
- [Pilot Rollout Troubleshooting Runbook](docs/PILOT_ROLLOUT_TROUBLESHOOTING_TH.md)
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
