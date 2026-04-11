# Pilot Rollout Troubleshooting Runbook

เอกสารนี้ใช้เป็น symptom-to-action index สำหรับเวลารอบ pilot rollout หรือ lower-environment verification มีปัญหา แล้วทีมต้องตัดสินใจอย่างเร็วว่าควรเช็ก layer ไหนก่อน, ใช้ command ใดเพื่อพิสูจน์สาเหตุ, และต้องกระโดดไปอ่านเอกสาร canonical ไหนต่อ

runbook นี้ไม่ได้แทน authority ของ runtime, release, approval, หรือ rollback semantics เดิม โดย runtime truth ยังอยู่ที่ active `release_projections` และ release / rollback ต้องทำผ่าน RPC และ sign-off discipline ตามเอกสารเฉพาะทางของ repo นี้เท่านั้น

## 1. Boundary และ Stop Rules

ใช้ runbook นี้เมื่อเจอปัญหาใน 5 กลุ่มต่อไปนี้:

1. environment, secrets, หรือ preflight ไม่ผ่าน
2. auth, persona, claim contract, หรือ RLS boundary ผิดจากที่ควรเป็น
3. control-plane smoke, browser e2e, หรือ cleanup residue มีปัญหา
4. rollout packet, approval ledger, หรือ gate `review` / `go-no-go` ยังไม่พร้อม
5. runtime active projection ดูผิด, ต้องประเมิน rollback, หรือมีข้อสงสัยเรื่อง recovery path

กติกาที่ต้องยึด:

1. อย่าใช้ manual SQL patch เพื่อทำให้ rollout “ผ่าน” ชั่วคราว
2. ถ้า runtime active projection ดูผิด ให้หยุด promotion ก่อนเสมอ แล้วค่อยประเมิน rollback path
3. ถ้า smoke/e2e สร้าง residue ต้อง cleanup ให้จบก่อน rerun sign-off หรือ go/no-go gate
4. ถ้าอาการอยู่ข้ามหลาย layer ให้จัดกลุ่มปัญหาเป็น `env -> auth/RLS -> control-plane -> evidence/gate -> rollback` แล้วไล่ตามลำดับนี้

## 2. Quick Triage Table

| อาการ | เช็กก่อน | layer ที่น่าจะผิด | เอกสาร canonical |
| --- | --- | --- | --- |
| preflight fail ทันที | รัน `npm run preflight:control-plane:smoke`, `npm run preflight:control-plane:e2e`, หรือ `npm run preflight:pilot-rollout-review` ให้ตรงกับ flow ที่พัง | env / secrets / CI config | [docs/CONTROL_PLANE_VERIFICATION_TH.md](docs/CONTROL_PLANE_VERIFICATION_TH.md) |
| bootstrap ผ่านแต่ sign in ไม่ได้ | รัน `npm run supabase:bootstrap-auth-users` แล้วตามด้วย `npm run supabase:smoke-auth` | auth persona / password / app_metadata | [docs/SUPABASE_AUTH_BOOTSTRAP_TH.md](docs/SUPABASE_AUTH_BOOTSTRAP_TH.md) |
| branch เห็น governance row หรือ governance มองไม่เห็น row ที่ควรเห็น | เก็บผล `npm run supabase:smoke-auth -- --report-file artifacts/auth-smoke-summary.json` | claim contract / RLS boundary | [docs/SUPABASE_AUTH_BOOTSTRAP_TH.md](docs/SUPABASE_AUTH_BOOTSTRAP_TH.md), [docs/PILOT_PERSONA_AND_SITE_PROVISIONING_CHECKLIST_TH.md](docs/PILOT_PERSONA_AND_SITE_PROVISIONING_CHECKLIST_TH.md) |
| runtime tabs เปิดไม่ได้, supplier sync notice ไม่ขึ้น, หรือ config preview path fail | รัน `npm run e2e:runtime-smoke -- --report-file artifacts/runtime-tabs-smoke-summary.json` แล้วเปิด Playwright report | runtime shell wiring / special-tab render / supplier sync/config browser path | [docs/CONTROL_PLANE_VERIFICATION_TH.md](docs/CONTROL_PLANE_VERIFICATION_TH.md), [docs/PILOT_SIGNOFF_CHECKLIST_TH.md](docs/PILOT_SIGNOFF_CHECKLIST_TH.md) |
| live smoke ผ่าน แต่ browser e2e fail | รัน flow แยกเป็น `happy`, `linked`, `rollback` ก่อน | control-plane flow / browser assertions / cleanup residue | [docs/CONTROL_PLANE_VERIFICATION_TH.md](docs/CONTROL_PLANE_VERIFICATION_TH.md) |
| browser e2e ผ่าน แต่ packet ยังไม่ ready | รัน `npm run pilot:verify-readiness` หรือ rebuild packet ด้วย auth smoke + runtime smoke + control-plane evidence file ตรง ๆ | evidence assembly / approval ledger | [README.md](README.md), [docs/PILOT_SIGNOFF_CHECKLIST_TH.md](docs/PILOT_SIGNOFF_CHECKLIST_TH.md) |
| gate บอก missing approvals | รัน `npm run pilot:check-gate -- --mode go-no-go --updates-template-output artifacts/pending-approval-updates.json` | sign-off / approval ownership | [docs/PILOT_SIGNOFF_CHECKLIST_TH.md](docs/PILOT_SIGNOFF_CHECKLIST_TH.md) |
| runtime อ่าน released bundle ผิดหรือ active projection ดูไม่ตรง | หยุด promotion, ตรวจ active projection, แล้วประเมิน rollback | release / rollback / recovery | [docs/RELEASE_PROJECTION_ROLLBACK_UAT_TH.md](docs/RELEASE_PROJECTION_ROLLBACK_UAT_TH.md) |
| smoke หรือ e2e จบแล้วมี residue ค้าง | รัน cleanup dry run ก่อน แล้วค่อย `--apply` | cleanup discipline / namespace drift | [docs/CONTROL_PLANE_VERIFICATION_TH.md](docs/CONTROL_PLANE_VERIFICATION_TH.md), [docs/PILOT_PERSONA_AND_SITE_PROVISIONING_CHECKLIST_TH.md](docs/PILOT_PERSONA_AND_SITE_PROVISIONING_CHECKLIST_TH.md) |

## 3. Environment, Secrets, และ Preflight

### 3.1 Local preflight fail

ใช้ลำดับนี้:

1. `npm run preflight:control-plane:smoke`
2. `npm run preflight:control-plane:e2e`
3. ถ้ากำลัง debug manual rollout review ให้รัน `npm run preflight:pilot-rollout-review` ด้วย
4. ตรวจว่ามีอย่างน้อย `SUPABASE_PROJECT_URL` หรือ `VITE_SUPABASE_URL`
5. ตรวจว่ามี publishable/anon key และ secret/service-role key ตาม path ที่เอกสารหลักกำหนด
6. ตรวจว่า `SUPABASE_BOOTSTRAP_USER_PASSWORD` อยู่ใน shell เดียวกับ command ที่กำลังรันจริง

ถ้า preflight ยัง fail อยู่ ให้ยึดข้อความจาก `scripts/checkControlPlaneEnv.mjs` เป็นแหล่ง truth ก่อน แล้วเทียบกับ [docs/CONTROL_PLANE_VERIFICATION_TH.md](docs/CONTROL_PLANE_VERIFICATION_TH.md) และ [README.md](README.md)

### 3.2 GitHub Actions skip live jobs

ตรวจตามลำดับนี้:

1. repository variable `CI_ENABLE_LIVE_CONTROL_PLANE=true`
2. secrets ฝั่ง Supabase ครบตาม [docs/GITHUB_ACTIONS_REPOSITORY_SETUP_TH.md](docs/GITHUB_ACTIONS_REPOSITORY_SETUP_TH.md)
3. workflow gate summary ตรงกับผล local preflight หรือไม่

ถ้า live jobs ยัง skip แต่ quality job ผ่าน ให้ถือว่าเป็น config gap ไม่ใช่ runtime correctness proof

### 3.3 Environment ยังอยู่ใน local-only mode

ถ้าเปิดแอปแล้ว `AI Agents & Control Plane` ยังไม่สามารถใช้ live session ได้:

1. ตรวจ `.env` หรือ shell env ตาม [docs/SUPABASE_AUTH_BOOTSTRAP_TH.md](docs/SUPABASE_AUTH_BOOTSTRAP_TH.md)
2. ยืนยันว่า frontend อ่าน `VITE_SUPABASE_PUBLISHABLE_KEY` หรือ fallback key ถูกจริง
3. อย่าตัดสิน go/no-go จาก local simulator อย่างเดียว

## 4. Auth, Persona, Claims, และ RLS Boundary

### 4.1 Bootstrap user ไม่ครบหรือ sign in ไม่ได้

ใช้ลำดับนี้:

1. `npm run supabase:print-auth-manifest`
2. `npm run supabase:bootstrap-auth-users`
3. `npm run supabase:smoke-auth`

ถ้า bootstrap ผ่านแต่ sign in fail:

1. ตรวจ email pattern ว่าตรงกับ site slug ปัจจุบันหรือไม่
2. ตรวจว่าใช้ `SUPABASE_BOOTSTRAP_USER_PASSWORD` เดียวกับรอบ bootstrap จริง
3. ตรวจว่า `app_metadata` ยังมี key ตาม claim contract เดิมครบ

### 4.2 Claim shape หรือ RLS boundary ผิด

อาการที่เจอบ่อย:

1. branch role เห็น row ของ governance
2. governance role มองไม่เห็น runtime/evidence ที่ควรเห็น
3. release authority gate block/pass ผิด role

ลำดับเช็ก:

1. `npm run supabase:smoke-auth -- --report-file artifacts/auth-smoke-summary.json`
2. เทียบ persona packet จาก `supabase:print-auth-manifest` กับ user ที่ bootstrap จริง
3. ถ้ายังไม่ตรง ให้หยุด rerun browser e2e ก่อนจนกว่า auth smoke จะกลับมาเขียว

## 5. Control-Plane Smoke, Browser E2E, และ Cleanup Residue

### 5.0 Runtime browser smoke fail

ถ้าอาการอยู่ที่ special tabs, supplier sync notice, หรือ source manager preview โดยยังไม่เกี่ยวกับ live control-plane flow ให้แยกตรวจดังนี้:

1. `npm run e2e:runtime-smoke -- --report-file artifacts/runtime-tabs-smoke-summary.json`
2. เปิด Playwright report แล้วดูว่าพังค้างที่ tab ไหน: `Supplier Compliance`, `Digital Labels`, `Environmental Checks`, `CAPA Queue`, `Ingredients`, หรือ `Config`
3. ถ้าพังที่ `Ingredients` หรือ `Config` ให้ไล่ต่อที่ supplier sync notice / source editor / endpoint preview path ก่อน ไม่ต้องกระโดดไป debug live control-plane; source manager ตอนนี้จะ block URL ที่ไม่ใช่ public `https://` ตั้งแต่ใน editor เพื่อให้ตรงกับ ingestion contract
4. ถ้า runtime smoke fail อยู่ packet ควรถูกมองว่า evidence ยังไม่พร้อม แม้ auth smoke และ control-plane verification จะเขียวแล้วก็ตาม
5. ถ้าอาการเกิดใน GitHub workflow `Pilot Rollout Review` แล้ว artifact บางไฟล์หายไป ให้ถือก่อนว่ารอบนี้ generate ไม่สำเร็จจริง เพราะ workflow จะล้าง checked-in report/artifact paths ก่อนเริ่มทุกครั้งอยู่แล้ว

### 5.1 แยกปัญหา smoke กับ browser

ใช้ command ladder นี้:

1. `npm run test:control-plane`
2. `npm run supabase:smoke-control-plane`
3. `npm run e2e:control-plane:happy`
4. `npm run e2e:control-plane:linked`
5. `npm run e2e:control-plane:rollback`
6. `npm run e2e:control-plane`

ถ้า flow ใด flow หนึ่ง fail ให้ fix จาก single-flow run ก่อน แล้วค่อยกลับไปรัน suite รวม

### 5.2 Browser e2e fail หลัง smoke ผ่าน

ตรวจตามลำดับนี้:

1. เปิด Playwright report หรือ trace
2. ดูว่าปัญหาอยู่ที่ runtime smoke path, sign in, workflow start, artifact promotion, rollback path, หรือ cleanup
3. อย่าปล่อย residue ค้างก่อน rerun sign-off flow

### 5.3 Residue cleanup

ถ้าพบ smoke/live rows ค้าง:

1. `npm run supabase:cleanup-control-plane-smoke`
2. `node scripts/cleanupSupabaseControlPlaneSmoke.mjs --apply`
3. ถ้าเป็น live UI workflow ที่ขึ้นต้น `AWF-LIVE-*` ให้ใช้ cleanup live path แยก

ต้องยืนยันด้วยว่าชื่อ namespace ยังอยู่ใน convention ที่ cleanup script รู้จักจริงก่อน rerun flow ทั้งชุด

## 6. Evidence Packet, Approval Ledger, และ Gate Blockers

### 6.1 Evidence ไม่ครบหรือ packet ไม่ ready

ลำดับแนะนำ:

1. `npm run pilot:verify-readiness`
2. ถ้าต้องประกอบ evidence เอง ใช้ `npm run pilot:build-rollout-packet`
3. ถ้าต้องเช็กสถานะ gate จาก packet ปัจจุบัน ใช้ `npm run pilot:check-gate -- --mode review`
4. ก่อน go/no-go จริง ใช้ `npm run pilot:check-gate -- --mode go-no-go`

ถ้าต้องการ flow เดียวที่ rebuild packet แล้วประเมิน gate ต่อทันที ให้ใช้ `npm run pilot:verify-readiness -- --check-gate --gate-mode review` และเปลี่ยนเป็น `go-no-go` เฉพาะเมื่อ approval ledger ในรอบนั้นพร้อมแล้ว

ถ้ารัน path นี้ผ่าน GitHub Actions อยู่ ให้เปิด workflow `Pilot Rollout Review` แล้วไล่ log/artifacts ชุดเดียวกันแทน เพราะ workflow นี้ตั้งใจให้เป็นคู่ขนานของ local combined readiness + gate flow โดยตรง

ถ้า packet ยังไม่ ready ให้ดูว่าขาดที่ evidence file, packet rebuild, หรือ approval ledger

สำหรับ evidence ชุดขั้นต่ำของ path ปัจจุบัน ให้เช็กว่าไฟล์ต่อไปนี้มีอยู่และสดพอสำหรับรอบ sign-off เดียวกัน:

1. `artifacts/auth-smoke-summary.json`
2. `artifacts/runtime-tabs-smoke-summary.json`
3. `artifacts/control-plane-verification-summary.json`
4. `artifacts/pilot-rollout-approval-ledger.json` เมื่อเริ่มขอ sign-off จริง

### 6.2 Approvals ยังไม่ครบ

ใช้ลำดับนี้:

1. `npm run pilot:check-gate -- --mode go-no-go --updates-template-output artifacts/pending-approval-updates.json`
2. กรอก `approvedBy` ให้ตรง owner จริง
3. `npm run pilot:update-approval-ledger -- --updates-file artifacts/pending-approval-updates.json --rebuild-packet`
4. รัน `pilot:check-gate` ซ้ำ

ถ้าเป็นปัญหา ownership หรือ sign-off ข้ามทีม ให้ยึด required roles ตาม [docs/PILOT_SIGNOFF_CHECKLIST_TH.md](docs/PILOT_SIGNOFF_CHECKLIST_TH.md) ก่อน ไม่เดาแทน owner

## 7. Rollback และ Recovery Decision Path

ใช้ rollback path เมื่อ:

1. active projection ชี้ runtime bundle ผิดจากที่ release owner อนุมัติ
2. smoke/e2e หรือ runtime check ยืนยันว่าหลัง activation แล้ว runtime อ่าน projection ผิดตัว
3. release authority ตัดสินว่าต้อง revert active projection เพื่อคุมความเสี่ยง

ลำดับปฏิบัติ:

1. หยุด promotion หรือ packet rebuild เพิ่มก่อน
2. เก็บ evidence ปัจจุบันให้ครบ เช่น auth smoke summary, control-plane verification summary, packet ล่าสุด, และอาการ runtime ที่พบ
3. ให้ `qa_release`, `executive_owner`, หรือ `admin` เป็นผู้ตัดสิน rollback path
4. ใช้ [docs/RELEASE_PROJECTION_ROLLBACK_UAT_TH.md](docs/RELEASE_PROJECTION_ROLLBACK_UAT_TH.md) เป็น canonical runbook สำหรับ rollback semantics และ runtime-state expectations
5. หลัง rollback แล้วค่อยยืนยัน runtime read path และ cleanup residue ก่อนกลับเข้า gate review ใหม่

ห้ามใช้ manual SQL patch เพื่อเปลี่ยน active projection bypass RPC discipline

## 8. Evidence Capture, Escalation, และ Closeout

ก่อนปิด incident หรือก่อนกลับเข้า go/no-go review ให้เก็บอย่างน้อย:

1. command output หรือ JSON report จาก auth smoke / control-plane verification
2. JSON report จาก runtime browser smoke ถ้า packet หรือ sign-off checklist ใช้เป็น evidence
3. packet ล่าสุดและ approval ledger ล่าสุด
4. note ว่ามี cleanup แล้วหรือยัง
5. ถ้า browser fail ให้แนบ Playwright report หรือ trace
6. ถ้า rollback ถูกใช้ ให้แนบ decision owner, target projection, และผล verify หลัง rollback

แนวทาง escalation แบบย่อ:

1. env / key / CI gate -> owner ฝั่ง repo config หรือ admin key holder
2. auth / claim / RLS -> auth bootstrap owner หรือ admin
3. control-plane flow / release gate -> `qa_release`
4. branch scheduling / operational acceptance -> `branch_manager` และ `operations`
5. high-risk หรือ escalated rollback -> `executive_owner`

## 9. Related Canonical Docs

1. [README.md](README.md)
2. [docs/SUPABASE_AUTH_BOOTSTRAP_TH.md](docs/SUPABASE_AUTH_BOOTSTRAP_TH.md)
3. [docs/CONTROL_PLANE_VERIFICATION_TH.md](docs/CONTROL_PLANE_VERIFICATION_TH.md)
4. [docs/PILOT_PERSONA_AND_SITE_PROVISIONING_CHECKLIST_TH.md](docs/PILOT_PERSONA_AND_SITE_PROVISIONING_CHECKLIST_TH.md)
5. [docs/PILOT_SIGNOFF_CHECKLIST_TH.md](docs/PILOT_SIGNOFF_CHECKLIST_TH.md)
6. [docs/RELEASE_PROJECTION_ROLLBACK_UAT_TH.md](docs/RELEASE_PROJECTION_ROLLBACK_UAT_TH.md)
7. [docs/GITHUB_ACTIONS_REPOSITORY_SETUP_TH.md](docs/GITHUB_ACTIONS_REPOSITORY_SETUP_TH.md)