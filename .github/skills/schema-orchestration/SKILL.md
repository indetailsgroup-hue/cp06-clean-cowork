---
name: schema-orchestration
description: "Design or change PostgreSQL and Supabase schema, migrations, RLS, RPCs, auth claims, release orchestration, evidence tables, and agent-control-plane persistence. Use when the task changes database structure or authorization semantics."
argument-hint: "Describe the schema, migration, RPC, or RLS change"
user-invocable: true
keywords:
  - "schema migration"
  - "RLS policy"
  - "row level security"
  - "Supabase migration"
  - "PostgreSQL schema"
  - "database design"
  - "multi-tenant RLS"
  - "franchise isolation"
  - "audit trail"
  - "HACCP compliance"
  - "append-only evidence"
  - "auth claims"
  - "database refactor"
---

# ✨ Schema Orchestration (แผนการจัดเรียงสคีมา)

> Advanced PostgreSQL/Supabase schema design, migrations, and RLS for Thai Curry Cloud Kitchen franchise system. Handles multi-branch isolation, append-only evidence, and safe migrations.

---

## When to Use This Skill

- The task changes `supabase/migrations/` directory
- You need new tables, RLS policies, or complex RPCs for franchise operations
- Multi-tenant isolation (สาขา-branch isolation) is required
- Audit trails, HACCP logs, or evidence tables need design
- Schema changes must be rolled back safely in production
- Frontend authorization must mirror backend RLS changes

---

## Quick Migration Workflow (4 Steps)

### Step 1: Create Migration File
```bash
supabase migration new add_supplier_certifications
# Creates: supabase/migrations/[timestamp]_add_supplier_certifications.sql
```

### Step 2: Write SQL (CREATE → RLS → INDEX)
```sql
BEGIN;

-- 1. Create table
CREATE TABLE supplier_certifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
  cert_type TEXT NOT NULL,  -- 'COA', 'ISO', 'ORGANIC'
  issue_date DATE NOT NULL,
  expiry_date DATE,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 2. Enable RLS immediately
ALTER TABLE supplier_certifications ENABLE ROW LEVEL SECURITY;

-- 3. Create policies (franchise isolation)
CREATE POLICY "branch_users_see_their_suppliers"
  ON supplier_certifications
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM suppliers s
      WHERE s.id = supplier_certifications.supplier_id
        AND s.branch_id = auth.uid()::uuid
    )
  );

CREATE POLICY "admin_override_all"
  ON supplier_certifications
  FOR ALL
  USING (auth.jwt()->'user_metadata'->>'role' = 'admin');

-- 4. Add indexes for performance
CREATE INDEX idx_supplier_certifications_supplier_id 
  ON supplier_certifications(supplier_id);

COMMIT;
```

### Step 3: Test Locally
```bash
supabase db reset                    # Reset local schema
supabase db push                     # Apply migration locally
supabase start                       # Run local Supabase
```

### Step 4: Deploy & Verify
```bash
supabase db push --linked            # Apply to staging/production
# In Supabase dashboard, verify:
# - Table exists: Tables > supplier_certifications
# - RLS enabled: Turn on/off icon shows RLS active
# - Policies visible: Security Policies section
# - Indexes created: Indexes tab
```

---

## RLS Patterns: Franchise Branch Isolation (การแยกตัวของสาขา)

### Pattern 1: Simple Branch Isolation (โดยตรง)
**Use when:** Each record belongs to exactly one branch.

```sql
-- Table: menu_items (เมนูอาหารของสาขา)
ALTER TABLE menu_items ENABLE ROW LEVEL SECURITY;

-- Branch users see only their branch's items
CREATE POLICY "branch_menu_isolation"
  ON menu_items
  FOR SELECT
  USING (branch_id = auth.uid()::uuid);

-- Admin sees all branches
CREATE POLICY "admin_all_branches"
  ON menu_items
  FOR ALL
  USING (auth.jwt()->'user_metadata'->>'role' = 'admin');
```

### Pattern 2: Shared Resources via Junction Table (ผ่านตารางกลาง)
**Use when:** One supplier can serve multiple branches, but branch users should only see their suppliers.

```sql
-- Suppliers are shared (one per franchise)
-- branch_suppliers maps which branches use which suppliers

CREATE TABLE branch_suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  supplier_id UUID NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
  UNIQUE(branch_id, supplier_id)
);

ALTER TABLE branch_suppliers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "branch_supplier_isolation"
  ON branch_suppliers
  FOR SELECT
  USING (branch_id = auth.uid()::uuid);

-- Query: Get suppliers for current branch
SELECT s.* FROM suppliers s
WHERE EXISTS (
  SELECT 1 FROM branch_suppliers bs
  WHERE bs.supplier_id = s.id
    AND bs.branch_id = auth.uid()::uuid
);
```

### Pattern 3: Hierarchical Access Control (ลำดับชั้น)
**Use when:** Admin > Regional Manager > Branch Manager > Staff.

```sql
CREATE POLICY "hierarchical_access"
  ON sales
  FOR SELECT
  USING (
    CASE 
      -- Admin sees all sales across all branches
      WHEN auth.jwt()->'user_metadata'->>'role' = 'admin' THEN true
      
      -- Regional manager sees only their assigned region
      WHEN auth.jwt()->'user_metadata'->>'role' = 'regional' THEN 
        branch_id IN (
          SELECT id FROM branches 
          WHERE region = current_setting('app.region', true)
        )
      
      -- Branch manager sees only their branch
      WHEN auth.jwt()->'user_metadata'->>'role' = 'branch' THEN 
        branch_id = auth.uid()::uuid
      
      -- Staff (cashier, chef) see nothing by default
      ELSE false
    END
  );
```

---

## Append-Only Evidence Pattern (สำหรับ HACCP และการตรวจสอบ)

**Why:** HACCP logs and audit trails must never be modified or deleted — only added. This ensures compliance.

```sql
-- Create immutable HACCP evidence table
CREATE TABLE haccp_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,           -- 'temp_check', 'ingredient_received', 'batch_released'
  batch_code TEXT,                    -- e.g., 'CP-02-2026-04-11'
  recorded_by UUID NOT NULL REFERENCES auth.users(id),
  recorded_at TIMESTAMPTZ DEFAULT now(),
  details JSONB,                      -- {temp: 4.1, location: 'fridge_A', status: 'pass'}
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now() IMMUTABLE,
  UNIQUE(batch_code, event_type, recorded_at)
);

-- RLS: Users see their own logs; admin sees all
ALTER TABLE haccp_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users_see_own_logs"
  ON haccp_logs
  FOR SELECT
  USING (recorded_by = auth.uid() OR auth.jwt()->'user_metadata'->>'role' = 'admin');

-- TRIGGER: Block all modifications (immutability enforcement)
CREATE OR REPLACE FUNCTION block_haccp_modification()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    RAISE EXCEPTION 'HACCP logs are immutable for regulatory compliance. Create new record instead.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER haccp_immutable
  BEFORE UPDATE OR DELETE ON haccp_logs
  FOR EACH ROW
  EXECUTE FUNCTION block_haccp_modification();

-- Insert: User records temperature check
INSERT INTO haccp_logs (event_type, batch_code, recorded_by, details, notes)
VALUES (
  'temp_check', 
  'CP-03-2026-04-11',
  auth.uid(),
  '{"temp": 4.1, "location": "walk_in_cooler", "status": "pass"}'::jsonb,
  'Morning shift inspection - all clear'
);
```

---

## SQL Anti-Patterns to Avoid (หลีกเลี่ยง)

### ❌ Anti-Pattern 1: Missing RLS Policies
```sql
-- BAD: Table has no RLS — ANY authenticated user sees ALL branches
CREATE TABLE branch_sales (
  id UUID PRIMARY KEY,
  branch_id UUID,
  amount DECIMAL
);
-- Result: Franchisee in branch 1 sees branch 2's sales!

-- GOOD: Enable RLS and write policies
ALTER TABLE branch_sales ENABLE ROW LEVEL SECURITY;
CREATE POLICY "branch_isolation" ON branch_sales
  FOR SELECT USING (branch_id = auth.uid()::uuid);
```

### ❌ Anti-Pattern 2: Assuming auth.uid() = branch_id
```sql
-- RISKY: What if a staff member works at multiple branches?
SELECT * FROM sales WHERE branch_id = auth.uid();
-- Result: Incorrect data, broken multi-branch scenarios

-- BETTER: Use explicit mapping table
SELECT * FROM sales s
WHERE s.branch_id = (
  SELECT branch_id FROM staff_assignments 
  WHERE user_id = auth.uid() 
  LIMIT 1  -- Or use UNNEST if multiple branches
);
```

### ❌ Anti-Pattern 3: Mutable Audit Tables
```sql
-- BAD: Audit log can be tampered with
CREATE TABLE audit_log (
  id UUID PRIMARY KEY,
  action TEXT,
  updated_at TIMESTAMPTZ
);
UPDATE audit_log SET action = 'approved' WHERE id = '...';  -- SECURITY HOLE!

-- GOOD: Append-only with immutable trigger (see Append-Only Pattern above)
CREATE TABLE audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now() IMMUTABLE
);
-- Add block_modification trigger to prevent updates/deletes
```

### ❌ Anti-Pattern 4: Unindexed Foreign Keys
```sql
-- SLOW: Full table scan on every branch query (N+1 problem)
CREATE TABLE inventory (
  id UUID,
  branch_id UUID,
  product_id UUID,
  quantity INT
);
SELECT * FROM inventory WHERE branch_id = '...';  -- Table scan!

-- GOOD: Index foreign keys and common filters
CREATE INDEX idx_inventory_branch_id ON inventory(branch_id);
CREATE INDEX idx_inventory_branch_product ON inventory(branch_id, product_id);
```

### ❌ Anti-Pattern 5: Storing Hashed/Encoded Secrets
```sql
-- BAD: Storing API keys, passwords, or tokens in the database
INSERT INTO suppliers (name, api_key) VALUES ('Fresh Herbs Co', md5('secret123'));
-- Result: Even with md5, this is discoverable

-- GOOD: Use Supabase Vault or environment secrets
-- Store only a reference ID or supplier UUID
INSERT INTO suppliers (name, vault_secret_id) 
VALUES ('Fresh Herbs Co', 'vault:supplier_api_key_v1');
-- Retrieve via: supabase.rpc('get_supplier_api_key', {id: '...'})
```

---

## Naming Conventions (สัญญาณิยม)

| Entity | Rule | Example |
|--------|------|---------|
| **Tables** | snake_case, plural | `curry_paste_batches`, `branch_sales`, `haccp_logs` |
| **Columns** | snake_case | `created_at`, `branch_id`, `unit_price`, `is_active` |
| **Primary Key** | Always `id UUID PRIMARY KEY` | `id UUID PRIMARY KEY DEFAULT gen_random_uuid()` |
| **Foreign Keys** | `{singular_table}_id` | `supplier_id`, `batch_id`, `branch_id` |
| **Boolean Columns** | Prefix with `is_` or `has_` | `is_released`, `has_cert`, `is_approved` |
| **Timestamps** | `created_at`, `updated_at`, `deleted_at` | Always TIMESTAMPTZ with DEFAULT now() |
| **RLS Policies** | `{table}_{purpose}` | `sales_branch_isolation`, `haccp_immutable_check` |
| **Indexes** | `idx_{table}_{columns}` | `idx_inventory_branch_id` |
| **Functions/RPCs** | snake_case, action verb first | `calculate_batch_yield()`, `release_batch_to_branch()` |
| **Batch Codes** | `CP-{num:02d}-{YYYY-MM-DD}` | `CP-01-2026-04-11`, `CP-06-2026-04-12` |

---

## Worked Example: Adding Release Projections Table

**Scenario:** Curry paste batches need projected & actual release dates per branch.

### Migration File
```sql
-- supabase/migrations/[ts]_add_release_projections.sql
BEGIN;

CREATE TABLE release_projections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_code TEXT NOT NULL,  -- e.g., 'CP-04-2026-04-11'
  branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  projected_date DATE NOT NULL,
  actual_date DATE,
  status TEXT NOT NULL DEFAULT 'pending' 
    CHECK (status IN ('pending', 'released', 'on_hold', 'cancelled')),
  released_by UUID REFERENCES auth.users(id),
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(batch_code, branch_id)
);

ALTER TABLE release_projections ENABLE ROW LEVEL SECURITY;

-- Branches see only their projections
CREATE POLICY "branch_release_isolation"
  ON release_projections
  FOR SELECT
  USING (branch_id = auth.uid()::uuid);

-- Branches can update their own records
CREATE POLICY "branch_release_update"
  ON release_projections
  FOR UPDATE
  USING (branch_id = auth.uid()::uuid)
  WITH CHECK (branch_id = auth.uid()::uuid);

-- Admin can see and modify all
CREATE POLICY "admin_release_all"
  ON release_projections
  FOR ALL
  USING (auth.jwt()->'user_metadata'->>'role' = 'admin');

-- Performance indexes
CREATE INDEX idx_release_projections_batch 
  ON release_projections(batch_code);
CREATE INDEX idx_release_projections_branch 
  ON release_projections(branch_id);
CREATE INDEX idx_release_projections_status 
  ON release_projections(status) WHERE status != 'released';

COMMIT;
```

### Test Locally
```sql
-- Insert test data
INSERT INTO release_projections (batch_code, branch_id, projected_date, status)
VALUES 
  ('CP-04-2026-04-11', '550e8400-e29b-41d4-a716-446655440001'::uuid, '2026-04-15', 'pending'),
  ('CP-04-2026-04-11', '550e8400-e29b-41d4-a716-446655440002'::uuid, '2026-04-16', 'pending');

-- Test as branch user (simulate)
SET SESSION "auth.uid" = '550e8400-e29b-41d4-a716-446655440001'::text;
SELECT batch_code, status FROM release_projections;
-- Result: Only sees CP-04 for branch 1 ✓

-- Update as branch
UPDATE release_projections 
SET status = 'released', actual_date = '2026-04-15', updated_at = now()
WHERE batch_code = 'CP-04-2026-04-11';
-- Result: Updates only their branch's record ✓
```

---

## Rollback Strategy (ยุติการเปลี่ยนแปลง)

### If Migration Fails in Production

**Step 1:** Identify the failed migration
```bash
supabase migration list --linked
# Output shows: [timestamp]_add_release_projections.sql [FAILED]
```

**Step 2:** Create rollback migration
```bash
supabase migration new rollback_add_release_projections
```

**Step 3:** Write rollback SQL
```sql
-- supabase/migrations/[ts]_rollback_add_release_projections.sql
BEGIN;

DROP TRIGGER IF EXISTS release_projections_update_trigger ON release_projections;
DROP FUNCTION IF EXISTS update_release_projections_updated_at();
DROP POLICY IF EXISTS "branch_release_isolation" ON release_projections;
DROP POLICY IF EXISTS "branch_release_update" ON release_projections;
DROP POLICY IF EXISTS "admin_release_all" ON release_projections;
DROP TABLE IF EXISTS release_projections;

COMMIT;
```

**Step 4:** Deploy rollback
```bash
supabase db push --linked
# Verify in dashboard: release_projections table gone
```

---

## Common Commands

```bash
# LOCAL DEVELOPMENT
supabase db reset                    # Reset to clean schema
supabase migration new <name>        # Create new migration file
supabase db push                     # Apply pending migrations
supabase start                       # Start local Supabase

# STAGING / PRODUCTION
supabase db push --linked            # Apply migrations to linked project
supabase db pull                     # Download remote schema changes
supabase migration list --linked     # See applied migrations
supabase migration repair --linked   # Fix broken migration (use with caution)

# DEBUGGING RLS
SELECT * FROM pg_policies WHERE tablename = 'sales';
SELECT tablename, rowsecurity FROM pg_tables 
  WHERE schemaname = 'public';
EXPLAIN SELECT * FROM branch_sales;  -- Check for sequential scans
```

---

## Procedure

1. **Read canonical docs** before editing SQL:
   - `docs/KNOWLEDGE_AUTH_RLS_MODEL_TH.md`
   - `docs/FRANCHISE_EXECUTION_PHASE2_SCHEMA_TH.md`
   - `docs/AGENT_ORCHESTRATION_CONTROL_PLANE_TH.md` (if control-plane tables involved)

2. **Identify the layer:** governance, review/release, runtime, execution evidence, or control plane

3. **Apply minimal changes:**
   - Preserve append-only audit patterns
   - Maintain release boundaries
   - Test RLS policies before deploying

4. **Mirror frontend changes** in `src/data/accessControl.ts` if needed

5. **Validate with tests:**
   ```bash
   npm test -- schema.test.ts
   npm run build
   ```

---

## Guardrails

- ⛔ Do not move runtime authority logic to frontend if DB already owns it
- ⛔ Do not collapse temporary execution controls into permanent master-data tables
- ⛔ Do not change review/release authority without verifying RPC boundaries first
- ⛔ Do not store API keys or secrets in plain SQL — use Vault or env secrets
- ✅ Always enable RLS on new tables immediately
- ✅ Always create indexes on foreign keys and filter columns
- ✅ Always test RLS as non-admin user before production deploy

---

## Resources

- **Supabase Docs:** https://supabase.com/docs
- **RLS Guide:** https://supabase.com/docs/guides/auth/row-level-security
- **PostgreSQL Docs:** https://www.postgresql.org/docs/
- **Reference:** [Schema Checklist](./references/schema-checklist.md)

---

**Updated:** 2026-04-11 | **Owner:** Cloud Kitchen Ops | **Version:** 2.0
