# Franchise Execution Phase 2 ERD

เอกสารนี้เป็น ER diagram สำหรับ phase-2 execution objects ชุดแรกที่เพิ่มจาก franchise-grade delta โดยตั้งใจให้ดูคู่กับ [docs/FRANCHISE_EXECUTION_PHASE2_SCHEMA_TH.md](docs/FRANCHISE_EXECUTION_PHASE2_SCHEMA_TH.md)

## Scope

- `operational_override_requests`
- `training_verifications`
- `station_certifications`
- `dispatch_handover_events`
- relation สำคัญกับ `knowledge_packages`, `release_projections`, และ `production_batches`

## ER Diagram

```mermaid
erDiagram
    KNOWLEDGE_PACKAGES {
        uuid id PK
        text version_label
        package_status package_status
    }

    RELEASE_PROJECTIONS {
        uuid id PK
        uuid package_id FK
        text runtime_key
        release_status release_status
    }

    PRODUCTION_BATCHES {
        uuid id PK
        text batch_code UK
        uuid release_projection_id FK
        text site_code
    }

    OPERATIONAL_OVERRIDE_REQUESTS {
        uuid id PK
        text override_code UK
        text site_code
        uuid package_id FK
        uuid release_projection_id FK
        operational_override_scope target_scope
        operational_override_status request_status
        risk_level risk_level
    }

    TRAINING_VERIFICATIONS {
        uuid id PK
        text verification_code UK
        text operator_employee_code
        text site_code
        text station_code
        uuid release_projection_id FK
        training_verification_step training_step
        training_verification_status verification_status
    }

    STATION_CERTIFICATIONS {
        uuid id PK
        text certification_code UK
        text operator_employee_code
        text site_code
        text station_code
        uuid release_projection_id FK
        station_certification_status certification_status
    }

    DISPATCH_HANDOVER_EVENTS {
        uuid id PK
        text order_reference
        text site_code
        text menu_key
        text runtime_key
        uuid batch_id FK
        uuid release_projection_id FK
        dispatch_handover_status handover_status
    }

    KNOWLEDGE_PACKAGES ||--o{ RELEASE_PROJECTIONS : projects
    KNOWLEDGE_PACKAGES ||--o{ OPERATIONAL_OVERRIDE_REQUESTS : contextualizes

    RELEASE_PROJECTIONS ||--o{ OPERATIONAL_OVERRIDE_REQUESTS : references
    RELEASE_PROJECTIONS ||--o{ TRAINING_VERIFICATIONS : trains_against
    RELEASE_PROJECTIONS ||--o{ STATION_CERTIFICATIONS : certifies_against
    RELEASE_PROJECTIONS ||--o{ DISPATCH_HANDOVER_EVENTS : executes_under
    RELEASE_PROJECTIONS ||--o{ PRODUCTION_BATCHES : drives

    TRAINING_VERIFICATIONS o{--o{ STATION_CERTIFICATIONS : supports
    PRODUCTION_BATCHES ||--o{ DISPATCH_HANDOVER_EVENTS : handed_over_from
```

## Reading Guide

1. `operational_override_requests` เป็น sidecar control layer สำหรับ deviation ชั่วคราว ไม่ใช่ replacement ของ `release_projections`
2. `training_verifications` เป็น evidence layer ของบุคลากร ส่วน `station_certifications` เป็น authorization layer ของบุคลากร
3. `dispatch_handover_events` ปิด gap ระหว่าง batch release กับ customer handover โดยผูกทั้ง batch และ release context
4. phase-2 object เหล่านี้ต้องเขียน audit events ผ่าน RPC เสมอ แม้ใน ERD นี้จะไม่วาด `audit_events` เพื่อให้ภาพอ่านง่าย