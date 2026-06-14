// src/features/security-access-federation/__tests__/properties/accessReview.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for access review & recertification (Module C12).
//
// **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6**
//   - Property 17: Review opens with full active-grant snapshot          (Req 6.1)
//   - Property 18: Review decision recording                             (Req 6.2)
//   - Property 19: Revoked decision revokes grant and reprojects         (Req 6.3)
//   - Property 20: Completion blocked while undecided grants remain      (Req 6.4)
//   - Property 21: Overdue detection past due date                       (Req 6.5)
//   - Property 22: Completion audit with decision counts                 (Req 6.6)
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Every property here describes DATABASE behaviour implemented by C12's review
// RPCs — create_access_review (snapshots every active grant into
// access_review_decisions + audits review_opened), submit_review_decision +
// complete_access_review (records decisions, revokes + reprojects, gates
// completion, audits review_completed) and get_access_review_status (overdue
// detection). These can only be verified against a real Postgres + PostgREST
// stack, so the suite follows the same opt-in pattern as the other C12 property
// suites (see siteValidation.property.test.ts): it talks to a real Supabase
// instance and is SKIPPED by default so the normal `npm test` run stays green on
// machines without a database.
//
// To RUN these tests against a real database:
//
//   1. Start a local stack (applies all migrations under supabase/migrations):
//        supabase start
//        supabase db reset            # ensures the C12 RPCs/tables exist
//
//   2. Mint a JWT whose app_metadata.roles contains an access-admin role
//      (admin or security_admin). create_access_review / submit_review_decision /
//      complete_access_review / get_access_review_status all call
//      is_access_admin(); a plain anon / service_role token does NOT pass.
//
//   3. Export the env vars and opt in with ENTERPRISE_DB_TESTS:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>      # provisioning + teardown
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>                      # privileged RPCs
//        # optional — falls back to ADMIN_JWT when unset:
//        export SUPABASE_INTEGRATION_SECURITY_ADMIN_JWT=<security_admin JWT>
//
//   4. Run just this file:
//        npx vitest run src/features/security-access-federation/__tests__/properties/accessReview.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB), the
// whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { RoleKey, ReviewDecision } from '../../types/federation';

// DB round-trips are expensive and each fast-check run performs several RPC
// calls; the task requires a minimum of 100 runs.
const DB_RUNS = 100;

// Branch roles are valid for both central_kitchen and branch_kitchen, and a
// principal may hold one active branch grant per (role, site) tuple, which makes
// them convenient for provisioning an arbitrary number of distinct active grants
// on distinct sites. None of them is the 'admin' role, so revoking them never
// trips the last-admin guard (is_last_active_admin_grant only fires for 'admin').
const BRANCH_ROLE_KEYS: readonly RoleKey[] = ['branch_manager', 'branch_operator'];

// ===========================================================================
// Harness configuration (A1 pattern) — SKIPPED by default
// ===========================================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;
// A dedicated security_admin JWT is optional; both admin and security_admin
// pass is_access_admin(), so we fall back to the admin JWT when unset.
const SECURITY_ADMIN_JWT =
  process.env.SUPABASE_INTEGRATION_SECURITY_ADMIN_JWT ?? ADMIN_JWT;

const INTEGRATION_READY =
  DB_TESTS_ENABLED &&
  typeof URL === 'string' &&
  URL.length > 0 &&
  typeof ANON_KEY === 'string' &&
  ANON_KEY.length > 0 &&
  typeof SERVICE_KEY === 'string' &&
  SERVICE_KEY.length > 0 &&
  typeof ADMIN_JWT === 'string' &&
  ADMIN_JWT.length > 0;

const describeDb = INTEGRATION_READY ? describe : describe.skip;

/** Access-admin-scoped client (admin role): passes is_access_admin(). */
function makeAdminJwtClient(): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${ADMIN_JWT}` } },
  });
}

/** Security-admin-scoped client: also passes is_access_admin(). */
function makeSecurityAdminJwtClient(): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${SECURITY_ADMIN_JWT as string}` } },
  });
}

/** Service-role client for provisioning, teardown, and auth.users reads. */
function makeServiceClient(): SupabaseClient {
  return createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

interface RpcError {
  message: string;
  code?: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Process-unique stamp so provisioned sites/companies never collide between runs
// against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');
let siteSeq = 0;
/** A fresh, valid, provisioned (active) site_code, prefix "FDR". */
function nextActiveSiteCode(): string {
  siteSeq += 1;
  const mid = `A${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `FDR-${mid}-01`;
}
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
let taxSeq = 0;
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}

/** Format a Date as a Postgres date literal (YYYY-MM-DD). */
function toDateStr(d: Date): string {
  return d.toISOString().slice(0, 10);
}
/** today + offsetDays as a YYYY-MM-DD string. */
function dayOffset(offsetDays: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return toDateStr(d);
}

// ===========================================================================
// DB-backed properties
// ===========================================================================

describeDb('security-access-federation — Access review & recertification (DB properties)', () => {
  const admin = INTEGRATION_READY ? makeAdminJwtClient() : (null as unknown as SupabaseClient);
  const secAdmin = INTEGRATION_READY
    ? makeSecurityAdminJwtClient()
    : (null as unknown as SupabaseClient);
  const svc = INTEGRATION_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

  // A provisioned principal we attach grants to.
  let principalId = '';
  // A provisioned company that owns the test locations.
  let companyId = '';
  // A pool of provisioned active branch sites we can hang grants off of.
  const sitePool: string[] = [];

  // Everything we create, for teardown (FK order: decisions -> reviews -> grants).
  const createdReviewIds: string[] = [];
  const createdGrantIds: string[] = [];
  const createdLocationIds: string[] = [];

  // ===== RPC / data helpers =================================================

  async function provisionLocation(
    siteCode: string,
    locationType: 'central_kitchen' | 'branch_kitchen',
  ): Promise<void> {
    const { data, error } = await svc
      .from('locations')
      .insert({
        company_id: companyId,
        location_name: `Fed Review ${siteCode}`,
        site_code: siteCode,
        location_type: locationType,
        is_active: true,
      })
      .select('id')
      .single();
    if (error || !data) {
      throw new Error(`failed to provision location ${siteCode}: ${error?.message ?? 'unknown'}`);
    }
    createdLocationIds.push(data.id as string);
  }

  /** Create an active branch grant on a pool site; tracks id for teardown. */
  async function createBranchGrant(
    roleKey: RoleKey,
    siteCode: string,
  ): Promise<string> {
    const { data, error } = await admin.rpc('create_access_grant', {
      p_principal_id: principalId,
      p_role_key: roleKey,
      p_site_code: siteCode,
      p_source_request_id: null,
    });
    if (error || typeof data !== 'string') {
      throw new Error(`failed to create grant (${roleKey}/${siteCode}): ${error?.message ?? 'no id'}`);
    }
    createdGrantIds.push(data);
    return data;
  }

  async function createReview(
    client: SupabaseClient,
    periodStart: string,
    periodDue: string,
  ): Promise<{ id: string | null; error: RpcError | null }> {
    const { data, error } = await client.rpc('create_access_review', {
      p_period_start: periodStart,
      p_period_due: periodDue,
    });
    const id = typeof data === 'string' ? data : null;
    if (id) createdReviewIds.push(id);
    return { id, error: error ? { message: error.message, code: error.code } : null };
  }

  async function submitDecision(
    client: SupabaseClient,
    reviewId: string,
    grantId: string,
    decision: ReviewDecision,
  ): Promise<{ error: RpcError | null }> {
    const { error } = await client.rpc('submit_review_decision', {
      p_review_id: reviewId,
      p_grant_id: grantId,
      p_decision: decision,
    });
    return { error: error ? { message: error.message, code: error.code } : null };
  }

  async function completeReview(
    client: SupabaseClient,
    reviewId: string,
  ): Promise<{ error: RpcError | null }> {
    const { error } = await client.rpc('complete_access_review', { p_review_id: reviewId });
    return { error: error ? { message: error.message, code: error.code } : null };
  }

  async function reviewStatus(
    client: SupabaseClient,
    reviewId: string,
  ): Promise<{ status: string | null; undecidedCount: number | null; error: RpcError | null }> {
    const { data, error } = await client.rpc('get_access_review_status', {
      p_review_id: reviewId,
    });
    const row = Array.isArray(data) ? (data[0] as { status: string; undecided_count: number }) : null;
    return {
      status: row?.status ?? null,
      undecidedCount: row?.undecided_count ?? null,
      error: error ? { message: error.message, code: error.code } : null,
    };
  }

  /** All active grant ids currently in the DB (the review snapshot scope). */
  async function activeGrantIds(): Promise<Set<string>> {
    const { data } = await svc.from('access_grants').select('id').eq('status', 'active');
    return new Set((data ?? []).map((r: { id: string }) => r.id));
  }

  /** All decision rows for a review. */
  async function decisionsFor(reviewId: string): Promise<
    Array<{ grant_id: string; decision: string | null; reviewed_by: string | null; decided_at: string | null }>
  > {
    const { data } = await svc
      .from('access_review_decisions')
      .select('grant_id, decision, reviewed_by, decided_at')
      .eq('review_id', reviewId);
    return (data ?? []) as Array<{
      grant_id: string;
      decision: string | null;
      reviewed_by: string | null;
      decided_at: string | null;
    }>;
  }

  /** Tear down the rows created within a single property run (FK-safe order). */
  async function cleanupRun(reviewIds: string[], grantIds: string[]): Promise<void> {
    if (reviewIds.length > 0) {
      await svc.from('access_review_decisions').delete().in('review_id', reviewIds);
    }
    if (grantIds.length > 0) {
      await svc.from('access_review_decisions').delete().in('grant_id', grantIds);
    }
    if (reviewIds.length > 0) {
      await svc.from('access_reviews').delete().in('id', reviewIds);
    }
    if (grantIds.length > 0) {
      await svc.from('access_grants').delete().in('id', grantIds);
    }
    await svc.rpc('recompute_app_metadata_projection', { p_principal_id: principalId });
    // Forget the ids we just removed so afterAll's sweep stays bounded.
    for (const id of reviewIds) {
      const i = createdReviewIds.indexOf(id);
      if (i >= 0) createdReviewIds.splice(i, 1);
    }
    for (const id of grantIds) {
      const i = createdGrantIds.indexOf(id);
      if (i >= 0) createdGrantIds.splice(i, 1);
    }
  }

  beforeAll(async () => {
    if (!INTEGRATION_READY) return;

    // Provision a dedicated test principal.
    const email = `c12-accessreview-${Date.now()}@example.test`;
    const { data: userData, error: userErr } = await svc.auth.admin.createUser({
      email,
      email_confirm: true,
    });
    if (userErr || !userData?.user) {
      throw new Error(`failed to provision test principal: ${userErr?.message ?? 'unknown'}`);
    }
    principalId = userData.user.id;

    // Provision an active company to own the test locations.
    const { data: companyData, error: companyErr } = await svc
      .from('companies')
      .insert({
        company_name: `Fed Access Review Co ${RUN_STAMP}`,
        tax_id: nextTaxId(),
        contact_email: 'fed-accessreview@example.test',
        is_active: true,
      })
      .select('id')
      .single();
    if (companyErr || !companyData) {
      throw new Error(`failed to provision company: ${companyErr?.message ?? 'unknown'}`);
    }
    companyId = companyData.id as string;

    // Provision a pool of active branch sites (both eligible location types) so
    // individual runs can hang an arbitrary number of distinct grants on them.
    for (let i = 0; i < 6; i += 1) {
      const code = nextActiveSiteCode();
      await provisionLocation(code, i % 2 === 0 ? 'central_kitchen' : 'branch_kitchen');
      sitePool.push(code);
    }
  });

  afterAll(async () => {
    if (!INTEGRATION_READY) return;
    // FK-safe order: decisions -> reviews -> grants -> projection -> A1 rows ->
    // principal. federation_audit_log is append-only (enforced by a DB trigger),
    // so its rows are intentionally left in place.
    if (createdReviewIds.length > 0) {
      await svc.from('access_review_decisions').delete().in('review_id', createdReviewIds);
    }
    // Drop any decisions still referencing our grants, then our reviews.
    const { data: myGrants } = await svc
      .from('access_grants')
      .select('id')
      .eq('principal_id', principalId);
    const myGrantIds = (myGrants ?? []).map((r: { id: string }) => r.id);
    if (myGrantIds.length > 0) {
      await svc.from('access_review_decisions').delete().in('grant_id', myGrantIds);
    }
    if (createdReviewIds.length > 0) {
      await svc.from('access_reviews').delete().in('id', createdReviewIds);
    }
    await svc.from('access_grants').delete().eq('principal_id', principalId);
    await svc.from('app_metadata_projections').delete().eq('principal_id', principalId);
    if (createdLocationIds.length > 0) {
      await svc.from('locations').delete().in('id', createdLocationIds);
    }
    if (companyId) {
      await svc.from('companies').delete().eq('id', companyId);
    }
    if (principalId) {
      await svc.auth.admin.deleteUser(principalId);
    }
  });

  // =========================================================================
  // Property 17: Review opens with full active-grant snapshot
  //   For any set of active grants at review creation, the opened review SHALL
  //   have one undecided decision row per active grant in scope and exactly
  //   those grants. Req 6.1
  // =========================================================================
  describe('Feature: security-access-federation, Property 17: Review opens with full active-grant snapshot', () => {
    it('snapshots exactly the active grant set as undecided decisions and audits review_opened', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 1, max: 3 }),
          fc.constantFrom(...BRANCH_ROLE_KEYS),
          fc.integer({ min: -60, max: -1 }),
          fc.integer({ min: 1, max: 365 }),
          async (k, role, startOffset, duration) => {
            const runGrants: string[] = [];
            const runReviews: string[] = [];
            try {
              // Arrange: k distinct active grants on k distinct pool sites.
              for (let i = 0; i < k; i += 1) {
                runGrants.push(await createBranchGrant(role, sitePool[i]));
              }

              const expectedActive = await activeGrantIds();
              const sinceTs = new Date(Date.now() - 1000).toISOString();

              const start = dayOffset(startOffset);
              const due = dayOffset(startOffset + duration);
              const { id, error } = await createReview(admin, start, due);
              expect(error).toBeNull();
              expect(id).toMatch(UUID_RE);
              runReviews.push(id as string);

              // Decision set == active grant set, all undecided.
              const decisions = await decisionsFor(id as string);
              const decisionGrantIds = new Set(decisions.map((d) => d.grant_id));
              expect(decisionGrantIds).toEqual(expectedActive);
              expect(decisions.length).toBe(expectedActive.size);
              // Every grant we just created is captured.
              for (const g of runGrants) expect(decisionGrantIds.has(g)).toBe(true);
              // Every snapshot row is undecided.
              for (const d of decisions) {
                expect(d.decision).toBeNull();
                expect(d.reviewed_by).toBeNull();
                expect(d.decided_at).toBeNull();
              }

              // Review is open.
              const { data: reviewRow } = await svc
                .from('access_reviews')
                .select('status')
                .eq('id', id as string)
                .single();
              expect(reviewRow?.status).toBe('open');

              // review_opened audit recorded for this review.
              const { data: audit } = await svc
                .from('federation_audit_log')
                .select('event_type, after_state, performed_at')
                .eq('event_type', 'review_opened')
                .gte('performed_at', sinceTs);
              const opened = (audit ?? []).filter(
                (a: { after_state: { review_id?: string } | null }) =>
                  a.after_state?.review_id === id,
              );
              expect(opened.length).toBeGreaterThan(0);
            } finally {
              await cleanupRun(runReviews, runGrants);
            }
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 18: Review decision recording
  //   For any decision submitted against an in-scope grant of an open/overdue
  //   review, the decision (certified or revoked), reviewer identity, and
  //   decided_at SHALL be recorded. Req 6.2
  // =========================================================================
  describe('Feature: security-access-federation, Property 18: Review decision recording', () => {
    it('records the decision, reviewer and decided_at, and audits review_decision_recorded', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...BRANCH_ROLE_KEYS),
          fc.integer({ min: 0, max: 5 }),
          fc.constantFrom<ReviewDecision>('certified', 'revoked'),
          fc.boolean(),
          async (role, siteIdx, decision, useSecurityAdmin) => {
            const caller = useSecurityAdmin ? secAdmin : admin;
            const runGrants: string[] = [];
            const runReviews: string[] = [];
            try {
              const grantId = await createBranchGrant(role, sitePool[siteIdx % sitePool.length]);
              runGrants.push(grantId);

              const { id, error } = await createReview(
                caller,
                dayOffset(-1),
                dayOffset(30),
              );
              expect(error).toBeNull();
              runReviews.push(id as string);

              const sinceTs = new Date(Date.now() - 1000).toISOString();

              const { error: decErr } = await submitDecision(caller, id as string, grantId, decision);
              expect(decErr).toBeNull();

              // The decision row records decision + reviewer + decided_at.
              const { data: row } = await svc
                .from('access_review_decisions')
                .select('decision, reviewed_by, decided_at')
                .eq('review_id', id as string)
                .eq('grant_id', grantId)
                .single();
              expect(row?.decision).toBe(decision);
              expect(typeof row?.reviewed_by).toBe('string');
              expect((row?.reviewed_by ?? '').length).toBeGreaterThan(0);
              expect(row?.decided_at).not.toBeNull();

              // review_decision_recorded audit captured the decision.
              const { data: audit } = await svc
                .from('federation_audit_log')
                .select('event_type, after_state, performed_at')
                .eq('event_type', 'review_decision_recorded')
                .gte('performed_at', sinceTs);
              const recorded = (audit ?? []).filter(
                (a: { after_state: { review_id?: string; grant_id?: string; decision?: string } | null }) =>
                  a.after_state?.review_id === id &&
                  a.after_state?.grant_id === grantId &&
                  a.after_state?.decision === decision,
              );
              expect(recorded.length).toBeGreaterThan(0);
            } finally {
              await cleanupRun(runReviews, runGrants);
            }
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 19: Revoked decision revokes grant and reprojects
  //   For any review decision of revoked, the referenced grant SHALL be set to
  //   revoked and the principal's projection SHALL be recomputed to exclude it.
  //   Req 6.3
  // =========================================================================
  describe('Feature: security-access-federation, Property 19: Revoked decision revokes grant and reprojects', () => {
    it('sets the grant to revoked, recomputes the projection without its site, and audits grant_revoked', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...BRANCH_ROLE_KEYS),
          fc.integer({ min: 0, max: 5 }),
          async (role, siteIdx) => {
            const site = sitePool[siteIdx % sitePool.length];
            const runGrants: string[] = [];
            const runReviews: string[] = [];
            try {
              const grantId = await createBranchGrant(role, site);
              runGrants.push(grantId);

              // The freshly-created grant projects its site for the principal.
              const { data: before } = await svc
                .from('app_metadata_projections')
                .select('site_codes')
                .eq('principal_id', principalId)
                .single();
              expect((before?.site_codes ?? []) as string[]).toContain(site);

              const { id, error } = await createReview(admin, dayOffset(-1), dayOffset(30));
              expect(error).toBeNull();
              runReviews.push(id as string);

              const sinceTs = new Date(Date.now() - 1000).toISOString();

              const { error: decErr } = await submitDecision(admin, id as string, grantId, 'revoked');
              expect(decErr).toBeNull();

              // The grant is now revoked.
              const { data: grantRow } = await svc
                .from('access_grants')
                .select('status, revoked_by, revoked_at')
                .eq('id', grantId)
                .single();
              expect(grantRow?.status).toBe('revoked');
              expect(grantRow?.revoked_by).not.toBeNull();
              expect(grantRow?.revoked_at).not.toBeNull();

              // Projection recomputed to exclude the revoked grant's site.
              const { data: after } = await svc
                .from('app_metadata_projections')
                .select('site_codes')
                .eq('principal_id', principalId)
                .single();
              expect((after?.site_codes ?? []) as string[]).not.toContain(site);

              // grant_revoked audit recorded for this grant.
              const { data: audit } = await svc
                .from('federation_audit_log')
                .select('event_type, after_state, performed_at')
                .eq('event_type', 'grant_revoked')
                .eq('principal_id', principalId)
                .gte('performed_at', sinceTs);
              const revoked = (audit ?? []).filter(
                (a: { after_state: { status?: string } | null }) => a.after_state?.status === 'revoked',
              );
              expect(revoked.length).toBeGreaterThan(0);
            } finally {
              await cleanupRun(runReviews, runGrants);
            }
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 20: Completion blocked while undecided grants remain
  //   For any review with at least one in-scope grant lacking a decision,
  //   completion SHALL be rejected with an undecided-grants error; once every
  //   in-scope grant has a decision, completion SHALL succeed. Req 6.4
  // =========================================================================
  describe('Feature: security-access-federation, Property 20: Completion blocked while undecided grants remain', () => {
    it('rejects completion while a grant is undecided, then succeeds once all are decided', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 1, max: 3 }),
          fc.constantFrom(...BRANCH_ROLE_KEYS),
          async (k, role) => {
            const runGrants: string[] = [];
            const runReviews: string[] = [];
            try {
              for (let i = 0; i < k; i += 1) {
                runGrants.push(await createBranchGrant(role, sitePool[i]));
              }

              const { id, error } = await createReview(admin, dayOffset(-1), dayOffset(30));
              expect(error).toBeNull();
              const reviewId = id as string;
              runReviews.push(reviewId);

              // Decide every in-scope grant EXCEPT the last one (certified is
              // side-effect-free, so foreign grants stay untouched).
              const decisions = await decisionsFor(reviewId);
              expect(decisions.length).toBeGreaterThan(0);
              for (let i = 0; i < decisions.length - 1; i += 1) {
                const { error: dErr } = await submitDecision(
                  admin,
                  reviewId,
                  decisions[i].grant_id,
                  'certified',
                );
                expect(dErr).toBeNull();
              }

              // One undecided grant remains => completion is blocked.
              const blocked = await completeReview(admin, reviewId);
              expect(blocked.error).not.toBeNull();
              expect(blocked.error?.code ?? blocked.error?.message ?? '').toMatch(
                /undecided|check_violation|23514/i,
              );

              // Decide the final grant => completion now succeeds.
              const last = decisions[decisions.length - 1];
              const { error: lastErr } = await submitDecision(
                admin,
                reviewId,
                last.grant_id,
                'certified',
              );
              expect(lastErr).toBeNull();

              const done = await completeReview(admin, reviewId);
              expect(done.error).toBeNull();

              const { data: reviewRow } = await svc
                .from('access_reviews')
                .select('status, completed_by, completed_at')
                .eq('id', reviewId)
                .single();
              expect(reviewRow?.status).toBe('completed');
              expect(reviewRow?.completed_by).not.toBeNull();
              expect(reviewRow?.completed_at).not.toBeNull();
            } finally {
              await cleanupRun(runReviews, runGrants);
            }
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 21: Overdue detection past due date
  //   For any open review whose review_period_due is earlier than the current
  //   date, status resolution SHALL mark it overdue and report the count of
  //   undecided grants. Req 6.5
  // =========================================================================
  describe('Feature: security-access-federation, Property 21: Overdue detection past due date', () => {
    it('transitions open -> overdue past the due date and reports the undecided count', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 1, max: 5 }),
          fc.constantFrom(...BRANCH_ROLE_KEYS),
          fc.integer({ min: 2, max: 60 }),
          async (j, role, daysPastDue) => {
            const runGrants: string[] = [];
            const runReviews: string[] = [];
            try {
              // Provision an OPEN review whose due date is already in the past
              // (service-role direct insert — create_access_review would only
              // ever produce future/open campaigns).
              const due = dayOffset(-daysPastDue);
              const start = dayOffset(-daysPastDue - 30);
              const { data: reviewRow, error: insErr } = await svc
                .from('access_reviews')
                .insert({
                  review_period_start: start,
                  review_period_due: due,
                  status: 'open',
                  created_by: 'pbt-service-role',
                })
                .select('id')
                .single();
              expect(insErr).toBeNull();
              const reviewId = reviewRow?.id as string;
              runReviews.push(reviewId);

              // Seed exactly j undecided decision rows against j distinct active
              // grants so the reported undecided count is deterministic.
              for (let i = 0; i < j; i += 1) {
                const grantId = await createBranchGrant(role, sitePool[i]);
                runGrants.push(grantId);
                const { error: seedErr } = await svc.from('access_review_decisions').insert({
                  review_id: reviewId,
                  grant_id: grantId,
                  grant_snapshot: {},
                });
                expect(seedErr).toBeNull();
              }

              const { status, undecidedCount, error } = await reviewStatus(admin, reviewId);
              expect(error).toBeNull();
              expect(status).toBe('overdue');
              expect(undecidedCount).toBe(j);

              // The transition persisted on the review row.
              const { data: persisted } = await svc
                .from('access_reviews')
                .select('status')
                .eq('id', reviewId)
                .single();
              expect(persisted?.status).toBe('overdue');
            } finally {
              await cleanupRun(runReviews, runGrants);
            }
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 22: Completion audit with decision counts
  //   For any review transitioning to completed, a Federation_Audit_Log entry
  //   SHALL record the review identifier, the counts of certified and revoked
  //   decisions, and the completing reviewer. Req 6.6
  // =========================================================================
  describe('Feature: security-access-federation, Property 22: Completion audit with decision counts', () => {
    it('records review_completed with matching certified/revoked counts and the completing reviewer', async () => {
      await fc.assert(
        fc.asyncProperty(
          // A decision plan for OUR grants: each entry is certified|revoked.
          fc.array(fc.constantFrom<ReviewDecision>('certified', 'revoked'), {
            minLength: 1,
            maxLength: 3,
          }),
          fc.constantFrom(...BRANCH_ROLE_KEYS),
          async (plan, role) => {
            const runGrants: string[] = [];
            const runReviews: string[] = [];
            try {
              const myGrantDecision = new Map<string, ReviewDecision>();
              for (let i = 0; i < plan.length; i += 1) {
                const g = await createBranchGrant(role, sitePool[i]);
                runGrants.push(g);
                myGrantDecision.set(g, plan[i]);
              }

              const { id, error } = await createReview(admin, dayOffset(-1), dayOffset(30));
              expect(error).toBeNull();
              const reviewId = id as string;
              runReviews.push(reviewId);

              // Decide every in-scope grant. Ours follow the plan; any foreign
              // grant in scope is certified (side-effect-free). Track expected
              // certified/revoked totals across ALL decisions.
              const decisions = await decisionsFor(reviewId);
              let expectedCertified = 0;
              let expectedRevoked = 0;
              for (const d of decisions) {
                const decision: ReviewDecision = myGrantDecision.get(d.grant_id) ?? 'certified';
                const { error: dErr } = await submitDecision(admin, reviewId, d.grant_id, decision);
                expect(dErr).toBeNull();
                if (decision === 'revoked') expectedRevoked += 1;
                else expectedCertified += 1;
              }

              const sinceTs = new Date(Date.now() - 1000).toISOString();
              const done = await completeReview(admin, reviewId);
              expect(done.error).toBeNull();

              // review_completed audit carries the counts + completing reviewer.
              const { data: audit } = await svc
                .from('federation_audit_log')
                .select('event_type, performed_by, after_state, performed_at')
                .eq('event_type', 'review_completed')
                .gte('performed_at', sinceTs);
              const completed = (audit ?? []).filter(
                (a: { after_state: { review_id?: string } | null }) =>
                  a.after_state?.review_id === reviewId,
              ) as Array<{
                performed_by: string;
                after_state: { review_id: string; certified: number; revoked: number };
              }>;
              expect(completed.length).toBe(1);
              expect(completed[0].after_state.certified).toBe(expectedCertified);
              expect(completed[0].after_state.revoked).toBe(expectedRevoked);
              expect(typeof completed[0].performed_by).toBe('string');
              expect(completed[0].performed_by.length).toBeGreaterThan(0);
            } finally {
              await cleanupRun(runReviews, runGrants);
            }
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });
});
