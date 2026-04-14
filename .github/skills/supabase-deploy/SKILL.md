# Supabase Deploy

Handles deployment of Supabase services—edge functions, database migrations, and environment configuration for Thai Curry Cloud Kitchen production & staging environments.

---
## Frontmatter

```yaml
name: supabase-deploy
description: Deploy Supabase functions, migrations, and environments
triggers:
  - deploy
  - Supabase
  - staging
  - production
  - edge function
  - ปล่อย
  - อัพโหลด
  - ทดลอง
  - ฟังก์ชัน
category: infrastructure
commands:
  - /deploy-staging
  - /deploy-prod
  - /deploy-edge-function
  - /rollback-prod
```

---
## Overview

Supabase deployment handles three main areas:

1. **Database Migrations** — schema changes, RLS policies, triggers
2. **Edge Functions** — serverless functions deployed to Supabase Edge Runtime
3. **Environment Setup** — staging vs. production variable configuration

This skill **does not** handle schema design (see `schema-orchestration`). It focuses purely on **deployment pipeline, verification, and rollback**.

---
## Deploy Pipeline: Local → Staging → Production

### Phase 1: Local Validation
```bash
# Check Supabase CLI is installed
supabase --version

# Link to Supabase project
supabase link --project-ref abcd1234

# Run migrations locally
supabase migration list
supabase db push --dry-run

# Test edge functions locally
supabase functions serve
# Visit http://localhost:54321/functions/v1/function-name
```

### Phase 2: Deploy to Staging
```bash
# Push migrations to staging environment
supabase db push --linked

# Deploy edge functions to staging
supabase functions deploy function-name --project-ref staging-project-id

# Verify RLS policies active
SELECT * FROM pg_policies WHERE schemaname = 'public';

# Run smoke tests (query test batch data)
curl -H "Authorization: Bearer YOUR_STAGING_ANON_KEY" \
  https://staging-db.supabase.co/rest/v1/recipes?select=*
```

### Phase 3: Gate Checks (Must Pass Before Production)
- [ ] All migrations succeed without errors
- [ ] Edge functions return 200 OK
- [ ] RLS policies enforce operator-only access
- [ ] Smoke tests pass (data queries return expected results)
- [ ] Logs clean (no warnings or deprecations)

### Phase 4: Deploy to Production
```bash
# Create backup before production push
supabase db push --linked --dry-run > migration-preview.txt

# Push migrations to production
supabase db push --project-ref prod-project-id

# Deploy edge functions to production
supabase functions deploy function-name --project-ref prod-project-id

# Verify RLS and log queries
SELECT count(*) FROM logs WHERE severity = 'ERROR' AND created_at > now() - interval '5 minutes';
```

### Phase 5: Verify Post-Deploy
```bash
# Check function versions deployed
supabase functions list --project-ref prod-project-id

# Monitor error logs
tail -f ~/.supabase/logs/prod.log

# Run production smoke tests
curl -H "Authorization: Bearer YOUR_PROD_ANON_KEY" \
  https://prod-db.supabase.co/rest/v1/recipes?limit=1
```

---
## Edge Function Deployment

### Structure
```
supabase/
└── functions/
    ├── calculate-shelf-life/
    │   ├── index.ts
    │   └── test.ts
    ├── audit-log-batch/
    │   └── index.ts
    └── sync-operator-roles/
        └── index.ts
```

### Deploy Single Function
```bash
# Deploy one function
supabase functions deploy calculate-shelf-life

# Deploy all functions
supabase functions deploy
```

### Test Before Deploying
```bash
# Invoke locally
supabase functions serve

# In another terminal:
curl -X POST http://localhost:54321/functions/v1/calculate-shelf-life \
  -H "Content-Type: application/json" \
  -d '{"recipeId": "CP-01", "batchDate": "2024-04-11"}'
```

### Rollback Edge Function
```bash
# List versions
supabase functions list --project-ref prod-project-id

# Redeploy previous version from Git
git checkout HEAD~1 -- supabase/functions/calculate-shelf-life/
supabase functions deploy calculate-shelf-life --project-ref prod-project-id
```

---
## Environment Variables Management

### Staging Environment (.env.staging)
```
SUPABASE_URL=https://staging-db.supabase.co
SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
SUPABASE_SERVICE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
TELEGRAM_BOT_TOKEN=123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11
SENTRY_DSN=https://xxx@yyy.ingest.sentry.io/zzz
ENVIRONMENT=staging
```

### Production Environment (.env.production)
```
SUPABASE_URL=https://prod-db.supabase.co
SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
SUPABASE_SERVICE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
TELEGRAM_BOT_TOKEN=987654:XYZ-ABC5678ghIkl-zyx57W2v1u999ew22
SENTRY_DSN=https://aaa@bbb.ingest.sentry.io/ccc
ENVIRONMENT=production
```

### Deploy Environment Variables
```bash
# Staging
supabase secrets set --env-file .env.staging --project-ref staging-project-id

# Production (confirm before deploying)
echo "About to deploy to PRODUCTION. Type 'yes' to confirm:"
read confirm
if [ "$confirm" = "yes" ]; then
  supabase secrets set --env-file .env.production --project-ref prod-project-id
fi
```

---
## RLS (Row-Level Security) Verification Post-Deploy

After deploying to production, verify RLS policies:

```sql
-- 1. Operators can only see their own branch data
SELECT * FROM recipes WHERE branch_id = 'BRANCH-001';
-- Expected: rows for BRANCH-001 only

-- 2. Admins can see all recipes
-- (requires auth token with admin role)
SELECT count(*) FROM recipes;

-- 3. Check active policies
SELECT schemaname, tablename, policyname, qual FROM pg_policies
WHERE schemaname = 'public' ORDER BY tablename;

-- 4. Verify trigger audit logs
SELECT count(*) FROM audit_logs WHERE event = 'INSERT' 
AND created_at > now() - interval '10 minutes';
```

---
## Rollback Procedure: Production Emergency

If production experiences critical failure:

### Step 1: Immediate Mitigation
```bash
# Disable edge function causing issue
supabase functions delete problematic-function --project-ref prod-project-id

# Or revert to previous code
git checkout HEAD~1 -- supabase/functions/problematic-function/
supabase functions deploy problematic-function --project-ref prod-project-id
```

### Step 2: Revert Database Migration
```bash
# View migration history
supabase migration list --project-ref prod-project-id

# Revert last migration
supabase db reset --project-ref prod-project-id
# This rolls back to previous migration checkpoint

# Or manually drop conflicting column/table
-- ⚠ DANGEROUS: verify with team before running
-- ALTER TABLE recipes DROP COLUMN new_column;
```

### Step 3: Restore from Backup
```bash
# List available backups
supabase backup list --project-ref prod-project-id

# Restore from specific backup
supabase backup restore --project-ref prod-project-id --backup-id backup-123
```

### Step 4: Notify & Log
- Post incident to #ops Slack channel
- Create post-mortem issue in GitHub
- Document cause in ROLLBACK_LOG.md

---
## Worked Examples

### Example 1: Deploy New Edge Function (calculate-shelf-life)
**Scenario:** New function determines product shelf life based on batch date + recipe.

1. Create function file:
   ```bash
   mkdir -p supabase/functions/calculate-shelf-life
   cat > supabase/functions/calculate-shelf-life/index.ts << 'EOF'
   import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
   
   serve(async (req) => {
     const { batchDate, recipeId } = await req.json()
     const shelfLife = calculateShelfLife(batchDate, recipeId)
     return new Response(JSON.stringify({ shelfLife }), { status: 200 })
   })
   
   function calculateShelfLife(batchDate, recipeId) {
     // 180 days for CP-01, 90 days for others
     return recipeId === 'CP-01' ? 180 : 90
   }
   EOF
   ```

2. Test locally:
   ```bash
   supabase functions serve
   curl -X POST http://localhost:54321/functions/v1/calculate-shelf-life \
     -H "Content-Type: application/json" \
     -d '{"batchDate":"2024-01-01","recipeId":"CP-01"}'
   # Expected: {"shelfLife": 180}
   ```

3. Deploy to staging:
   ```bash
   supabase functions deploy calculate-shelf-life --linked
   ```

4. Test staging:
   ```bash
   curl -X POST https://staging.supabase.co/functions/v1/calculate-shelf-life \
     -H "Authorization: Bearer $STAGING_ANON_KEY"
   ```

5. Deploy to production:
   ```bash
   supabase functions deploy calculate-shelf-life --project-ref prod-id
   ```

### Example 2: Deploy Database Migration with RLS
**Scenario:** Add new `quality_certifications` table with operator-only access.

1. Create migration:
   ```bash
   supabase migration new add_quality_certifications
   ```

2. Write migration SQL:
   ```sql
   -- supabase/migrations/20240411_add_quality_certifications.sql
   
   CREATE TABLE quality_certifications (
     id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
     operator_id UUID NOT NULL REFERENCES operators(id),
     certification_name TEXT NOT NULL,
     expires_at TIMESTAMP NOT NULL,
     created_at TIMESTAMP DEFAULT now()
   );
   
   -- RLS Policy: operators see only own certifications
   ALTER TABLE quality_certifications ENABLE ROW LEVEL SECURITY;
   
   CREATE POLICY "operators_own_certs" ON quality_certifications
     FOR SELECT USING (operator_id = auth.uid());
   ```

3. Test locally:
   ```bash
   supabase db push --dry-run
   supabase db push
   ```

4. Deploy to staging:
   ```bash
   supabase db push --linked
   ```

5. Verify RLS:
   ```bash
   supabase sql --project-ref staging-id
   SELECT * FROM pg_policies WHERE tablename = 'quality_certifications';
   ```

6. Deploy to production:
   ```bash
   supabase db push --project-ref prod-id
   ```

---
## Next Steps
- See **references/deploy-checklist.md** for step-by-step verification checklist
- Use `/deploy-staging` to test migrations in staging first
- Use `/rollback-prod` only in production emergencies
