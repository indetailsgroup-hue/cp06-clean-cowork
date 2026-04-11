# GitHub Repository Setup For Control Plane And Rollout Review

เอกสารนี้ใช้สำหรับตั้งค่า repository ใหม่บน GitHub ให้พร้อมรันทั้ง workflow `.github/workflows/control-plane-ci.yml` และ `.github/workflows/pilot-rollout-review.yml` โดยเฉพาะส่วน live control-plane browser e2e, live smoke, และ combined rollout review path

## เปิดเมนูไหนใน GitHub

ใน repo นี้ให้เข้าเมนูตามลำดับ:

1. `Settings`
2. `Secrets and variables`
3. `Actions`

จากนั้นจะแยกเป็น 2 tab หลัก:

- `Variables`
- `Secrets`

## Repository Variables

เพิ่มค่าใน tab `Variables` ตามนี้:

| Name | Required | Recommended value | Notes |
| --- | --- | --- | --- |
| `CI_ENABLE_LIVE_CONTROL_PLANE` | yes | `true` | ถ้าไม่ตั้งเป็น `true` workflow จะรันแค่ lint + focused tests แล้ว skip live jobs |
| `SUPABASE_BOOTSTRAP_SITE_CODE` | no | `BKK-SILOM-01` | ถ้าไม่ตั้ง ระบบจะ fallback ไป default นี้ |
| `SUPABASE_SMOKE_GOVERNANCE_SITE_CODE` | no | `BKK-HQ-01` | ถ้าไม่ตั้ง ระบบจะ fallback ไป default นี้ |

## Repository Secrets

เพิ่มค่าใน tab `Secrets` ตามนี้:

| Name | Required | Notes |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | yes | URL ของ Supabase project |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | one of group | ใช้คู่กับ `VITE_SUPABASE_ANON_KEY` แบบเลือกอย่างใดอย่างหนึ่งก็ได้ |
| `VITE_SUPABASE_ANON_KEY` | one of group | ใช้แทน `VITE_SUPABASE_PUBLISHABLE_KEY` ได้ |
| `SUPABASE_SECRET_KEY` | one of group | ใช้คู่กับ `SUPABASE_SERVICE_ROLE_KEY` แบบเลือกอย่างใดอย่างหนึ่งก็ได้ |
| `SUPABASE_SERVICE_ROLE_KEY` | one of group | ใช้แทน `SUPABASE_SECRET_KEY` ได้ |
| `SUPABASE_BOOTSTRAP_USER_PASSWORD` | yes | รหัสผ่านของ bootstrap user ที่ smoke/e2e ใช้ sign in |
| `SUPABASE_SMOKE_ADMIN_EMAIL` | no | ถ้าไม่ตั้ง ระบบจะ derive เป็น `admin.<site-slug>@example.com` ตาม site code |

Required groups ที่ workflow gate ใช้ตรวจจริงของ `Control Plane CI` มีแค่นี้:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY | VITE_SUPABASE_ANON_KEY`
- `SUPABASE_SECRET_KEY | SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_BOOTSTRAP_USER_PASSWORD`
- `CI_ENABLE_LIVE_CONTROL_PLANE=true`

เมื่อ workflow ผ่าน gate แล้ว CI จะ bootstrap auth personas ให้อัตโนมัติผ่าน `npm run supabase:bootstrap-auth-users` ดังนั้นไม่ต้องเตรียมผู้ใช้เหล่านี้แยกใน GitHub Actions runner เอง ตราบใดที่ admin key และ bootstrap password ถูกต้อง

workflow `Pilot Rollout Review` ใช้ Supabase secrets ชุดเดียวกันนี้เหมือนกัน แต่ไม่ต้องพึ่ง `CI_ENABLE_LIVE_CONTROL_PLANE` เพราะตั้งใจให้เป็น manual review flow ที่รัน combined readiness + gate โดยตรง ไม่ใช่ live browser matrix ที่ผูกกับ push/pull request gate

workflow นี้จะรัน `npm run preflight:pilot-rollout-review -- --format=github-output --soft-fail` ก่อน `npm ci` ด้วย ดังนั้นถ้า secrets หลักยังไม่ครบ job จะ block ตั้งแต่ต้นและ step summary จะบอก missing group เดียวกับ local preflight

หลัง preflight ผ่าน workflow จะล้าง checked-in packet/report paths ใต้ `artifacts/`, `playwright-report`, และ `test-results/playwright` ก่อนรอบ verify จริง ดังนั้น artifact ที่ถูกอัปโหลดกลับมาจะเป็น output ของ run ปัจจุบันเท่านั้น; ถ้าไฟล์บางตัวไม่ถูกอัปโหลดให้ตีความว่ารอบนั้นยัง generate evidence ชิ้นนั้นไม่สำเร็จ

## ลำดับแนะนำในการตั้งค่า

1. เพิ่ม `CI_ENABLE_LIVE_CONTROL_PLANE=true` ใน `Variables`
2. เพิ่ม secrets กลุ่ม Supabase ให้ครบก่อน
3. ถ้าต้องการให้ email/site code ชัดเจนตรงกับ environment จริง ค่อยเพิ่ม `SUPABASE_BOOTSTRAP_SITE_CODE`, `SUPABASE_SMOKE_GOVERNANCE_SITE_CODE`, และ `SUPABASE_SMOKE_ADMIN_EMAIL`
4. เปิดหน้า `Actions` ของ repo
5. เลือก workflow `Control Plane CI` หรือ `Pilot Rollout Review`
6. กด `Run workflow`

## ค่าแนะนำสำหรับการรันครั้งแรก

ครั้งแรกให้เริ่มแบบนี้ก่อน:

- branch: `main`
- `live_flow = all`
- `include_smoke = false`

เหตุผลคือจะได้ยืนยันก่อนว่า live browser matrix รันผ่านทั้ง `happy-path` และ `linked-flows` โดยยังไม่เพิ่มเวลารันจาก smoke job

ถ้ารอบแรกผ่านแล้ว ค่อย rerun ด้วย:

- `live_flow = all`
- `include_smoke = true`

## ค่าแนะนำสำหรับ Pilot Rollout Review

ถ้าต้องการได้ packet + evidence + gate summary จาก GitHub Actions ในรอบเดียว ให้เลือก workflow `Pilot Rollout Review` แล้วเริ่มแบบนี้ก่อน:

- branch: `main`
- `gate_mode = review`
- `include_supplier_compliance = false`

workflow นี้จะรัน `npm run pilot:verify-readiness -- --check-gate --gate-mode review --updates-template-output artifacts/pending-approval-updates.json` แล้วอัปโหลด packet/evidence artifacts ที่ได้ทั้งหมดกลับมาเป็น workflow artifact

เมื่อ approval ledger พร้อมสำหรับรอบเดียวกันแล้ว ค่อย rerun ด้วย:

- `gate_mode = go-no-go`
- `include_supplier_compliance = true` เฉพาะเมื่อรอบนั้นต้องใช้ supplier readiness evidence จริง

## จะเห็นอะไรใน GitHub Actions

- `quality`
  - รัน `npm run lint`
  - รัน `npm run test:control-plane`
- `live-control-plane-gate`
  - ตรวจว่าตั้ง variable/secrets ครบหรือยัง
- `live-control-plane (happy-path)`
  - รัน browser e2e flow แรก
- `live-control-plane (linked-flows)`
  - รัน browser e2e flow ที่สอง
- `live-control-plane-smoke`
  - จะรันเฉพาะตอนกด `workflow_dispatch` และเปิด `include_smoke=true`
- `pilot-rollout-review`
  - จะรันเฉพาะตอนกด `workflow_dispatch` ของ workflow `Pilot Rollout Review`
  - ประกอบ auth smoke, runtime smoke, control-plane verification, packet rebuild, gate summary, และ optional supplier compliance evidence ใน job เดียว

## ถ้า workflow ยัง skip live jobs

ดูที่ `live-control-plane-gate` job ก่อนเป็นอันดับแรก เพราะ summary จะบอกตรงๆ ว่าขาดอะไร เช่น:

- `CI_ENABLE_LIVE_CONTROL_PLANE`
- `VITE_SUPABASE_PUBLISHABLE_KEY|VITE_SUPABASE_ANON_KEY`
- `SUPABASE_SECRET_KEY|SUPABASE_SERVICE_ROLE_KEY`

ถ้า `quality` ผ่านแต่ live jobs ไม่มาเกือบทั้งหมด จะเป็นเพราะ gate job ยังไม่พร้อม ไม่ใช่เพราะ Playwright พัง

ถ้า workflow `Pilot Rollout Review` fail ให้ดู log ของ step `Run pilot rollout readiness and gate review` ตรง ๆ เพราะ step นี้จะคืนข้อความเดียวกับ local `npm run pilot:verify-readiness -- --check-gate ...`

ถ้า fail ก่อนถึง step นี้ ให้ดู `Evaluate rollout review prerequisites` ก่อน เพราะนั่นคือจุดที่ workflow ตัดสินว่าควรหยุดตั้งแต่ preflight หรือไม่

## ข้อควรระวัง

- อย่าใส่ `SUPABASE_SECRET_KEY` หรือ `SUPABASE_SERVICE_ROLE_KEY` ใน `Variables`; ต้องใส่ใน `Secrets` เท่านั้น
- อย่า commit ค่าจริงลง `.env.example` หรือไฟล์ใน repo
- ถ้าต้องหมุน secret ใหม่ ให้ update ใน GitHub ก่อนค่อย rerun workflow

## อ้างอิงที่เกี่ยวข้อง

- `README.md`
- `docs/CONTROL_PLANE_VERIFICATION_TH.md`
- `.github/workflows/control-plane-ci.yml`
- `.github/workflows/pilot-rollout-review.yml`
- `scripts/checkControlPlaneEnv.mjs`