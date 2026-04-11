# Obsidian Vault Template For Thai Curry Cloud Kitchen

เอกสารนี้เป็น template เริ่มต้นสำหรับตั้ง Obsidian vault ให้รองรับ workflow research, prompt engineering, และ draft-package authoring ของระบบเรา โดยยังเคารพ boundary เดิมเรื่อง draft/review/release

## 1. Recommended Folder Layout

```text
00_INBOX/
10_SOURCES/
20_ATOMIC_NOTES/
30_CLUSTERS/
40_PROMPTS/
50_DRAFT_PACKAGES/
60_VALIDATION_CHECKLISTS/
70_CANVAS/
80_EXPORTS/
90_ARCHIVE/
```

คำแนะนำการใช้แต่ละโฟลเดอร์:

1. `00_INBOX` สำหรับรับข้อมูลที่ยังไม่ normalize
2. `10_SOURCES` สำหรับ source notes ที่เก็บ metadata ของเอกสารต้นทาง
3. `20_ATOMIC_NOTES` สำหรับ note แบบหนึ่ง claim ต่อหนึ่งเรื่อง
4. `30_CLUSTERS` สำหรับ note ที่รวมหลาย atomic notes เป็นหัวข้อวิจัยเดียวกัน
5. `40_PROMPTS` สำหรับ prompt ที่ทดลองแล้วและ versioned
6. `50_DRAFT_PACKAGES` สำหรับ package draft ที่พร้อม export
7. `60_VALIDATION_CHECKLISTS` สำหรับ acceptance criteria และ review checklists
8. `70_CANVAS` สำหรับ orchestration map, dependency map, และ collision analysis
9. `80_EXPORTS` สำหรับ markdown/JSON ที่จะส่งเข้า repo หรือระบบ package intake
10. `90_ARCHIVE` สำหรับเก็บ note ที่ superseded แล้ว

## 2. Naming Pattern

ใช้ naming ที่ stable และหาเจอง่าย:

1. `SRC-YYYYMMDD-topic.md` สำหรับ source note
2. `AN-family-claim-slug.md` สำหรับ atomic note
3. `CL-family-theme.md` สำหรับ cluster note
4. `PR-domain-goal-vN.md` สำหรับ prompt template
5. `PK-family-version.md` สำหรับ draft package
6. `CK-stage-topic.md` สำหรับ checklist

## 3. Minimum Frontmatter

ทุก note ที่จะถูกใช้กับ Claude หรือ export เข้าระบบควรมี frontmatter ขั้นต่ำแบบนี้:

schema ที่ละเอียดและกติกา mapping อยู่ที่ [docs/OBSIDIAN_FRONTMATTER_SCHEMA_TH.md](docs/OBSIDIAN_FRONTMATTER_SCHEMA_TH.md)

```yaml
---
note_type: atomic_note
family_code: PF-CP-06
package_candidate: 2026.04-R1
truth_layer: draft
review_status: unreviewed
risk_level: medium
source_refs:
  - SRC-20260412-cooling-validation
related_repo_docs:
  - docs/MASTER_AI_PROMPT_PACKAGE_V1.json
  - docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md
tags:
  - cooling
  - ccp
  - runtime-impact
draft_doc_buckets:
  - pk02
last_verified_at: 2026-04-12
owner: knowledge-curation
---
```

field ที่สำคัญ:

1. `truth_layer` ควรเริ่มเป็น `draft` เสมอใน Obsidian
2. `review_status` ใช้บอกว่า note นี้พร้อมเข้ารอบ review หรือยัง
3. `risk_level` ช่วยแยก red-zone candidates เช่น pH, CCP, yield, cost, assembly phase
4. `related_repo_docs` ใช้บอก canonical docs ที่ note นี้ต้องไม่ขัดโดยไม่มีเหตุผล
5. `draft_doc_buckets` เป็น optional manual override สำหรับ importer ถ้า note นี้ควรถูกจัดเข้า PK01/PK02/PK03 แบบชัดเจน

## 4. Atomic Note Template

```markdown
# Claim Summary

## Statement
ระบุ claim หรือ observation หลักเพียงหนึ่งกลุ่ม

## Why It Matters
ถ้า claim นี้ผิด จะกระทบอะไร เช่น food safety, operator UX, costing, release gate

## Evidence
- แหล่งอ้างอิง 1
- แหล่งอ้างอิง 2

## Open Questions
- ยังไม่รู้ค่าอะไร
- อะไรต้องให้ reviewer ตัดสิน

## Links
- [[CL-family-theme]]
- [[PR-domain-goal-v1]]
```

## 5. Cluster Note Template

```markdown
# Cluster Overview

## Scope
cluster นี้รวมเรื่องอะไรบ้าง

## Included Notes
- [[AN-family-claim-a]]
- [[AN-family-claim-b]]
- [[AN-family-claim-c]]

## Dependencies
- schema impact
- runtime impact
- review gate impact

## Claude Tasking Hint
ให้ Claude ทำอะไรกับ cluster นี้ เช่น conflict detection, SOP synthesis, schema candidate drafting

## Export Target
- docs/knowledge-drafts/...
- DS01 package draft
- review checklist draft
```

## 6. Prompt Note Template

```markdown
# Prompt Goal

## Model
Claude

## Use Case
เช่น scientific conflict detection, SOP drafting, branch execution checklist synthesis

## Required Inputs
- cluster note
- atomic notes
- canonical constraints excerpt

## Prompt
วาง prompt ที่พิสูจน์แล้วในส่วนนี้

## Expected Output
- structured draft
- unresolved assumptions
- citations back to note IDs

## Known Failure Modes
- กลืน note ที่อยู่กลาง context
- สรุป numeric limits โดยไม่มี evidence tag
```

## 7. Export Rules

ก่อนเอาข้อมูลออกจาก vault เข้า repo หรือ backend ต้องเช็กว่า:

1. export ทุกชิ้นมี source refs
2. claim ที่เป็น safety, yield, cost, หรือ release-sensitive ถูก mark ว่าเป็น draft ถ้ายังไม่ review
3. prompt output ถูก normalize เป็น markdown หรือ structured JSON ก่อน
4. destination ชัดว่าเป็น `knowledge-drafts`, package intake, checklist draft, หรือ implementation proposal
5. ไม่มี note ไหนถูกใช้เป็น runtime authority โดยตรง

## 8. MVP Usage Pattern

ถ้าจะเริ่มเร็วที่สุด ให้ใช้ pattern นี้:

1. เก็บ research ใน Obsidian ตาม template นี้
2. ใช้ Claude สรุป cluster ทีละหัวข้อ
3. export เฉพาะ draft ที่เกี่ยวข้องเข้า [docs/knowledge-drafts/README.md](docs/knowledge-drafts/README.md)
4. ใช้ operating model ใน [docs/MULTI_AGENT_OPERATING_MODEL_TH.md](docs/MULTI_AGENT_OPERATING_MODEL_TH.md) เพื่อ handoff งานต่อไปยัง governance, schema, runtime, หรือ QA