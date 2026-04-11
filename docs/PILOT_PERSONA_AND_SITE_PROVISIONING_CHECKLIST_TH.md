# Pilot Persona And Site Provisioning Checklist

เอกสารนี้ใช้เป็น operational checklist สำหรับเตรียม site, personas, claims, environments, และ verification path ให้พร้อมก่อนเข้าสู่ Week 2-3 ของ first production rollout

## 1. Provisioning Scope

| หัวข้อ | ค่าใน pilot |
| --- | --- |
| Branch site | `BKK-SILOM-01` |
| Governance site | `BKK-HQ-01` |
| Market scope | `th` |
| Auth source | Supabase Auth |
| Runtime authority | active `release_projections` |

## 2. Preconditions

- [ ] apply migrations อย่างน้อยถึง auth/RLS hardening, phase-2 RPC/RLS, และ phase-2b RPC/RLS ที่เกี่ยวข้อง
- [ ] ยืนยันว่า lower environment มี `VITE_SUPABASE_URL` และ public key พร้อมใช้งาน
- [ ] ยืนยันว่า bootstrap script ใช้ secret key หรือ service-role key ที่ถูกต้อง
- [ ] ตกลง site code กลางสำหรับ pilot เป็น `BKK-SILOM-01` และ `BKK-HQ-01`

## 3. Personas ที่ต้อง provision

ต้องมีอย่างน้อย:

- [ ] `branch_operator`
- [ ] `branch_manager`
- [ ] `central_operator`
- [ ] `knowledge_curator`
- [ ] `food_science`
- [ ] `operations`
- [ ] `finance`
- [ ] `qa_release`
- [ ] `executive_owner` เมื่อ pilot มี escalated path
- [ ] `admin` สำหรับ break-glass เท่านั้น

## 4. Claim Payload Checklist

สำหรับทุก persona:

- [ ] `roles` ถูกต้องตาม [docs/AUTH_CLAIM_MATRIX_TH.md](docs/AUTH_CLAIM_MATRIX_TH.md)
- [ ] `workspace_audiences` ตรงกับ intended UI access
- [ ] `site_codes` ของ branch personas ไม่ว่างและเป็น `['BKK-SILOM-01']`
- [ ] `market_scopes` เป็น `['th']`
- [ ] `employee_code` ถูกกำหนด

สำหรับ branch manager เพิ่มเติม:

- [ ] `override.approve_site`
- [ ] `training.verify`
- [ ] `station.certify`
- [ ] `dispatch.handover`

สำหรับ branch operator เฉพาะกรณีที่ใช้งาน:

- [ ] `dispatch.handover`
- [ ] capability อื่นเฉพาะที่ policy อนุญาตจริง

## 5. Environment Variables And Secrets

### 5.1 Local / lower environment

- [ ] `VITE_SUPABASE_URL`
- [ ] `VITE_SUPABASE_PUBLISHABLE_KEY` หรือ `VITE_SUPABASE_ANON_KEY`
- [ ] `SUPABASE_SECRET_KEY` หรือ `SUPABASE_SERVICE_ROLE_KEY`
- [ ] `SUPABASE_BOOTSTRAP_USER_PASSWORD`
- [ ] `SUPABASE_BOOTSTRAP_SITE_CODE=BKK-SILOM-01`
- [ ] `SUPABASE_BOOTSTRAP_GOVERNANCE_SITE_CODE=BKK-HQ-01` หรือใช้ `SUPABASE_SMOKE_GOVERNANCE_SITE_CODE=BKK-HQ-01`
- [ ] `SUPABASE_BOOTSTRAP_MARKET_SCOPE=th` เมื่อใช้ bootstrap script นอกค่า default

### 5.2 GitHub Actions

- [ ] `CI_ENABLE_LIVE_CONTROL_PLANE=true`
- [ ] `SUPABASE_BOOTSTRAP_SITE_CODE=BKK-SILOM-01`
- [ ] `SUPABASE_SMOKE_GOVERNANCE_SITE_CODE=BKK-HQ-01`
- [ ] secrets สำหรับ Supabase URL, publishable/anon key, secret/service role key, bootstrap password ครบ

## 6. Bootstrap Flow

### 6.1 Persona bootstrap

- [ ] รัน `npm run supabase:print-auth-manifest` เพื่อ export packet อ้างอิงของ personas/claims รอบนี้
- [ ] รัน `npm run supabase:bootstrap-auth-users`
- [ ] ยืนยันว่าผู้ใช้แต่ละ persona ถูก create/update สำเร็จ
- [ ] ยืนยันว่า `app_metadata` ของแต่ละ persona มี key ครบตาม contract

### 6.2 Auth smoke

- [ ] รัน `npm run supabase:smoke-auth`
- [ ] ยืนยันว่า helper functions อ่าน claims ได้ตรง
- [ ] ยืนยันว่า release authority gates ตอบตรงกับ persona จริง
- [ ] ถ้ามี admin key อยู่ใน env เดียวกัน ยืนยันว่า live RLS rehearsal ของ `knowledge_packages`, `review_tasks`, `production_batches`, `operational_override_requests`, `training_verifications`, `station_certifications`, และ `dispatch_handover_events` ผ่านและ cleanup fixture สำเร็จ

### 6.3 Control-plane smoke

- [ ] รัน `npm run preflight:control-plane:smoke`
- [ ] รัน `npm run supabase:smoke-control-plane`
- [ ] ยืนยันว่า governance persona เห็น live rows ผ่าน RLS ได้
- [ ] ยืนยันว่า branch persona ถูก block จาก governance-only actions

## 7. Manual Runtime Checks

### 7.1 Branch checks

- [ ] sign in เป็น `branch_operator` หรือ `branch_manager`
- [ ] เห็นเฉพาะ `branch` audience
- [ ] อ่านได้เฉพาะ site `BKK-SILOM-01`
- [ ] ไม่เห็น draft governance artifacts

### 7.2 Governance checks

- [ ] sign in เป็น `knowledge_curator`, `food_science`, `operations`, `finance`, หรือ `qa_release`
- [ ] เห็น `central` audience และ governance surfaces ที่ role นั้นควรเห็น
- [ ] transition สำคัญทำผ่าน RPC ที่ถูกต้อง ไม่ใช่ direct table write

## 8. Evidence To Capture

- [ ] output หรือไฟล์ JSON จาก `npm run supabase:print-auth-manifest`
- [ ] screenshot หรือ log ของ persona bootstrap สำเร็จ
- [ ] output ของ `npm run supabase:smoke-auth`
- [ ] ไฟล์ JSON summary จาก `npm run supabase:smoke-auth -- --report-file artifacts/auth-smoke-summary.json` หรือ `SUPABASE_AUTH_SMOKE_REPORT_PATH`
- [ ] output ของ `npm run supabase:smoke-control-plane`
- [ ] ไฟล์ JSON summary จาก `npm run e2e:runtime-smoke -- --report-file artifacts/runtime-tabs-smoke-summary.json` หรือ `PILOT_RUNTIME_SMOKE_EVIDENCE_PATH`
- [ ] preflight/e2e gate status จาก local หรือ GitHub Actions
- [ ] note ยืนยันว่า lower environment ไม่อยู่ใน local-only mode สำหรับ pilot path

## 9. Cleanup Rules

- [ ] smoke workflows ใช้ namespace `control-plane-smoke-*`
- [ ] รัน dry run ของ cleanup ก่อนถ้าต้องล้าง residue
- [ ] รัน cleanup แบบ `--apply` หลัง smoke/e2e จบเมื่อไม่ต้องเก็บ artifact ไว้แล้ว
- [ ] ยืนยันว่า smoke namespace ไม่ปะปนกับ production authority rows

ถ้าต้องไล่หาว่า residue, sign-in failure, หรือ preflight blocker อยู่ layer ไหนก่อน ให้ใช้ [docs/PILOT_ROLLOUT_TROUBLESHOOTING_TH.md](docs/PILOT_ROLLOUT_TROUBLESHOOTING_TH.md) เป็น triage index แล้วค่อยกลับมาติ๊ก checklist ข้อนี้ต่อ

## 10. Handover To Week 2

ถือว่า provisioning พร้อมสำหรับ Week 2 เมื่อ:

- [ ] personas และ claims ผ่าน smoke checks แล้ว
- [ ] lower environment พิสูจน์ RLS boundary ขั้นต้นได้แล้ว
- [ ] branch และ governance sign-in ผ่านบน runtime จริง
- [ ] CI/live gate prerequisites ครบ
- [ ] evidence ถูกเก็บแนบไว้กับ pilot packet

หลังเก็บ evidence แล้วให้รัน `npm run e2e:runtime-smoke -- --report-file artifacts/runtime-tabs-smoke-summary.json`, `npm run verify:control-plane:full -- --report-file artifacts/control-plane-verification-summary.json`, แล้วตามด้วย `npm run pilot:build-rollout-packet -- --auth-smoke-report artifacts/auth-smoke-summary.json --control-plane-evidence-file artifacts/control-plane-verification-summary.json --runtime-smoke-evidence-file artifacts/runtime-tabs-smoke-summary.json` เพื่อสร้าง packet JSON/Markdown ที่ใช้แนบ sign-off ชุดแรก

ถ้าต้องการ flow เดียวสำหรับ lower environment verification และ packet rebuild ให้ใช้ `npm run pilot:verify-readiness` แทน โดย command นี้จะ bootstrap personas จาก shared manifest, สร้างทั้ง auth smoke summary, runtime smoke summary, control-plane verification summary, และ rebuild packet ให้ในรอบเดียว

ถ้าต้องการให้ command เดียวประเมิน packet gate ต่อเลยหลัง rebuild ให้เติม `--check-gate` โดยรอบ readiness ทั่วไปควรใช้ `--gate-mode review` ก่อน ส่วน `--gate-mode go-no-go` ใช้เมื่อ approval ledger ถูกกรอกครบแล้ว

ถ้าต้องการย้าย flow เดียวกันนี้ไปวิ่งบน GitHub Actions ให้ใช้ workflow `Pilot Rollout Review` โดยตั้ง `gate_mode=review` และเปิด `include_supplier_compliance=true` เฉพาะเมื่อรอบนั้นต้องแนบ supplier readiness evidence กลับเข้า packet ด้วย

เมื่อเริ่มขอ approval จาก role owner ให้ใช้ approval ledger template ที่อยู่ใน `artifacts/pilot-rollout-approval-ledger.template.json`, บันทึกเป็นไฟล์จริง เช่น `artifacts/pilot-rollout-approval-ledger.json`, แล้ว rerun packet generator พร้อม `--approval-ledger artifacts/pilot-rollout-approval-ledger.json`

ถ้ารอบ Week 2 handover ติดปัญหาระหว่าง env/auth/smoke/e2e/evidence ให้ใช้ [docs/PILOT_ROLLOUT_TROUBLESHOOTING_TH.md](docs/PILOT_ROLLOUT_TROUBLESHOOTING_TH.md) เพื่อจัดลำดับ triage ก่อนกลับมา rerun packet flow ใหญ่

## 11. Related Files

1. [docs/AUTH_CLAIM_MATRIX_TH.md](docs/AUTH_CLAIM_MATRIX_TH.md)
2. [docs/PILOT_SCOPE_SHEET_TH.md](docs/PILOT_SCOPE_SHEET_TH.md)
3. [docs/PILOT_SIGNOFF_CHECKLIST_TH.md](docs/PILOT_SIGNOFF_CHECKLIST_TH.md)
4. [docs/SUPABASE_AUTH_BOOTSTRAP_TH.md](docs/SUPABASE_AUTH_BOOTSTRAP_TH.md)
5. [docs/CONTROL_PLANE_VERIFICATION_TH.md](docs/CONTROL_PLANE_VERIFICATION_TH.md)
6. [docs/PILOT_ROLLOUT_TROUBLESHOOTING_TH.md](docs/PILOT_ROLLOUT_TROUBLESHOOTING_TH.md)