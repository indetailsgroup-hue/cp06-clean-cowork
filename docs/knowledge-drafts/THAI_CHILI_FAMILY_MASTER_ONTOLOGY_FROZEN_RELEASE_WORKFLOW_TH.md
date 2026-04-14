---
note_type: draft_package
note_id: PK-THAI-CHILI-ONTOLOGY-2026-04
title: Thai Chili Family Master Ontology to Frozen Production Release Workflow
family_code: PF-CHILI-ONTOLOGY
package_candidate: 2026.04-R1
truth_layer: draft
review_status: review_ready
risk_level: red_zone
draft_doc_buckets:
  - pk01
  - pk02
  - pk03
source_refs:
  - JSON-RFC-8259
  - JSON-SCHEMA-2020-12
  - SEMVER-2.0.0
related_repo_docs:
  - docs/OBSIDIAN_FRONTMATTER_SCHEMA_TH.md
  - docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md
tags:
  - thai-chili
  - ontology
  - frozen-release
  - quality-gate
  - procurement
  - qc
review_roles:
  - ontology
  - data_engineering
  - qa
  - procurement
owner: data_engineering
last_verified_at: 2026-04-15
truth_notes: "Workflow draft for governed implementation and frozen production release."
---

# บทสรุปผู้บริหาร

เวิร์กโฟลว์นี้ออกแบบเพื่อพาระบบจาก draft ontology ไปสู่ frozen production release แบบตรวจสอบย้อนกลับได้ โดยแยก concern ชัดเจนระหว่าง:

1. identity/hierarchy ของ node
2. source registry และความน่าเชื่อถือหลักฐาน
3. ความสัมพันธ์เชิงกราฟ (relations)
4. analytical sample records
5. QC schema
6. procurement rules
7. integration template สำหรับประกอบ object ปลายทาง

# สถาปัตยกรรมแพ็กเกจที่ต้องส่งมอบ

Frozen package ต้องมีไฟล์หลัก 6 ไฟล์:

1. `pepper_source_registry.json`
2. `pepper_node_relations.json`
3. `pepper_analytical_sample_records.json`
4. `pepper_qc_schema.json`
5. `pepper_procurement_rules.json`
6. `master_node_integration_template_v2.json`

กติกาพื้นฐานข้อมูล:

1. ทุกไฟล์ต้อง parse เป็น JSON ได้
2. ใช้ `[]` เมื่อเป็น empty array
3. ใช้ `null` เมื่อ intentionally unknown/not-applicable
4. ห้ามประกาศ frozen จากการตรวจด้วยสายตา ต้องผ่าน validation gates อัตโนมัติ

# Workflow End-to-End

ลำดับปฏิบัติการ:

1. กำหนด scope และ boundary ของ Thai Chili Family
2. สร้าง hierarchy L1-L4 และตรึง node IDs (freeze hierarchy)
3. สร้าง source registry และ reliability tiers
4. สร้าง node relations แบบ machine-readable
5. เติม analytical sample records พร้อม metadata การวัด
6. ออก QC schema ที่มี fail actions ชัดเจน
7. ออก procurement rules (accept/reject/hold/escalate)
8. ประกอบ node ผ่าน integration template
9. รัน validation gates ทั้งหมด
10. ผ่านครบแล้วจึง release/tag/import test ใน staging

# Validation Gates

เกณฑ์ผ่านขั้นต่ำ:

1. Syntax Gate: JSON parse ผ่านครบ 6 ไฟล์
2. Schema Gate: ผ่าน JSON Schema validation ทุกไฟล์
3. Reference Integrity Gate: unresolved IDs = 0
4. Scientific Discipline Gate: ไม่มีการเอาค่า sample ไปเหมารวมเป็น master truth
5. Operational Readiness Gate: QC + procurement เป็น machine-readable และ action-ready
6. Release Gate: import test สำเร็จใน staging พร้อม release notes

# RACI (ย่อ)

บทบาทหลัก:

1. Product Owner/Domain Owner: อนุมัติ release
2. Ontology Lead: รับผิดชอบ hierarchy และ ID consistency
3. Evidence Steward: รับผิดชอบ source registry/provenance
4. Scientific Analyst: รับผิดชอบ analytical sample records
5. QA/QC Lead: รับผิดชอบ QC schema และ fail actions
6. Procurement SME: รับผิดชอบ procurement rules
7. Data/Release Engineer: automation, integration, validation, import test

# KPI ที่แนะนำ

1. Hierarchy coverage
2. Evidence coverage
3. ID integrity rate
4. Schema pass rate (CI)
5. Freeze lead time
6. Operational readiness coverage

# Definition of Done (Frozen Release)

ก่อนประกาศ frozen ต้องผ่านครบ:

1. parse ได้ครบ 6 ไฟล์
2. schema validation ผ่านทุกไฟล์
3. cross-reference ผ่าน 100%
4. ไม่มี placeholder ค้าง (ยกเว้น `[]`/`null` ที่ตั้งใจ)
5. integration template ประกอบ node สำเร็จอย่างน้อย 1 ตัวแบบไม่มี missing links
6. มี tag + release notes + staging import success

# Implementation Notes สำหรับระบบนี้

สิ่งที่ควรทำต่อใน repo:

1. เพิ่ม schemas สำหรับไฟล์ทั้ง 6 ภายใต้ `schemas/chili-ontology/`
2. เพิ่ม CI workflow สำหรับ parse/schema/cross-ref checks
3. เพิ่ม release checklist artifact ใน `artifacts/`
4. กำหนด semantic versioning policy และ breaking-change rules ให้ชัดเจน
