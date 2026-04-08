# Release Projection Rollback UAT

เอกสารนี้เป็น smoke/UAT checklist สำหรับทดสอบ `rollback_release_projection(...)` และเส้นทาง restore/reactivate บน Supabase environment จริง หลัง apply migration ชุด release rollback แล้ว

Automated live coverage สำหรับ Scenarios 1-6 อยู่ใน `e2e/controlPlane.rollbackFlow.spec.ts` แล้ว เอกสารนี้ยังคงใช้เป็น runbook สำหรับ manual verification, incident response, และ ad-hoc data inspection บน environment จริง

## เป้าหมาย

1. ยืนยันว่าเฉพาะ release authority เท่านั้นที่ rollback ได้
2. ยืนยันว่า rollback คืน active projection ที่ถูกต้องตาม `runtime_key`
3. ยืนยันว่า `package_families.active_package_id`, `release_projections`, และ `audit_events` ถูกอัปเดตครบ
4. ยืนยันว่า runtime read path เห็นเฉพาะ projection ที่ถูก restore เป็น `active`
5. ยืนยันว่า re-activate projection ที่เคย `rolled_back` จะล้าง `rollback_projection_id` เก่าออก

## Preconditions

1. apply migrations อย่างน้อยถึง `20260404161000_release_projection_rollback.sql`
2. มี role/session อย่างน้อย 3 แบบ
   - `qa_release` หรือ `admin`
   - central role ที่ไม่ใช่ release authority
   - branch/authenticated user สำหรับตรวจ runtime read
3. seed ข้อมูลผ่าน RPC จริง ไม่แก้ table ตรง เพื่อให้ `supersedes_projection_id`, `rollback_projection_id`, `released_by`, `released_at`, และ audit trail สมจริง

## Seed State ที่แนะนำ

เตรียม 3 ชุดข้อมูลดังนี้

1. Track 1, runtime key เดียวกัน
   - `A1` ถูก activate ก่อน
   - `B1` ถูก activate ทับ `A1`
   - สถานะก่อนเริ่ม UAT: `B1 = active`, `A1 = superseded`
2. Track 2, runtime key เดียวกันอีกชุด
   - `A2` -> `B2` -> `C2`
   - จากนั้น rollback `C2` กลับ `B2` ไว้ล่วงหน้า 1 ครั้ง
   - สถานะก่อนเริ่ม UAT: `B2 = rolled_back`, `C2 = active`, `A2 = superseded`
3. Invalid target
   - `X1` อยู่คนละ `runtime_key` กับ Track 1
   - ใช้สำหรับตรวจ cross-runtime guard เท่านั้น

สำหรับแต่ละ projection ที่ใช้ใน UAT ควรมี marker ใน `bundle_snapshot` และมี row ที่อ้างถึง projection นั้นอย่างน้อยใน

1. `quality_specs`
2. `allergen_matrix`
3. `delivery_profiles`

เพื่อให้เห็นชัดว่าหลัง rollback หรือ re-activate runtime กำลังชี้ไปที่ projection ไหนจริง

## Query ช่วยตรวจสถานะ

```sql
select
  id,
  runtime_key,
  release_status,
  supersedes_projection_id,
  rollback_projection_id,
  released_by,
  released_at
from public.release_projections
where runtime_key in ('track-1-runtime', 'track-2-runtime')
order by runtime_key, released_at nulls first, id;
```

```sql
select
  id,
  family_id,
  package_status
from public.knowledge_packages
where id in ('<package-a1>', '<package-b1>', '<package-b2>', '<package-c2>');
```

```sql
select id, active_package_id
from public.package_families
where id in ('<family-track-1>', '<family-track-2>');
```

```sql
select
  entity_type,
  entity_id,
  event_type,
  actor,
  payload_json,
  occurred_at
from public.audit_events
where entity_type in ('release_projection', 'knowledge_package')
  and entity_id in ('<projection-a1>', '<projection-b1>', '<projection-b2>', '<projection-c2>', '<package-a1>', '<package-b1>', '<package-b2>', '<package-c2>')
order by occurred_at desc;
```

## Scenario 1: Non-Release Role ถูก block

Action

```sql
select public.rollback_release_projection('<projection-b1>', 'uat-non-release');
```

Expect

1. RPC fail ด้วย release-authority guard
2. `B1` ยังเป็น `active`
3. `A1` ยังเป็น `superseded`
4. `package_families.active_package_id` ยังชี้ package ของ `B1`
5. ไม่มี audit row ใหม่เกี่ยวกับ rollback

## Scenario 2: Rollback active projection กลับ target ปริยาย

Action

```sql
select public.rollback_release_projection('<projection-b1>', 'uat-qa-release');
```

Expect

1. function return `A1`
2. `B1` เปลี่ยนเป็น `rolled_back`
3. `B1.rollback_projection_id = A1`
4. `A1` เปลี่ยนเป็น `active`
5. `A1.rollback_projection_id is null`
6. มี active projection เพียง 1 row สำหรับ `runtime_key` นี้
7. `package_families.active_package_id` เปลี่ยนไป package ของ `A1`
8. `knowledge_packages.package_status` ของ package `A1` เป็น `released`
9. audit มีอย่างน้อย 3 event ใหม่
   - `projection_rolled_back`
   - `projection_restored_from_rollback`
   - `package_restored_from_rollback`

## Scenario 3: Runtime read path เปลี่ยนตาม restored projection

ใช้ branch/authenticated session ตรวจว่าฝั่ง runtime เห็นเฉพาะ projection ที่ active หลัง rollback

Action

```sql
select id, runtime_key, release_status
from public.live_release_projections
where runtime_key = 'track-1-runtime';
```

```sql
select id, runtime_key, release_projection_id
from public.quality_specs
where runtime_key = 'track-1-runtime'
order by id;
```

```sql
select id, runtime_key, release_projection_id
from public.allergen_matrix
where runtime_key = 'track-1-runtime'
order by id;
```

```sql
select id, release_projection_id
from public.delivery_profiles
where menu_key = '<track-1-menu-key>'
order by id;
```

Expect

1. `live_release_projections` คืน `A1` เท่านั้น
2. runtime/query path ที่อิง active projection ต้องไม่ชี้ `B1` อีก
3. user แบบ branch/authenticated ไม่ควรเห็น `audit_events`

## Scenario 4: Re-Activate projection ที่เคย rolled back

Action

```sql
select public.activate_release_projection('<projection-b1>', 'uat-qa-release', false);
```

Expect

1. `B1` กลับเป็น `active`
2. `B1.rollback_projection_id is null`
3. `A1` กลับเป็น `superseded`
4. `B1.released_by` และ `B1.released_at` ถูก refresh
5. `package_families.active_package_id` กลับไป package ของ `B1`
6. audit มี event ใหม่อย่างน้อย
   - `projection_superseded` สำหรับ `A1`
   - `projection_activated` สำหรับ `B1`
   - `package_released` สำหรับ package ของ `B1`

## Scenario 5: Rollback ไปยัง target ที่ explicit และปัจจุบันเป็น `rolled_back`

Action

```sql
select public.rollback_release_projection('<projection-c2>', 'uat-qa-release', '<projection-b2>');
```

Expect

1. function return `B2`
2. `C2` กลายเป็น `rolled_back`
3. `C2.rollback_projection_id = B2`
4. `B2` เปลี่ยนจาก `rolled_back` เป็น `active`
5. `B2.rollback_projection_id is null`
6. มี active projection เพียง 1 row สำหรับ Track 2 runtime key
7. `package_families.active_package_id` เปลี่ยนไป package ของ `B2`
8. audit มี rollback/restore/package-restore ครบเหมือน Scenario 2

## Scenario 6: Reject explicit target ที่คนละ runtime key

Action

```sql
select public.rollback_release_projection('<projection-b1>', 'uat-qa-release', '<projection-x1>');
```

Expect

1. RPC fail ด้วย runtime-key mismatch guard
2. `B1` ยังคง `active`
3. `X1` ไม่เปลี่ยนสถานะ
4. ไม่มี family pointer เปลี่ยน
5. ไม่มี audit row ใหม่เกี่ยวกับ rollback

## Sign-Off Checklist

ถือว่า rollback path ผ่าน smoke/UAT เมื่อครบทุกข้อ

1. role guard ทำงานจริง
2. rollback ปริยาย restore target ถูกต้อง
3. rollback แบบ explicit ไป target ที่ `rolled_back` ได้จริง
4. re-activate projection เดิมล้าง stale `rollback_projection_id`
5. runtime read path เห็นเฉพาะ active projection หลัง switch
6. audit trail ครบทั้ง projection และ package layer
7. ไม่มี `runtime_key` ไหนเหลือมากกว่า 1 `active` projection

## Residual Risks ที่ smoke test นี้ยังไม่ครอบ

1. race condition ระหว่าง `activate_release_projection(...)` กับ `rollback_release_projection(...)` บน `runtime_key` เดียวกัน
2. ผลกระทบต่อ object downstream ที่ผูก `release_projection_id` แบบ historical เช่น `production_batches` หรือ execution tables
3. seed data ผิดรูป เช่น projection ใน runtime key เดียวกันแต่คนละ family ซึ่ง smoke test นี้ไม่ได้บังคับ lineage ให้
4. แม้มี automated coverage แล้ว แต่ runbook นี้ยังจำเป็นสำหรับ manual/live sign-off, incident investigation, และการตรวจสภาพข้อมูลนอก happy-path
