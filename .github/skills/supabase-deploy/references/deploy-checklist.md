# Supabase Deploy Checklist

Step-by-step verification before and after each deployment phase.

---
## Pre-Deployment Checklist (All Environments)

- [ ] All code committed to Git (`git status` shows clean working tree)
- [ ] Feature branch merged to main (if applicable)
- [ ] No uncommitted changes in `supabase/` directory
- [ ] `.env` files updated with correct environment keys
- [ ] Team notified of deployment window (Slack #deployments)
- [ ] Backup of current production taken (if deploying to prod)
- [ ] Deployment rollback plan documented

---
## Staging Deployment Checklist

### Pre-Deploy
- [ ] All migrations run successfully locally (`supabase db push --dry-run` passes)
- [ ] Edge functions test locally (`supabase functions serve` passes)
- [ ] No secrets hardcoded in function code
- [ ] Staging `.env.staging` file configured with correct keys

### Deploy
```bash
# 1. Push migrations
supabase db push --linked

# 2. Deploy all edge functions
supabase functions deploy

# 3. Verify secrets deployed
supabase secrets list --project-ref staging-id
```

### Post-Deploy (Smoke Tests)
- [ ] Database connection works (`supabase sql --project-ref staging-id` connects)
- [ ] All tables exist (`SELECT * FROM information_schema.tables`)
- [ ] RLS policies active (`SELECT * FROM pg_policies WHERE schemaname = 'public'`)
- [ ] Edge functions respond (`curl -I https://staging.supabase.co/functions/v1/function-name`)
- [ ] Sample queries return data (test with real batch IDs)
- [ ] Audit logs record changes (`SELECT count(*) FROM audit_logs`)
- [ ] No errors in function logs

### Staging Test Suite
```bash
# Test 1: Operator data access
curl -H "Authorization: Bearer $STAGING_ANON_KEY" \
  https://staging.supabase.co/rest/v1/recipes?operator_id=eq.OP-001

# Test 2: Calculate shelf life function
curl -X POST https://staging.supabase.co/functions/v1/calculate-shelf-life \
  -H "Content-Type: application/json" \
  -d '{"recipeId":"CP-01","batchDate":"2024-04-01"}'

# Test 3: Batch quality report
curl -H "Authorization: Bearer $STAGING_ANON_KEY" \
  https://staging.supabase.co/rest/v1/quality_reports?batch_id=eq.B2024-001
```

---
## Production Deployment Checklist

### Pre-Deploy (Critical)
- [ ] Staging deployment completed successfully 24+ hours ago
- [ ] No critical bugs reported from staging
- [ ] Production backup created and verified
- [ ] Rollback plan reviewed with ops team
- [ ] Deployment window scheduled (off-peak hours)
- [ ] Team members on standby for monitoring
- [ ] Post-deploy verification plan documented

### Deploy (Careful Order)
```bash
# Step 1: Preview migrations (no changes applied)
supabase db push --project-ref prod-id --dry-run > migration-preview.txt

# Step 2: Review preview
cat migration-preview.txt
# ⚠ Stop here. Have ops team review output before continuing.

# Step 3: Push migrations (applying changes)
supabase db push --project-ref prod-id

# Step 4: Deploy edge functions
supabase functions deploy --project-ref prod-id

# Step 5: Verify secrets
supabase secrets list --project-ref prod-id
```

### Post-Deploy Verification (First 5 Minutes)
- [ ] No database connection errors in logs
- [ ] No "permission denied" errors for operators
- [ ] Edge functions return 200 OK
- [ ] Sample queries succeed (use production auth tokens)
- [ ] Audit logs record events
- [ ] Error rate in Sentry remains normal

### Post-Deploy Monitoring (First Hour)
```bash
# Monitor error logs
tail -f ~/.supabase/logs/production.log

# Check function invocation counts
supabase functions inspect --project-ref prod-id

# Monitor database load
SELECT
  datname,
  usename,
  query_start,
  query
FROM pg_stat_activity
WHERE datname = 'postgres'
ORDER BY query_start DESC;
```

### Production Test Suite
```bash
# Test 1: Operator can query own recipes
curl -H "Authorization: Bearer $PROD_ANON_KEY" \
  'https://prod.supabase.co/rest/v1/recipes?select=*,operator_id' \
  | jq '.[] | .operator_id' | sort | uniq

# Test 2: Shelf life function (critical path)
curl -X POST https://prod.supabase.co/functions/v1/calculate-shelf-life \
  -H "Content-Type: application/json" \
  -d '{"recipeId":"CP-01","batchDate":"2024-04-11"}' \
  -w "\nStatus: %{http_code}\n"

# Test 3: Quality report data integrity
curl -H "Authorization: Bearer $PROD_ANON_KEY" \
  'https://prod.supabase.co/rest/v1/quality_reports?limit=10&order=created_at.desc' \
  | jq '.[0]' # Check first result has all expected fields
```

---
## RLS Verification Checklist (Post-Deploy)

Run these SQL queries in production to confirm row-level security:

```sql
-- 1. Verify RLS enabled on critical tables
SELECT tablename, rowsecurity FROM pg_tables 
WHERE schemaname = 'public' AND tablename IN ('recipes', 'batches', 'operators');
-- Expected: all return 't' (true)

-- 2. List all active policies
SELECT tablename, policyname, qual, with_check FROM pg_policies 
WHERE schemaname = 'public' ORDER BY tablename;
-- Expected: policies for recipes (branch_id check), operators (auth.uid check)

-- 3. Verify operators cannot access other branches
-- (Run as operator auth token)
SELECT count(*) FROM recipes WHERE branch_id != 'BRANCH-001';
-- Expected: 0

-- 4. Check for orphaned data (shouldn't exist)
SELECT count(*) FROM recipes WHERE operator_id NOT IN (SELECT id FROM operators);
-- Expected: 0

-- 5. Audit trail of all table modifications
SELECT TABLE_NAME, count(*) as change_count 
FROM audit_logs 
WHERE created_at > now() - interval '1 hour' 
GROUP BY TABLE_NAME;
```

---
## Rollback Decision Tree

**Issue Severity: CRITICAL** (system down, data corruption, security breach)
- [ ] Immediately invoke rollback procedure
- [ ] Contact all team members
- [ ] Create incident issue in GitHub

**Issue Severity: HIGH** (operators cannot perform key tasks, data integrity risk)
- [ ] Rollback if not fixable within 30 minutes
- [ ] Investigate root cause in parallel

**Issue Severity: MEDIUM** (minor UI glitch, slow function, non-critical feature down)
- [ ] Attempt fix without rollback
- [ ] Monitor for 2+ hours before committing change
- [ ] If fix unsuccessful after 2 hours, rollback

**Issue Severity: LOW** (cosmetic issue, documentation error)
- [ ] Schedule fix in next deployment window
- [ ] Do not rollback

---
## Post-Deployment Sign-Off

After production deployment passes all checks:

```
Deployment Sign-Off
===================
Date: [YYYY-MM-DD HH:MM UTC]
Version: [Git commit hash]
Deployer: [Your name]

Changes deployed:
- [ ] Migrations: [count] schema changes
- [ ] Functions: [list 3-5 key functions]
- [ ] Environment vars: [env name]

Verification passed:
- [ ] All smoke tests passed
- [ ] RLS policies verified
- [ ] Error logs clean
- [ ] Performance metrics normal

Approved by (ops lead): ____________________
```

Save sign-off to `DEPLOYMENTS.log` in repo root.

---
## Emergency Contacts

- **Ops Lead:** [Slack DM]
- **Database Admin:** [Slack DM]
- **Security Lead:** [Slack DM]
- **Incident Channel:** #production-incidents
