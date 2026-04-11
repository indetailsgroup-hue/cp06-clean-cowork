# Schema Checklist (รายการตรวจสอบสคีมา)

Quick reference for safe, compliant schema changes in Thai Curry Cloud Kitchen.

---

## Pre-Change Checklist (ก่อนเปลี่ยนแปลง)

### 1. Read Canonical Docs First
- [ ] `docs/KNOWLEDGE_AUTH_RLS_MODEL_TH.md` — RLS role matrix & branch isolation
- [ ] `docs/KNOWLEDGE_SERVICE_TRANSACTION_SPEC_TH.md` — Transaction boundaries
- [ ] `docs/AGENT_ORCHESTRATION_CONTROL_PLANE_TH.md` — If control-plane tables involved
- [ ] `docs/FRANCHISE_EXECUTION_PHASE2_SCHEMA_TH.md` — If execution-layer changes

### 2. Identify Layer Ownership
- [ ] **Governance layer:** Master data (branches, suppliers, users)
- [ ] **Review/Release layer:** Approval workflows, batch releases
- [ ] **Runtime layer:** Sales, inventory, HACCP logs
- [ ] **Execution Evidence:** Append-only audit & HACCP tables
- [ ] **Control Plane:** Agent persistence, orchestration state

### 3. Design Phase
- [ ] Table name follows `snake_case` plural convention
- [ ] All tables have `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- [ ] Foreign keys use `{singular_table}_id` naming
- [ ] Timestamps are `TIMESTAMPTZ DEFAULT now()` (not `DATE`)
- [ ] RLS enabled immediately after table creation
- [ ] Policies written for: branch user, admin override, and admin-only where applicable
- [ ] Indexes planned for foreign keys and filter columns

---

## Migration Checklist (รายการตรวจสอบการย้าย)

### 4. Write Migration
- [ ] Migration file named: `[timestamp]_descriptive_name.sql`
- [ ] Wrapped in `BEGIN; ... COMMIT;`
- [ ] CREATE table before ALTER RLS before CREATE policies before CREATE indexes
- [ ] All `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` statements present
- [ ] Every policy has clear purpose (branch isolation, admin override, append-only)
- [ ] Foreign key constraints include `ON DELETE` behavior (RESTRICT for masters, CASCADE for branch data)
- [ ] Comments explain non-obvious logic

### 5. Test Locally
```bash
supabase db reset
supabase db push
supabase start
```
- [ ] Table created in Supabase dashboard
- [ ] RLS enabled (turn on/off icon visible)
- [ ] Policies listed in Security Policies
- [ ] Indexes created in Indexes tab
- [ ] No SQL syntax errors in Logs

### 6. Test RLS as Non-Admin
```sql
SET SESSION "auth.uid" = 'branch-1-uuid'::text;
SELECT * FROM new_table;  -- Should see only branch 1 data
```
- [ ] Branch user sees only their data
- [ ] Admin user sees all data
- [ ] Cross-tenant data access blocked
- [ ] Update/Delete policies enforce correct scope

### 7. Deploy to Staging
```bash
supabase db push --linked
```
- [ ] No deployment errors
- [ ] Table visible in Supabase dashboard
- [ ] RLS policies active
- [ ] Run integration tests: `npm test -- db.test.ts`

### 8. Update Frontend Code (if applicable)
- [ ] Mirror RLS role checks in `src/data/accessControl.ts`
- [ ] Add new table to type definitions if queried from frontend
- [ ] Update form validations if new constraints added
- [ ] Check that `npm run build` passes

---

## Append-Only Evidence Checklist (สำหรับตาราง HACCP & Audit)

### 9. If Creating Audit/Evidence Table
- [ ] Table created with `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- [ ] `created_at TIMESTAMPTZ DEFAULT now() IMMUTABLE` (never updatable)
- [ ] RLS policies allow SELECT for own records + admin override
- [ ] Immutability trigger created (block UPDATE/DELETE):
  ```sql
  CREATE TRIGGER table_immutable
    BEFORE UPDATE OR DELETE ON table_name
    FOR EACH ROW
    EXECUTE FUNCTION block_modification();
  ```
- [ ] JSONB `details` column stores structured evidence
- [ ] No `updated_at` column (evidence should never change)
- [ ] Uniqueness constraints prevent duplicate events (if needed)

---

## Anti-Pattern Avoidance (หลีกเลี่ยง)

### 10. Validate No Anti-Patterns
- [ ] ✅ Every shared table has RLS enabled
- [ ] ✅ No direct `branch_id = auth.uid()` without explicit mapping verification
- [ ] ✅ All audit/HACCP tables are immutable (triggers in place)
- [ ] ✅ Foreign keys to master tables use RESTRICT, not CASCADE
- [ ] ✅ All filter columns (branch_id, status, etc.) have indexes
- [ ] ✅ No plaintext API keys/secrets in SQL — use Vault or env
- [ ] ✅ No mutable timestamps on audit records

---

## Documentation & Handoff

### 11. Post-Change
- [ ] Migration tested locally and in staging
- [ ] Rollback migration created and tested (for prod deployments)
- [ ] RLS policies documented in comments
- [ ] Frontend changes merged or noted for parallel PR
- [ ] Team notified of schema changes affecting queries
- [ ] Any breaking changes to RPC signatures noted

---

## Quick Reference: RLS Policy Template

```sql
-- Branch isolation (standard)
CREATE POLICY "table_branch_isolation"
  ON table_name
  FOR SELECT
  USING (branch_id = auth.uid()::uuid);

-- Admin override
CREATE POLICY "table_admin_override"
  ON table_name
  FOR ALL
  USING (auth.jwt()->'user_metadata'->>'role' = 'admin');

-- Hierarchical (regional manager)
CREATE POLICY "table_regional_access"
  ON table_name
  FOR SELECT
  USING (
    CASE 
      WHEN auth.jwt()->'user_metadata'->>'role' = 'admin' THEN true
      WHEN auth.jwt()->'user_metadata'->>'role' = 'regional' THEN 
        branch_id IN (SELECT id FROM branches 
                      WHERE region = current_setting('app.region', true))
      ELSE false
    END
  );

-- Append-only (immutability via trigger)
CREATE FUNCTION block_modification() RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    RAISE EXCEPTION 'This table is append-only for audit compliance';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
```

---

## Common Issues & Solutions

| Issue | Cause | Solution |
|-------|-------|----------|
| "User sees all rows" | RLS not enabled | `ALTER TABLE t ENABLE ROW LEVEL SECURITY;` |
| "Permission denied" | Policy too restrictive | Check `SELECT * FROM pg_policies WHERE tablename = 't';` |
| "Slow queries on branch_id" | No index | `CREATE INDEX idx_table_branch_id ON table_name(branch_id);` |
| "Can't delete from master table" | `ON DELETE CASCADE` → orphaned data | Use `ON DELETE RESTRICT` for master tables |
| "Audit record was modified" | No immutability trigger | Add trigger from template above |

---

**Last Updated:** 2026-04-11 | **Status:** Active | **Version:** 2.0
