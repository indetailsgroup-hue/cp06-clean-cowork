# GitHub Repository Setup For Control Plane CI

เอกสารนี้ใช้สำหรับตั้งค่า repository ใหม่บน GitHub ให้พร้อมรัน workflow `.github/workflows/control-plane-ci.yml` โดยเฉพาะส่วน live control-plane browser e2e และ live smoke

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

Required groups ที่ workflow gate ใช้ตรวจจริงมีแค่นี้:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY | VITE_SUPABASE_ANON_KEY`
- `SUPABASE_SECRET_KEY | SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_BOOTSTRAP_USER_PASSWORD`
- `CI_ENABLE_LIVE_CONTROL_PLANE=true`

เมื่อ workflow ผ่าน gate แล้ว CI จะ bootstrap auth personas ให้อัตโนมัติผ่าน `npm run supabase:bootstrap-auth-users` ดังนั้นไม่ต้องเตรียมผู้ใช้เหล่านี้แยกใน GitHub Actions runner เอง ตราบใดที่ admin key และ bootstrap password ถูกต้อง

## ลำดับแนะนำในการตั้งค่า

1. เพิ่ม `CI_ENABLE_LIVE_CONTROL_PLANE=true` ใน `Variables`
2. เพิ่ม secrets กลุ่ม Supabase ให้ครบก่อน
3. ถ้าต้องการให้ email/site code ชัดเจนตรงกับ environment จริง ค่อยเพิ่ม `SUPABASE_BOOTSTRAP_SITE_CODE`, `SUPABASE_SMOKE_GOVERNANCE_SITE_CODE`, และ `SUPABASE_SMOKE_ADMIN_EMAIL`
4. เปิดหน้า `Actions` ของ repo
5. เลือก workflow `Control Plane CI`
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

## ถ้า workflow ยัง skip live jobs

ดูที่ `live-control-plane-gate` job ก่อนเป็นอันดับแรก เพราะ summary จะบอกตรงๆ ว่าขาดอะไร เช่น:

- `CI_ENABLE_LIVE_CONTROL_PLANE`
- `VITE_SUPABASE_PUBLISHABLE_KEY|VITE_SUPABASE_ANON_KEY`
- `SUPABASE_SECRET_KEY|SUPABASE_SERVICE_ROLE_KEY`

ถ้า `quality` ผ่านแต่ live jobs ไม่มาเกือบทั้งหมด จะเป็นเพราะ gate job ยังไม่พร้อม ไม่ใช่เพราะ Playwright พัง

## ข้อควรระวัง

- อย่าใส่ `SUPABASE_SECRET_KEY` หรือ `SUPABASE_SERVICE_ROLE_KEY` ใน `Variables`; ต้องใส่ใน `Secrets` เท่านั้น
- อย่า commit ค่าจริงลง `.env.example` หรือไฟล์ใน repo
- ถ้าต้องหมุน secret ใหม่ ให้ update ใน GitHub ก่อนค่อย rerun workflow

## อ้างอิงที่เกี่ยวข้อง

- `README.md`
- `docs/CONTROL_PLANE_VERIFICATION_TH.md`
- `.github/workflows/control-plane-ci.yml`
- `scripts/checkControlPlaneEnv.mjs`