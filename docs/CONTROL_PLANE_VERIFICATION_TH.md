# Control Plane Verification & CI

เอกสารนี้สรุปวิธีตรวจ live AI control-plane ทั้งแบบ local และ GitHub Actions หลังจาก repo มี smoke test, focused regressions, Playwright browser e2e, preflight gate, และ cleanup ครบแล้ว

## เป้าหมายของแต่ละคำสั่ง

- `npm run test:control-plane`
  ใช้รัน focused unit/component regressions สำหรับ orchestration registry, backend helper, และ `AIAgentControlTab` auth/live promote behavior
- `npm run preflight:control-plane:smoke`
  เช็กว่า env ที่จำเป็นสำหรับ live smoke ครบก่อนรันจริง
- `npm run preflight:control-plane:e2e`
  เช็กว่า env ที่จำเป็นสำหรับ live browser e2e ครบก่อนรันจริง
- `npm run e2e:control-plane:happy`
  รัน browser flow เฉพาะ package/document happy path
- `npm run e2e:control-plane:linked`
  รัน browser flow เฉพาะ linked package review/release activation path
- `npm run e2e:control-plane:rollback`
  รัน browser flow เฉพาะ release projection rollback / restore / re-activate path
- `npm run e2e:control-plane`
  รัน browser flows ทั้งสามชุด
- `npm run verify:control-plane`
  รัน `lint -> test:control-plane -> preflight:e2e -> e2e:control-plane -> cleanup`
- `npm run verify:control-plane:full`
  รัน `lint -> test:control-plane -> preflight:smoke -> smoke-control-plane -> preflight:e2e -> e2e:control-plane -> cleanup`
  ถ้าเติม `-- --report-file artifacts/control-plane-verification-summary.json` จะเขียน JSON summary สำหรับแนบ rollout packet ได้ทันที

## Env ที่ต้องมี

ต้องมีอย่างน้อยตามกลุ่มนี้:

- `SUPABASE_PROJECT_URL` หรือ `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY` หรือ `VITE_SUPABASE_ANON_KEY`
- `SUPABASE_SECRET_KEY` หรือ `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_BOOTSTRAP_USER_PASSWORD`

optional แต่มีประโยชน์:

- `SUPABASE_SMOKE_ADMIN_EMAIL`
- `SUPABASE_SMOKE_GOVERNANCE_SITE_CODE`
- `SUPABASE_BOOTSTRAP_SITE_CODE`
- `SUPABASE_SMOKE_BRANCH_MANAGER_EMAIL`

## ลำดับแนะนำสำหรับ local

1. `npm run preflight:control-plane:smoke`
2. `npm run test:control-plane`
3. `npm run supabase:smoke-control-plane`
4. `npm run e2e:control-plane`
5. `npm run supabase:cleanup-control-plane-smoke -- --apply`

ถ้าต้องการคำสั่งเดียว ใช้ `npm run verify:control-plane:full`

ถ้าต้องการ evidence file สำหรับ sign-off packet ให้ใช้:

```bash
npm run verify:control-plane:full -- --report-file artifacts/control-plane-verification-summary.json
```

ถ้าต้องการรวม auth bootstrap, auth smoke summary, และ packet rebuild เข้ารอบเดียวกัน ให้เรียก `npm run pilot:verify-readiness` จาก README/provisioning checklist แทน โดย script นั้นจะใช้ report file นี้ต่อเป็น evidence input ของ rollout packet อัตโนมัติ

## ลำดับแนะนำสำหรับ GitHub Actions

workflow อยู่ที่ `.github/workflows/control-plane-ci.yml`

ถ้ากำลังตั้ง repo ใหม่ครั้งแรก ให้ทำตาม `docs/GITHUB_ACTIONS_REPOSITORY_SETUP_TH.md` ควบคู่กันไปก่อน

- `quality` job รันเสมอ:
  - `npm run lint`
  - `npm run test:control-plane`
- `live-control-plane-gate` จะ evaluate preflight ผ่าน `node scripts/checkControlPlaneEnv.mjs ...`
- `live-control-plane` จะรันเฉพาะเมื่อ:
  - repository variable `CI_ENABLE_LIVE_CONTROL_PLANE=true`
  - secrets/env ที่จำเป็นครบ
- ก่อนรัน smoke หรือ browser e2e, workflow จะ bootstrap auth personas ผ่าน `npm run supabase:bootstrap-auth-users` เพื่อให้ admin/branch identities ที่ test ใช้มีอยู่จริงบน Supabase project

live browser matrix ถูกตั้งใจให้เป็น verification path สำหรับ:

- `pull_request`
- `workflow_dispatch`
- `push` บน `main`

และจะไม่รันบน non-main branch push เพื่อลด duplicate runs ระหว่าง `push` กับ `pull_request` สำหรับ commit เดียวกัน

ค่าที่ใช้ได้ทันทีแม้ยังไม่ตั้งเพิ่มใน GitHub มี default fallback ดังนี้:

- `SUPABASE_BOOTSTRAP_SITE_CODE = BKK-SILOM-01`
- `SUPABASE_SMOKE_GOVERNANCE_SITE_CODE = BKK-HQ-01`
- `SUPABASE_SMOKE_ADMIN_EMAIL = admin.<site-slug>@example.com`

live browser job ถูก split เป็น 2 matrix entries:

- `happy-path`
- `linked-flows`

manual rerun ผ่าน `workflow_dispatch` สามารถเลือก `live_flow` เป็น:

- `all`
- `happy-path`
- `linked-flows`

และสามารถตั้ง `include_smoke=true` เพื่อให้ workflow รัน `live-control-plane-smoke` job เพิ่มอีกตัวสำหรับ smoke path จริงบน Supabase

## Cleanup behavior

ทั้ง smoke script และ browser e2e ใช้ runtime key prefix กลุ่ม `control-plane-smoke-*` ทำให้ cleanup script ตัวเดียวจัดการ residue ได้

- `npm run supabase:cleanup-control-plane-smoke`
  dry run ดูว่ามี smoke workflow / package family อะไรค้าง
- `npm run supabase:cleanup-control-plane-smoke -- --apply`
  ลบ smoke workflows, knowledge packages, และ package families ที่เกี่ยวข้อง

## Troubleshooting

### Preflight fail

ดูข้อความจาก `scripts/checkControlPlaneEnv.mjs` โดยตรง ข้อความจะบอกว่าขาดกลุ่ม env ไหน เช่น:

- `SUPABASE_PROJECT_URL|VITE_SUPABASE_URL`
- `SUPABASE_SECRET_KEY|SUPABASE_SERVICE_ROLE_KEY`
- `CI_ENABLE_LIVE_CONTROL_PLANE`

### CI gate skip live browser e2e

สาเหตุหลักมี 2 แบบ:

- ยังไม่ได้ตั้ง repository variable `CI_ENABLE_LIVE_CONTROL_PLANE=true`
- secret/env groups ยังไม่ครบตาม preflight

ให้ดู `live-control-plane-gate` summary ใน GitHub Actions เพื่อเห็น reason เดียวกับ local preflight

### Live smoke ผ่าน แต่ browser e2e fail

ถ้าปัญหาเริ่มลามไปถึง approval packet, rollback decision, หรือ branch/runtime symptom ที่ไม่ใช่ control-plane browser assertion ตรง ๆ ให้ข้ามไปใช้ [docs/PILOT_ROLLOUT_TROUBLESHOOTING_TH.md](docs/PILOT_ROLLOUT_TROUBLESHOOTING_TH.md) เพื่อจัด layer ก่อน rerun

ตรวจตามลำดับนี้:

1. รัน `npm run e2e:control-plane:happy`
2. รัน `npm run e2e:control-plane:linked`
3. รัน `npm run e2e:control-plane:rollback`
4. ถ้ายัง fail ให้เปิด Playwright report หรือ trace
5. ปิดท้ายด้วย `npm run supabase:cleanup-control-plane-smoke -- --apply`

### Browser e2e ผ่าน แต่มี residue ค้าง

รัน:

```bash
npm run supabase:cleanup-control-plane-smoke
npm run supabase:cleanup-control-plane-smoke -- --apply
```

ถ้ายังมี residue ให้ดูว่า runtime key หรือ family code ยังใช้ prefix `control-plane-smoke-*` / `PF-CONTROL-PLANE-SMOKE-*` ตาม convention หรือไม่

## ไฟล์ที่เกี่ยวข้อง

- `scripts/checkControlPlaneEnv.mjs`
- `scripts/verifyControlPlane.mjs`
- `scripts/smokeTestSupabaseControlPlane.ts`
- `scripts/cleanupSupabaseControlPlaneSmoke.mjs`
- `e2e/controlPlane.shared.ts`
- `e2e/controlPlane.happyPath.spec.ts`
- `e2e/controlPlane.linkedFlows.spec.ts`
- `e2e/controlPlane.rollbackFlow.spec.ts`
- `.github/workflows/control-plane-ci.yml`