# ตารางสิทธิ์ Auth Claim Matrix สำหรับ Pilot สาขาแรก ประเทศไทย

เอกสารนี้ใช้ตรึง JWT claim contract ที่ pilot รอบแรกต้องใช้จริง โดยถือว่าความปลอดภัยของระบบอยู่ที่ claims + RLS + guarded RPC ไม่ใช่ UI state เพียงอย่างเดียว

## 1. Claim Keys ที่ใช้ใน pilot

| Claim path | Required | ตัวอย่าง | ใช้กับอะไร |
| --- | --- | --- | --- |
| `app_metadata.roles` | yes | `['branch_manager']` | บอก app role หลัก |
| `app_metadata.workspace_audiences` | yes | `['branch']` | บอกว่า UI เปิด audience อะไรได้ |
| `app_metadata.site_codes` | branch/ops | `['BKK-SILOM-01']` | จำกัด site-scoped reads/writes |
| `app_metadata.capabilities` | conditional | `['dispatch.handover']` | แตกสิทธิ์เฉพาะงาน |
| `app_metadata.market_scopes` | yes | `['th']` | จำกัด policy/label context |
| `app_metadata.employee_code` | recommended | `EMP-1042` | audit และ trace actor |

## 2. Matrix หลัก

| Persona | `roles` | `workspace_audiences` | `site_codes` | `capabilities` | `market_scopes` | UI scope | Critical RPCs |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Branch Operator | `branch_operator` | `branch` | `BKK-SILOM-01` | `dispatch.handover`, `environmental.record` ตาม policy pilot ปัจจุบัน | `th` | branch runtime only | `record_dispatch_handover(...)` |
| Branch Manager | `branch_manager` | `branch` | `BKK-SILOM-01` | `override.approve_site`, `training.verify`, `station.certify`, `dispatch.handover`, `sensory.record`, `environmental.record`, `capa.manage` ตาม policy pilot ปัจจุบัน | `th` | branch runtime + site controls | `append_batch_disposition(...)`, `request_operational_override(...)`, `approve_operational_override_request(...)`, `record_training_verification(...)`, `issue_station_certification(...)`, `authorize_station_login(...)`, `record_dispatch_handover(...)` |
| Central Operator | `central_operator` | `central` | `BKK-HQ-01`, `BKK-SILOM-01` | ตาม policy งานจริง | `th` | central ops surfaces | `append_batch_disposition(...)`, `request_operational_override(...)`, `approve_operational_override_request(...)`, `record_dispatch_handover(...)` |
| Knowledge Curator | `knowledge_curator` | `central` | `BKK-HQ-01` หรือว่างตาม audit policy | none by default | `th` | governance only | `submit_review_task_decision(...)`, `sync_package_status_from_review_tasks(...)` |
| Food Science | `food_science` | `central` | `BKK-HQ-01` | none by default | `th` | governance + quality/compliance | `submit_review_task_decision(...)`, `set_vendor_approval_status(...)`, `record_supplier_coa(...)`, `verify_supplier_coa(...)` |
| Operations | `operations` | `central` | `BKK-HQ-01`, `BKK-SILOM-01` | none by default | `th` | governance + operational review | `submit_review_task_decision(...)`, `approve_operational_override_request(...)` |
| Finance | `finance` | `central` | `BKK-HQ-01` | none by default | `th` | governance + commercial review | `submit_review_task_decision(...)`, `set_vendor_approval_status(...)` |
| QA Release | `qa_release` | `central` | `BKK-HQ-01`, `BKK-SILOM-01` | none by default | `th` | release gate + audit | `submit_review_task_decision(...)`, `activate_release_projection(...)`, `append_batch_disposition(...)`, `set_vendor_approval_status(...)`, `verify_supplier_coa(...)` |
| Executive Owner | `executive_owner` | `central` | `BKK-HQ-01` | none by default | `th` | escalation only | `activate_release_projection(...)`, `submit_review_task_decision(...)`, `approve_operational_override_request(...)` เมื่อ escalate |
| Admin | `admin` | `central` เป็นค่าเริ่มต้น, `branch` ใช้เฉพาะ break-glass | `BKK-HQ-01`, `BKK-SILOM-01` | ตาม emergency path | `th` | emergency only | guarded RPC ทุกตัวเมื่ออยู่ใน emergency path |

## 3. Runtime/Data Scope ต่อ persona

### 3.1 Branch Operator

อ่านได้:

1. active `release_projections`
2. site-scoped batch/evidence ของ `BKK-SILOM-01`
3. runtime bundles ที่ active แล้วเท่านั้น

ห้ามเห็น:

1. draft `knowledge_packages`
2. reviewer notes
3. cross-site workflow หรือ batch data

### 3.2 Branch Manager

อ่าน/เขียนได้:

1. site-scoped events ของ `BKK-SILOM-01`
2. override, training, station, dispatch flows ที่ policy เปิดให้
3. batch disposition ของ site ตัวเอง

ห้ามทำ:

1. activate release projection ระดับระบบ
2. เขียน governance tables ตรงโดยไม่ผ่าน RPC

### 3.3 Governance personas

knowledge curator, food science, operations, finance, qa_release, executive_owner, และ admin เป็น central/governance personas ที่ใช้กับ HQ flows เป็นหลัก โดย:

1. เห็น governance truth และ cross-site evidence ตาม role
2. ใช้ guarded RPC สำหรับ transition สำคัญ
3. ไม่ใช้เป็น branch routine identity

## 4. Table Families ที่ต้องเข้าถึงใน pilot

| Table family | Personas หลัก |
| --- | --- |
| active `release_projections` | authenticated pilot roles ทุกตัว |
| `knowledge_packages`, `knowledge_documents`, `review_tasks` | governance personas |
| `production_batches`, `batch_measurements`, `batch_dispositions` | branch personas ตาม site + governance personas |
| `operational_override_requests` | branch manager site owner + governance personas |
| `training_verifications`, `station_certifications` | branch manager/site trainer path + governance personas |
| `dispatch_handover_events` | branch personas ที่มี capability `dispatch.handover` + governance personas |
| `approved_vendors`, `supplier_coa_records` | food science, finance, qa_release, executive_owner, admin |
| `agent_workflows`, `agent_runs`, `agent_handoffs`, `agent_artifacts` | governance personas และ site-scoped requester paths ตาม policy |

## 5. Rules ที่ห้ามละเมิด

1. `workspaceAudience` เป็น UX state ไม่ใช่ security boundary
2. branch persona ห้ามได้ `central` audience โดยปริยาย
3. branch `site_codes` ต้องเป็น single-site ใน pilot นี้
4. `market_scopes` ของ pilot นี้ต้องเป็น `th` เท่านั้น
5. admin ไม่ใช้แทน branch identity ในงาน routine
6. client ห้ามเขียน business หรือ governance tables ตรงเมื่อมี RPC ที่เป็น canonical path อยู่แล้ว

## 6. Example Payloads

### 6.1 Branch Manager

```json
{
  "app_metadata": {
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
    "employee_code": "EMP-BR-0001"
  }
}
```

### 6.2 QA Release

```json
{
  "app_metadata": {
    "roles": ["qa_release"],
    "workspace_audiences": ["central"],
    "site_codes": ["BKK-HQ-01", "BKK-SILOM-01"],
    "capabilities": [],
    "market_scopes": ["th"],
    "employee_code": "EMP-HQ-QA-0001"
  }
}
```

## 7. Implementation Notes สำหรับ Week 1

1. auth provisioning ต้องสร้าง personas ที่ตรงกับ matrix นี้ใน lower environment ก่อน Week 2 จบ
2. frontend access model ต้อง normalize payload ให้ตรงกับ helper ใน [src/data/accessControl.ts](src/data/accessControl.ts)
3. RLS และ `security definer` RPCs ต้องใช้ matrix นี้เป็น baseline ไม่ใช่ derive จาก UI state
4. bootstrap และ smoke scripts ควร import shared manifest กลางเดียวกันจาก `scripts/lib/pilotAuthPersonas.mjs` เพื่อไม่ให้ claims drift ระหว่าง docs, provision, และ validation

## 8. Related Files

1. [docs/PILOT_SCOPE_SHEET_TH.md](docs/PILOT_SCOPE_SHEET_TH.md)
2. [docs/KNOWLEDGE_AUTH_RLS_MODEL_TH.md](docs/KNOWLEDGE_AUTH_RLS_MODEL_TH.md)
3. [src/data/accessControl.ts](src/data/accessControl.ts)
4. [docs/FRANCHISE_EXECUTION_PHASE2B_BACKLOG_CUT_LIST_TH.md](docs/FRANCHISE_EXECUTION_PHASE2B_BACKLOG_CUT_LIST_TH.md)