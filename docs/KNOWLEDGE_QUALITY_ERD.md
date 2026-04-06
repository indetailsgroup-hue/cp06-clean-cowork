# Knowledge + Quality ERD

เอกสารนี้เป็น ER diagram แบบเต็มของ `knowledge layer`, `release layer`, และ `quality evidence layer` โดยตั้งใจให้สะท้อน schema draft ใน [KNOWLEDGE_QUALITY_SUPABASE_SCHEMA.sql](KNOWLEDGE_QUALITY_SUPABASE_SCHEMA.sql) โดยตรง

## Layer Guide

- `Knowledge layer`: package families, packages, documents, sections, claims, runtime artifacts, review tasks
- `Release layer`: release projections และ audit events
- `Evidence layer`: specs, batches, measurements, dispositions, allergen, lots, calibration, delivery profile

## Core Rules

1. `knowledge_packages.package_status` เป็น source of truth ของ lifecycle ระดับ package
2. `review_tasks.decision` เป็น input only ไม่ใช่ field ที่ runtime อ่าน
3. runtime ควรอ่านเฉพาะ `release_projections.release_status = active`
4. `quality evidence layer` เก็บ observed truth ระดับ batch และ lot ไม่ใช่การแก้มาตรฐาน runtime
5. batch อาจถูก hold แม้ package จะ released แล้ว ถ้า measurement หรือ disposition ไม่ผ่าน

## ER Diagram

```mermaid
erDiagram
    PACKAGE_FAMILIES {
        uuid id PK
        text family_code UK
        text canonical_name
        text domain_type
        uuid active_package_id FK
    }

    KNOWLEDGE_PACKAGES {
        uuid id PK
        uuid family_id FK
        text version_label
        package_status package_status
        risk_level risk_level
        text human_owner
    }

    KNOWLEDGE_DOCUMENTS {
        uuid id PK
        uuid package_id FK
        text doc_code
        document_type document_type
        text title
    }

    DOCUMENT_SECTIONS {
        uuid id PK
        uuid document_id FK
        text section_key
        text heading
        integer sort_order
    }

    SCIENTIFIC_CLAIMS {
        uuid id PK
        uuid section_id FK
        text claim_type
        review_decision claim_review_decision
    }

    OPERATIONAL_MODULES {
        uuid id PK
        uuid package_id FK
        text module_code
        projection_scope projection_scope
        integer sort_order
    }

    BRANCH_PLAYBOOKS {
        uuid id PK
        uuid package_id FK
        text menu_code
        text paste_id
        projection_scope projection_scope
    }

    REVIEW_TASKS {
        uuid id PK
        uuid package_id FK
        review_role review_role
        review_decision decision
        text stage
    }

    RELEASE_PROJECTIONS {
        uuid id PK
        uuid package_id FK
        text runtime_key
        release_status release_status
        projection_scope projection_scope
    }

    AUDIT_EVENTS {
        uuid id PK
        text entity_type
        uuid entity_id
        text event_type
    }

    QUALITY_SPECS {
        uuid id PK
        uuid package_id FK
        uuid release_projection_id FK
        text runtime_key
        text spec_code UK
        text control_domain
    }

    PRODUCTION_BATCHES {
        uuid id PK
        text batch_code UK
        uuid release_projection_id FK
        uuid package_id FK
        uuid parent_batch_id FK
        batch_process_state process_state
    }

    BATCH_MEASUREMENTS {
        uuid id PK
        uuid batch_id FK
        uuid quality_spec_id FK
        uuid calibration_record_id FK
        text measure_type
        measure_pass_fail pass_fail
    }

    BATCH_DISPOSITIONS {
        uuid id PK
        uuid batch_id FK
        uuid trigger_measurement_id FK
        batch_disposition_status disposition
        timestamptz decided_at
    }

    ALLERGEN_MATRIX {
        uuid id PK
        uuid package_id FK
        uuid release_projection_id FK
        text entity_key
        text market_profile
        allergen_declaration_type declaration_type
    }

    SOURCE_LOTS {
        uuid id PK
        text internal_lot_code UK
        text supplier_code
        incoming_qc_status incoming_qc_status
    }

    BATCH_LOT_LINKS {
        uuid id PK
        uuid batch_id FK
        uuid source_lot_id FK
        text usage_role
    }

    INSTRUMENT_CALIBRATIONS {
        uuid id PK
        text instrument_code
        instrument_status status
        boolean is_current
    }

    DELIVERY_PROFILES {
        uuid id PK
        uuid package_id FK
        uuid release_projection_id FK
        text menu_key
    }

    PACKAGE_FAMILIES ||--o{ KNOWLEDGE_PACKAGES : groups
    KNOWLEDGE_PACKAGES ||--o{ KNOWLEDGE_DOCUMENTS : contains
    KNOWLEDGE_DOCUMENTS ||--o{ DOCUMENT_SECTIONS : splits_into
    DOCUMENT_SECTIONS ||--o{ SCIENTIFIC_CLAIMS : defines
    KNOWLEDGE_PACKAGES ||--o{ OPERATIONAL_MODULES : publishes
    KNOWLEDGE_PACKAGES ||--o{ BRANCH_PLAYBOOKS : publishes
    KNOWLEDGE_PACKAGES ||--o{ REVIEW_TASKS : reviewed_by
    KNOWLEDGE_PACKAGES ||--o{ RELEASE_PROJECTIONS : projects
    KNOWLEDGE_PACKAGES ||--o{ QUALITY_SPECS : governs
    KNOWLEDGE_PACKAGES ||--o{ PRODUCTION_BATCHES : traces_to
    KNOWLEDGE_PACKAGES ||--o{ ALLERGEN_MATRIX : declares

    RELEASE_PROJECTIONS ||--o{ QUALITY_SPECS : versions
    RELEASE_PROJECTIONS ||--o{ PRODUCTION_BATCHES : executes
    RELEASE_PROJECTIONS ||--o{ ALLERGEN_MATRIX : releases
    RELEASE_PROJECTIONS ||--o{ DELIVERY_PROFILES : validates

    PRODUCTION_BATCHES ||--o{ BATCH_MEASUREMENTS : produces
    PRODUCTION_BATCHES ||--o{ BATCH_DISPOSITIONS : decides
    PRODUCTION_BATCHES ||--o{ BATCH_LOT_LINKS : consumes
    PRODUCTION_BATCHES o|--o{ PRODUCTION_BATCHES : parent_of

    QUALITY_SPECS ||--o{ BATCH_MEASUREMENTS : evaluates
    BATCH_MEASUREMENTS o|--o{ BATCH_DISPOSITIONS : triggers
    INSTRUMENT_CALIBRATIONS ||--o{ BATCH_MEASUREMENTS : supports

    SOURCE_LOTS ||--o{ BATCH_LOT_LINKS : traced_into
```

## Key Constraints

1. `release_projections` ต้องมี `active` ได้ไม่เกิน 1 row ต่อ `runtime_key`
2. `review_tasks` เป็น input-only layer; runtime ห้าม branch ตาม field นี้
3. `batch_dispositions` ควรเก็บแบบ append-only history แล้ว derive current state จาก row ล่าสุด
4. batch ที่ยังไม่มี released disposition ไม่ควรถูกใช้ใน downstream dispatch flow
5. allergen, spec, และ delivery profile ควร version ตาม `release_projection_id` เพื่อให้ trace กลับได้ว่าใช้มาตรฐานฉบับไหน

## Suggested Use

- ใช้ SQL draft เป็นฐานคุยกับ engineering / Supabase
- ใช้ ERD นี้เป็นภาพรวมคุยกับ QA, food science, operations, และผู้บริหาร
- ถ้าจะเริ่ม implement แบบทีละส่วน ให้เริ่มจาก `quality_specs`, `production_batches`, `batch_measurements`, `batch_dispositions`, และ `release_projections`