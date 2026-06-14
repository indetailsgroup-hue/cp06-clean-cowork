// src/features/security-access-federation/__tests__/properties/audit.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the federation audit trail (Module C12).
//
// **Validates: Requirements 9.1, 9.2, 9.3, 9.5**
//   - Property 32: Audit completeness for state-changing events
//   - Property 33: Audit log immutability
//   - Property 34: Audit log filter correctness
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// All three properties describe DATABASE behaviour driven by C12's audit log
// (`public.federation_audit_log`), its append-only immutability trigger
// (`public.prevent_federation_audit_mutation`), and the SECURITY DEFINER RPCs
// that emit audit entries (`create_access_grant` -> grant_created, `revoke_grant`
// -> grant_revoked, `upsert_capability_entry` -> capability_changed). They can
// only be verified against a real Postgres + PostgREST stack, so they follow the
// same opt-in pattern as the other C12 property suites (see
// siteValidation.property.test.ts): the suite talks to a real Supabase instance
// and is SKIPPED by default so the normal `npm test` run stays green on machines
// without a database.
//
// To RUN these tests against a real database:
//
//   1. Start a local stack (applies all migrations under supabase/migrations):
//        supabase start
//        supabase db reset            # ensures the A1 + C12 RPCs/tables exist
//
//   2. Mint a JWT whose app_metadata.roles contains an access-admin role
//      (admin or security_admin). create_access_grant / revoke_grant /
//      upsert_capability_entry call is_access_admin(); a plain anon /
//      service_role token does NOT pass. A security_admin JWT is also accepted
//      for these privileged calls.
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
//        npx vitest run src/features/security-access-federation/__tests__/properties/audit.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB), the
// whole suite is skipped — it will not fail the build.
//
// NOTE: federation_audit_log is append-only (Property 33 is precisely that the
// immutability trigger rejects UPDATE/DELETE). Teardown therefore removes only
// the access_grants / capability_matrix / locations / company / principals it
// provisioned — it never attempts to delete audit rows.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { PermissionLevel, ResourceClass, RoleKey } from '../../types/federation';

// DB round-trips are expensive, so each fast-check run performs a small,
// bounded number of RPC calls. Task requires a minimum of 100 runs.
const DB_RUNS = 100;

// Governance-category roles (non-site-scoped, site_code must be null). Used for
// audit scenarios that do not need a site and never touch the global admin
// grant count.
const GOVERNANCE_ROLE_KEYS: readonly RoleKey[] = ['operations', 'finance', 'executive_owner'];
// Branch-category roles (site-scoped) seeded by C12.
const BRANCH_ROLE_KEYS: readonly RoleKey[] = ['branch_manager', 'branch_operator'];
// Every Resource_Class enum value (mirrors public.resource_class).
const RESOURCE_CLASSES: readonly ResourceClass[] = [
  'enterprise_structure',
  'knowledge_package',
  'production_batch',
  'release_projection',
  'audit_event',
  'access_grant',
];
const PERMISSION_LEVELS: readonly PermissionLevel[] = ['none', 'read', 'write'];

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

// A single federation_audit_log row, as selected by these tests.
interface AuditRow {
  id: string;
  event_type: string;
  principal_id: string | null;
  role_key: string | null;
  site_code: string | null;
  performed_by: string;
  performed_at: string;
  before_state: Record<string, unknown> | null;
  after_state: Record<string, unknown> | null;
  detail: Record<string, unknown> | null;
}

const AUDIT_COLUMNS =
  'id, event_type, principal_id, role_key, site_code, performed_by, performed_at, before_state, after_state, detail';

// ===== RPC / data helpers ===================================================

async function createAccessGrant(
  client: SupabaseClient,
  principalId: string,
  roleKey: RoleKey,
  siteCode: string | null,
): Promise<{ id: string | null; error: RpcError | null }> {
  const { data, error } = await client.rpc('create_access_grant', {
    p_principal_id: principalId,
    p_role_key: roleKey,
    p_site_code: siteCode,
    p_source_request_id: null,
  });
  return {
    id: typeof data === 'string' ? data : null,
    error: error ? { message: error.message, code: error.code } : null,
  };
}

async function revokeGrant(
  client: SupabaseClient,
  grantId: string,
): Promise<{ error: RpcError | null }> {
  const { error } = await client.rpc('revoke_grant', { p_grant_id: grantId });
  return { error: error ? { message: error.message, code: error.code } : null };
}

async function upsertCapabilityEntry(
  client: SupabaseClient,
  roleKey: RoleKey,
  resourceClass: ResourceClass,
  permissionLevel: PermissionLevel,
): Promise<{ error: RpcError | null }> {
  const { error } = await client.rpc('upsert_capability_entry', {
    p_role_key: roleKey,
    p_resource_class: resourceClass,
    p_permission_level: permissionLevel,
  });
  return { error: error ? { message: error.message, code: error.code } : null };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Process-unique stamp so provisioned sites/companies never collide between
// runs against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');
let siteSeq = 0;
/** A fresh, valid, provisioned (active) site_code, prefix "FDU". */
function nextActiveSiteCode(): string {
  siteSeq += 1;
  const mid = `A${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `FDU-${mid}-01`;
}
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
let taxSeq = 0;
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}

// ===========================================================================
// DB-backed properties
// ===========================================================================

describeDb('security-access-federation — Federation audit trail (DB properties)', () => {
  const admin = INTEGRATION_READY ? makeAdminJwtClient() : (null as unknown as SupabaseClient);
  const secAdmin = INTEGRATION_READY
    ? makeSecurityAdminJwtClient()
    : (null as unknown as SupabaseClient);
  const svc = INTEGRATION_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

  // Two provisioned principals so the filter property has a populated
  // principal_id dimension.
  let principalA = '';
  let principalB = '';
  // A provisioned company that owns the test locations.
  let companyId = '';
  // Active branch sites provisioned up-front for site-scoped audit scenarios.
  let siteX = '';
  let siteY = '';

  // Everything we create, for teardown / per-iteration cleanup.
  const createdGrantIds: string[] = [];
  const createdLocationIds: string[] = [];
  // Roles whose capability_matrix rows we touched (cleaned up in teardown).
  const touchedCapabilityRoles = new Set<RoleKey>();

  // ----- Property 34 fixture: a known set of provisioned audit entries -------
  // Captured once in beforeAll; every filter assertion is scoped against these.
  let setupStartIso = '';
  const knownAudit: AuditRow[] = [];

  async function provisionLocation(
    siteCode: string,
    locationType: 'central_kitchen' | 'branch_kitchen',
  ): Promise<string> {
    const { data, error } = await svc
      .from('locations')
      .insert({
        company_id: companyId,
        location_name: `Fed Audit ${siteCode}`,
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
    return data.id as string;
  }

  async function provisionPrincipal(label: string): Promise<string> {
    const email = `c12-audit-${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;
    const { data, error } = await svc.auth.admin.createUser({ email, email_confirm: true });
    if (error || !data?.user) {
      throw new Error(`failed to provision principal ${label}: ${error?.message ?? 'unknown'}`);
    }
    return data.user.id;
  }

  /** All audit rows matching the supplied (conjunctive) scope. */
  async function auditRows(scope: {
    eventType?: string;
    principalId?: string;
    roleKey?: string;
    siteCode?: string;
    performedBy?: string;
    sinceIso?: string;
    untilIso?: string;
  }): Promise<AuditRow[]> {
    let q = svc.from('federation_audit_log').select(AUDIT_COLUMNS);
    if (scope.eventType) q = q.eq('event_type', scope.eventType);
    if (scope.principalId) q = q.eq('principal_id', scope.principalId);
    if (scope.roleKey) q = q.eq('role_key', scope.roleKey);
    if (scope.siteCode) q = q.eq('site_code', scope.siteCode);
    if (scope.performedBy) q = q.eq('performed_by', scope.performedBy);
    if (scope.sinceIso) q = q.gte('performed_at', scope.sinceIso);
    if (scope.untilIso) q = q.lte('performed_at', scope.untilIso);
    const { data, error } = await q;
    if (error) throw new Error(`failed to read audit log: ${error.message}`);
    return (data ?? []) as AuditRow[];
  }

  /** Delete a single capability_matrix row (no-op if absent). */
  async function deleteCapabilityRow(roleKey: RoleKey, resourceClass: ResourceClass): Promise<void> {
    await svc
      .from('capability_matrix')
      .delete()
      .eq('role_key', roleKey)
      .eq('resource_class', resourceClass);
  }

  // Hard-delete grants created during a run so each iteration starts clean.
  async function cleanupGrants(): Promise<void> {
    if (createdGrantIds.length === 0) return;
    await svc.from('access_grants').delete().in('id', createdGrantIds);
    createdGrantIds.length = 0;
    await svc.rpc('recompute_app_metadata_projection', { p_principal_id: principalA });
    await svc.rpc('recompute_app_metadata_projection', { p_principal_id: principalB });
  }

  /**
   * Perform an audit-emitting op (passed as `op`) and return the single NEW
   * audit row that appeared under `scope`. Uses a before/after id diff so it is
   * robust to the append-only log's accumulation across iterations.
   */
  async function captureNewAuditRow(
    op: () => Promise<void>,
    scope: { eventType: string; principalId?: string; roleKey?: string },
  ): Promise<AuditRow> {
    const before = await auditRows(scope);
    const beforeIds = new Set(before.map((r) => r.id));
    await op();
    const after = await auditRows(scope);
    const fresh = after.filter((r) => !beforeIds.has(r.id));
    expect(fresh.length).toBe(1);
    return fresh[0];
  }

  beforeAll(async () => {
    if (!INTEGRATION_READY) return;
    setupStartIso = new Date(Date.now() - 1000).toISOString();

    principalA = await provisionPrincipal('a');
    principalB = await provisionPrincipal('b');

    // Provision an active company to own the test locations.
    const { data: companyData, error: companyErr } = await svc
      .from('companies')
      .insert({
        company_name: `Fed Audit Co ${RUN_STAMP}`,
        tax_id: nextTaxId(),
        contact_email: 'fed-audit@example.test',
        is_active: true,
      })
      .select('id')
      .single();
    if (companyErr || !companyData) {
      throw new Error(`failed to provision company: ${companyErr?.message ?? 'unknown'}`);
    }
    companyId = companyData.id as string;

    siteX = nextActiveSiteCode();
    siteY = nextActiveSiteCode();
    await provisionLocation(siteX, 'branch_kitchen');
    await provisionLocation(siteY, 'central_kitchen');

    // ----- Provision the Property 34 known set of audit entries ------------
    // 1) pA + operations (governance, null site) -> grant_created
    let grant1Id = '';
    knownAudit.push(
      await captureNewAuditRow(
        async () => {
          const { id, error } = await createAccessGrant(admin, principalA, 'operations', null);
          expect(error).toBeNull();
          expect(id).toMatch(UUID_RE);
          grant1Id = id as string;
        },
        { eventType: 'grant_created', principalId: principalA, roleKey: 'operations' },
      ),
    );

    // 2) pA + branch_manager + siteX -> grant_created
    knownAudit.push(
      await captureNewAuditRow(
        async () => {
          const { id, error } = await createAccessGrant(admin, principalA, 'branch_manager', siteX);
          expect(error).toBeNull();
          expect(id).toMatch(UUID_RE);
          createdGrantIds.push(id as string);
        },
        { eventType: 'grant_created', principalId: principalA, roleKey: 'branch_manager' },
      ),
    );

    // 3) pB + finance (governance, null site) -> grant_created
    knownAudit.push(
      await captureNewAuditRow(
        async () => {
          const { id, error } = await createAccessGrant(admin, principalB, 'finance', null);
          expect(error).toBeNull();
          expect(id).toMatch(UUID_RE);
          createdGrantIds.push(id as string);
        },
        { eventType: 'grant_created', principalId: principalB, roleKey: 'finance' },
      ),
    );

    // 4) pB + branch_operator + siteY -> grant_created
    knownAudit.push(
      await captureNewAuditRow(
        async () => {
          const { id, error } = await createAccessGrant(admin, principalB, 'branch_operator', siteY);
          expect(error).toBeNull();
          expect(id).toMatch(UUID_RE);
          createdGrantIds.push(id as string);
        },
        { eventType: 'grant_created', principalId: principalB, roleKey: 'branch_operator' },
      ),
    );

    // 5) revoke grant #1 -> grant_revoked (pA, operations, null site)
    knownAudit.push(
      await captureNewAuditRow(
        async () => {
          const { error } = await revokeGrant(admin, grant1Id);
          expect(error).toBeNull();
        },
        { eventType: 'grant_revoked', principalId: principalA, roleKey: 'operations' },
      ),
    );

    // 6) upsert capability operations/audit_event/read -> capability_changed
    await deleteCapabilityRow('operations', 'audit_event');
    touchedCapabilityRoles.add('operations');
    knownAudit.push(
      await captureNewAuditRow(
        async () => {
          const { error } = await upsertCapabilityEntry(admin, 'operations', 'audit_event', 'read');
          expect(error).toBeNull();
        },
        { eventType: 'capability_changed', roleKey: 'operations' },
      ),
    );

    // The known-set audit rows are now captured (federation_audit_log is
    // append-only, so they persist). Drop the still-ACTIVE provisioning grants
    // so the principals' active-tuple sets are empty before the per-iteration
    // properties run — otherwise the lingering (principalA, branch_manager,
    // siteX) grant collides (23505) with Property 32's branch iterations.
    await cleanupGrants();
  });

  afterAll(async () => {
    if (!INTEGRATION_READY) return;
    // Remove federation rows for both principals, then capability rows we
    // touched, then provisioned A1 rows, then the principals themselves.
    // federation_audit_log is append-only (enforced by a DB trigger and asserted
    // by Property 33), so its rows are intentionally left in place.
    for (const pid of [principalA, principalB]) {
      if (!pid) continue;
      await svc.from('access_grants').delete().eq('principal_id', pid);
      await svc.from('app_metadata_projections').delete().eq('principal_id', pid);
    }
    for (const role of touchedCapabilityRoles) {
      await svc.from('capability_matrix').delete().eq('role_key', role);
    }
    if (createdLocationIds.length > 0) {
      await svc.from('locations').delete().in('id', createdLocationIds);
    }
    if (companyId) {
      await svc.from('companies').delete().eq('id', companyId);
    }
    for (const pid of [principalA, principalB]) {
      if (pid) await svc.auth.admin.deleteUser(pid);
    }
  });

  // =========================================================================
  // Property 32: Audit completeness for state-changing events
  //   For any grant create/revoke, Capability_Matrix change, etc., a
  //   federation_audit_log entry is recorded containing event_type,
  //   principal_id, role_key, site_code, performed_by (resolved actor),
  //   performed_at (UTC), and a before/after JSON representation of the affected
  //   row. We exercise a representative set: grant_created (create_access_grant),
  //   grant_revoked (revoke_grant), capability_changed (upsert_capability_entry).
  //   The log accumulates, so each run uses a before/after id delta. Req 9.1, 9.5
  // =========================================================================
  describe('Feature: security-access-federation, Property 32: Audit completeness for state-changing events', () => {
    it('records exactly one grant_created entry with the expected fields and after-state', async () => {
      await fc.assert(
        fc.asyncProperty(
          // null-site governance role, or a site-scoped branch role.
          fc.boolean(),
          fc.boolean(),
          async (useBranch, useSecurityAdmin) => {
            const caller = useSecurityAdmin ? secAdmin : admin;
            const roleKey: RoleKey = useBranch ? 'branch_manager' : 'operations';
            const siteCode = useBranch ? siteX : null;

            let grantId = '';
            const entry = await captureNewAuditRow(
              async () => {
                const { id, error } = await createAccessGrant(caller, principalA, roleKey, siteCode);
                expect(error).toBeNull();
                expect(id).toMatch(UUID_RE);
                grantId = id as string;
                createdGrantIds.push(grantId);
              },
              { eventType: 'grant_created', principalId: principalA, roleKey },
            );

            // Mandatory fields (Req 9.1).
            expect(entry.event_type).toBe('grant_created');
            expect(entry.principal_id).toBe(principalA);
            expect(entry.role_key).toBe(roleKey);
            expect(entry.site_code).toBe(siteCode);
            expect(typeof entry.performed_by).toBe('string');
            expect((entry.performed_by ?? '').length).toBeGreaterThan(0);
            // performed_at is a parseable UTC timestamp.
            expect(Number.isNaN(Date.parse(entry.performed_at))).toBe(false);
            // before/after state (Req 9.5): created from nothing, now active.
            expect(entry.before_state).toBeNull();
            expect(entry.after_state).not.toBeNull();
            expect(entry.after_state?.grant_id).toBe(grantId);
            expect(entry.after_state?.status).toBe('active');

            await cleanupGrants();
          },
        ),
        { numRuns: DB_RUNS },
      );
    });

    it('records exactly one grant_revoked entry with active->revoked before/after state', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...GOVERNANCE_ROLE_KEYS),
          fc.boolean(),
          async (roleKey, useSecurityAdmin) => {
            const caller = useSecurityAdmin ? secAdmin : admin;

            const created = await createAccessGrant(admin, principalA, roleKey, null);
            expect(created.error).toBeNull();
            expect(created.id).toMatch(UUID_RE);
            const grantId = created.id as string;
            createdGrantIds.push(grantId);

            const entry = await captureNewAuditRow(
              async () => {
                const { error } = await revokeGrant(caller, grantId);
                expect(error).toBeNull();
              },
              { eventType: 'grant_revoked', principalId: principalA, roleKey },
            );

            expect(entry.event_type).toBe('grant_revoked');
            expect(entry.principal_id).toBe(principalA);
            expect(entry.role_key).toBe(roleKey);
            expect(entry.site_code).toBeNull();
            expect(typeof entry.performed_by).toBe('string');
            expect((entry.performed_by ?? '').length).toBeGreaterThan(0);
            expect(Number.isNaN(Date.parse(entry.performed_at))).toBe(false);
            // before/after state (Req 9.5): active -> revoked.
            expect(entry.before_state?.status).toBe('active');
            expect(entry.after_state?.status).toBe('revoked');

            await cleanupGrants();
          },
        ),
        { numRuns: DB_RUNS },
      );
    });

    it('records exactly one capability_changed entry with the new after-state', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Governance role (no branch-role constraints) + any resource/level.
          fc.constantFrom(...GOVERNANCE_ROLE_KEYS),
          fc.constantFrom(...RESOURCE_CLASSES),
          fc.constantFrom(...PERMISSION_LEVELS),
          fc.boolean(),
          async (roleKey, resourceClass, permissionLevel, useSecurityAdmin) => {
            const caller = useSecurityAdmin ? secAdmin : admin;

            // Clean slate for this pair so before_state is null (first config).
            await deleteCapabilityRow(roleKey, resourceClass);
            touchedCapabilityRoles.add(roleKey);

            const entry = await captureNewAuditRow(
              async () => {
                const { error } = await upsertCapabilityEntry(
                  caller,
                  roleKey,
                  resourceClass,
                  permissionLevel,
                );
                expect(error).toBeNull();
              },
              { eventType: 'capability_changed', roleKey },
            );

            expect(entry.event_type).toBe('capability_changed');
            expect(entry.role_key).toBe(roleKey);
            expect(typeof entry.performed_by).toBe('string');
            expect((entry.performed_by ?? '').length).toBeGreaterThan(0);
            expect(Number.isNaN(Date.parse(entry.performed_at))).toBe(false);
            // before/after state (Req 9.5): null before, the upserted row after.
            expect(entry.before_state).toBeNull();
            expect(entry.after_state).not.toBeNull();
            expect(entry.after_state?.role_key).toBe(roleKey);
            expect(entry.after_state?.resource_class).toBe(resourceClass);
            expect(entry.after_state?.permission_level).toBe(permissionLevel);

            // Cleanup so the pair is free for the next iteration.
            await deleteCapabilityRow(roleKey, resourceClass);
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 33: Audit log immutability
  //   For any existing federation_audit_log entry, an UPDATE or DELETE attempt
  //   is rejected (by the append-only immutability trigger) and the row is left
  //   unchanged. The service-role client bypasses RLS but the BEFORE UPDATE OR
  //   DELETE trigger still fires, so the rejection holds even for service-role.
  //   Req 9.2
  // =========================================================================
  describe('Feature: security-access-federation, Property 33: Audit log immutability', () => {
    it('rejects UPDATE and DELETE on an existing audit row and leaves it unchanged', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...GOVERNANCE_ROLE_KEYS),
          async (roleKey) => {
            // Arrange: create a fresh grant so a grant_created audit row exists.
            const entry = await captureNewAuditRow(
              async () => {
                const { id, error } = await createAccessGrant(admin, principalA, roleKey, null);
                expect(error).toBeNull();
                expect(id).toMatch(UUID_RE);
                createdGrantIds.push(id as string);
              },
              { eventType: 'grant_created', principalId: principalA, roleKey },
            );
            const auditId = entry.id;

            // Act 1: UPDATE is rejected by the immutability trigger.
            const upd = await svc
              .from('federation_audit_log')
              .update({ detail: { tampered: true } })
              .eq('id', auditId)
              .select('id');
            expect(upd.error).not.toBeNull();
            expect(upd.error?.message ?? '').toMatch(/append-only|not allowed/i);

            // Act 2: DELETE is rejected by the immutability trigger.
            const del = await svc
              .from('federation_audit_log')
              .delete()
              .eq('id', auditId)
              .select('id');
            expect(del.error).not.toBeNull();
            expect(del.error?.message ?? '').toMatch(/append-only|not allowed/i);

            // Assert: the row is unchanged and still present.
            const { data: reread, error: rereadErr } = await svc
              .from('federation_audit_log')
              .select(AUDIT_COLUMNS)
              .eq('id', auditId)
              .single();
            expect(rereadErr).toBeNull();
            const row = reread as AuditRow;
            expect(row.id).toBe(auditId);
            expect(row.event_type).toBe('grant_created');
            expect(row.principal_id).toBe(principalA);
            expect(row.role_key).toBe(roleKey);
            expect(row.performed_by).toBe(entry.performed_by);
            expect(row.performed_at).toBe(entry.performed_at);
            // The blocked UPDATE never wrote `tampered`.
            expect((row.detail as { tampered?: boolean } | null)?.tampered).toBeUndefined();

            await cleanupGrants();
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 34: Audit log filter correctness
  //   For any combination of audit filters (event_type, principal_id, role_key,
  //   site_code, performed_by, performed_at date range), every returned entry
  //   satisfies all supplied filters (soundness) and no matching entry is
  //   omitted. Completeness is asserted against the provisioned known set so
  //   shared-DB rows do not interfere. Req 9.3
  // =========================================================================
  describe('Feature: security-access-federation, Property 34: Audit log filter correctness', () => {
    it('every filter combination returns exactly the matching audit entries', async () => {
      // Derive the filter-value domains from the provisioned known set.
      const eventTypes = [...new Set(knownAudit.map((r) => r.event_type))];
      const roleKeys = [...new Set(knownAudit.map((r) => r.role_key).filter((v): v is string => !!v))];
      const siteCodes = [...new Set(knownAudit.map((r) => r.site_code).filter((v): v is string => !!v))];
      const performedBys = [...new Set(knownAudit.map((r) => r.performed_by))];
      const principals = [principalA, principalB];
      // Timeline boundaries for date-range filters: just before setup, each
      // known entry's timestamp, and just after now.
      const timeline = [
        setupStartIso,
        ...knownAudit.map((r) => r.performed_at),
        new Date(Date.now() + 1000).toISOString(),
      ].sort((a, b) => Date.parse(a) - Date.parse(b));

      await fc.assert(
        fc.asyncProperty(
          fc.record({
            useEventType: fc.boolean(),
            eventType: fc.constantFrom(...eventTypes),
            usePrincipal: fc.boolean(),
            principalId: fc.constantFrom(...principals),
            useRole: fc.boolean(),
            roleKey: fc.constantFrom(...roleKeys),
            useSite: fc.boolean(),
            siteCode: fc.constantFrom(...siteCodes),
            usePerformedBy: fc.boolean(),
            performedBy: fc.constantFrom(...performedBys),
            useDate: fc.boolean(),
            dateIdxA: fc.nat({ max: timeline.length - 1 }),
            dateIdxB: fc.nat({ max: timeline.length - 1 }),
          }),
          async (g) => {
            // Build the conjunctive filter set actually applied.
            const filter: {
              eventType?: string;
              principalId?: string;
              roleKey?: string;
              siteCode?: string;
              performedBy?: string;
              fromIso?: string;
              toIso?: string;
            } = {};
            if (g.useEventType) filter.eventType = g.eventType;
            if (g.usePrincipal) filter.principalId = g.principalId;
            if (g.useRole) filter.roleKey = g.roleKey;
            if (g.useSite) filter.siteCode = g.siteCode;
            if (g.usePerformedBy) filter.performedBy = g.performedBy;
            if (g.useDate) {
              const lo = Math.min(g.dateIdxA, g.dateIdxB);
              const hi = Math.max(g.dateIdxA, g.dateIdxB);
              filter.fromIso = timeline[lo];
              filter.toIso = timeline[hi];
            }

            // Query the DB with the supplied filters, scoped to this run's
            // window so unrelated shared-DB rows do not bloat the result.
            const returned = await auditRows({
              eventType: filter.eventType,
              principalId: filter.principalId,
              roleKey: filter.roleKey,
              siteCode: filter.siteCode,
              performedBy: filter.performedBy,
              // Baseline scope: never earlier than setup. A chosen date range is
              // intersected on top via from/to.
              sinceIso: filter.fromIso ?? setupStartIso,
              untilIso: filter.toIso,
            });

            // A predicate matching the chosen filters against an audit row.
            const matches = (r: AuditRow): boolean => {
              if (filter.eventType && r.event_type !== filter.eventType) return false;
              if (filter.principalId && r.principal_id !== filter.principalId) return false;
              if (filter.roleKey && r.role_key !== filter.roleKey) return false;
              if (filter.siteCode && r.site_code !== filter.siteCode) return false;
              if (filter.performedBy && r.performed_by !== filter.performedBy) return false;
              if (filter.fromIso && Date.parse(r.performed_at) < Date.parse(filter.fromIso)) {
                return false;
              }
              if (filter.toIso && Date.parse(r.performed_at) > Date.parse(filter.toIso)) {
                return false;
              }
              return true;
            };

            // Soundness: EVERY returned row satisfies every supplied filter.
            for (const r of returned) {
              expect(matches(r)).toBe(true);
            }

            // Completeness (scoped to the known set): every provisioned entry
            // that matches the filter is present in the returned rows.
            const returnedIds = new Set(returned.map((r) => r.id));
            const expectedKnown = knownAudit.filter(matches);
            for (const k of expectedKnown) {
              expect(returnedIds.has(k.id)).toBe(true);
            }
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });
});
