# Supabase Auth Bootstrap

เอกสารนี้ใช้เป็น bootstrap pack สำหรับทำ production-like auth setup บน Supabase ให้สอดคล้องกับ claim contract, RLS helpers, และ frontend access model ที่มีอยู่ใน repo ปัจจุบัน

## เป้าหมาย

1. ทำให้ session ที่เข้าจาก Supabase มี `app_metadata` ตรงกับ contract ที่ RLS และ frontend ใช้ร่วมกัน
2. เตรียม test users สำหรับ branch, governance, release, และ admin
3. มี smoke checks ที่ยืนยันได้ว่า helper functions ใน DB อ่าน claims ถูกจริง
4. ลดช่องว่างระหว่าง “มี schema/RLS แล้ว” กับ “ใช้งาน auth stack บน environment จริงได้”

## Scope ที่ runbook นี้ครอบ

1. environment vars ฝั่งแอป
2. `app_metadata` claim payload templates
3. test-user bootstrap บน Supabase
4. SQL smoke checks สำหรับ helper functions และ release authority gates
5. manual app checks ขั้นต้นหลัง sign in

## Preconditions

1. apply migrations อย่างน้อยถึง
   - `20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql`
   - `20260404151000_franchise_execution_phase2_rpcs_and_rls.sql`
   - `20260404162000_franchise_execution_phase2b_rpcs_and_rls.sql`
2. เตรียม site code ที่ใช้ทดสอบจริงอย่างน้อย 1 site เช่น `BKK-SILOM-01`
3. เตรียม market scope ที่ใช้จริงอย่างน้อย 1 ค่า เช่น `th`
4. ฝั่งแอปใส่ค่า Supabase ตาม [.env.example](.env.example)

## 1. Environment Setup

ไฟล์ [.env.example](.env.example) มีค่าที่ต้องใช้แล้ว:

```bash
VITE_SUPABASE_URL="https://your-project.supabase.co"
VITE_SUPABASE_PUBLISHABLE_KEY="your-publishable-key"
# or legacy fallback
VITE_SUPABASE_ANON_KEY="your-anon-key"
```

Checklist

1. set `VITE_SUPABASE_URL`
2. set `VITE_SUPABASE_PUBLISHABLE_KEY` หรือ `VITE_SUPABASE_ANON_KEY`
3. เปิดแอปและยืนยันว่าแท็บ `AI Agents & Control Plane` เห็นสถานะ Supabase ไม่ใช่ local-only

## 2. Claim Contract ที่ต้องตรงกัน

JWT `app_metadata` ต้องใช้ key ตามนี้เท่านั้น

1. `roles`
2. `workspace_audiences`
3. `site_codes`
4. `capabilities`
5. `market_scopes`
6. `employee_code`

ฝั่ง SQL helper อ้างอิง contract นี้ผ่าน helper functions ใน [supabase/migrations/20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql](supabase/migrations/20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql#L6)

1. `current_app_roles()`
2. `current_workspace_audiences()`
3. `current_site_codes()`
4. `resolve_actor(...)`
5. `is_release_authority()`
6. `is_high_risk_release_authority()`

phase-2b market scope helper อยู่ใน [supabase/migrations/20260404162000_franchise_execution_phase2b_rpcs_and_rls.sql](supabase/migrations/20260404162000_franchise_execution_phase2b_rpcs_and_rls.sql#L7)

1. `current_market_scopes()`
2. `has_market_scope(...)`

frontend access model อ้างอิง claim shape เดียวกันใน [src/data/accessControl.ts](src/data/accessControl.ts#L30) และ parser อยู่ที่ [src/data/accessControl.ts](src/data/accessControl.ts#L113)

## 3. Sample Persona Payloads

### 3.1 Branch Operator

```json
{
  "roles": ["branch_operator"],
  "workspace_audiences": ["branch"],
  "site_codes": ["BKK-SILOM-01"],
  "capabilities": ["dispatch.handover", "environmental.record"],
  "market_scopes": ["th"],
  "employee_code": "EMP-BR-1001"
}
```

### 3.2 Branch Manager

```json
{
  "roles": ["branch_manager"],
  "workspace_audiences": ["branch"],
  "site_codes": ["BKK-SILOM-01"],
  "capabilities": [
    "override.approve_site",
    "training.verify",
    "station.certify",
    "dispatch.handover",
    "sensory.record",
    "environmental.record",
    "capa.manage"
  ],
  "market_scopes": ["th"],
  "employee_code": "EMP-BM-1001"
}
```

### 3.3 QA Release

```json
{
  "roles": ["qa_release"],
  "workspace_audiences": ["central"],
  "site_codes": ["BKK-SILOM-01"],
  "capabilities": ["batch.release_local"],
  "market_scopes": ["th"],
  "employee_code": "EMP-QA-2001"
}
```

### 3.4 Food Science

```json
{
  "roles": ["food_science"],
  "workspace_audiences": ["central"],
  "site_codes": [],
  "capabilities": [],
  "market_scopes": ["th"],
  "employee_code": "EMP-FS-3001"
}
```

### 3.5 Admin

```json
{
  "roles": ["admin"],
  "workspace_audiences": ["central", "branch"],
  "site_codes": ["BKK-SILOM-01"],
  "capabilities": [
    "batch.release_local",
    "override.approve_site",
    "training.verify",
    "station.certify",
    "dispatch.handover",
    "sensory.record",
    "environmental.record",
    "capa.manage"
  ],
  "market_scopes": ["th"],
  "employee_code": "EMP-ADM-9001"
}
```

## 4. User Bootstrap Flow

ใช้วิธีใดวิธีหนึ่ง

1. Supabase Dashboard แล้วแก้ `app_metadata` ของ user โดยตรง
2. Supabase Admin API / script ภายนอก repo ที่ create user แล้ว update `app_metadata`

ถ้าต้องการ bootstrap เร็วขึ้นจาก repo นี้โดยตรง สามารถใช้ script

```bash
npm run supabase:bootstrap-auth-users
```

โดยต้องใส่เพิ่มใน `.env` หรือ environment ของ shell อย่างน้อย

1. `SUPABASE_SECRET_KEY` หรือ `SUPABASE_SERVICE_ROLE_KEY`
2. `SUPABASE_BOOTSTRAP_USER_PASSWORD`
3. `SUPABASE_BOOTSTRAP_SITE_CODE` (optional, default `BKK-SILOM-01`)
4. `SUPABASE_BOOTSTRAP_GOVERNANCE_SITE_CODE` หรือ `SUPABASE_SMOKE_GOVERNANCE_SITE_CODE` (optional, default `BKK-HQ-01`)
5. `SUPABASE_BOOTSTRAP_MARKET_SCOPE` (optional, default `th`)

script นี้จะ create หรือ update pilot personas ครบตาม shared manifest กลางของ repo โดยใช้ email pattern ที่ผูกกับ branch site code ปัจจุบัน และแยก governance site code ได้ชัดเจน

ถ้าต้องการ export packet ของ personas/claims ชุดเดียวกันออกมาเป็น JSON สำหรับแนบ provisioning หรือ sign-off packet ให้รัน

```bash
npm run supabase:print-auth-manifest
```

ถ้าต้องการเอาไปเขียนไฟล์ต่อทันที สามารถ redirect stdout ได้ เช่น `npm run supabase:print-auth-manifest > pilot-auth-manifest.json`

บน Supabase UI รุ่นใหม่ key ที่หาเจอง่ายสุดมักอยู่ที่ `Settings > API Keys` ในส่วน `Secret keys` และใช้แทน `service_role` ได้สำหรับ script ฝั่ง server/local แบบนี้

หลัง bootstrap แล้ว สามารถรัน smoke test แบบ sign-in จริงได้จาก repo นี้โดยตรง

```bash
npm run supabase:smoke-auth
```

script นี้จะ sign in เป็นทุก persona ที่อยู่ใน shared manifest กลางปัจจุบัน, ตรวจ `app_metadata`, เรียก helper RPC สำคัญ, และยืนยันว่า role/site/capability/review gates ยังตรงกับ contract ปัจจุบัน
โดย smoke จะ reuse shared manifest กลางเดียวกับ bootstrap เพื่อให้ email pattern และ claims ไม่ drift กันระหว่าง provisioning กับ validation

ถ้ามี `SUPABASE_SECRET_KEY` หรือ `SUPABASE_SERVICE_ROLE_KEY` อยู่ด้วย script จะ seed fixture ชั่วคราวสำหรับ `knowledge_packages`, `review_tasks`, `production_batches`, `operational_override_requests`, `training_verifications`, `station_certifications`, และ `dispatch_handover_events` แล้วตรวจ RLS row visibility ของ branch เทียบ governance เพิ่ม ก่อน cleanup fixture ทิ้งอัตโนมัติเมื่อจบ run

ถ้าต้องการเก็บผล smoke เป็น JSON report สำหรับ sign-off packet ให้ใช้ `--report-file=...` หรือกำหนด `SUPABASE_AUTH_SMOKE_REPORT_PATH` ใน env เช่น

```bash
npm run supabase:smoke-auth -- --report-file artifacts/auth-smoke-summary.json
```

ถ้าต้องการทดสอบ control-plane แบบมี live rows จริงเพิ่มอีกขั้น สามารถรัน

```bash
npm run supabase:smoke-control-plane
```

script นี้จะ sign in เป็น admin persona, เรียก `start_agent_workflow(...)`, advance workflow ตาม template `prompt_package_intake` จนครบ, review artifact ขั้นสุดท้าย, และยืนยันว่า `agent_workflows`, `agent_runs`, `agent_handoffs`, และ `agent_artifacts` อ่านกลับได้ผ่าน RLS

จากนั้น script เดียวกันจะ sign in เป็น branch manager persona เพื่อยืนยันเพิ่มว่า

1. start workflow ได้เฉพาะ `site_code` ของตัวเอง
2. มองไม่เห็น governance workflow ของ site อื่นผ่าน RLS
3. ถูก block จาก `queue_agent_run(...)` และ `review_agent_artifact(...)` เพราะไม่ใช่ governance role

ถ้าต้องการเก็บกวาด workflows/artifacts ที่เกิดจาก smoke test ชุดนี้ ให้ preview ก่อนด้วย

```bash
npm run supabase:cleanup-control-plane-smoke
```

และค่อยลบจริงเมื่อยืนยันแล้วด้วย

```bash
node scripts/cleanupSupabaseControlPlaneSmoke.mjs --apply
```

script นี้จะลบเฉพาะ `agent_workflows` ที่ `runtime_key` ขึ้นต้นด้วย `control-plane-smoke-` และจะ cascade ไปยัง runs/handoffs/artifacts ที่เกี่ยวข้องเท่านั้น

ถ้าต้องการลบ workflows ที่เริ่มจากปุ่ม `Start Live Workflow` ใน UI ด้วย ให้ preview ก่อนด้วย

```bash
npm run supabase:cleanup-control-plane-live
```

และค่อยลบจริงด้วย

```bash
node scripts/cleanupSupabaseControlPlaneLiveWorkflows.mjs --apply
```

script นี้จะลบเฉพาะ `agent_workflows` ที่ `workflow_code` ขึ้นต้นด้วย `AWF-LIVE-` และจะ cascade ไปยัง runs/handoffs/artifacts ที่เกี่ยวข้อง เหมาะกับการล้างกระดานหลัง demo หรือหลัง manual live-UAT

กติกาที่ต้องยึด

1. key names ต้องตรงกับ section 2 ทุกตัว
2. `workspace_audiences` ต้องสัมพันธ์กับ role จริง
3. `site_codes` ของ branch role ต้องไม่ว่าง
4. `market_scopes` ควรมีเมื่อ environment ใช้งาน label/origin logic
5. `employee_code` ควรไม่ว่างเพื่อให้ `resolve_actor(...)` กับ audit trail อ่านง่าย

## 5. SQL Smoke Checks

หลัง sign in ด้วย user ที่ bootstrap แล้ว ให้รัน query ต่อไปนี้ภายใต้ session ของ user คนนั้น

### 5.1 Claim Helper Baseline

```sql
select
  public.current_app_roles() as roles,
  public.current_workspace_audiences() as workspace_audiences,
  public.current_site_codes() as site_codes,
  public.resolve_actor('manual-bootstrap') as resolved_actor,
  public.is_release_authority() as is_release_authority,
  public.is_high_risk_release_authority() as is_high_risk_release_authority;
```

Expect

1. roles/audiences/site_codes ตรงกับ payload ที่ seed
2. `resolved_actor` ควรออกเป็น email หรือ uid ของ user จริง ไม่ใช่ fallback
3. `qa_release` ได้ `is_release_authority = true`
4. เฉพาะ `executive_owner` และ `admin` เท่านั้นที่ควรได้ `is_high_risk_release_authority = true`

### 5.2 Market Scope Helper

```sql
select
  public.current_market_scopes() as market_scopes,
  public.has_market_scope('th') as has_th_scope,
  public.has_market_scope('eu') as has_eu_scope;
```

Expect

1. user ที่มี `market_scopes = ['th']` ต้องได้ `has_th_scope = true`
2. ถ้าไม่ได้ seed `eu` ไว้ ต้องได้ `has_eu_scope = false`

### 5.3 Release Authority Gate

ใช้ release projection test row ที่มีอยู่ใน environment แล้วเรียก RPC ภายใต้ persona ต่างกัน

```sql
select public.activate_release_projection('<projection-id>', 'bootstrap-smoke', false);
```

Expect

1. `qa_release` หรือ `admin` เรียกได้ ถ้า projection/status ถูกต้อง
2. `food_science` หรือ `branch_manager` ต้องโดน block ด้วย release-authority guard

### 5.4 Rollback Authority Gate

```sql
select public.rollback_release_projection('<active-projection-id>', 'bootstrap-smoke');
```

Expect

1. `qa_release` หรือ `admin` เท่านั้นที่เรียกผ่าน
2. non-release role ต้อง fail ก่อนแตะ state

### 5.5 Dispatch Capability Gate

```sql
select
  public.can_record_dispatch_handover_for_site('BKK-SILOM-01') as can_dispatch_home_site,
  public.can_record_dispatch_handover_for_site('BKK-RAMA9-02') as can_dispatch_other_site;
```

Expect

1. `branch_operator` หรือ `branch_manager` ที่ไม่มี capability `dispatch.handover` ต้องได้ `can_dispatch_home_site = false`
2. persona เดิมที่มี capability `dispatch.handover` ต้องได้ `can_dispatch_home_site = true` และ `can_dispatch_other_site = false`
3. governance roles เช่น `central_operator`, `qa_release`, `admin` ต้องผ่าน helper นี้ได้แม้ไม่ได้พึ่ง `site_codes` หรือ capability

## 6. Frontend Smoke Checks

### 6.1 AIAgentControlTab Session Flow

1. เปิดแอปด้วย `.env` ที่ชี้ Supabase จริง
2. เข้าแท็บ `AI Agents & Control Plane`
3. sign in ด้วย persona `qa_release` หรือ `admin`
4. ยืนยันว่า UI เปลี่ยนจาก auth-required ไปเป็น ready และ sign out ได้

flow นี้สอดคล้องกับ tests ใน [src/components/tabs/AIAgentControlTab.auth.test.tsx](src/components/tabs/AIAgentControlTab.auth.test.tsx)

### 6.2 Claim Parsing Contract

frontend parser อยู่ใน [src/data/accessControl.ts](src/data/accessControl.ts#L113)

manual check ขั้นต่ำ

1. `branch_manager` ต้อง parse site access และ branch audience ได้
2. `qa_release` ต้อง parse release authority ได้
3. `food_science` ต้อง parse vendor/COA verification authority ได้ตาม helper ใน [src/data/accessControl.ts](src/data/accessControl.ts#L211)

### 6.3 Runtime Surface Check หลัง sign in

เมื่อ Supabase มี active release projections แล้ว ให้เช็กว่า surfaces ต่อไปนี้อ่าน live snapshot ได้

1. Master Sauce reference layer
2. Master Sauce production manual
3. AI SOP reference layer
4. Lab Analysis yield standards
5. Dashboard / Reports sales reference layer
6. Ingredient taxonomy reference layer

ทุก surface ต้องยัง fallback ได้ถ้า release snapshot ไม่มีหรือ invalid

## 7. Sign-Off Checklist

ถือว่า auth bootstrap ผ่านเมื่อครบทุกข้อ

1. app ใช้ Supabase config จาก `.env` ได้จริง
2. personas ที่ rollout ต้องใช้จริงถูก create/update พร้อม `app_metadata` ถูกต้อง และอย่างน้อย critical smoke subset ผ่านครบ
3. helper functions อ่าน claims ได้ตรงกับ payload ที่ seed
4. release authority gates block/pass ถูก role
5. market scope helper อ่านค่าได้จริง
6. dispatch handover capability gate block/pass ถูก role และ site
7. AIAgentControlTab sign in / sign out กับ Supabase session ทำงาน
8. frontend claim parser ไม่ drift จาก claim contract ใน DB/docs
9. auth manifest packet ที่ export จาก repo ตรงกับ users ที่ bootstrap จริง
10. เมื่อมี admin key, live RLS rehearsal ของ knowledge/review/batch/override rows pass และ cleanup fixture สำเร็จ
11. ถ้าใช้ report path, ได้ JSON summary สำหรับแนบ evidence packet กลับมาครบ

## 8. Residual Gaps หลังจบ runbook นี้

1. runbook นี้ยังไม่สร้าง custom access token hook ให้โดยตรง เพราะขึ้นกับการตั้งค่า Supabase project จริงนอก repo
2. การ provision user และ update `app_metadata` จาก repo ทำได้แล้ว แต่ยังต้องมี admin key ของ Supabase project จริงและ environment variables ที่ถูกต้อง
3. live RLS rehearsal สำหรับ rollback, phase-2, และ phase-2b ต้องทำต่อแยกจาก bootstrap pack นี้
4. automated end-to-end auth test กับ Supabase จริงยังไม่มีใน repo ตอนนี้

ถ้า rollout ติดที่ bootstrap, sign in, claims, หรือ RLS boundary ให้ใช้ [docs/PILOT_ROLLOUT_TROUBLESHOOTING_TH.md](docs/PILOT_ROLLOUT_TROUBLESHOOTING_TH.md) เป็น symptom-to-action index ก่อน แล้วค่อยย้อนกลับมาที่เอกสารนี้เพื่อทำ step canonical ของ auth bootstrap ต่อ

## 9. Files ที่เกี่ยวข้อง

1. [docs/KNOWLEDGE_AUTH_RLS_MODEL_TH.md](docs/KNOWLEDGE_AUTH_RLS_MODEL_TH.md)
2. [supabase/migrations/20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql](supabase/migrations/20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql)
3. [supabase/migrations/20260404162000_franchise_execution_phase2b_rpcs_and_rls.sql](supabase/migrations/20260404162000_franchise_execution_phase2b_rpcs_and_rls.sql)
4. [src/data/accessControl.ts](src/data/accessControl.ts)
5. [src/components/tabs/AIAgentControlTab.auth.test.tsx](src/components/tabs/AIAgentControlTab.auth.test.tsx)
6. [.env.example](.env.example)
7. [scripts/lib/pilotAuthPersonas.mjs](scripts/lib/pilotAuthPersonas.mjs)