# Pilot Sign-Off Checklist สำหรับ First Production Rollout สาขาแรก

เอกสารนี้ใช้เป็น checklist กลางก่อนอนุมัติ pilot production rollout สำหรับ `BKK-SILOM-01` โดยยึดขอบเขตจาก [docs/PILOT_SCOPE_SHEET_TH.md](docs/PILOT_SCOPE_SHEET_TH.md), claim contract จาก [docs/AUTH_CLAIM_MATRIX_TH.md](docs/AUTH_CLAIM_MATRIX_TH.md), และ cut line จาก [docs/FRANCHISE_EXECUTION_PHASE2B_BACKLOG_CUT_LIST_TH.md](docs/FRANCHISE_EXECUTION_PHASE2B_BACKLOG_CUT_LIST_TH.md)

## 1. Scope Freeze

- [ ] ยืนยันว่า pilot จำกัดที่ `BKK-SILOM-01` สำหรับ branch runtime และ `BKK-HQ-01` สำหรับ governance/HQ เท่านั้น
- [ ] ยืนยันว่า market scope ของ pilot คือ `th` เท่านั้น
- [ ] ยืนยัน explicit exclusions ตาม [docs/PILOT_SCOPE_SHEET_TH.md](docs/PILOT_SCOPE_SHEET_TH.md) แล้ว และไม่มีการดึง item นอก pilot เข้ามาเงียบ ๆ
- [ ] ยืนยัน pilot menu/bundle slice ที่ต้องใช้งานจริง และ freeze รายนั้นสำหรับ rollout รอบแรก

## 2. Persona And Auth Sign-Off

- [ ] personas ใน pilot ถูกกำหนดครบตาม [docs/AUTH_CLAIM_MATRIX_TH.md](docs/AUTH_CLAIM_MATRIX_TH.md)
- [ ] branch personas ไม่มี `central` audience โดยปริยาย
- [ ] branch personas มี `site_codes = ['BKK-SILOM-01']` เท่านั้น
- [ ] governance personas ถูกจำกัด role ตามความรับผิดชอบจริง ไม่ใช้ `admin` แทน role ประจำ
- [ ] `market_scopes` ของ pilot ทุก persona ตรงเป็น `['th']`
- [ ] `employee_code` ถูกกำหนดสำหรับ personas ที่จะใช้ใน live verification และ audit trail

## 3. Environment And Provisioning Sign-Off

- [ ] apply migrations ครบตาม baseline auth/RLS และ phase-2/phase-2b ที่เกี่ยวข้อง
- [ ] lower environment มี Supabase config จริงและไม่อยู่ในสถานะ local-only สำหรับ pilot path
- [ ] repository variables/secrets ที่ใช้ live verification ถูกตั้งครบตาม [README.md](README.md) และ [docs/CONTROL_PLANE_VERIFICATION_TH.md](docs/CONTROL_PLANE_VERIFICATION_TH.md)
- [ ] bootstrap auth users สำเร็จ และ identities ที่ใช้ใน smoke/e2e sign in ได้จริง
- [ ] live environment ที่ใช้ verify มี cleanup path ชัด และ smoke namespace ไม่ปะปนกับ production authority

## 4. Runtime / Governance Boundary Sign-Off

- [ ] runtime branch surfaces อ่านเฉพาะ active `release_projections` และ site-scoped events ของ branch ตัวเอง
- [ ] branch ไม่สามารถเห็น draft package, review notes, reviewer decisions, หรือ HQ-only governance artifacts
- [ ] governance roles เห็น cross-site evidence ตาม policy เท่านั้น
- [ ] release activation ใช้ guarded RPC ตาม policy ไม่ใช้ manual SQL patch
- [ ] rollback strategy อ้างอิง release activation discipline และไม่ใช้ draft artifact เป็น runtime fallback ตรง

## 5. Phase-2B Cut Line Sign-Off

- [ ] ตกลงแล้วว่า `approved_vendors` และ `supplier_coa_records` แบบ MVP เป็น must-do ก่อน pilot
- [ ] ตกลงแล้วว่า sensory/automatic CAPA owner-SLA orchestration + CAPA analytics/training-module write path/consumer-facing digital label rendering/origin claims อยู่ใน defer list
- [ ] ตกลงแล้วว่า `verification_events`, `waste_events`, multi-market label policy, และ model auto-blocking อยู่นอก pilot
- [ ] มี owner ชัดเจนว่าถ้าจะ reopen item จาก defer/not-in-pilot ต้องผ่าน rule ใน [docs/FRANCHISE_EXECUTION_PHASE2B_BACKLOG_CUT_LIST_TH.md](docs/FRANCHISE_EXECUTION_PHASE2B_BACKLOG_CUT_LIST_TH.md)

## 6. Data Readiness Sign-Off

- [ ] pilot menu ไม่มีสถานะ `ยังไม่เชื่อมสูตร` หรือ `orphan recipe` ที่เป็น blocker ต่อ branch runtime
- [ ] master sauce / production manual ของ pilot slice ไม่มี fallback ที่ยังบอกว่าไม่มี branch deployment pack หรือ menu playbook
- [ ] release-backed bundles ที่ pilot ต้องใช้มี active projection พร้อมอ่านใน runtime
- [ ] ข้อมูลวัตถุดิบและ lot references สำหรับ pilot slice ถูกตรวจแล้วว่าไม่บังคับ branch ให้ตัดสิน governance truth เอง

## 7. Verification Evidence Sign-Off

- [ ] `npm run lint` ผ่านบน revision ที่จะปล่อย
- [ ] focused tests ที่เกี่ยวกับ pilot scope ผ่าน
- [ ] `npm run e2e:runtime-smoke -- --report-file artifacts/runtime-tabs-smoke-summary.json` ผ่าน เพื่อยืนยัน special-tab navigation, supplier sync notice, และ supplier source manager preview path ใน browser จริง พร้อมมี JSON summary สำหรับ packet; ถ้าใช้ source manager ให้ยืนยันด้วยว่า endpoint ที่บันทึกเป็น public `https://` path ตาม ingestion contract
- [ ] control-plane preflight ผ่าน
- [ ] live smoke หรือ browser e2e ตาม scope ที่ตกลงผ่านใน lower environment
- [ ] มีหลักฐานการ verify auth claims, RLS boundary, และ live control-plane access แยกจาก local simulator
- [ ] ถ้า supplier MVP ถูกใช้เป็น go/no-go evidence ในรอบนี้ มี supplier compliance readiness summary สำหรับ recent source lots แนบกับ packet และ review แล้วว่า approved vendor link + latest COA decision ครบตามขอบเขต pilot

## 8. Go/No-Go Decision

ต้องมี sign-off อย่างน้อยจาก role ต่อไปนี้ก่อนเปิด pilot:

- [ ] `operations`
- [ ] `food_science`
- [ ] `qa_release`
- [ ] `branch_manager` ของ `BKK-SILOM-01`

ใช้เมื่อจำเป็นเท่านั้น:

- [ ] `executive_owner` สำหรับ escalated หรือ high-risk path

เมื่อเริ่มขอ approval จริง ให้กรอก approval ledger จาก template ที่ `npm run pilot:build-rollout-packet` สร้างไว้ แล้ว rerun packet generator พร้อม `--approval-ledger` เพื่อให้ packet สรุปสถานะ sign-off ล่าสุดได้อัตโนมัติ

ถ้าต้องการอัปเดต ledger โดยไม่แก้ JSON ด้วยมือ ให้ใช้ `npm run pilot:update-approval-ledger -- --role <role> --approved-by <owner> --rebuild-packet` ซึ่งจะเขียน ledger file จริงและ rebuild packet ให้ในรอบเดียวเมื่อสั่ง `--rebuild-packet`

ถ้าต้องการอัปเดตหลาย approvals ในรอบเดียว เช่น ก่อน go/no-go review ให้เตรียมไฟล์ JSON ที่มี `updates` array แล้วใช้ `npm run pilot:update-approval-ledger -- --updates-file approval-updates.json --rebuild-packet` เพื่อ apply ทั้งชุดและ rebuild packet แค่ครั้งเดียว

ถ้าต้องการให้ command เดียวสรุปผลพร้อม exit code ของ gate ด้วย ให้ใช้ `npm run pilot:update-approval-ledger -- --updates-file approval-updates.json --check-gate --gate-mode go-no-go` ซึ่งจะอัปเดต ledger, rebuild packet, แล้วประเมิน gate ต่อทันที

ถ้าต้องการ scaffold ไฟล์ batch update จาก approvals ที่ยังขาดใน packet ปัจจุบันก่อน ให้ใช้ `npm run pilot:check-gate -- --mode go-no-go --updates-template-output artifacts/pending-approval-updates.json` แล้วค่อยกรอก `approvedBy` ของแต่ละ role ในไฟล์นั้นก่อนส่งเข้า approval CLI

ถ้า packet มี auth manifest ครบ ไฟล์ template จะมี `suggestedApprovedBy` ของแต่ละ role ติดมาด้วยเพื่อช่วยลดการพิมพ์ผิด แต่ยังต้องกรอก `approvedBy` จริงก่อน apply sign-off

หลังอัปเดต approval แล้วสามารถใช้ `npm run pilot:check-gate -- --mode review` หรือ `npm run pilot:check-gate -- --mode go-no-go` เพื่อตัดสินจาก packet ปัจจุบันได้ทันทีโดยไม่ต้องอ่าน markdown เอง

ถ้าต้องการเริ่มจาก evidence verification แล้วจบที่ gate ใน command เดียว ให้ใช้ `npm run pilot:verify-readiness -- --check-gate --gate-mode review` สำหรับรอบ review หรือเปลี่ยนเป็น `--gate-mode go-no-go` เมื่อ approval ledger ในรอบนั้นพร้อมแล้ว

ถ้าต้องการรัน flow เดียวกันนี้ผ่าน GitHub Actions ให้ใช้ workflow `Pilot Rollout Review` โดยค่าเริ่มต้นควรใช้ `gate_mode=review` และค่อยเปลี่ยนเป็น `go-no-go` เมื่อ approval ledger ของ evidence รอบนั้นพร้อมจริง

## 9. Release Packet ที่ต้องแนบ

- [ ] packet ล่าสุดจาก `npm run pilot:build-rollout-packet`
- [ ] approval ledger ล่าสุดสำหรับ required sign-off roles
- [ ] pilot scope packet
- [ ] auth claim matrix ที่ approve แล้ว
- [ ] phase-2b cut list ที่ approve แล้ว
- [ ] environment/provisioning evidence
- [ ] verification evidence จาก `npm run pilot:verify-readiness` หรืออย่างน้อย `npm run e2e:runtime-smoke -- --report-file artifacts/runtime-tabs-smoke-summary.json` + `npm run verify:control-plane:full -- --report-file artifacts/control-plane-verification-summary.json` พร้อม auth smoke summary ที่ตรวจสอบย้อนกลับได้
- [ ] supplier compliance readiness summary เมื่อรอบ rollout นี้ต้องใช้ `approved_vendors` / `supplier_coa_records` เป็นหลักฐาน go/no-go (`npm run verify:supplier-compliance -- --report-file artifacts/supplier-compliance-readiness-summary.json`)
- [ ] rollback plan และ cleanup plan อ้างอิง [docs/PILOT_ROLLOUT_TROUBLESHOOTING_TH.md](docs/PILOT_ROLLOUT_TROUBLESHOOTING_TH.md) และ [docs/RELEASE_PROJECTION_ROLLBACK_UAT_TH.md](docs/RELEASE_PROJECTION_ROLLBACK_UAT_TH.md)
- [ ] defer register หลัง pilot

## 10. Related Files

1. [docs/PILOT_SCOPE_SHEET_TH.md](docs/PILOT_SCOPE_SHEET_TH.md)
2. [docs/AUTH_CLAIM_MATRIX_TH.md](docs/AUTH_CLAIM_MATRIX_TH.md)
3. [docs/FRANCHISE_EXECUTION_PHASE2B_BACKLOG_CUT_LIST_TH.md](docs/FRANCHISE_EXECUTION_PHASE2B_BACKLOG_CUT_LIST_TH.md)
4. [docs/PILOT_PERSONA_AND_SITE_PROVISIONING_CHECKLIST_TH.md](docs/PILOT_PERSONA_AND_SITE_PROVISIONING_CHECKLIST_TH.md)
5. [docs/SUPABASE_AUTH_BOOTSTRAP_TH.md](docs/SUPABASE_AUTH_BOOTSTRAP_TH.md)
6. [docs/CONTROL_PLANE_VERIFICATION_TH.md](docs/CONTROL_PLANE_VERIFICATION_TH.md)
7. [docs/PILOT_ROLLOUT_TROUBLESHOOTING_TH.md](docs/PILOT_ROLLOUT_TROUBLESHOOTING_TH.md)
8. [scripts/buildPilotRolloutPacket.mjs](scripts/buildPilotRolloutPacket.mjs)