# Blueprint ระบบ Knowledge Package และ Approval Flow

เอกสารนี้กำหนดแบบร่างเชิงสถาปัตยกรรมสำหรับระบบที่รับความรู้เชิงวิทยาศาสตร์อาหารจาก AI หรือผู้เชี่ยวชาญ แล้วแปลงให้เป็น manual และ operations package ที่ตรวจสอบ อนุมัติ และปล่อยใช้งานได้จริง โดยยังคงยึด runtime ของระบบปัจจุบันเป็นเป้าหมายปลายทาง ไม่ให้ AI หรือ draft content เขียนทับข้อมูล production โดยตรง

## 1. เป้าหมายของระบบ

1. รับ knowledge package จากหลายแหล่ง เช่น AI draft, เอกสาร lab, SOP จากผู้เชี่ยวชาญ, หรือการแก้ไขโดยทีมมนุษย์
2. แยกชัดเจนระหว่าง draft knowledge, reviewed package, และ released runtime bundle
3. ให้ทุกการปล่อยใช้งานต้องผ่าน review ทางวิทยาศาสตร์อาหาร, operations, และต้นทุนก่อนเสมอ
4. ใช้ bundle runtime ปัจจุบันเป็น projection target ได้แก่ `principles`, `modules`, และ `branchMenus`
5. ป้องกันไม่ให้ AI content ไปแตะ red zone โดยอัตโนมัติ เช่น `CP_DATABASE`, `ASSEMBLY_PHASES`, `yieldStandards`, และต้นทุนวัตถุดิบ

## 2. Non-goals

สิ่งที่เอกสารนี้ยังไม่ตั้งใจทำในเฟสแรก:

- ไม่ให้ AI แก้สูตร production หรือ yield standard โดยตรง
- ไม่แทนที่ local popup overrides ที่ใช้แก้งานเฉพาะหน้าใน browser
- ไม่บังคับ normalize ทุก array ย่อยเป็นตารางแยกทันที ถ้ายังไม่จำเป็นต่อ analytics
- ไม่ออกแบบ workflow editor UI ละเอียดระดับหน้าจอในเอกสารนี้

## 3. Design Principles

### 3.1 AI เป็นผู้เสนอ ไม่ใช่ผู้ปล่อยใช้งาน

AI ทำหน้าที่สร้าง draft, สรุป claim, และจัดแพ็กเอกสารได้ แต่สิทธิ์ปล่อยใช้งานต้องอยู่กับมนุษย์เสมอ

### 3.2 Approved ไม่เท่ากับ Released

แพ็กเกจที่ review ผ่านแล้วควรอยู่สถานะ `approved` ก่อน และต้องผ่าน release gate อีกรอบเพื่อสร้าง runtime projection ที่ใช้งานจริง

### 3.3 Runtime ใช้ Projection เท่านั้น

สิ่งที่หน้าแอปอ่านจริงควรมาจาก projection snapshot ที่ frozen แล้ว ไม่ใช่จาก draft tables โดยตรง

### 3.4 Red Zone ต้องมี Explicit Change Request

ถ้า package ใดมีผลต่อ `CP_DATABASE`, `yieldStandards`, `ASSEMBLY_PHASES`, หรือ `ingredientsData.costPerUse` ต้องไม่ merge อัตโนมัติ แต่ต้องสร้าง change request แยกและรอ sign-off เพิ่ม

### 3.5 เก็บ Version และ Audit Trail ทุกครั้ง

ทุก package, review, projection, และ rollback ต้อง trace ย้อนกลับได้ว่าใครสร้าง ใครแก้ ใครอนุมัติ และอ้างอิงหลักฐานอะไร

## 4. ภาพรวมสถาปัตยกรรม 3 ชั้น

```text
AI / Expert Inputs
    -> Knowledge Package Layer
    -> Review & Approval Layer
    -> Runtime Projection Layer
    -> Current App Runtime
       - principles
       - modules
       - branchMenus
       - local overrides (client-side)
```

### 4.1 Knowledge Package Layer

เก็บต้นฉบับ, ส่วนย่อยของเอกสาร, scientific claims, module เชิงปฏิบัติการ, yield model, และ metadata ว่าแพ็กนี้มาจากไหน

### 4.2 Review & Approval Layer

เก็บงาน review, checklist, blocking issue, การตีกลับ, และ approval decision ของแต่ละสายงาน

### 4.3 Runtime Projection Layer

สร้าง snapshot ที่พร้อมให้แอปใช้งานจริง โดยแมปลง shape ปัจจุบันของ production manual bundle และแยกจาก draft อย่างเด็ดขาด

## 5. Logical Schema ที่แนะนำ

เฟสแรกควรออกแบบเป็น relational shell + structured JSON payload เพื่อให้เดินเร็วและแมปกับ TypeScript runtime ปัจจุบันได้ตรง

### 5.1 Enums หลัก

| Enum | ค่าแนะนำ |
| --- | --- |
| `package_status` | `ai_draft`, `human_edited`, `in_review`, `approved`, `released`, `rejected`, `archived` |
| `source_channel` | `ai_generated`, `human_authored`, `lab_import`, `legacy_manual`, `hybrid` |
| `document_type` | `science`, `process`, `branch`, `yield`, `costing`, `lab`, `qa` |
| `review_role` | `knowledge_curator`, `food_science`, `operations`, `finance`, `qa_release`, `executive_owner` |
| `review_decision` | `pending`, `approved`, `changes_requested`, `rejected` |
| `risk_level` | `low`, `medium`, `high`, `red_zone` |
| `projection_scope` | `reference_only`, `runtime_manual`, `guarded_master_data_change` |
| `release_status` | `pending_release`, `active`, `superseded`, `rolled_back` |

### 5.2 ตาราง `package_families`

ใช้แทน “family” ขององค์ความรู้ เช่น CP-02, Premium Crispy Pork, หรือ Massaman Beef Line

| Field | Type | ความหมาย |
| --- | --- | --- |
| `id` | uuid | primary key |
| `family_code` | text unique | เช่น `PF-CP-02` |
| `canonical_name` | text | ชื่อหลักของ family |
| `domain_type` | text | เช่น `curry_paste`, `menu_family`, `master_sauce`, `protein_line` |
| `linked_paste_ids` | text[] | paste IDs ที่เกี่ยวข้อง เช่น `CP-02` |
| `linked_menu_ids` | text[] | menu IDs ที่ปลายทางจะใช้ package นี้ |
| `active_package_id` | uuid nullable | package เวอร์ชันที่ active ล่าสุด |
| `owner_role` | text | หน่วยงานเจ้าของ domain |
| `created_at` | timestamptz | เวลาเริ่มต้น |
| `updated_at` | timestamptz | เวลาแก้ล่าสุด |

### 5.3 ตาราง `knowledge_packages`

นี่คือหน่วยหลักของการ review และ release หนึ่งรอบ

| Field | Type | ความหมาย |
| --- | --- | --- |
| `id` | uuid | primary key |
| `family_id` | uuid fk | อ้างถึง `package_families` |
| `version_label` | text | เช่น `2026.04-R1` |
| `title` | text | ชื่อ package |
| `objective` | text | ปัญหาที่แพ็กนี้ตั้งใจแก้ |
| `source_channel` | enum | ที่มาของ package |
| `package_status` | enum | source of truth เดียวของ lifecycle ระดับ package ว่า package อยู่ขั้นไหนในกระบวนการ |
| `risk_level` | enum | gate อิสระที่ set ตั้งแต่ intake และใช้บล็อก transition บางชนิด โดยเฉพาะ red-zone flow |
| `risk_flags_json` | jsonb nullable | รายการเหตุผลที่ทำให้ติด risk gate เช่น yield, assembly, cost, HACCP, core recipe |
| `change_summary` | text | สรุปว่ารอบนี้เปลี่ยนอะไร |
| `created_by` | text | ผู้สร้าง package |
| `human_owner` | text | owner ฝั่งมนุษย์ที่รับผิดชอบ |
| `supersedes_package_id` | uuid nullable | เวอร์ชันที่ถูกแทนที่ |
| `created_at` | timestamptz | เวลาเริ่มต้น |
| `updated_at` | timestamptz | เวลาแก้ล่าสุด |

ข้อแนะนำเชิง implementation:

- บังคับ unique `(family_id, version_label)`
- `package_status` เป็น single source of truth ระดับ package และต้องถูกเขียนผ่าน orchestration layer เท่านั้น
- `review_tasks.decision` เป็น input เท่านั้น ต้องถูกรวมแบบ AND logic เพื่อผลัก `package_status` ไปข้างหน้า ถอยกลับ หรือ reject
- `risk_level` ถูก set ตั้งแต่ intake และเป็น independent gate ที่ block transition เฉพาะบางชนิด ไม่ได้ derive จาก review
- package ที่ `package_status = released` ไม่ควรถูกแก้เนื้อหา แต่ให้สร้าง package ใหม่แทน

### 5.4 ตาราง `knowledge_documents`

เก็บเอกสารต้นทางที่ประกอบกันเป็น package เช่น PK01, PK02, PK03

| Field | Type | ความหมาย |
| --- | --- | --- |
| `id` | uuid | primary key |
| `package_id` | uuid fk | อ้างถึง package |
| `doc_code` | text | เช่น `PK01`, `PK02`, `PK03` |
| `document_type` | enum | ประเภทเอกสาร |
| `title` | text | ชื่อเอกสาร |
| `source_uri` | text nullable | path หรือ URI ของไฟล์ต้นฉบับ |
| `source_checksum` | text nullable | checksum ของไฟล์ต้นฉบับ |
| `language` | text | ภาษาเอกสาร |
| `version_note` | text nullable | หมายเหตุเวอร์ชัน |
| `metadata` | jsonb | field เสริม เช่น file size, imported from, tags |

### 5.5 ตาราง `document_sections`

ใช้แตกเอกสารต้นทางออกเป็นส่วนย่อยที่ review และ map ต่อได้ง่าย

| Field | Type | ความหมาย |
| --- | --- | --- |
| `id` | uuid | primary key |
| `document_id` | uuid fk | อ้างถึง document |
| `section_key` | text | key แบบ stable เช่น `cp02-acid-balance` |
| `heading` | text | หัวข้อ |
| `body_md` | text | markdown text ที่ผ่านการ normalize |
| `structured_payload` | jsonb nullable | payload ที่ parse แล้ว เช่น ตาราง, list, matrix |
| `sort_order` | integer | ลำดับในเอกสาร |

### 5.6 ตาราง `scientific_claims`

จุดนี้สำคัญเพราะช่วยแยก “ข้อความอธิบาย” ออกจาก “ข้ออ้างทางวิทยาศาสตร์ที่ต้องรับรอง”

| Field | Type | ความหมาย |
| --- | --- | --- |
| `id` | uuid | primary key |
| `section_id` | uuid fk | อ้างถึง section |
| `claim_type` | text | เช่น `mechanism`, `ccp`, `shelf_life`, `yield_assumption` |
| `statement` | text | claim หลัก |
| `evidence_level` | text | เช่น `draft`, `internal_lab`, `validated`, `legacy_known_good` |
| `evidence_refs` | jsonb | รายการ reference หรือ lab note |
| `operational_impact` | text | ถ้า claim นี้ผิดจะกระทบ operation อย่างไร |
| `ccp_impact` | text nullable | ผลกระทบต่อ food safety / HACCP |
| `risk_if_wrong` | text | ความเสี่ยงหาก claim ผิด |
| `claim_review_decision` | enum | สถานะการรับรอง claim ระดับ claim โดยไม่ใช่ runtime decision field |

### 5.7 ตาราง `operational_modules`

นี่คือชั้นที่ควรแมปตรงกับ `ProductionManualModule` ของ runtime ปัจจุบันมากที่สุด

| Field | Type | ความหมาย |
| --- | --- | --- |
| `id` | uuid | primary key |
| `package_id` | uuid fk | อ้างถึง package |
| `module_code` | text | เช่น `เอกสาร 1`, `เอกสาร 2`, `เอกสาร 3` |
| `audience` | text | `central` หรือ `branch` |
| `source_document_id` | uuid nullable | เอกสารต้นทางที่ module นี้เกิดจาก |
| `title` | text | ชื่อ module |
| `subtitle` | text nullable | ข้อความรอง |
| `linked_paste_ids` | text[] | paste IDs ที่เกี่ยวข้อง |
| `workflow_group` | text nullable | เช่น `upstream_parallel`, `assembly_output` |
| `projection_scope` | enum | ว่า module นี้ปล่อยได้ระดับไหน |
| `payload_json` | jsonb | เก็บโครงสร้างที่ตรงกับ runtime เช่น ingredients, sopSteps, troubleshooting |
| `sort_order` | integer | ลำดับการแสดงผล |

ข้อแนะนำเชิง implementation:

- ให้ `payload_json` ใช้โครงเดียวกับ `ProductionManualModule` เพื่อแปลงลง runtime ได้โดยไม่ต้องเขียน mapper ซับซ้อนเกินจำเป็น
- `audience = branch` ควรใช้เฉพาะ module ที่ branch เห็นได้จริง ไม่ใช่เอา central SOP ทั้งก้อนลงไป

### 5.8 ตาราง `branch_playbooks`

ใช้แทน output ฝั่ง branch ที่แมปกับ `BranchMenuManual` โดยตรง

| Field | Type | ความหมาย |
| --- | --- | --- |
| `id` | uuid | primary key |
| `package_id` | uuid fk | อ้างถึง package |
| `menu_code` | text | key ของเมนูปลายทาง |
| `menu_name` | text | ชื่อเมนู |
| `paste_id` | text | paste หลักที่ playbook นี้อิงอยู่ |
| `projection_scope` | enum | ขอบเขตการปล่อย |
| `payload_json` | jsonb | เก็บ fields ที่ตรงกับ `BranchMenuManual` |
| `sort_order` | integer | ลำดับแสดงผล |

### 5.9 ตาราง `yield_models`

ใช้แยกเรื่อง yield และต้นทุนออกจาก prose เพื่อให้ finance review ทำงานได้จริง

| Field | Type | ความหมาย |
| --- | --- | --- |
| `id` | uuid | primary key |
| `package_id` | uuid fk | อ้างถึง package |
| `scope_type` | text | เช่น `paste_batch`, `master_sauce_batch`, `menu_portion` |
| `scope_key` | text | key อ้างอิงขอบเขต เช่น `CP-02-10KG` |
| `raw_weight_g` | numeric nullable | น้ำหนักตั้งต้น |
| `yield_index` | numeric nullable | อัตรา yield |
| `net_yield_g` | numeric nullable | น้ำหนักสุทธิ |
| `true_cost_inputs` | jsonb | รายการ assumption ฝั่งต้นทุน |
| `gp_sensitivity` | jsonb nullable | sensitivity analysis ถ้ามี |
| `assumptions_md` | text | คำอธิบายสมมติฐาน |
| `linked_standard_key` | text nullable | ถ้าอ้าง `yieldStandards` ให้ระบุ key |

### 5.10 ตาราง `review_tasks`

ใช้ขับ workflow อนุมัติจริง ไม่ให้ status เป็นแค่ label ลอย ๆ

| Field | Type | ความหมาย |
| --- | --- | --- |
| `id` | uuid | primary key |
| `package_id` | uuid fk | อ้างถึง package |
| `stage` | text | เช่น `curation`, `science`, `operations`, `finance`, `release` |
| `review_role` | enum | บทบาทของผู้ตรวจ |
| `assignee` | text nullable | ผู้รับผิดชอบ |
| `checklist_json` | jsonb | checklist ที่ต้องผ่าน |
| `decision` | enum | input-only field ของ reviewer แต่ละมิติ โดย runtime ไม่มีสิทธิ์อ่านตรง |
| `blocking_issues` | jsonb | issue ที่ยัง block |
| `review_notes` | text nullable | หมายเหตุการ review |
| `completed_at` | timestamptz nullable | วันจบ task |

ข้อแนะนำเชิง implementation:

- สำหรับ standard release path ให้มีอย่างน้อย 3 rows ต่อ package คือ `science`, `operations`, `finance`
- orchestration layer ต้องรวม `decision` ทั้ง 3 rows ด้วย AND logic ก่อนค่อยอัปเดต `knowledge_packages.package_status`
- ถ้ามี code path ไหนให้ runtime branch ตาม `review_tasks.decision` ตรง ๆ ให้ถือว่าเป็น defect

### 5.11 ตาราง `release_projections`

นี่คือ entity ที่ runtime ควรอ่านจริงในอนาคต ไม่ใช่ตัว package โดยตรง

| Field | Type | ความหมาย |
| --- | --- | --- |
| `id` | uuid | primary key |
| `package_id` | uuid fk | อ้างถึง package ต้นทาง |
| `runtime_key` | text | key ที่ runtime ใช้อ่าน เช่น `CP-02` |
| `bundle_type` | text | เช่น `production_manual_bundle` |
| `projection_scope` | enum | ขอบเขตการปล่อย |
| `bundle_snapshot` | jsonb | snapshot ที่ frozen แล้ว |
| `release_status` | enum | field เดียวที่ runtime มีสิทธิ์ใช้ตัดสินใจว่า projection ไหน live อยู่จริง |
| `released_by` | text nullable | ผู้ปล่อยใช้งาน |
| `released_at` | timestamptz nullable | เวลา release |
| `supersedes_projection_id` | uuid nullable | อ้าง projection เก่า |
| `rollback_projection_id` | uuid nullable | ถ้าถูก rollback ให้เก็บลิงก์ไว้ |

ข้อแนะนำเชิง implementation:

- runtime ต้องอ่านเฉพาะ row ที่ `release_status = active`
- ต้องมี DB constraint ที่บังคับว่า 1 `runtime_key` มี `active` projection ได้ไม่เกิน 1 row เสมอ
- ห้ามพึ่ง application logic อย่างเดียวสำหรับกติกานี้

### 5.12 ตาราง `audit_events`

ถ้าต้อง trace ให้ครบ ควรมี audit table กลางตั้งแต่แรก

| Field | Type | ความหมาย |
| --- | --- | --- |
| `id` | uuid | primary key |
| `entity_type` | text | เช่น `package`, `review_task`, `projection` |
| `entity_id` | uuid | entity ที่เกี่ยวข้อง |
| `event_type` | text | เช่น `created`, `edited`, `submitted`, `approved`, `released`, `rolled_back` |
| `actor` | text | ใครทำ |
| `payload_json` | jsonb | รายละเอียดที่เปลี่ยน |
| `created_at` | timestamptz | เวลาเกิด event |

## 6. ความสัมพันธ์ของข้อมูล

```text
package_family 1 -> N knowledge_packages
knowledge_package 1 -> N knowledge_documents
knowledge_document 1 -> N document_sections
document_section 1 -> N scientific_claims
knowledge_package 1 -> N operational_modules
knowledge_package 1 -> N branch_playbooks
knowledge_package 1 -> N yield_models
knowledge_package 1 -> N review_tasks
knowledge_package 1 -> N release_projections
```

หลักการสำคัญคือ package เดียวสามารถมีหลาย document, หลาย module, หลาย branch playbook ได้ แต่ runtime จะอ่านจาก projection ตัวที่ `released` และ active เท่านั้น

### 6.1 Architecture Overview Diagram

```mermaid
flowchart TD
  subgraph IN[inputs]
    AI[AI draft\ngenerated]
    HU[human\nauthored / edited]
    LAB[lab import\nfile / checksum]
    PRO[promote\nlocal override]
  end

  subgraph KP[knowledge package layer]
    KI[knowledge inbox\nassign · family · risk_level]
    PW[package workspace\nclaims · modules · yield · diff]
    RZD[red-zone detector\nCP_DB · yield · assembly]
    KDB[(knowledge_packages\npackage_families\nknowledge_documents\nscientific_claims\nyield_models)]
    AI --> KI
    HU --> KI
    LAB --> KI
    PRO --> KI
    KI --> PW --> RZD
    KI --> KDB
    PW --> KDB
    RZD --> KDB
  end

  subgraph RV[review & approval layer]
    G0[gate 0\ncompleteness]
    G1[gate 1\nfood science]
    G2[gate 2\noperations]
    G3[gate 3\nfinance / yield]
    AP[package_status = approved]
    KDB --> G0 --> G1 --> G2 --> G3 --> AP
  end

  subgraph RP[runtime projection layer]
    G4[gate 4\nrelease center · diff]
    SNAP[bundle_snapshot (frozen)\nrelease_status = active]
    RB[rollback\nprevious projection restored]
    AP --> G4 --> SNAP
    SNAP --> RB
  end

  subgraph RT[app runtime]
    P[principles\nfrom approved claims]
    M[modules\nfrom operational_modules]
    B[branchMenus\nfrom branch_playbooks]
    LO[local overrides\noverlay · not source]
    SNAP --> P
    SNAP --> M
    SNAP --> B
    LO -. promote to draft .-> KI
  end
```

### 6.2 Status Ownership and Flow Diagram

```mermaid
flowchart TB
  subgraph PK["knowledge_packages.package_status · source of truth for package lifecycle"]
    AID[ai_draft\nneeds owner]
    HE[human_edited\ncurator done]
    IR[in_review\n3 gates active]
    AP[approved\ngate 4 pending]
    RL[released\nimmutable after]
    RJ[rejected]
    AR[archived]
    AID --> HE --> IR
    IR -->|all review tasks approved| AP
    IR -->|changes_requested| HE
    IR -->|rejected| RJ
    AP -->|release activated| RL
    RL -->|superseded| AR
  end

  subgraph RVT["review_tasks.decision · derived input only"]
    RS[science\npending / approved / changes_requested / rejected]
    RO[ops\npending / approved / changes_requested / rejected]
    RF[finance\npending / approved / changes_requested / rejected]
    RC{{AND logic across 3 rows}}
    RS --> RC
    RO --> RC
    RF --> RC
  end

  subgraph RK["knowledge_packages.risk_level · independent gate"]
    LM[low / medium\nnormal release flow]
    HI[high\nexecutive sign-off]
    RZ[red_zone\nexplicit CR · separate flow]
  end

  subgraph REL["release_projections.release_status · the only field runtime reads"]
    PR[pending_release]
    AC[active]
    SU[superseded]
    RB2[rolled_back]
    PR --> AC --> SU
    AC --> RB2
  end

  RC -->|all approved| AP
  LM -->|allows standard release| RL
  HI -->|needs sign-off before release| RL
  RZ -. blocks standard release .-> AP
  RL -. activates single live projection .-> AC
  AC --> RUNTIME[runtime reads this only]
```

### 6.3 กติกาที่ 2 diagrams นี้ enforce

1. `knowledge_packages.package_status` เป็นเจ้าของ lifecycle ของ knowledge package ว่าอยู่ขั้นไหนในกระบวนการ
2. `review_tasks.decision` เป็น input เท่านั้น ไม่ใช่ output และ runtime ไม่มีสิทธิ์อ่านตรง
3. `knowledge_packages.risk_level` เป็น independent gate ที่ set ตั้งแต่ intake และบล็อก transition เฉพาะบางอย่างโดยตรง โดยเฉพาะ `red_zone`
4. `release_projections.release_status = active` คือ field เดียวที่ runtime มีสิทธิ์อ่านเพื่อเลือก live projection
5. ต้องมีได้แค่ 1 active projection ต่อ `runtime_key` เสมอ และกติกานี้ต้องบังคับใน DB ไม่ใช่แค่ใน application logic
6. ถ้ามี code path ไหนที่ runtime branch ตาม `review_tasks.decision`, review dimension ใด ๆ, หรือ `risk_level` โดยตรง ให้ถือว่าเป็น bug ไม่ใช่ feature

## 7. Approval Flow ที่แนะนำ

### 7.1 สถานะหลัก

| Status | ความหมาย | Exit Criteria |
| --- | --- | --- |
| `ai_draft` | draft ที่มาจาก AI หรือ importer และยังต้องมี owner มนุษย์รับงาน | owner ถูก assign และ intake metadata ครบขั้นต่ำ |
| `human_edited` | draft ถูก curate แล้วและพร้อมส่งเข้า review board | family, documents, claims, modules, และ risk intake พร้อม |
| `in_review` | package อยู่ใน review board และรอ 3 review tasks หลัก | `review_tasks.decision` ครบและ orchestration คำนวณผลรวมได้ |
| `approved` | review ผ่านครบทุกมิติ แต่ยังไม่ใช่ live runtime | release candidate พร้อมและ risk gate ไม่ block หรือมี sign-off ครบ |
| `released` | package ถูกปล่อยจนมี active projection ใช้งานจริง | มี `release_projections.release_status = active` สำหรับ runtime key นั้น |
| `rejected` | แพ็กนี้ไม่ผ่านและไม่สานต่อ | ระบุเหตุผลชัดเจน |
| `archived` | เก็บไว้แต่ไม่ active | ถูก supersede โดยเวอร์ชันใหม่ |

### 7.2 กติกาการตีกลับ

ถ้า review row ใดให้ผล `changes_requested` หรือ `rejected` ระบบต้องไม่ให้ runtime เห็นสถานะย่อยนั้นโดยตรง แต่ให้ orchestration layer รวมผลจาก 3 rows ก่อน แล้วค่อยเปลี่ยน `package_status` ทีเดียว:

- มี `changes_requested` อย่างน้อย 1 row -> กลับไป `human_edited`
- มี `rejected` อย่างน้อย 1 row -> ไป `rejected`
- ทั้ง 3 rows เป็น `approved` -> ไป `approved`

ไม่มีการเปลี่ยน `package_status` ทีละมิติแบบ science ผ่านแล้วขยับครึ่งหนึ่ง หรือ ops ผ่านแล้วหลุดเข้า runtime บางส่วน

### 7.3 Flow หลัก

```text
ai_draft
  -> human_edited
  -> in_review
  -> approved
  -> released

in_review --(changes_requested)--> human_edited
in_review --(rejected)--> rejected
approved --(risk_level = low|medium AND release activated)--> released
approved --(risk_level = high AND executive sign-off AND release activated)--> released
approved --(risk_level = red_zone)--> separate CR flow / blocked from standard release
released --(superseded)--> archived
```

สูตรการปล่อยใช้งานที่ระบบต้อง enforce คือ:

```text
package_status can move approved -> released
iff science decision = approved
AND ops decision = approved
AND finance decision = approved
AND risk_level permits release
AND release_projections.release_status becomes active
```

## 8. Review Gates ที่ต้องมี

### Gate 0: Completeness Gate

ผู้รับผิดชอบ: `knowledge_curator`

ต้องผ่านอย่างน้อย:

- package มี family, version, owner, และ change summary
- มี document ต้นทางครบตามขอบเขตงาน
- claim ที่เป็น safety, shelf life, acidity, thermal step ถูก extract ออกมาแล้ว
- มี operational module หรือ branch playbook ที่จะปล่อยจริงอย่างน้อยหนึ่งชุด

### Gate 1: Science Gate

ผู้รับผิดชอบ: `food_science`

ต้องผ่านอย่างน้อย:

- claim เชิงกลไกและ food safety มีหลักฐานหรือคำอธิบายว่ามาจาก source ใด
- ค่า pH, Brix, shelf life, thermal target, CCP ไม่ขัดกับมาตรฐานที่มีอยู่
- ถ้า package เสนอเปลี่ยน red zone ให้ติดธง `risk_level = red_zone` และห้ามปล่อยแบบ `runtime_manual` ตรง ๆ

### Gate 2: Operations Gate

ผู้รับผิดชอบ: `operations`

ต้องผ่านอย่างน้อย:

- SOP ทำได้จริงในครัวกลางหรือสาขา
- branch handoff ชัดว่าอะไรทำ upstream และอะไรเหลือให้ assembler
- timeline, packaging, quick rules, และ discard logic ใช้งานหน้างานได้จริง

### Gate 3: Finance Gate

ผู้รับผิดชอบ: `finance`

ต้องผ่านอย่างน้อย:

- yield model ครบและอธิบายสมมติฐานได้
- impact ต่อ GP และต้นทุนไม่ขัดกับเป้าหมาย `GP >= 62%`
- ถ้าใช้ราคาวัตถุดิบหรือ cost basis ใหม่ ต้องระบุวันที่อ้างอิงและแหล่งที่มา

### Gate 4: Release Gate

ผู้รับผิดชอบ: `qa_release` หรือ `executive_owner`

ต้องผ่านอย่างน้อย:

- runtime diff อ่านออกว่าอะไรจะเปลี่ยนใน `principles`, `modules`, `branchMenus`
- package ที่จะปล่อยมี projection scope เหมาะสม
- ถ้ามีผลต่อ red zone ต้องมี explicit change request และ sign-off แยกก่อน
- มี rollback target ชัดเจนถ้าปล่อยแล้วเกิดปัญหา

## 9. Projection Rules สู่ Runtime ปัจจุบัน

ระบบปัจจุบันมี shape หลักดังนี้:

```ts
type ProductionManualBundle = {
  principles: ProductionManualPrinciple[];
  modules: ProductionManualModule[];
  branchMenus: BranchMenuManual[];
};
```

ดังนั้น projection ที่แนะนำคือ:

| Runtime Output | ที่มาจาก schema ใหม่ | หมายเหตุ |
| --- | --- | --- |
| `principles` | approved summary cards + validated guardrails + grouped scientific claims | ใช้สำหรับภาพรวมเชิงหลักการ |
| `modules` | `operational_modules` ที่ `projection_scope = runtime_manual` และ audience เหมาะสม | payload ควรแมปตรงกับ `ProductionManualModule` |
| `branchMenus` | `branch_playbooks` ที่ผ่าน review แล้ว | payload ควรแมปตรงกับ `BranchMenuManual` |

กติกาเพิ่ม:

1. runtime ห้ามอ่าน `review_tasks.decision` หรือ `risk_level` โดยตรง
2. runtime อ่านเฉพาะ `release_projections` ที่ `release_status = active` และใช้ `bundle_snapshot` ของ row นั้นเป็น payload ที่ถูก freeze แล้ว
3. `package_status = released` ใช้เป็น lifecycle truth ของ package แต่ field ที่ runtime ใช้เลือก live payload คือ `release_projections.release_status = active`
4. ต้องมี unique active projection ต่อ `runtime_key` ในระดับ DB constraint เสมอ
5. local overrides ใน browser ยังทำงานต่อได้ แต่ถือเป็น overlay บน active projection ไม่ใช่ source of truth กลับเข้า package อัตโนมัติ
6. ถ้าต้องเสนอแก้ `CP_DATABASE` หรือ `yieldStandards` ให้สร้าง projection แบบ `guarded_master_data_change` แยกจาก `runtime_manual`
7. ถ้ามี code path ไหนใน runtime ที่ branch ตาม review หรือ risk fields ให้ถือว่าเป็น defect ทางสถาปัตยกรรม

## 10. การจัดการ Red Zone

เพื่อให้สอดคล้องกับข้อจำกัดใน CLAUDE.md ให้แยกผลลัพธ์ของ package ออกเป็น 3 ระดับ

| Projection Scope | ใช้เมื่อ | ปล่อยอัตโนมัติได้หรือไม่ |
| --- | --- | --- |
| `reference_only` | ใช้เก็บความรู้, claim, lab note, explanation | ได้ แต่ไม่กระทบ runtime หลัก |
| `runtime_manual` | ใช้กับ manual content, workflow summary, branch playbook | ได้ เมื่อผ่าน review ครบ |
| `guarded_master_data_change` | ใช้กับสูตรมาตรฐาน, assembly standard, yield standard, หรือ ingredient cost | ไม่ได้ ต้องมี explicit CR และ sign-off เพิ่ม |

ข้อบังคับสำคัญของชั้นนี้คือ `risk_level` ไม่เคย override `package_status` แต่ทำหน้าที่เป็น gate สำหรับ release path:

```text
approved + low/medium risk = standard release allowed
approved + high risk = blocked until executive sign-off clears the gate
approved + red_zone = blocked from standard release and routed to explicit CR flow
```

ดังนั้นระบบนี้ไม่ใช้ logic แบบ OR และไม่อนุญาตให้ package หลุดเข้า production เพียงเพราะ review ผ่านบางส่วน หรือเพราะมี projection draft อยู่แต่ยังไม่มี `active` release จริง

## 11. Worked Example: CP-02

ตัวอย่าง family สำหรับแกงส้มใต้:

- Family: `PF-CP-02`
- Active package: `KP-CP-02-2026.04-R1`
- Source documents:
  - `PK01` เครื่องแกง CP-02
  - `PK02` Thermal / Master Sauce / Acid Control
  - `PK03` Assembly + Menu Matrix + Yield

การแมป entity:

| Entity | ตัวอย่าง CP-02 |
| --- | --- |
| `knowledge_documents` | PK01, PK02, PK03 |
| `scientific_claims` | Triple Acid Blending, Garlic bitterness control, Rapid cooling guardrail |
| `operational_modules` | เอกสาร 1 Curry Paste, เอกสาร 2 Master Sauce, เอกสาร 3 Protein + Vegetable Prep |
| `branch_playbooks` | แกงส้มปลากะพงขาว, แกงส้มกุ้งแม่น้ำ, แกงส้มปลาช่อน, แกงส้มซี่โครงหมู |
| `yield_models` | CP-02 batch 10 kg, sauce hold batch, menu portion yield |
| `release_projection` | runtime key = `CP-02` |

runtime ที่ได้จะยังคงหน้าตาเดิมของระบบปัจจุบัน:

- ส่วนสรุปหลักการ = `principles`
- 3 เอกสาร upstream = `modules`
- playbook ฝั่ง assembler = `branchMenus`

### 11.1 Intake Pattern สำหรับ DS-01 รายสูตร / รายเมนู

ถ้ามีเอกสารเชิงลึกแบบ DS-01 ต่อสูตรหรือเมนูเดี่ยวเข้ามา เช่น dossier ของ Dongpo Pork, Mango Sticky Rice, หรือ seasonal special ให้ถือว่าเป็น `draft governed knowledge` ก่อน ไม่ใช่ runtime manual โดยตรง

กติกา intake ขั้นต่ำ:

1. เปิด `package_families` ในโดเมน `menu_family`, `protein_line`, หรือโดเมนสินค้าใกล้เคียง แทนการยัดเข้า `CP_DATABASE` หรือ `ProductionManualBundle` ตรง ๆ
2. แตกเอกสารเป็น `PK01` (product/formulation), `PK02` (process/thermal/CCP candidate), และ `PK03` (packaging/label/shelf-life/context)
3. ตั้ง projection intent เริ่มต้นเป็น `reference_only`
4. ถ้ามี claim เรื่อง pH, a_w, F0, shelf life, ROP/vacuum safety, thermal lethality, หรือ phytochemical/clinical effect ให้ลง `scientific_claims` เป็น draft claim พร้อม evidence gap แทนการ promote เป็น runtime truth
5. ห้ามคัดลอกตัวเลขหรือ wording จาก DS-01 draft ลง local fallback data, AI SOP reference text, หรือ release projection โดยไม่ผ่าน review/release

template และภาษามาตรฐานสำหรับ intake path นี้อยู่ที่ [docs/DS01_MENU_DOSSIER_TEMPLATE_TH.md](docs/DS01_MENU_DOSSIER_TEMPLATE_TH.md)

## 12. กติกาสำหรับ Local Override และ Manual Popup

ระบบปัจจุบันมี local override สำหรับ production manual อยู่แล้ว จึงควรวางความสัมพันธ์ดังนี้:

1. released projection เป็น baseline กลางขององค์กร
2. local override เป็น personal หรือ machine-local edit สำหรับทดลองหรือแก้หน้างาน
3. ถ้าต้องการยกระดับ local edit กลับเข้า package ใหม่ ให้ใช้ action แบบ `promote override to draft package` แทนการเขียนกลับ source ตรง ๆ

แนวคิดนี้จะกันไม่ให้ popup edit ของคนหนึ่งกลายเป็น production truth ของทุกคนโดยไม่ผ่าน review

## 13. แนวทางลงมือทำหลังจากเอกสารนี้

ลำดับ implementation ที่ pragmatic ที่สุดคือ:

1. สร้าง schema ระดับ package, document, review_task, และ release_projection ก่อน
2. ให้ `operational_modules.payload_json` และ `branch_playbooks.payload_json` ใช้โครงเดียวกับ TypeScript runtime ปัจจุบัน
3. เพิ่มตัวสร้าง projection จาก approved package ไปเป็น `ProductionManualBundle`
4. ค่อยเพิ่ม UI สำหรับ review board, diff, และ promote local override ในภายหลัง
5. แยก red-zone change request เป็น workflow เฉพาะหลังจาก runtime_manual path เสถียรแล้ว

## 14. ข้อสรุปเชิงสถาปัตยกรรม

แกนของระบบนี้ไม่ใช่การให้ AI เขียนสูตรหรือ manual ลง production โดยตรง แต่คือการทำให้ AI สร้าง “reviewable package” ที่มนุษย์สามารถตรวจ, อนุมัติ, และปล่อยเป็น runtime snapshot ได้อย่างปลอดภัย การแยก `knowledge package` ออกจาก `release projection` จะช่วยให้ระบบรองรับการเติบโตขององค์ความรู้ได้โดยไม่เสีย control, auditability, หรือความปลอดภัยของข้อมูลสูตรมาตรฐาน

## 15. ภาพหน้าจอและเมนูของแอปหลัง implement

ถ้าระบบนี้ถูกทำจริง แอปจะไม่ใช่แค่หน้าปฏิบัติการครัวอย่างเดียว แต่จะมี 2 ชั้นการใช้งานอยู่ในตัวเดียวกัน:

1. `Operations Workspace` สำหรับครัวกลางและสาขา ใช้ข้อมูลจาก released projection เท่านั้น
2. `Knowledge Control Workspace` สำหรับรับ package, review, approve, release, และ rollback

หลักการคือผู้ใช้หน้างานยังต้องใช้งานได้เร็วและไม่ถูก draft รบกวน ส่วนผู้ดูแลมาตรฐานจะมีชุดหน้าจอเฉพาะสำหรับควบคุม lifecycle ของความรู้

### 15.1 โครงเมนูหลักที่แนะนำ

| Menu Group | หน้าจอ | วัตถุประสงค์ |
| --- | --- | --- |
| Operations | Dashboard | ดู KPI, GP guardrail, stock alert, และสถานะ release ล่าสุดที่กระทบงานครัว |
| Operations | เมนู | จัดการข้อมูลเมนูที่ runtime ใช้งาน |
| Operations | สูตรอาหาร | จัดการสูตรอาหารที่ runtime ใช้งาน |
| Operations | เครื่องแกง & Master Sauce | อ่าน manual/runtime workflow ที่ถูกปล่อยแล้ว พร้อม BOM, Kitchen Sheet, production manual, branch playbook |
| Knowledge Control | Knowledge Inbox | รับ draft จาก AI, import file, หรือ promote local override เป็น package ใหม่ |
| Knowledge Control | Packages | รายการ package ทั้งหมด แยกตาม family, status, owner, และ risk |
| Knowledge Control | Review Queue | งาน review ที่รอ food science, operations, finance, หรือ release owner |
| Knowledge Control | Release Center | ดู diff, ปล่อย projection, rollback, และดู history ของ runtime release |
| Knowledge Control | Red-Zone Requests | จัดการ package ที่แตะสูตรมาตรฐาน, yield standard, assembly standard, หรือต้นทุน |
| Governance | Audit & Timeline | ดูประวัติการแก้, review, approve, release, rollback |
| Governance | Settings & Roles | ตั้ง role, policy, release rules, และ visibility ตาม workspace |

### 15.2 หน้าจอหลักฝั่ง Operations

#### Dashboard

หน้าหลักยังคงใกล้เคียงระบบปัจจุบัน แต่เพิ่มข้อมูลเชิง governance ที่จำเป็น:

- badge ว่า runtime manual ปัจจุบันใช้ release version อะไร
- notification ถ้ามี package ใหม่ที่ approved แล้วแต่ยังไม่ release
- alert ถ้า release ล่าสุดกระทบ family สำคัญ เช่น CP-02 หรือ branch playbook ที่ใช้งานอยู่

#### เมนู / สูตรอาหาร

หน้าสองส่วนนี้ยังทำหน้าที่ตามเดิม แต่ควรมี metadata เพิ่ม:

- อ้างอิงว่า recipe หรือ menu นี้ถูก bind กับ runtime package หรือ release ไหน
- ถ้าข้อมูลมาจาก manual projection ให้แสดง source badge เช่น `Released from KP-CP-02-2026.04-R1`
- ถ้าผู้ใช้พยายามแก้จุดที่มาจาก red-zone projection ให้พาไป workflow ขอ change request แทนการแก้ตรง

#### เครื่องแกง & Master Sauce

นี่จะเป็นหน้าที่เห็นผลของระบบใหม่ชัดที่สุด:

- แสดง `principles`, `modules`, และ `branchMenus` จาก released projection
- แสดง release badge เช่น `Runtime Release: CP-02 / R1`
- มีปุ่ม `เสนอการแก้ไขเป็น Draft Package` แยกจาก local popup edit
- local popup edit ยังอยู่ได้ แต่ถูกแสดงชัดว่าเป็น `Local Override` ไม่ใช่ `Released Standard`
- มีแถบเปรียบเทียบว่า runtime กลางกับ local override ต่างกันตรงไหน

### 15.3 หน้าจอหลักฝั่ง Knowledge Control

#### Knowledge Inbox

เป็นจุดรับเข้าความรู้ใหม่ทั้งหมด เช่น:

- AI-generated package draft
- import จากไฟล์ Word, Markdown, หรือ lab summary
- promoted local override จาก popup/manual editor
- draft ที่สร้างโดย human curator

ฟังก์ชันหลักในหน้านี้:

- assign owner
- จัดเข้ากลุ่ม family
- ตั้ง risk level เบื้องต้น
- กำหนดว่า package นี้มี release intent แบบ `runtime_manual`, `reference_only`, หรือ `guarded_master_data_change`

#### Packages List

หน้า list กลางสำหรับจัดการ package ทั้งหมด โดยควร filter ได้ตาม:

- family
- owner
- status
- risk level
- source channel
- linked paste / linked menu

การ์ดหรือแถวในตารางควรโชว์อย่างน้อย:

- package version
- current stage
- open blockers
- last reviewer
- target runtime key
- ว่ามี release projection แล้วหรือยัง

#### Package Workspace

นี่คือหน้าหลักของ package หนึ่งก้อน ควรมี tab ย่อยดังนี้:

1. `Overview`
2. `Source Documents`
3. `Claims & Guardrails`
4. `Runtime Artifacts`
5. `Yield & Cost`
6. `Review`
7. `Release Diff`

รายละเอียดของแต่ละ tab:

- `Overview`: title, objective, family, owner, risk level, version, release intent
- `Source Documents`: เอกสารต้นฉบับ, checksum, parser status, mapping status
- `Claims & Guardrails`: scientific claims, evidence refs, safety-related notes, CCP impact
- `Runtime Artifacts`: modules และ branch playbooks ที่จะถูก project ลง runtime
- `Yield & Cost`: assumptions, GP impact, yield notes, finance comments
- `Review`: current tasks, blockers, approval decisions, reviewer notes
- `Release Diff`: เปรียบเทียบกับ runtime projection ปัจจุบันว่าอะไรจะเพิ่ม, เปลี่ยน, หรือถูกถอด

### 15.4 หน้าจอ Review และ Release

#### Review Queue

เป็นหน้าสำหรับ reviewer ตามบทบาท โดยแต่ละคนเห็นเฉพาะงานของตัวเอง:

- food science เห็น packages ที่มี claims, pH, Brix, shelf life, thermal target, CCP
- operations เห็น packages ที่มี SOP, branch handoff, assembly steps, packaging
- finance เห็น packages ที่มี yield/cost assumptions หรือ GP impact
- release owner เห็น packages ที่พร้อมปล่อยและมี diff ให้ตรวจ

ฟังก์ชันหลัก:

- approve
- request changes
- reject
- add blocking issue
- compare current runtime vs proposed projection

#### Release Center

หน้านี้เป็น control tower ก่อนสิ่งใดจะกลายเป็น production runtime จริง

ฟังก์ชันหลัก:

- ดู release candidate ทั้งหมด
- ตรวจ runtime diff ของ `principles`, `modules`, `branchMenus`
- ปล่อย release ใหม่
- supersede release เก่า
- rollback ไป projection ก่อนหน้า
- ดูผลกระทบว่า family หรือ menu ใดจะเปลี่ยนตาม release นี้บ้าง

#### Red-Zone Requests

เป็นหน้าพิเศษที่แยกจาก release ปกติ เพราะงานกลุ่มนี้ไม่ควรปล่อยเหมือน manual content ทั่วไป

ตัวอย่างรายการที่ควรมาอยู่หน้านี้:

- เปลี่ยนสูตรมาตรฐานใน `CP_DATABASE`
- เปลี่ยน `yieldStandards`
- เปลี่ยน `ASSEMBLY_PHASES`
- เปลี่ยน `ingredientsData.costPerUse`

ฟังก์ชันหลัก:

- เปิด change request
- ระบุผลกระทบเชิง HACCP / GP / cost
- แนบเอกสารอนุมัติเพิ่ม
- sign-off ตามสายบังคับบัญชา

### 15.5 หน้าจอ Governance และ Admin

#### Audit & Timeline

ใช้ตอบคำถามย้อนหลัง เช่น:

- ใครสร้าง draft นี้
- ใครอนุมัติ release นี้
- runtime CP-02 เปลี่ยนเมื่อไร
- branch playbook ตัวนี้ rollback เพราะอะไร

#### Settings & Roles

ใช้กำหนด policy ของระบบ เช่น:

- ใคร promote local override ได้
- ใคร approve science gate ได้
- ใครปล่อย runtime release ได้
- package ชนิดใดต้องเข้า finance review อัตโนมัติ
- package ชนิดใดถือเป็น red-zone โดย policy

### 15.6 สิ่งที่ผู้ใช้แต่ละกลุ่มจะเห็น

| Role | เห็นหน้าจอหลัก | สิ่งที่ทำได้ |
| --- | --- | --- |
| Assembler / Branch Staff | Dashboard, เครื่องแกง & Master Sauce, branch playbook | อ่านคู่มือ released เท่านั้น, ใช้ assembly workflow |
| Central Kitchen Lead | Dashboard, สูตรอาหาร, เครื่องแกง & Master Sauce | ใช้ runtime manual, ทำ local override, ส่งข้อเสนอแก้ไขเป็น draft |
| Knowledge Curator | Knowledge Inbox, Packages, Package Workspace | สร้างและจัดโครง package, ผูก family, เตรียม review |
| Food Science Reviewer | Review Queue, Package Workspace | ตรวจ claims, safety, pH/Brix, shelf life, thermal targets |
| Operations Reviewer | Review Queue, Package Workspace | ตรวจ SOP, packaging, branch handoff, real-world feasibility |
| Finance Reviewer | Review Queue, Package Workspace | ตรวจ yield assumptions, cost basis, GP impact |
| Release Owner / Admin | Release Center, Red-Zone Requests, Settings | ปล่อย release, rollback, ตั้ง policy, sign-off งานเสี่ยงสูง |

### 15.7 ภาพรวมประสบการณ์ผู้ใช้หลังระบบนี้เกิดขึ้น

เมื่อระบบนี้ทำเสร็จ แอปจะมีบุคลิกชัดขึ้นเป็น 2 ส่วน:

1. ฝั่งปฏิบัติการยังเร็วและเรียบง่าย เพราะผู้ใช้หน้างานเห็นเฉพาะ released standard
2. ฝั่งควบคุมความรู้มีเครื่องมือครบสำหรับรับ AI draft, review, diff, release, และ rollback

ผลคือแอปจะกลายเป็นทั้ง `Operational Manual App` และ `Knowledge Release System` ในตัวเดียวกัน โดยไม่ปล่อยให้ draft หรือ AI content หลุดเข้าไปแทนมาตรฐานที่ใช้งานจริงโดยไม่มีคนรับผิดชอบ

## 16. International Standard Gap Analysis

ถ้าวัดเทียบกับแนวคิดของ GFSI, SQF Level 2, BRCGS และ Codex Alimentarius แบบเชิงระบบ ไม่ใช่ claim การรับรองจริง ระบบปัจจุบันแข็งมากใน `science layer` และ `knowledge governance` แต่ยังขาด `regulatory execution layer` และ `operational evidence layer` อีกหลายจุด

### 16.1 สิ่งที่ระบบปัจจุบันแข็งแล้ว

จุดแข็งที่เหนือ cloud kitchen ทั่วไปอย่างชัดเจนคือ:

1. มี phytochemistry layer ที่อธิบายกลไกของวัตถุดิบและ process ได้ลึกกว่าระบบครัวทั่วไป
2. มี decoupled production model ที่แยก upstream prep ออกจาก branch assembly อย่างเป็นระบบ
3. มี package/review/release governance ที่กัน AI draft ไม่ให้ไหลเข้าหน้างานโดยตรง
4. มีแนวคิด release projection และ rollback ซึ่งใกล้กับระบบ quality-controlled deployment มากกว่าคู่มือครัวปกติ

ถ้ามองเชิง maturity แบบหยาบ ระบบนี้จึงแข็งในมิติ `Food Science Layer` และ `Knowledge Control Layer` แต่ยังไม่ครบในมิติ `Regulatory Compliance`, `Traceability`, และ `Execution Verification`

### 16.2 Gap เพิ่มเติมที่สำคัญมากในมุม Food Science จริง

นอกจาก allergen, sensory standard, lot tracking, vendor control, และ environmental monitoring แล้ว ยังมี 3 gap ที่ควรถูกยกระดับเป็น requirement หลักของระบบ

#### Gap A: Water Activity Specification

ระบบปัจจุบันพูดถึงอุณหภูมิ, shelf life, และ chilled/frozen window แต่ยังไม่มี `water activity (a_w)` เป็นสเปกหรือเกณฑ์ปล่อยใช้งาน

ทำไมสำคัญ:

- สำหรับ paste หรือ component ที่เก็บแช่เย็นหลายวัน ค่า `a_w` เป็นตัวแยกชัดว่าจุลินทรีย์บางกลุ่มยังมี growth potential หรือไม่
- ระบบที่พึ่งอุณหภูมิอย่างเดียวจะยังไม่พอสำหรับสินค้าที่มีความชื้นสูงหรือสูตรหมักที่องค์ประกอบไม่คงที่
- สูตรบางกลุ่ม เช่น line ที่มีเต้าหู้ยี้, fermented component, หรือ moisture สูง ควรถูกควบคุมด้วย `a_w` ควบคู่กับ pH และ thermal history

ระบบควรเพิ่มอะไร:

1. `quality specification` ต่อ family หรือต่อ package ว่าต้องวัด `a_w` หรือไม่
2. target band, sampling method, device ที่ใช้, และความถี่การวัด
3. batch QC record สำหรับ `a_w` พร้อม pass/fail และ disposition rule
4. release gate ที่ hold batch อัตโนมัติถ้า `a_w` หลุด validated band

สิ่งที่ควรถูกเพิ่มใน data model หรือ workflow:

- quality-spec field หรือ table สำหรับ `a_w target`, `method`, `device`, `test frequency`
- batch measurement log ที่แยกจาก package review เพราะนี่คือ evidence ระดับ lot/batch ไม่ใช่ระดับเอกสาร
- science gate ต้องบังคับว่า package ที่อ้าง shelf life แบบ chilled multi-day ต้องระบุว่าใช้ `a_w`, pH, thermal path, หรือ combination ไหนเป็น safety basis

#### Gap B: pH Monitoring ในระบบน้ำแกงส้ม / Acidified Base

ระบบปัจจุบันอธิบาย Triple Acid, Garcinia, และ sourness mechanism ได้ดีเชิง phytochemistry แต่ยังไม่พอในเชิง regulatory food safety ถ้าไม่มี `pH specification` ระดับ batch

ทำไมสำคัญ:

- ถ้าสินค้าถูกออกแบบให้ใช้ acidification เป็นส่วนหนึ่งของ safety path ค่า pH คือ critical control variable ไม่ใช่แค่ ingredient note
- เกณฑ์เชิง Codex/acidified-food mindset เช่นจุดแบ่งที่ต่ำกว่า `pH 4.6` มีผลต่อการตีความความเสี่ยงของ C. botulinum และการพึ่ง thermal step
- การระบุเพียงว่า “ใส่ส้มแขกตามสูตร” ไม่เพียงพอสำหรับการปล่อยใช้งาน batch จริง เพราะความแรงของกรดและวัตถุดิบมี variability

ระบบควรเพิ่มอะไร:

1. pH target band ต่อ batch สำหรับ base หรือ master sauce ที่ต้องควบคุมความเป็นกรด
2. เครื่องมือที่ใช้วัด, ขั้นตอน calibration, sampling point, และจำนวนจุดวัดต่อ batch
3. rule ว่า pH หลุดแล้วต้อง rework, hold, หรือ reject อย่างไร
4. การแยกให้ชัดว่า recipe นี้ปลอดภัยด้วย acidified path, thermal path, หรือ combined hurdle path

สิ่งที่ควรถูกเพิ่มใน data model หรือ workflow:

- field ระดับ package หรือ quality spec สำหรับ `validated_pH_range`
- release checklist ที่ต้องมี pH result ก่อน activate projection สำหรับ package ที่ประกาศ acidified safety basis
- batch log สำหรับ pH measurement และ calibration reference ของ meter
- dashboard alert ถ้า family ใดมี pH drift บ่อยกว่าค่าปกติ

#### Gap C: Cook-Chill / Delivery Safety Window

ระบบปัจจุบันออกแบบ assembly 5 นาทีได้ดี แต่ยังไม่มี `post-pack safety model` ที่ครอบคลุมช่วงเดินทางจริงของ delivery

ทำไมสำคัญ:

- ใน cloud kitchen ลูกค้าไม่ได้กินทันทีหลัง finish ที่ line แต่กินหลังจาก rider รับไปแล้ว 20-45 นาทีหรือมากกว่า
- มาตรฐานระดับ BRCGS / food-service quality system ต้องกำหนด time-temperature tolerance ของอาหารหลัง pack ชัดเจน
- ถ้าไม่มี model นี้ ต่อให้ line side ผ่านทุกอย่าง เราก็ยังไม่รู้ว่าช่วงถึงมือลูกค้ายังอยู่ใน envelope ที่ยอมรับได้หรือไม่

ระบบควรเพิ่มอะไร:

1. delivery safety profile ต่อ menu family เช่น hot-hold target, max dispatch window, และ delivery decay curve
2. post-pack thermal tolerance ว่าถึงอุณหภูมิใดหรือเวลานานเท่าใดแล้วต้องถือว่า risk สูง
3. packaging validation ว่าภาชนะ, seal, volume fill, และ headspace คงคุณภาพและความปลอดภัยได้จริงตลอดหน้าต่างส่งมอบ
4. branch / dispatch SOP สำหรับ delayed rider, return order, และ re-dispatch decision

สิ่งที่ควรถูกเพิ่มใน data model หรือ workflow:

- table หรือ spec สำหรับ `cook_chill_profile`, `dispatch_window`, `delivery_hold_limit`
- release candidate ของเมนูที่เป็น hot delivery ต้องแนบ delivery validation note หรือ evidence ว่าผ่าน envelope นี้จริง
- operation dashboard ควรมี alert เมื่อ order ใดเกิน validated dispatch window

### 16.3 สิ่งที่ระบบควรเพิ่มจริงเพื่อปิด 3 gaps นี้

ถ้าจะทำให้ 3 เรื่องข้างบนเกิดเป็นระบบ ไม่ใช่แค่เพิ่มข้อความใน SOP ควรเพิ่ม capability ใหม่อย่างน้อยดังนี้:

1. `Quality Specification Library`
เก็บ target bands ของ pH, a_w, temperature, hold time, sensory limits, และ packaging limits ต่อ family หรือ menu

2. `Batch QC Measurement Log`
เก็บผลวัดจริงระดับ batch เช่น pH, a_w, internal temperature, cooling time, seal check พร้อม pass/fail และคนบันทึก

3. `Batch Hold / Release / Quarantine`
แยกจาก package release เพราะ package อาจ approved แล้ว แต่ batch วันนี้ยังต้อง hold ถ้าค่าจริงไม่ผ่าน

4. `Delivery Window Validation Module`
เก็บ time-temperature tolerance, transit validation, และ packaging performance ของเมนู delivery

5. `Instrument Calibration Register`
เก็บสถานะ pH meter, refractometer, thermometer, scale, และเครื่องมือที่ใช้กับ critical measurements

### 16.4 ผลกระทบต่อ schema และ review gates

ผลกระทบเชิงสถาปัตยกรรมที่สำคัญคือ package/release system อย่างเดียวไม่พอ ต้องมี execution evidence layer เพิ่มเข้ามา

ควรเพิ่มแนวคิดต่อไปนี้ใน roadmap:

- `quality_specs` หรือ equivalent model สำหรับเก็บ target bands ระดับ product/process
- `batch_measurements` สำหรับเก็บหลักฐานจริงของการผลิต
- `batch_dispositions` สำหรับ hold / release / quarantine / reject ระดับ batch
- `delivery_profiles` สำหรับ cook-chill และ dispatch envelope
- `instrument_calibrations` สำหรับความน่าเชื่อถือของค่าที่วัด

gate ที่ควรถูกเสริม:

- Science Gate ต้องบังคับว่า package ใดใช้ safety basis แบบ acidified, low-a_w, thermal, หรือ combined hurdle
- Operations Gate ต้องบังคับว่า cook-chill / dispatch / delayed delivery SOP ถูกกำหนดครบ
- Release Gate ต้องไม่มองเฉพาะเอกสาร approved แต่ต้องมองว่ามี measurement program และ batch disposition logic รองรับหรือยัง

### 16.5 มุมมองเชิงมาตรฐานสากล

ถ้าประเมินเชิงทิศทาง:

- วันนี้ระบบใกล้กับ `knowledge-driven premium kitchen platform`
- ถ้าเติม allergen, traceability, supplier control, environmental monitoring, และ 3 gaps ข้างบน จะเริ่มเข้าใกล้ `SQF Level 2 / BRCGS mindset`
- จุดที่ระบบเรานำคู่แข่งอยู่แล้วคือ phytochemistry + decoupled production + governance
- จุดที่ยังตามมาตรฐานสากลไม่ทันคือ regulatory evidence และ documented execution program

ดังนั้นสิ่งที่ต้องทำต่อไม่ใช่การรื้อของเดิม แต่คือการเพิ่ม `quality evidence layer` ข้างบน operation จริง เพื่อให้ระบบตอบคำถามได้ครบว่า:

1. สูตรนี้ถูก approve อย่างไร
2. batch นี้ปลอดภัยจริงหรือไม่
3. ระหว่างส่งถึงมือลูกค้า คุณภาพยังอยู่ใน envelope ที่ยอมรับได้หรือไม่
4. ถ้าเกิดปัญหา เรา trace, hold, recall, และแก้ไขเชิงระบบได้หรือไม่

## 17. Deep Scientific and Food Anthropology Recommendations

section นี้ผนวกรายงานเชิงลึกทางวิทยาศาสตร์อาหาร, พฤกษเคมี, มานุษยวิทยาอาหาร, และระบบปฏิบัติการอุตสาหกรรมเข้ากับ blueprint ฉบับนี้ เพื่อให้ระบบก้าวจาก `knowledge governance` ไปสู่ `international-grade premium Thai curry operating system`

### 17.1 กรอบคิดหลัก: จากศิลปะการปรุงรส สู่ระบบการผลิตที่ทำซ้ำได้

ความท้าทายหลักของ cloud kitchen ระดับพรีเมียมที่ใช้พนักงานทั่วไป ไม่ใช่แค่การมีสูตรที่ดี แต่คือการเปลี่ยนองค์ความรู้เชิงประสบการณ์ให้กลายเป็นระบบที่:

1. ทำซ้ำได้โดยคนที่ไม่ใช่เชฟมืออาชีพ
2. ควบคุมความเสี่ยงได้ตามกรอบ ISO 22000, GFSI, SQF, BRCGS, และ Codex mindset
3. รักษาอัตลักษณ์ทางวัฒนธรรมและกลิ่นรสแบบไทยแท้ได้พร้อมกับความสม่ำเสมอเชิงอุตสาหกรรม

ดังนั้นการยกระดับระบบต้องทำพร้อมกัน 4 มิติ:

1. `Regulatory control`
2. `Quantitative sensory science`
3. `Phytochemical process control`
4. `Traceability + food safety culture`

### 17.2 Regulatory Control และ Allergen Management เชิงรุก

ช่องว่างใหญ่ที่สุดในเชิงกฎระเบียบคือการจัดการสารก่อภูมิแพ้และการสื่อสารข้อมูลกับผู้บริโภค ระบบใหม่ต้องขยับจากการเก็บแค่ ingredient list ไปสู่ `Allergen Matrix + Cross-contact Control + Digital Labeling`

สิ่งที่ควรเพิ่มในระบบ:

1. `Allergen Matrix` ระดับเมนูและระดับ component
2. `Cross-contact SOP` สำหรับพื้นที่ใช้ร่วมกัน, ลำดับการล้าง, และอุปกรณ์เฉพาะทาง
3. `Digital Menu Flag` และ QR-linked allergen PDF สำหรับลูกค้า
4. market-specific allergen declaration framework เช่น US Big-9, EU 14 allergens, หรือ policy ตามตลาดปลายทาง
5. red-zone governance สำหรับการแก้ไขข้อมูล allergen, may contain, และ label statements

ตัวอย่างสิ่งที่ควรถูก encode ในระบบ:

- กะปิ -> crustacean / shellfish-related declaration ตาม policy ตลาดปลายทาง
- ถั่วลิสง, เม็ดมะม่วงหิมพานต์, งา, ถั่วเหลือง, ปลา, กุ้ง, wheat/gluten จาก seasoning base
- dedicated utensil color codes และ line clearance checklist

หมายเหตุเชิงมาตรฐาน:

- allergen program ต้องผูกกับ label governance, supplier specs, cleaning verification, และ release control
- การระบุ Big-8 อย่างเดียวอาจไม่พอถ้าจะขายหลายตลาด ควรออกแบบให้ destination-market aware ตั้งแต่แรก

### 17.3 Quantitative Sensory Science สำหรับความสม่ำเสมอระดับพรีเมียม

ระบบ cloud kitchen จะรักษา premium standard ไม่ได้ ถ้ายังใช้คำบรรยายเชิงคุณภาพเพียงอย่างเดียว เช่น “สีสวย”, “หอมดี”, หรือ “เข้มพอ” ระบบต้องเปลี่ยนสิ่งเหล่านี้ให้เป็น measurable ranges

สิ่งที่ควรเพิ่มในระบบ:

1. `Color specification` เช่นช่วง Lab หรือ equivalent color standard ต่อ family
2. `Texture specification` เช่น viscosity, cling, crispy retention, bite resistance ตามประเภทเมนู
3. `Aroma and flavor reference standard` สำหรับ top note, middle note, finish, และ aftertaste
4. `Sensory Panel SOP` ที่แยก hedonic acceptance ออกจาก descriptive scoring
5. `Release threshold` ก่อนปล่อย batch เช่น ต้องผ่าน panel score ขั้นต่ำและไม่หลุดจาก color/texture band

หลักที่ควรยึด:

- hedonic scale ใช้ดู acceptance ได้ แต่ไม่ควรใช้ตัวเดียวในการ release
- ควรมี descriptive or reference-based scoring เพิ่ม เพื่อให้ panel ไม่ลอยตามความชอบส่วนตัว
- photo reference, color card, และ physical reference samples ควรเป็นส่วนหนึ่งของ playbook สำหรับพนักงานทั่วไป

### 17.4 พลศาสตร์พฤกษเคมีและการควบคุมสารสำคัญในกระบวนการ

จุดที่ระบบนี้มีศักยภาพเหนือกว่าคู่แข่งคือการใช้ phytochemistry เป็น engine ของคุณภาพ แต่ถ้าจะทำให้เทียบเท่ามาตรฐานสากล ต้องเพิ่มการควบคุม `marker compounds`, `volatile retention`, และ `shear/thermal sensitivity` ให้เป็น specification ไม่ใช่แค่ explanation

ประเด็นหลักที่ควร encode:

1. การรักษา `Curcuminoids` ในขมิ้น
2. การรักษา `Citral` ในตะไคร้และสมุนไพร volatile สูง
3. การควบคุม `Capsanthin / Capsaicin` ในพริกแดง
4. การรักษาเสถียรภาพของอิมัลชันกะทิและ protein-fat balance
5. การควบคุม shear heat และ time-on-blade ของสมุนไพรสด

ตัวอย่าง implication เชิง SOP:

- ใช้ grated frozen galangal หรือ cold-prep protocol ในวัตถุดิบที่ shear-sensitive
- จำกัดเวลาและรอบเครื่องปั่นของตะไคร้/สมุนไพร volatile สูง
- ใช้ cooling jacket หรือ pulsed blending ใน workflow ที่อุณหภูมิ prep ห้ามเกิน threshold ที่ validate แล้ว
- ระบุ post-cooking pH / emulsion stability checks สำหรับระบบกะทิหรือ acidified curry base

หมายเหตุเชิงวิทยาศาสตร์:

- threshold พวก `a_w`, `pH`, หรือ emulsion-safe range ต้องเป็น `validated product-specific spec` ไม่ใช่ universal number ใช้ครอบทุก family
- ถ้าระบบจะอ้าง shelf-life หรือ premium stability ต้องมี supplier COA และ raw material marker program รองรับจริง

### 17.5 Food Anthropology และการรักษา Thainess ในระบบอุตสาหกรรม

ความเป็นไทยของอาหารไม่ได้อยู่แค่สูตร แต่รวมถึง sequence, aroma release, mouthfeel, และ logic ของการ build flavor ระบบ Knowledge Package จึงควรเก็บ `cultural intent` เป็น first-class object ไม่ใช่ footnote

สิ่งที่ควรเพิ่มในระบบ:

1. `Cultural Intent Notes` ใน principles หรือ modules ว่าทำไม sequence นี้จึงสำคัญ
2. `Authenticity Bands` ว่าอะไรคือ acceptable variation ของแต่ละ family
3. `Origin-sensitive ingredient metadata` เช่นแหล่งกะปิ, พริก, ขมิ้น, หรือสมุนไพรเฉพาะภูมิภาค
4. `Why-based training` ให้พนักงานเข้าใจเหตุผล ไม่ใช่แค่ทำตาม checklist

ตัวอย่างการ encode ที่ควรมี:

- ทำไมการแตกมันหรือการดึงกลิ่นต้องเกิดในลำดับนี้
- อะไรคือกลิ่นเปิดฝาที่ลูกค้าคาดหวังจากแกงใต้, แกงกะทิ, หรือแกงเขียวหวาน
- อะไรคือ deviation ที่ยังอยู่ใน brand truth และอะไรคือ deviation ที่ถือว่าหลุดจาก “Thainess”

ในระยะยาว ถ้าระบบรองรับ geographical origin หรือ Thai SELECT / origin-linked storytelling ได้ จะเพิ่มคุณค่าของแบรนด์ในตลาดพรีเมียมอย่างมีนัยสำคัญ

### 17.6 Traceability, Lot Genealogy, และ IoT Monitoring

มาตรฐานระดับ ISO 22005 และ BRCGS ไม่พอใจกับการมี audit trail เฉย ๆ แต่ต้อง trace ย้อนกลับและ trace ไปข้างหน้าได้จริงในเวลาจำกัด ระบบจึงต้องพัฒนาจาก `event log` ไปสู่ `2-way traceability`

สิ่งที่ควรเพิ่มในระบบ:

1. `Lot Numbering Standard` เช่น family-date-batch format ที่อ่านง่ายและ machine-parse ได้
2. `Scan-in genealogy` ของวัตถุดิบทุก lot ที่เข้าแต่ละ batch
3. `Mock Recall Drill` ที่วัดว่าระบุ affected lots / branches / orders ได้ภายใน SLA ที่ตั้งไว้
4. `Continuous IoT Monitoring` สำหรับห้องเย็น, hold cabinet, blast chill, และจุดเสี่ยงอื่น
5. `Alerting` แบบ real-time เมื่ออุณหภูมิหลุด envelope เกินเวลาที่กำหนด

ตัวอย่าง Control-Through-Technology ที่ควรมี:

- QR scanning ตอนรับวัตถุดิบ
- IoT probe สำหรับ cooking, cooling, hot hold, cold storage
- tamper-evident / dispatch timestamp / rider pickup timestamp
- long-term R&D option เช่น electronic nose สำหรับ signature aroma validation

หมายเหตุเชิง implementation:

- electronic nose เป็น differentiator ที่น่าสนใจ แต่ควรจัดอยู่ใน phase pilot หลังจาก batch traceability และ temperature telemetry เสถียรก่อน

### 17.7 Environmental Monitoring และ Food Safety Culture

มาตรฐานสากลไม่ได้จบที่ SOP ถูกต้อง แต่ต้องพิสูจน์ได้ว่าสภาพแวดล้อมและพฤติกรรมมนุษย์สอดคล้องกับ SOP นั้นจริง ระบบจึงควรเพิ่มทั้ง `environmental verification` และ `hardwired governance`

สิ่งที่ควรเพิ่มในระบบ:

1. `ATP Swab Program` ตามจุดวิกฤต เช่น blender, prep table, utensil zone, operator hand-contact points
2. `Sanitation Log` ที่มี chemical concentration, contact time, และ verification result
3. `CAPA workflow` เมื่อไม่ผ่าน ATP, temp, pH, a_w, หรือ cleaning verification
4. `Food Safety Culture prompts` และ sign-off ที่บังคับตาม sensor state
5. `Guarded flow` ที่กันไม่ให้ผู้ใช้ข้าม critical step ถ้า evidence ยังไม่ครบ

ข้อควรระวังเชิงวิชาการ:

- ATP swab เป็นเครื่องมือ verification ด้านสุขอนามัย ไม่ใช่ตัวแทน microbiological safety โดยตรง
- ต้องไม่ใช้ ATP แทน environmental microbiology plan ในผลิตภัณฑ์หรือ process ที่มีความเสี่ยงสูง

### 17.8 Indicative Control Parameters ที่ควร validate ต่อ product family

ค่าด้านล่างเป็น `indicative design targets` ที่ต้องถูก validate ต่อ family ไม่ใช่ universal limits ใช้ครอบทุกเมนู

| Control Domain | ตัวอย่าง parameter | หมายเหตุการใช้งาน |
| --- | --- | --- |
| Acidification | `equilibrium pH target band` | ใช้กับ acidified base หรือสูตรที่พึ่ง acidity เป็น safety hurdle |
| Water activity | `a_w target band` | ใช้กับ paste / fermented / moisture-sensitive component ที่ shelf life ยาว |
| Thermal kill | internal temp + dwell time | ต้องสอดคล้องกับชนิดโปรตีนและ validated lethality path |
| Cooling | time-temperature curve | ใช้ตัดสินว่า cooling ผ่านหรือ hold batch |
| Hot delivery | dispatch window + decay profile | ใช้กับ menu ที่ quality/safety พึ่งเวลาหลังแพ็ก |
| Sensory | color band, texture band, panel threshold | ใช้เป็น release control เชิงแบรนด์และ consistency |
| Phytochemical | curcumin %, citral retention, volatile handling | ใช้กับ premium differentiation และ raw-material control |

### 17.9 Capability ที่ระบบควรเพิ่มจากรายงานฉบับนี้

จากรายงานเชิงลึกนี้ capability ใหม่ที่ควรถูกยกระดับเป็น roadmap อย่างเป็นทางการคือ:

1. `allergen_matrix`
2. `digital_labeling_and_menu_flags`
3. `sensory_specs_and_panel_program`
4. `phytochemical_marker_program`
5. `lot_genealogy_and_mock_recall`
6. `environmental_monitoring_program`
7. `cultural_intent_and_authenticity_notes`
8. `iot_temperature_and_dispatch_monitoring`

ความสามารถเหล่านี้ควรผูกกับ section 16 เดิม ไม่ได้มาแทนที่ แต่ทำหน้าที่เติมจาก `quality evidence layer` ให้กลายเป็น `premium + compliant operating system`

### 17.10 Strategic Roadmap 6 เดือน

#### ระยะที่ 1: Compliance Baseline (เดือน 1-2)

เป้าหมาย: ลด legal risk และสร้างระบบ trace ขั้นต่ำที่ audit ได้

1. สร้าง allergen matrix สำหรับทุก family หลัก
2. ทำ digital menu flag และ label governance
3. บังคับ lot numbering และ scan-in วัตถุดิบ 100%
4. ทำ batch hold / release / quarantine workflow
5. วาง calibration register สำหรับเครื่องมือ critical ทั้งหมด

#### ระยะที่ 2: Premium Consistency (เดือน 3-4)

เป้าหมาย: เปลี่ยนความอร่อยให้เป็น measurable brand standard

1. ตั้ง sensory standard สำหรับสี, กลิ่น, texture, release threshold
2. เพิ่ม pH / a_w / post-cooking QC ใน family ที่เกี่ยวข้อง
3. เริ่ม supplier COA tracking และ approved vendor criteria
4. ผูก phytochemical control เข้ากับ raw material specs และ playbooks
5. เพิ่ม dispatch window / cook-chill validation สำหรับ menu delivery สำคัญ

#### ระยะที่ 3: World-Class Differentiation (เดือน 5-6)

เป้าหมาย: ทำให้ระบบเป็น premium Thai curry operating intelligence จริง

1. เริ่ม environmental monitoring + ATP swab + CAPA loop
2. ทำ mock recall drill และวัด recall SLA จริง
3. เพิ่ม cultural intent / authenticity canon ใน knowledge principles
4. ติดตั้ง continuous monitoring ตามจุดเสี่ยงหลัก
5. ทดลอง differentiator เช่น electronic nose หรือ origin-linked premium storytelling ใน family สำคัญ

### 17.11 ข้อสรุปเชิงวิชาการและเชิงระบบ

ถ้าสรุปในฐานะระบบ food science + industrial SOP สำหรับพนักงานทั่วไป ระบบนี้มีฐานที่แข็งมากกว่าคู่แข่งแล้วในด้าน phytochemistry, decoupled production, และ governance แต่การจะขึ้นสู่เกณฑ์สากลอย่างน่าเชื่อถือ ต้องเติม 3 ชั้นพร้อมกัน:

1. `Regulatory controls` ที่กันความเสี่ยงทางกฎหมายและความปลอดภัย
2. `Quantitative quality evidence` ที่พิสูจน์ได้ระดับ batch และ delivery window
3. `Cultural and sensory intelligence` ที่รักษา premium Thai identity ให้คงที่ใน scale อุตสาหกรรม

เมื่อครบทั้ง 3 ชั้นนี้ ระบบจะไม่ใช่แค่แพลตฟอร์มสำหรับอนุมัติคู่มือ แต่จะกลายเป็น `Thai Curry Industrial Intelligence System` ที่ตอบได้ครบทั้งเรื่องความปลอดภัย ความสม่ำเสมอ ความแท้ของรสชาติ และความพร้อมต่อการ audit ระดับสากล

## 18. Quality Evidence Layer Schema

section นี้แปลงข้อเสนอจาก section 16-17 ให้กลายเป็น schema ระดับใช้งานจริงสำหรับ `quality evidence layer` ซึ่งทำหน้าที่เก็บหลักฐานของสิ่งที่เกิดขึ้นจริงในการผลิต แยกจาก `knowledge package layer` ที่เก็บสิ่งที่ควรทำตามมาตรฐาน

### 18.1 บทบาทของชั้นข้อมูลนี้

ระบบต้องแยก `normative truth` ออกจาก `observed truth` ชัดเจน:

1. `knowledge_packages` และ `release_projections` บอกว่าอะไรคือมาตรฐานที่ควรทำ
2. `quality evidence layer` บอกว่า batch จริงทำอะไร, วัดอะไร, ผ่านหรือไม่, และถูกปล่อยหรือ hold อย่างไร
3. package อาจ approved และ released แล้ว แต่ batch วันนี้ยังต้อง on-hold ได้ ถ้าหลักฐานจริงไม่ผ่าน spec
4. runtime manual ห้ามถูกเขียนทับจาก batch evidence แต่ batch release ต้องอาศัย batch evidence ในการตัดสินใจ

### 18.2 ตารางหลักที่ควรมีใน MVP

| Table | บทบาท | owner หลัก |
| --- | --- | --- |
| `quality_specs` | เก็บ target bands และเกณฑ์ QC ที่ต้องใช้จริงต่อ product/process | food science + QA |
| `production_batches` | เก็บ batch จริงที่เกิดขึ้นในครัวกลางหรือสาขา | operations |
| `batch_measurements` | เก็บค่าที่วัดจริง เช่น pH, a_w, temp, cooling curve | QA / operations |
| `batch_dispositions` | เก็บผลตัดสินระดับ batch เช่น released, on_hold, quarantine | QA / release owner |
| `allergen_matrix` | เก็บ declaration และ cross-contact control ต่อ menu/component | QA / regulatory |
| `source_lots` | เก็บ lot ของวัตถุดิบขาเข้า | supply chain / QC |
| `batch_lot_links` | เก็บความสัมพันธ์ 2-way trace ระหว่าง batch กับ lot ที่ใช้จริง | operations |
| `instrument_calibrations` | เก็บสถานะความพร้อมของเครื่องมือวัด | QA / engineering |
| `delivery_profiles` | เก็บ dispatch window และ post-pack safety envelope | operations + QA |

### 18.3 ตาราง `quality_specs`

ใช้เก็บ specification ที่ต้องถูกวัดจริงระหว่างการผลิต ไม่ใช่แค่ note ใน SOP

| Field | Type | ความหมาย |
| --- | --- | --- |
| `id` | uuid | primary key |
| `package_id` | uuid fk nullable | package ต้นทางของ spec |
| `release_projection_id` | uuid fk nullable | release version ที่ spec นี้ผูกอยู่ |
| `runtime_key` | text | เช่น `CP-02`, `CB-01`, หรือ menu key |
| `spec_code` | text unique | เช่น `SPEC-CB01-PH-01` |
| `applies_to_type` | text | เช่น `family`, `component`, `menu`, `batch_stage` |
| `applies_to_key` | text | key ของสิ่งที่ spec นี้ครอบ |
| `control_domain` | text | เช่น `pH`, `a_w`, `thermal`, `cooling`, `sensory`, `packaging`, `delivery` |
| `parameter_name` | text | ชื่อ parameter ที่วัด |
| `target_min` | numeric nullable | ค่าต่ำสุดที่ยอมรับ |
| `target_max` | numeric nullable | ค่าสูงสุดที่ยอมรับ |
| `target_text` | text nullable | สำหรับ spec ที่เป็นข้อความหรือ stepwise band |
| `unit` | text nullable | เช่น `pH`, `a_w`, `°C`, `RLU`, `min` |
| `criticality` | text | เช่น `ccp`, `oprp`, `quality_release`, `reference_only` |
| `sampling_method` | text | วิธี sampling |
| `test_frequency` | text | เช่น `each_batch`, `hourly`, `per_shift`, `weekly` |
| `instrument_type` | text nullable | เครื่องมือที่ต้องใช้ |
| `disposition_rule` | text | ถ้าหลุด spec ต้องทำอะไร |
| `is_release_blocker` | boolean | ถ้าไม่ผ่านแล้วห้ามปล่อย batch หรือไม่ |
| `market_scope` | text nullable | ตลาดปลายทางถ้า spec ผูกกับ regulation เฉพาะตลาด |
| `notes` | text nullable | หมายเหตุเพิ่มเติม |

กติกา:

1. spec ที่ใช้ตัดสิน batch release ต้องมี `is_release_blocker = true`
2. spec ที่มาจาก released package ควร trace ย้อนกลับได้ถึง `release_projection_id`
3. ค่าอย่าง pH, a_w, และ delivery window ต้องเป็น validated product-specific bands ไม่ใช่ universal constant

### 18.4 ตาราง `production_batches`

ใช้เก็บ batch จริงที่เกิดขึ้นในระบบปฏิบัติการ

| Field | Type | ความหมาย |
| --- | --- | --- |
| `id` | uuid | primary key |
| `batch_code` | text unique | เช่น `CP-02-20260404-B01` |
| `runtime_key` | text | family หรือ menu key ที่ batch นี้อ้างอิง |
| `release_projection_id` | uuid fk | projection version ที่ batch นี้ใช้จริง |
| `package_id` | uuid fk nullable | package ต้นทางสำหรับ trace back |
| `stage_type` | text | เช่น `paste`, `master_sauce`, `assembly`, `final_menu` |
| `site_code` | text | ครัวกลางหรือสาขาที่ผลิต |
| `parent_batch_id` | uuid fk nullable | ใช้เชื่อม upstream/downstream genealogy |
| `started_at` | timestamptz | เวลาเริ่มผลิต |
| `finished_at` | timestamptz nullable | เวลาจบผลิต |
| `operator_id` | text nullable | ผู้รับผิดชอบหลัก |
| `process_state` | text | เช่น `in_process`, `awaiting_qc`, `closed` |
| `notes` | text nullable | หมายเหตุ batch |

กติกา:

1. batch ที่จะใช้ในระบบ controlled flow ต้องมี `release_projection_id` เสมอ
2. batch ลูก เช่น assembly batch ควร trace กลับไปยัง parent batch เช่น master sauce batch ได้
3. `process_state` ไม่ใช่ disposition; การตัดสิน hold/release ต้องอยู่ใน `batch_dispositions`

### 18.5 ตาราง `batch_measurements`

ใช้เก็บ evidence จริงของสิ่งที่วัดในแต่ละ batch

| Field | Type | ความหมาย |
| --- | --- | --- |
| `id` | uuid | primary key |
| `batch_id` | uuid fk | อ้างถึง batch |
| `quality_spec_id` | uuid fk nullable | spec ที่ใช้ตัดสิน measurement นี้ |
| `measure_type` | text | เช่น `pH`, `a_w`, `internal_temp`, `cooling_time`, `seal_check` |
| `sample_point` | text nullable | จุดที่วัด เช่น `post-cook`, `equilibrium`, `dispatch`, `core_temp` |
| `observed_value` | numeric nullable | ค่าที่วัดได้ |
| `observed_text` | text nullable | ใช้กับผลแบบ pass/fail text หรือ sensory note |
| `unit` | text nullable | หน่วยที่วัด |
| `pass_fail` | text | เช่น `pass`, `fail`, `warning`, `na` |
| `measured_at` | timestamptz | เวลาวัด |
| `measured_by` | text nullable | ผู้วัด |
| `instrument_code` | text nullable | เครื่องมือที่ใช้ |
| `calibration_record_id` | uuid fk nullable | อ้าง calibration ที่ใช้รองรับ measurement นี้ |
| `evidence_uri` | text nullable | รูป, graph, sensor file, attachment |
| `notes` | text nullable | หมายเหตุเพิ่มเติม |

กติกา:

1. measurement ที่ใช้ปล่อย batch ต้องผูกกับ `quality_spec_id` หรือมี policy ที่ตรวจสอบได้ว่าใช้ spec ใด
2. measurement จากเครื่องมือที่ calibration หมดอายุควรถูก mark เป็น invalid หรือ block disposition
3. cooling curve และ delivery monitoring ควรรองรับ evidence แบบไฟล์หรือ time-series attachment

### 18.6 ตาราง `batch_dispositions`

ใช้เก็บผลตัดสินเชิงคุณภาพและความปลอดภัยระดับ batch

| Field | Type | ความหมาย |
| --- | --- | --- |
| `id` | uuid | primary key |
| `batch_id` | uuid fk | อ้างถึง batch |
| `disposition` | text | เช่น `pending_qc`, `released`, `on_hold`, `quarantine`, `rework`, `rejected`, `discarded` |
| `reason_code` | text nullable | เหตุผลหลักของ disposition |
| `trigger_measurement_id` | uuid fk nullable | measurement ที่เป็นต้นเหตุ |
| `decision_notes` | text nullable | รายละเอียดการตัดสิน |
| `decided_by` | text | ผู้ตัดสิน |
| `decided_at` | timestamptz | เวลาตัดสิน |

กติกา:

1. ให้ใช้ append-only history แล้ว derive “current disposition” จาก row ล่าสุด แทนการ update ทับค่าเดิม
2. batch ที่ยังไม่มี disposition ปล่อยใช้งานต้องถือว่า `not releasable`
3. hold, quarantine, rework ต้อง trace กลับไปยังเหตุผลและหลักฐานที่ชัดเจน

### 18.7 ตาราง `allergen_matrix`

ใช้เก็บข้อมูลสารก่อภูมิแพ้ทั้งในเชิง declaration และ cross-contact risk

| Field | Type | ความหมาย |
| --- | --- | --- |
| `id` | uuid | primary key |
| `package_id` | uuid fk nullable | package ที่กำหนด matrix นี้ |
| `release_projection_id` | uuid fk nullable | version ที่ใช้งานจริง |
| `entity_type` | text | เช่น `menu`, `component`, `base` |
| `entity_key` | text | key ของ menu/component |
| `market_profile` | text | เช่น `TH`, `US`, `EU` |
| `allergen_code` | text | เช่น `crustacean`, `fish`, `peanut`, `tree_nut`, `soy`, `sesame`, `gluten` |
| `declaration_type` | text | เช่น `contains`, `may_contain`, `not_expected` |
| `source_component` | text nullable | มาจาก ingredient/component ไหน |
| `cross_contact_control` | text nullable | dedicated tool, cleaning sequence, line clearance |
| `label_statement` | text | ข้อความที่จะไปอยู่ใน label/menu flag |
| `verification_required` | boolean | ต้องมี verification เพิ่มก่อนปล่อยหรือไม่ |

กติกา:

1. allergen matrix ต้อง version ตาม release projection ไม่ใช่เป็นข้อมูลลอยนอกระบบ
2. destination market ต่างกันอาจมี declaration ต่างกัน จึงต้องมี `market_profile`
3. การแก้ label statement หรือ declaration logic ควรถูกถือเป็น governed change

### 18.8 ตาราง `source_lots`

ใช้เก็บ lot วัตถุดิบขาเข้าและ metadata ที่จำเป็นต่อ supplier traceability

| Field | Type | ความหมาย |
| --- | --- | --- |
| `id` | uuid | primary key |
| `internal_lot_code` | text unique | lot code ภายในระบบ |
| `supplier_code` | text | รหัส supplier |
| `supplier_lot_code` | text | lot code จาก supplier |
| `ingredient_key` | text | วัตถุดิบที่รับเข้า |
| `origin_region` | text nullable | แหล่งที่มาเชิงภูมิศาสตร์ |
| `received_at` | timestamptz | เวลารับเข้า |
| `expiry_at` | timestamptz nullable | วันหมดอายุ |
| `coa_reference` | text nullable | COA / specification file |
| `incoming_qc_status` | text | เช่น `pending`, `accepted`, `rejected`, `conditional` |
| `storage_condition` | text nullable | เงื่อนไขเก็บ |
| `notes` | text nullable | หมายเหตุอื่น |

### 18.9 ตาราง `batch_lot_links`

ใช้สร้าง 2-way traceability ระหว่าง batch ที่ผลิตกับ lot วัตถุดิบหรือ packaging ที่ใช้จริง

| Field | Type | ความหมาย |
| --- | --- | --- |
| `id` | uuid | primary key |
| `batch_id` | uuid fk | อ้างถึง batch |
| `source_lot_id` | uuid fk | อ้างถึง lot วัตถุดิบ |
| `usage_role` | text | เช่น `ingredient`, `packaging`, `processing_aid` |
| `quantity_used` | numeric nullable | ปริมาณที่ใช้ |
| `unit` | text nullable | หน่วย |
| `scanned_in_at` | timestamptz nullable | เวลา scan-in |
| `notes` | text nullable | หมายเหตุ |

กติกา:

1. batch ที่ปล่อยได้ควร trace ย้อนกลับได้ถึง source lot หลักทั้งหมด
2. mock recall ต้อง query จาก table นี้ได้ทั้งย้อนกลับและไปข้างหน้า
3. ถ้าไม่มี link ของ lot สำคัญ batch ควรถูก block จาก standard release path

### 18.10 ตาราง `instrument_calibrations`

ใช้คุมความน่าเชื่อถือของเครื่องมือวัดทั้งหมด

| Field | Type | ความหมาย |
| --- | --- | --- |
| `id` | uuid | primary key |
| `instrument_code` | text unique | รหัสเครื่องมือ |
| `instrument_type` | text | เช่น `pH_meter`, `refractometer`, `thermometer`, `scale` |
| `serial_number` | text nullable | serial ของอุปกรณ์ |
| `calibrated_at` | timestamptz | วันที่สอบเทียบล่าสุด |
| `due_at` | timestamptz | วันครบกำหนดครั้งถัดไป |
| `status` | text | เช่น `valid`, `due_soon`, `expired`, `locked_out` |
| `standard_used` | text nullable | มาตรฐานที่ใช้ calibrate |
| `result_summary` | text nullable | ผลสรุป |
| `locked_out_at` | timestamptz nullable | วัน lock out ถ้ามี |

กติกา:

1. measurement ที่ critical ไม่ควรยอมรับจาก instrument ที่ `status != valid`
2. ถ้าเครื่องมือหมดอายุ calibration ระบบควร block การบันทึกบาง measurement หรือ mark invalid อย่างชัดเจน

### 18.11 ตาราง `delivery_profiles`

ใช้เก็บ post-pack safety window และ delivery envelope ระดับ menu หรือ family

| Field | Type | ความหมาย |
| --- | --- | --- |
| `id` | uuid | primary key |
| `package_id` | uuid fk nullable | package ต้นทาง |
| `release_projection_id` | uuid fk nullable | release version ที่ใช้ |
| `menu_key` | text | menu ที่ profile นี้ครอบ |
| `dispatch_window_min` | integer nullable | นาทีสูงสุดที่ควร dispatch |
| `delivery_hold_limit_min` | integer nullable | นาทีสูงสุดที่ถือว่ายังอยู่ใน validated window |
| `hot_hold_temp_min_c` | numeric nullable | อุณหภูมิต่ำสุดที่คาดไว้ก่อนออก dispatch |
| `packaging_type` | text nullable | ชนิดภาชนะ |
| `seal_type` | text nullable | รูปแบบ seal |
| `decay_model_notes` | text nullable | หมายเหตุการ decay ของอุณหภูมิ/คุณภาพ |
| `delayed_rider_action` | text nullable | SOP หาก rider delay |

### 18.12 ตาราง phase 2 ที่ควรเตรียมไว้

เมื่อ MVP เสถียรแล้ว ควรขยายต่อด้วย:

| Table | บทบาท |
| --- | --- |
| `sensory_panel_results` | เก็บผล descriptive / hedonic scoring และ release threshold |
| `environmental_checks` | เก็บ ATP swab, sanitation verification, environmental observations |
| `supplier_coa_records` | เก็บ COA, heavy metal, moisture, marker compounds ต่อ lot |
| `digital_labels` | เก็บ label payload, allergen statement, QR reference, market-specific claims |
| `capa_cases` | เก็บ deviation, root cause, corrective / preventive action |

### 18.13 ความสัมพันธ์ของข้อมูลที่แนะนำ

```text
knowledge_packages 1 -> N quality_specs
release_projections 1 -> N production_batches
production_batches 1 -> N batch_measurements
production_batches 1 -> N batch_dispositions
release_projections 1 -> N allergen_matrix
source_lots 1 -> N batch_lot_links
production_batches 1 -> N batch_lot_links
release_projections 1 -> N delivery_profiles
instrument_calibrations 1 -> N batch_measurements
```

หลักการเชิงสถาปัตยกรรม:

1. knowledge/release layer เก็บ standard และ frozen release intent
2. evidence layer เก็บ observed facts ของ lot, batch, measurement, และ disposition
3. release projection ไม่ควรถูกแก้จาก evidence layer แต่ batch disposition สามารถ block operational release ของสินค้าจริงได้

### 18.14 กติกาเชิงระบบและ DB constraints ที่ควรบังคับ

1. `production_batches.release_projection_id` ต้องไม่เป็นค่าว่างสำหรับ controlled product flow
2. 1 `runtime_key` ต้องมี `release_projections.release_status = active` ได้ไม่เกิน 1 row ตามกติกาใน section 6 และ 9
3. batch ที่ยังไม่มี disposition แบบ `released` ต้องไม่ถูกใช้เป็น input ของ downstream dispatch flow ยกเว้น policy อนุญาตชัดเจน
4. measurement ที่ผูกกับ spec แบบ release-blocking ต้องผ่านก่อน จึงจะเปลี่ยน disposition เป็น `released` ได้
5. allergen matrix, digital label, และ market profile ต้อง version ตาม release projection ที่ใช้งานจริง
6. lot genealogy ต้อง query ได้ทั้ง backward trace และ forward trace สำหรับ mock recall
7. instrument ที่หมดอายุ calibration ต้อง block critical measurement path หรือ mark result invalid อย่างชัดเจน

### 18.15 Minimal Implementation Order

ถ้าจะลงมือแบบ pragmatic ที่สุด ลำดับทำที่คุ้มที่สุดคือ:

1. `quality_specs`
2. `production_batches`
3. `batch_measurements`
4. `batch_dispositions`
5. `source_lots` + `batch_lot_links`
6. `allergen_matrix`
7. `instrument_calibrations`
8. `delivery_profiles`

ลำดับนี้จะทำให้ระบบตอบคำถามสำคัญได้เร็วที่สุดว่า:

1. spec ที่ต้องคุมคืออะไร
2. batch นี้วัดอะไรไปแล้วบ้าง
3. batch นี้ปล่อยได้หรือยัง
4. ถ้ามี incident จะ trace ย้อนกลับหา lot ต้นทางได้หรือไม่

## 19. Identity, Claims, และ RLS Architecture

หลังจากมี schema, orchestration function, และ evidence layer แล้ว สิ่งที่ต้องล็อกต่อทันทีคือ `identity boundary` เพราะตอนนี้ React app ยังมีเพียง `workspaceAudience = central | branch` ซึ่งเป็น state ฝั่ง UX ไม่ใช่ security boundary

หลักคิดที่ควรยึดมีดังนี้:

1. `workspaceAudience` ในแอปใช้สำหรับสลับมุมมองเท่านั้น ไม่ใช่สิทธิ์เข้าถึงข้อมูล
2. security boundary จริงต้องอยู่ที่ Supabase JWT claims + RLS
3. branch/runtime client ต้องเห็นเฉพาะ live payload ที่ปล่อยแล้วและ evidence ของ site ที่ตนรับผิดชอบ
4. package drafts, claims, review notes, risk flags, และ release history ต้องมองเห็นได้เฉพาะ central/reviewer/release roles
5. mutation สำคัญที่แตะ `package_status`, `release_status`, หรือ batch disposition ต้องวิ่งผ่าน RPC/service function ที่ตรวจ role และ site access ก่อนเสมอ

### 19.1 JWT Claim Contract ที่แนะนำ

| Claim path | Type | ตัวอย่าง | ความหมาย |
| --- | --- | --- | --- |
| `app_metadata.roles` | `text[]` | `['branch_manager']` | app roles หลักของผู้ใช้ |
| `app_metadata.workspace_audiences` | `text[]` | `['branch']` | audience ที่ UI อนุญาตให้สลับได้ |
| `app_metadata.site_codes` | `text[]` | `['BKK-SILOM-01']` | site ที่อ่าน batch/evidence ได้ |
| `app_metadata.capabilities` | `text[]` | `['batch.release_local']` | capability เฉพาะทางในอนาคต |
| `app_metadata.market_scopes` | `text[]` | `['th']` | market profile ที่เกี่ยวข้องกับ label/allergen |
| `app_metadata.employee_code` | `text` | `EMP-1042` | actor identifier สำหรับ audit |

ตัวอย่าง JWT payload ที่ควรยึดเป็น contract:

```json
{
  "app_metadata": {
    "roles": ["branch_manager"],
    "workspace_audiences": ["branch"],
    "site_codes": ["BKK-SILOM-01"],
    "capabilities": ["batch.release_local"],
    "market_scopes": ["th"],
    "employee_code": "EMP-1042"
  }
}
```

### 19.2 Canonical App Roles

| App role | audience หลัก | สิ่งที่ควรทำได้ |
| --- | --- | --- |
| `branch_operator` | `branch` | อ่าน active runtime payload, อ่าน batch ของ site ตัวเอง, บันทึก measurement ผ่าน RPC |
| `branch_manager` | `branch` | ทำทุกอย่างที่ branch operator ทำได้ และตัดสิน disposition หน้างานใน site ของตัวเอง |
| `central_operator` | `central` | เห็น batch/evidence ข้าม site, คุม flow ฝั่งครัวกลาง, ช่วยตัดสิน hold/rework |
| `knowledge_curator` | `central` | curate package, เตรียมเอกสาร, sync package status จาก review |
| `food_science` | `central` | review claims, pH, aw, shelf life, thermal and safety logic |
| `operations` | `central` | review feasibility, SOP, training load, branch execution risk |
| `finance` | `central` | review cost, yield, GP guardrail, commercial viability |
| `qa_release` | `central` | gate release, batch release decision, QA override ที่มีหลักฐานรองรับ |
| `executive_owner` | `central` | sign-off high-risk/red-zone release และ override เชิงนโยบาย |
| `admin` | `central` หรือทั้งสอง | ดูแล policy, emergency access, และ platform administration |

### 19.3 RLS Boundary ตามกลุ่มตาราง

| กลุ่มข้อมูล | branch roles | central/reviewer roles | release roles |
| --- | --- | --- | --- |
| `release_projections` ที่ `active` | อ่านได้ | อ่านได้ | อ่านได้ |
| package drafts เช่น `knowledge_packages`, `knowledge_documents`, `scientific_claims` | ห้ามอ่าน | อ่านได้ | อ่านได้ |
| `review_tasks` | ห้ามอ่าน | อ่านได้ตาม role | อ่านได้ทั้งหมด |
| `production_batches`, `batch_measurements`, `batch_dispositions` | อ่านได้เฉพาะ `site_code` ของตัวเอง | อ่านได้ทั้งหมด | อ่านได้ทั้งหมด |
| `source_lots`, `batch_lot_links` | อ่านได้เฉพาะ lot ที่โยงกับ site ตัวเอง | อ่านได้ทั้งหมด | อ่านได้ทั้งหมด |
| `audit_events` | ห้ามอ่านโดย default | จำกัดเฉพาะบาง role | อ่านได้เต็ม |

### 19.4 Hard Rules เชิงความปลอดภัย

1. runtime ห้าม query draft tables เพื่อสร้าง manual เอง ต้องอ่านจาก active `release_projections.bundle_snapshot` เท่านั้น
2. `review_tasks` ต้องแก้ผ่าน RPC ที่ validate `review_role` ของ caller ไม่ใช่เปิด `update` policy ตรง ๆ
3. ฟังก์ชัน `security definer` ทุกตัวต้อง derive actor จาก JWT/auth context ก่อน ไม่เชื่อ string actor จาก client โดยตรง
4. การปล่อย package ที่ `risk_level = high` พร้อม explicit override ควรให้ได้เฉพาะ `executive_owner` หรือ `admin`
5. ถ้า caller เป็น branch role แต่ไม่มี `site_code` ตรงกับ batch นั้น ให้ถือว่าไม่มีสิทธิ์แม้ UI จะเปิดหน้าจอนั้นได้

รายละเอียด implementation-ready อยู่ในเอกสาร [docs/KNOWLEDGE_AUTH_RLS_MODEL_TH.md](docs/KNOWLEDGE_AUTH_RLS_MODEL_TH.md) และ migration [supabase/migrations/20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql](supabase/migrations/20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql)

## 20. Service / RPC Transaction Spec

เมื่อใช้ RLS แบบจริงจัง client ไม่ควรเขียนหลายตารางตรง ๆ เพื่อขยับ state สำคัญ แต่ควรเรียก RPC/service transaction ที่รวม guard, audit, และ state transition ไว้จุดเดียว

### 20.1 RPC ที่ควรถือเป็นแกนหลัก

| RPC / function | actor หลัก | สิ่งที่ทำ | guard สำคัญ |
| --- | --- | --- | --- |
| `submit_review_task_decision(...)` | reviewer ตาม role | บันทึกผล review task + audit + sync package status | caller ต้องตรงกับ `review_role` หรือเป็น release authority |
| `sync_package_status_from_review_tasks(...)` | `knowledge_curator`, reviewer ที่เกี่ยวข้องผ่าน orchestration, `qa_release`, `executive_owner`, `admin` | รวมผล review แล้วขยับ `package_status` | ห้ามใช้กับ package ที่ `released` หรือ `archived` |
| `activate_release_projection(...)` | `qa_release`, `executive_owner`, `admin` | ปล่อย active projection เดียวต่อ `runtime_key` | package ต้อง approved และ high-risk override ต้องมี role ที่สูงพอ |
| `rollback_release_projection(...)` | `qa_release`, `executive_owner`, `admin` | rollback active projection กลับ target ที่ restorable | projection ต้นทางต้อง active และ target ต้องมี runtime_key เดียวกัน |
| `append_batch_disposition(...)` | `branch_manager`, `central_operator`, `qa_release`, `admin` | append disposition ของ batch | caller ต้องมี site access หรือเป็น governance role และ release blocker ต้องผ่านก่อนถ้าจะ `released` |
| `batch_release_blocker_count(...)` | authenticated / service | นับ blocker specs ของ batch | ใช้เป็น guard function ไม่ใช่ source of truth |

### 20.2 RPC ที่ควรทำต่อในรอบถัดไป

1. `request_package_review(...)` เพื่อเปิด review tasks แบบมาตรฐานและขยับ package เป็น `in_review`
2. `record_batch_measurement(...)` เพื่อบันทึก measurement พร้อมตรวจ instrument/calibration และผูก `quality_spec_id`
3. `start_mock_recall(...)` หรือ trace helper เพื่อดึง backward/forward genealogy จาก `source_lots` และ `batch_lot_links`

### 20.3 กติกาเชิงบริการ

1. client ควรส่ง intent ที่เล็กและชัด เช่น “approve review task นี้” ไม่ใช่ส่ง package object ทั้งก้อนกลับมา overwrite
2. RPC ต้องคืนค่า row id หรือ state ใหม่ที่ client ใช้ refresh view ได้ทันที
3. ทุก transaction สำคัญต้องเขียน `audit_events` เสมอ
4. ถ้า operation ต้องข้ามหลายตาราง ให้ถือว่า orchestration function เป็น single source of mutation path

สเปกละเอียดระดับ field-by-field และ flow-by-flow อยู่ในเอกสาร [docs/KNOWLEDGE_SERVICE_TRANSACTION_SPEC_TH.md](docs/KNOWLEDGE_SERVICE_TRANSACTION_SPEC_TH.md)

## 21. Franchise-Grade Delta จากเอกสารผู้เชี่ยวชาญเพิ่มเติม

เอกสารเพิ่มเติมล่าสุดไม่ได้หักล้าง blueprint เดิม แต่ทำให้เห็นชัดว่าเรายังต้องเติม `franchise execution layer` อีกชั้นหนึ่ง ถ้าจะยกระบบนี้จาก `knowledge-controlled premium kitchen` ไปสู่ `international franchise operating system`

### 21.1 สิ่งที่รายงานใหม่นี้ยืนยันว่า architecture เดิมมาถูกทางแล้ว

รายงานใหม่ยืนยันจุดแข็งเดิมของระบบอย่างชัดเจน:

1. phytochemistry precision ของระบบปัจจุบันเป็น moat จริง เพราะอธิบาย compound, thermal path, และ sensory mechanism ได้ลึกกว่าครัว cloud kitchen ทั่วไป
2. decoupled production model ที่แยก upstream prep ออกจาก branch assembly เป็นฐานที่ถูกต้องสำหรับ non-chef scale-up
3. package/review/release governance ที่เราสร้างไว้แล้ว เป็นรากฐานที่ใกล้ระบบ quality-controlled deployment มากกว่าคู่มือครัวทั่วไป

ดังนั้นทิศทางหลักไม่ต้องรื้อ แต่ต้องเพิ่มชั้น `regulatory evidence`, `temporary operational control`, และ `franchise workforce verification` ให้ครบ

### 21.2 Delta ใหม่ที่ระบบยังไม่มีจริง

สิ่งที่รายงานใหม่เติมเข้ามาแบบมีนัยสำคัญ ไม่ใช่แค่การย้ำของเดิม มีดังนี้:

| Domain | สิ่งที่มีแล้วใน architecture ปัจจุบัน | สิ่งที่ยังขาดจริง |
| --- | --- | --- |
| PK01 Raw Material + Phytochemical Standardization | `quality_specs`, `source_lots`, phase-2 `supplier_coa_records` | approved vendor program, intake review ที่ดู marker compounds, และ compensatory adjustment path |
| PK02 Process & Kinetic Modeling | `knowledge_documents`, `document_sections.structured_payload`, `operational_modules.payload_json` | thermal processing map, rheology/dispenser validation, และ machine-facing process model ที่ query ได้ |
| PK03 SWAT + Deliverable Anthropology | `delivery_profiles`, `quality_specs`, `batch_measurements` | visual fingerprint check, handover evidence, และ consumer-facing premium release rules |
| Risk-based Approval | `risk_level`, `review_tasks`, `release_projections` | temporary site-scoped override flow สำหรับ Level 1 daily deviations |
| Workforce Verification | review/release flow ฝั่ง package | `See it, Try it, Check it`, station certification, และ KDS login gate |
| AIQC / Hygiene / Blended Audit | phase-2 `environmental_checks`, `capa_cases` | AI compliance observation, remote audit stream references, และ visual non-conformance records |
| ESG / Waste / Yield Sensitivity | yield/costing logic มีบางส่วนแล้ว | waste tracking loop และ sensitivity analysis ที่ feed กลับเข้า knowledge package |

ประเด็นสำคัญที่สุดคือ: architecture ปัจจุบันจัดการ `versioned standard` ได้ดี แต่ยังไม่ครอบ `temporary deviation`, `staff authorization`, และ `proof of execution at handover` ได้ครบ

### 21.3 การ map 3 ระดับ approval กับ architecture ปัจจุบัน

รายงานใหม่เสนอ risk-based approval 3 ระดับ ซึ่งควร map เข้ากับโมเดลปัจจุบันแบบนี้:

| ระดับ | ลักษณะการเปลี่ยนแปลง | โมเดลที่ควรใช้ |
| --- | --- | --- |
| Level 1 `Operational Override` | deviation ชั่วคราวรายวัน เช่น เปลี่ยน vendor ผักสดหรือปรับ flow site เดียว | ไม่ควรแก้ `release_projection` ตรง แต่ควรมี `operational_override_requests` ที่มีอายุ, มี site scope, และมี audit |
| Level 2 `Standard Knowledge Update` | เปลี่ยน SOP, เพิ่มเมนู, ปรับ playbook ใน family เดิม | ใช้ `knowledge_packages` + `review_tasks` + `release_projections` ตามที่ออกแบบแล้ว |
| Level 3 `Critical / Red Zone Change` | เปลี่ยน core recipe, yield standard, pH/a_w basis, หรือ safety path | ใช้ flow เดิม แต่บังคับ `high/red-zone` gate, validation evidence, และ release authority ระดับสูง |

ข้อสรุปเชิงสถาปัตยกรรมคือ `knowledge package system` ไม่ควรถูกยืดไปใช้แทน `temporary deviation system` เพราะสองอย่างนี้คนละเจตนา คนละ SLA และคนละผลกระทบต่อ runtime truth

### 21.4 Deep Data Layer ที่ควร encode แต่ยังไม่จำเป็นต้องแตกเป็น relational table ทุกอย่าง

รายงานใหม่เสนอ thermal map, rheology model, และ Herschel-Buckley behavior ซึ่งสำคัญมาก แต่ไม่ใช่ทุกอย่างต้องรีบแตกเป็น table ตั้งแต่รอบแรก

หลักที่ควรใช้คือ:

1. ถ้าเป็น `validated scientific artifact` ที่ยังอ่านโดยคนเป็นหลัก เช่น thermal map, shear note, process window, หรือ anthropology note ให้เก็บใน `knowledge_documents` หรือ `document_sections.structured_payload` ก่อน
2. ถ้าเป็นค่าที่ต้อง query เพื่อ gate production หรือ compare across batches เช่น pH, a_w, hot-hold temp, dispatch window, color score ให้เก็บใน `quality_specs` + `batch_measurements`
3. ถ้าเป็นเหตุการณ์ปฏิบัติการที่มี owner, TTL, และ approval path ของตัวเอง เช่น operational override, station certification, handover evidence ให้แยกเป็น table ใหม่

แนวทางนี้จะกันไม่ให้ schema บวมเพราะเอา knowledge artifact ทุกชิ้นไปแปลงเป็น normalized table ก่อนเวลาอันควร

### 21.5 Capability ใหม่ที่ควรขึ้น phase 2 / phase 3 อย่างเป็นทางการ

จากเอกสารใหม่นี้ สิ่งที่ควรถูกยกระดับจาก “nice to have” เป็น roadmap อย่างเป็นทางการคือ:

1. `operational_override_requests`
2. `approved_vendors`
3. `supplier_coa_records`
4. `training_verifications`
5. `station_certifications`
6. `verification_events` สำหรับ visual QC, PPE, handwashing, และ AI compliance
7. `dispatch_handover_events`
8. `waste_events`

โดยมีหลักกำกับสำคัญ 3 ข้อ:

1. `blockchain` ไม่จำเป็นสำหรับ MVP; append-only audit + object storage checksum + signed handover evidence เพียงพอและ pragmatic กว่า
2. `sensitivity analysis` ควรเริ่มจาก analytic view/model บน quality + costing data ก่อน ไม่จำเป็นต้องรีบสร้าง transactional table ตั้งแต่วันแรก
3. `AIQC` ควรเริ่มจาก event/evidence model ที่มนุษย์ audit ย้อนหลังได้ ก่อนจะขยับไป auto-blocking ใน production flow จริง

### 21.6 ลำดับทำงานต่อจาก migration ปัจจุบัน

ถ้าต้องลุยต่อจากฐาน schema ที่มีอยู่แล้ว ลำดับที่คุ้มที่สุดคือ:

1. `operational_override_requests` เพราะเป็น gap เชิง approval architecture ที่ยังไม่มีจริง
2. `training_verifications` + `station_certifications` เพราะ non-chef franchise scale จะพังทันทีถ้าไม่มี station gate
3. `approved_vendors` + `supplier_coa_records` เพราะเชื่อมตรงกับ PK01 และ marker/COA compliance
4. `dispatch_handover_events` + `verification_events` เพราะปิด gap SWAT, AIQC, และ proof of handover
5. `waste_events` และ analytic sensitivity layer เพื่อ feed improvement loop กลับเข้า package governance

รายละเอียดเชิง delta, table proposal, และ workflow mapping จากเอกสารผู้เชี่ยวชาญฉบับนี้อยู่ใน [docs/FRANCHISE_GRADE_DELTA_TH.md](docs/FRANCHISE_GRADE_DELTA_TH.md)

phase-2 object set ชุดแรกที่ถูกแตกออกมาเป็น schema/RPC จริงแล้วอยู่ใน [docs/FRANCHISE_EXECUTION_PHASE2_SCHEMA_TH.md](docs/FRANCHISE_EXECUTION_PHASE2_SCHEMA_TH.md) และ migration:

1. [supabase/migrations/20260404150000_franchise_execution_phase2_foundation.sql](supabase/migrations/20260404150000_franchise_execution_phase2_foundation.sql)
2. [supabase/migrations/20260404151000_franchise_execution_phase2_rpcs_and_rls.sql](supabase/migrations/20260404151000_franchise_execution_phase2_rpcs_and_rls.sql)

## 22. Agent Prompt Contract Layer

JSON prompt package ล่าสุดควรถูกมองเป็น `agent-side control plane` ไม่ใช่ replacement ของ `knowledge_packages` หรือ `release_projections`

### 22.1 บทบาทของชั้นนี้

ชั้นนี้ทำหน้าที่บอก AI agent ว่า:

1. hard constraints อะไรห้ามละเมิด เช่น temperature language, FDA internal temp, HACCP danger zone, และ ice-bath protocol
2. compound accuracy อะไรถือเป็น canonical scientific wording
3. CP/CB code system, cross-reference, และ pounding order universal ต้องถูกใช้แบบไหน
4. escalation rule อะไรต้อง stop-and-ask และอะไร proceed ได้
5. output contract ของงานเอกสาร เช่น DOCX width, shading, และ formatting guards

### 22.2 ความสัมพันธ์กับ architecture หลัก

ต้องแยกให้ชัดว่า:

1. `Master AI Prompt Package` ใช้ควบคุมการสร้าง/สรุป/รีวิวของ AI
2. `knowledge_packages` ใช้เก็บ draft และ reviewed knowledge artifact
3. `release_projections` ใช้เก็บ runtime truth ที่ app อ่านจริง
4. ถ้า prompt package ขัดกับ runtime/source data ให้ถือว่าเป็น `fact drift` ที่ต้องผ่าน curator/reviewer flow ไม่ใช่ให้ AI overwrite source of truth เอง

### 22.3 สิ่งที่ package นี้ครอบเพิ่มจาก docs เดิม

จุดที่ JSON prompt package ชุดนี้ให้มาชัดกว่า docs เดิมคือ:

1. machine-readable hard constraints สำหรับ AI ทุกตัว
2. explicit compound accuracy rules เช่น `Curcumin`, `Capsaicin`, `Capsanthin`, `Citral`, `Allicin`, `S-allylcysteine`
3. escalation matrix สำหรับ high/medium/low-risk edits
4. DOCX rendering contract ที่แยกจาก food knowledge architecture
5. agent workflow/checklist สำหรับ read-before-write และ validation ก่อน output

artifact ที่เกี่ยวข้อง:

1. [docs/MASTER_AI_PROMPT_PACKAGE_V1.json](docs/MASTER_AI_PROMPT_PACKAGE_V1.json)
2. [docs/MASTER_AI_PROMPT_PACKAGE_INTEGRATION_TH.md](docs/MASTER_AI_PROMPT_PACKAGE_INTEGRATION_TH.md)

integration note สำคัญคือ prompt package นี้ถูกใช้เป็น `authoring governance layer` ส่วน runtime truth ยังคงอยู่ใน `release_projections.release_status = active` ตามกติกาเดิม

## 23. Agent Orchestration Control Plane

เมื่อระบบต้องแยก AI agents เป็นหลายบทบาทใน production-like flow ควรเพิ่ม control plane ที่เก็บว่าใคร route งาน, ใคร review, ใคร handoff, และ artifact ไหนถูกสร้างขึ้นระหว่างทาง โดยไม่เอา agent run ไปปะปนกับ package/release truth

### 23.1 เป้าหมายของชั้นนี้

ชั้นนี้ใช้สำหรับ:

1. เก็บ registry ของ agent ที่ระบบอนุญาตให้ใช้
2. เก็บ workflow request ระดับธุรกิจ เช่น ingest knowledge, fact alignment, schema proposal, release review, site override analysis
3. เก็บ run history ของแต่ละ agent และ handoff ระหว่าง agents
4. เก็บ artifact ที่ agent สร้าง เช่น draft document, validation report, SQL patch proposal, release diff, override packet
5. ทำให้ระบบ trace ได้ว่า output ไหนมาจาก AI ตัวไหน ภายใต้ prompt contract version ใด

### 23.2 Boundary สำคัญ

ต้องยึด boundary นี้อย่างเข้ม:

1. `agent_workflows` และ `agent_runs` เป็น control-plane audit ของ AI orchestration เท่านั้น
2. `knowledge_packages`, `review_tasks`, `release_projections` ยังเป็น business truth ของ package/review/release ตามเดิม
3. `production_batches`, `batch_measurements`, `batch_dispositions`, `dispatch_handover_events` ยังเป็น observed execution truth ตามเดิม
4. agent output ทุกชิ้นยังต้องถูก promote เข้า workflow business layer ที่ถูกต้องก่อนจึงจะมีผลจริง

### 23.3 Object ชุดแรกที่ควรมี

1. `agent_definitions`
2. `agent_workflows`
3. `agent_runs`
4. `agent_handoffs`
5. `agent_artifacts`

### 23.4 ใช้กับงานชนิดใด

ตัวอย่าง workflow ที่เหมาะกับชั้นนี้:

1. ingest prompt package ใหม่แล้ว route ไป `Knowledge Curator` -> `Food Science Reviewer` -> `Runtime Playbook Builder`
2. ขอ schema change แล้ว route ไป `System Orchestrator` -> `Schema Orchestrator` -> `Release QA Reviewer`
3. วิเคราะห์ site issue แล้ว route ไป `Franchise Execution Designer` -> `Schema Orchestrator` หรือ `Runtime Playbook Builder`
4. รัน release-readiness review โดย route ไป `Release QA Reviewer` แบบ evidence-backed

### 23.5 สถานะและการ promote

หลักการที่ต้องคงไว้:

1. workflow ที่ `completed` ไม่ได้แปลว่า runtime เปลี่ยนแล้ว
2. artifact ที่ status เป็น `proposed` ยังไม่มีผลกับ package/release data
3. ถ้า artifact ถูก promote เป็น package/review task/override request/dispatch record ค่อยเชื่อมผ่าน foreign key หรือ linked entity
4. generic promotion dispatcher รอบแรกควรจำกัดไว้ที่ execution-lane artifacts เช่น `override_packet`, `training_packet`, และ `handover_report`
5. package/review/release promotion ควรยังใช้ dedicated business RPCs แยก ไม่ให้ generic dispatcher กระทบ lifecycle สำคัญกว้างเกินไป

เอกสารและ implementation รอบแรกของชั้นนี้อยู่ที่:

1. [docs/AGENT_ORCHESTRATION_CONTROL_PLANE_TH.md](docs/AGENT_ORCHESTRATION_CONTROL_PLANE_TH.md)
2. [supabase/migrations/20260404152000_agent_orchestration_control_plane_foundation.sql](supabase/migrations/20260404152000_agent_orchestration_control_plane_foundation.sql)
3. [supabase/migrations/20260404153000_agent_orchestration_control_plane_rpcs_and_rls.sql](supabase/migrations/20260404153000_agent_orchestration_control_plane_rpcs_and_rls.sql)
4. [supabase/migrations/20260404154000_agent_artifact_promotion_dispatch.sql](supabase/migrations/20260404154000_agent_artifact_promotion_dispatch.sql)