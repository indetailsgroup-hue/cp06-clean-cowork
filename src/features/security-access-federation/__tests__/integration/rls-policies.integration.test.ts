// src/features/security-access-federation/__tests__/integration/rls-policies.integration.test.ts
// -----------------------------------------------------------------------------
// Example-based integration tests for the Security & Access Federation (Module
// C12) RLS policies. **Validates: Requirements 11.1, 11.2, 11.3, 11.4, 11.5**
//
// ---------------------------------------------------------------------------
// What this exercises
// ---------------------------------------------------------------------------
// The RLS policies defined in:
//   • 20260603000004_federation_rls_roles_capability.sql
//       app_roles            — read: authenticated; write: is_access_admin()
//       capability_matrix    — read: authenticated; write: is_access_admin()
//   • 20260603000005_federation_rls_grants_requests.sql
//       access_grants        — read: is_access_admin() OR read-only governance
//                              OR principal self (auth.uid()); NO client write policy
//       grant_requests       — read: is_access_admin() OR read-only governance
//                              OR principal self; NO client write policy
//   • 20260603000006_federation_rls_reviews_projection_audit.sql
//       access_reviews            — read: admins + read-only governance
//       access_review_decisions   — read: admins + read-only governance
//       app_metadata_projections  — read: principal self OR admins + read-only governance
//       federation_audit_log      — read: admins + ALL governance roles; append-only
//
// Role matrix under test (Requirements 11.1 / 11.2 / 11.3 / 11.4 / 11.5):
//   • admin / security_admin  → is_access_admin()
//       full READ across every C12 table; capability_matrix / app_roles WRITE
//       allowed; privileged grant mutations succeed through SECURITY DEFINER RPCs
//   • read-only governance (operations | finance | executive_owner)
//       → is_federation_read_only_governance() + is_governance_role(), NOT
//         is_access_admin(): full READ of grants/requests/reviews/decisions and
//         the audit log; NO write to grants or the capability_matrix
//   • branch role (branch_manager | branch_operator)
//       → no governance / admin: cannot read grants it does not own; every
//         privileged write is rejected
//   • plain principal (no C12 role; JWT `sub` is a real auth.users id)
//       → READ-ONLY access to its OWN grants + own projection + own effective
//         access; foreign grants invisible; no write path
//
// Requirement 11.5 is asserted structurally: every read/write decision above is
// made by an RLS policy gated `to authenticated`, evaluated against the bearer
// JWT through a normal anon-key client. The service_role key is used ONLY by the
// test harness to seed and tear down fixtures (it bypasses RLS by design and is
// never exposed to a client code path). Each role-scoped client is built with
// the anon key + a Bearer JWT — there is no client service_role path.
//
// ---------------------------------------------------------------------------
// Execution model
// ---------------------------------------------------------------------------
// These tests talk to a real Supabase instance (local `supabase start` or a
// staging project) and are GATED behind ENTERPRISE_DB_TESTS so the default
// unit-only `npm test` run stays green on machines without a DB stack.
//
// To run:
//
//   ENTERPRISE_DB_TESTS=1 \
//   SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321 \
//   SUPABASE_INTEGRATION_ANON_KEY=<anon/publishable key> \
//   SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key> \
//   SUPABASE_INTEGRATION_ADMIN_JWT=<JWT app_metadata.roles=['admin']> \
//   SUPABASE_INTEGRATION_SECURITY_ADMIN_JWT=<JWT roles=['security_admin']> \
//   SUPABASE_INTEGRATION_GOVERNANCE_JWT=<JWT roles=['operations'|'finance'|'executive_owner']> \
//   SUPABASE_INTEGRATION_BRANCH_JWT=<JWT roles=['branch_manager'|'branch_operator']> \
//   SUPABASE_INTEGRATION_PRINCIPAL_JWT=<JWT for a plain principal; sub = real auth.users id> \
//   npx vitest run src/features/security-access-federation/__tests__/integration/rls-policies.integration.test.ts
//
//   • SERVICE_ROLE_KEY is used to seed fixtures and tear them down (bypasses
//     RLS — the app has no client write path for these tables).
//   • The PRINCIPAL JWT's `sub` claim MUST be a real auth.users id — it is the
//     principal whose OWN grant the self-read tests check.
//
// When ENTERPRISE_DB_TESTS is unset (the default) the suite is skipped cleanly.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { RoleKey } from '../../types/federation';

// ===========================================================================
// Harness gating + env resolution
// ===========================================================================

const ENTERPRISE_DB_TESTS =
  process.env.ENTERPRISE_DB_TESTS === '1' || process.env.ENTERPRISE_DB_TESTS === 'true';

const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;

const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;
const SECURITY_ADMIN_JWT = process.env.SUPABASE_INTEGRATION_SECURITY_ADMIN_JWT;
const GOVERNANCE_JWT = process.env.SUPABASE_INTEGRATION_GOVERNANCE_JWT;
const BRANCH_JWT = process.env.SUPABASE_INTEGRATION_BRANCH_JWT;
const PRINCIPAL_JWT = process.env.SUPABASE_INTEGRATION_PRINCIPAL_JWT;

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

const DB_READY = Boolean(
  ENTERPRISE_DB_TESTS &&
    nonEmpty(URL) &&
    nonEmpty(ANON_KEY) &&
    nonEmpty(SERVICE_KEY) &&
    nonEmpty(ADMIN_JWT) &&
    nonEmpty(SECURITY_ADMIN_JWT) &&
    nonEmpty(GOVERNANCE_JWT) &&
    nonEmpty(BRANCH_JWT) &&
    nonEmpty(PRINCIPAL_JWT),
);

// ===========================================================================
// Clients
// ===========================================================================

/** A JWT-scoped anon client whose calls run as the bearer's authenticated role. */
function makeJwtClient(jwt: string): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
}

/** Service-role client for seeding + teardown ONLY (bypasses RLS; never a client path). */
function makeServiceClient(): SupabaseClient {
  return createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// ===========================================================================
// JWT helpers
// ===========================================================================

/** Decode the unverified `sub` (auth.users id) claim from a JWT. */
function decodeJwtSub(jwt: string): string {
  const segment = jwt.split('.')[1] ?? '';
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const json = Buffer.from(normalized, 'base64').toString('utf8');
  const payload = JSON.parse(json) as { sub?: string };
  if (!nonEmpty(payload.sub)) {
    throw new Error('PRINCIPAL JWT has no usable `sub` claim');
  }
  return payload.sub;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Non-privileged governance role used for safe test grants (governance category,
// null site_code). Avoids 'admin' so the last-admin guard never fires on revoke.
const SAFE_GOV_ROLE: RoleKey = 'finance';
// A harmless capability_matrix coordinate used to exercise write authorization.
const CAP_ROLE: RoleKey = 'operations';
const CAP_RESOURCE = 'knowledge_package' as const;

const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

// ===========================================================================
// Shared assertion helpers
// ===========================================================================

interface RpcError {
  message: string;
  code?: string;
}

function toErr(error: { message: string; code?: string } | null): RpcError | null {
  return error ? { message: error.message, code: error.code } : null;
}

/**
 * True when an error is a C12 authorization rejection. Privileged RPCs raise
 * with SQLSTATE 42501 and a "permission denied" / "only access admins" message.
 * Direct table writes blocked by RLS also surface 42501 / row-level-security.
 */
function isPermissionDenied(error: RpcError | null): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const msg = (error.message ?? '').toLowerCase();
  return (
    code === '42501' ||
    msg.includes('permission denied') ||
    msg.includes('only access admins') ||
    msg.includes('row-level security') ||
    msg.includes('violates row-level security')
  );
}

/**
 * Does an authenticated SELECT for a specific id return the row? Under RLS a
 * denied read returns an empty set (no error), so "visible" means the row id is
 * present in the returned data.
 */
async function canRead(client: SupabaseClient, table: string, id: string): Promise<boolean> {
  const { data, error } = await client.from(table).select('id').eq('id', id);
  if (error) return false;
  return Array.isArray(data) && data.some((r) => (r as { id: string }).id === id);
}

// ===========================================================================
// Clients + tracked fixtures
// ===========================================================================

let admin: SupabaseClient;
let securityAdmin: SupabaseClient;
let governance: SupabaseClient;
let branch: SupabaseClient;
let principal: SupabaseClient;
let svc: SupabaseClient;

const fixtures = {
  principalId: '', // plain principal (from PRINCIPAL_JWT.sub)
  otherPrincipalId: '', // a second, distinct principal
  ownGrantId: '', // principal's OWN active grant
  foreignGrantId: '', // otherPrincipal's active grant
  foreignRequestId: '', // otherPrincipal's pending grant_request
  reviewId: '', // an open access_review
  reviewDecisionId: '', // an undecided decision in that review
};

// Capability rows created during the suite, cleaned up at the end.
const createdCapabilityKeys: Array<{ role: RoleKey; resource: string }> = [];
// Grants created via privileged RPC success path, cleaned up at the end.
const createdGrantIds: string[] = [];

// ===========================================================================
// Setup: seed a known fixture set spanning principal + other-principal scope.
// ===========================================================================

async function seedActiveGrant(principalId: string, roleKey: RoleKey): Promise<string> {
  const { data, error } = await svc
    .from('access_grants')
    .insert({
      principal_id: principalId,
      role_key: roleKey,
      site_code: null,
      status: 'active',
      granted_by: `c12-rls-it-${RUN_STAMP}`,
    })
    .select('id')
    .single();
  if (error || !data) throw new Error(`seed grant failed: ${error?.message ?? 'unknown'}`);
  return (data as { id: string }).id;
}

beforeAll(async () => {
  if (!DB_READY) return;

  admin = makeJwtClient(ADMIN_JWT as string);
  securityAdmin = makeJwtClient(SECURITY_ADMIN_JWT as string);
  governance = makeJwtClient(GOVERNANCE_JWT as string);
  branch = makeJwtClient(BRANCH_JWT as string);
  principal = makeJwtClient(PRINCIPAL_JWT as string);
  svc = makeServiceClient();

  // Resolve the plain principal from its JWT sub and confirm it is a real user.
  fixtures.principalId = decodeJwtSub(PRINCIPAL_JWT as string);
  const { data: principalUser, error: principalErr } = await svc.auth.admin.getUserById(
    fixtures.principalId,
  );
  if (principalErr || !principalUser?.user) {
    throw new Error(
      `PRINCIPAL JWT sub ${fixtures.principalId} is not a real auth.users id: ${principalErr?.message ?? 'unknown'}`,
    );
  }

  // Provision a second distinct principal whose grants the plain principal must
  // NOT be able to read.
  const email = `c12-rls-it-other-${Date.now()}@example.test`;
  const { data: otherUser, error: otherErr } = await svc.auth.admin.createUser({
    email,
    email_confirm: true,
  });
  if (otherErr || !otherUser?.user) {
    throw new Error(`failed to provision other principal: ${otherErr?.message ?? 'unknown'}`);
  }
  fixtures.otherPrincipalId = otherUser.user.id;

  // Grants: one owned by the principal, one owned by the other principal.
  fixtures.ownGrantId = await seedActiveGrant(fixtures.principalId, SAFE_GOV_ROLE);
  fixtures.foreignGrantId = await seedActiveGrant(fixtures.otherPrincipalId, SAFE_GOV_ROLE);

  // A pending grant_request owned by the other principal.
  const { data: reqRow, error: reqErr } = await svc
    .from('grant_requests')
    .insert({
      principal_id: fixtures.otherPrincipalId,
      role_key: SAFE_GOV_ROLE,
      site_code: null,
      status: 'pending',
      requested_by: `c12-rls-it-${RUN_STAMP}`,
    })
    .select('id')
    .single();
  if (reqErr || !reqRow) throw new Error(`seed grant_request failed: ${reqErr?.message ?? 'unknown'}`);
  fixtures.foreignRequestId = (reqRow as { id: string }).id;

  // An open access review + one undecided decision snapshotting the foreign grant.
  const { data: reviewRow, error: reviewErr } = await svc
    .from('access_reviews')
    .insert({
      review_period_start: '2026-01-01',
      review_period_due: '2026-12-31',
      status: 'open',
      created_by: `c12-rls-it-${RUN_STAMP}`,
    })
    .select('id')
    .single();
  if (reviewErr || !reviewRow) throw new Error(`seed access_review failed: ${reviewErr?.message ?? 'unknown'}`);
  fixtures.reviewId = (reviewRow as { id: string }).id;

  const { data: decisionRow, error: decisionErr } = await svc
    .from('access_review_decisions')
    .insert({
      review_id: fixtures.reviewId,
      grant_id: fixtures.foreignGrantId,
      grant_snapshot: {
        principal_id: fixtures.otherPrincipalId,
        role_key: SAFE_GOV_ROLE,
        site_code: null,
        status: 'active',
      },
      decision: null,
    })
    .select('id')
    .single();
  if (decisionErr || !decisionRow) {
    throw new Error(`seed review_decision failed: ${decisionErr?.message ?? 'unknown'}`);
  }
  fixtures.reviewDecisionId = (decisionRow as { id: string }).id;

  // Projection cache rows for both principals (self-read vs admin-read).
  const { error: projErr } = await svc.from('app_metadata_projections').upsert([
    { principal_id: fixtures.principalId, roles: [SAFE_GOV_ROLE], site_codes: [] },
    { principal_id: fixtures.otherPrincipalId, roles: [SAFE_GOV_ROLE], site_codes: [] },
  ]);
  if (projErr) throw new Error(`seed projections failed: ${projErr.message}`);
});

// ===========================================================================
// Teardown: FK-safe delete order via service role.
// ===========================================================================

afterAll(async () => {
  if (!DB_READY || !svc) return;

  // Capability rows created during the suite.
  for (const { role, resource } of createdCapabilityKeys) {
    await svc.from('capability_matrix').delete().eq('role_key', role).eq('resource_class', resource);
  }
  // Also drop the CAP coordinate unconditionally in case a write slipped through.
  await svc.from('capability_matrix').delete().eq('role_key', CAP_ROLE).eq('resource_class', CAP_RESOURCE);

  // Grants created via the privileged RPC success path.
  if (createdGrantIds.length > 0) {
    await svc.from('access_grants').delete().in('id', createdGrantIds);
  }

  // Review decisions → reviews.
  if (fixtures.reviewId) {
    await svc.from('access_review_decisions').delete().eq('review_id', fixtures.reviewId);
    await svc.from('access_reviews').delete().eq('id', fixtures.reviewId);
  }

  // Requests + grants + projections for both principals.
  await svc.from('grant_requests').delete().eq('principal_id', fixtures.otherPrincipalId);
  await svc.from('access_grants').delete().eq('principal_id', fixtures.principalId);
  await svc.from('access_grants').delete().eq('principal_id', fixtures.otherPrincipalId);
  await svc.from('app_metadata_projections').delete().eq('principal_id', fixtures.principalId);
  await svc.from('app_metadata_projections').delete().eq('principal_id', fixtures.otherPrincipalId);

  if (fixtures.otherPrincipalId) {
    await svc.auth.admin.deleteUser(fixtures.otherPrincipalId);
  }
});

// ===========================================================================
// Requirement 11.1 — admin & security_admin: full read + privileged write.
// ===========================================================================

describe.skipIf(!DB_READY)(
  'Feature: security-access-federation, RLS — admin/security_admin full access (Req 11.1)',
  () => {
    it('admin reads every C12 read surface', async () => {
      expect(await canRead(admin, 'access_grants', fixtures.foreignGrantId)).toBe(true);
      expect(await canRead(admin, 'access_grants', fixtures.ownGrantId)).toBe(true);
      expect(await canRead(admin, 'grant_requests', fixtures.foreignRequestId)).toBe(true);
      expect(await canRead(admin, 'access_reviews', fixtures.reviewId)).toBe(true);
      expect(await canRead(admin, 'access_review_decisions', fixtures.reviewDecisionId)).toBe(true);
      expect(await canRead(admin, 'app_metadata_projections', fixtures.otherPrincipalId)).toBe(true);

      const { data: auditRows, error: auditErr } = await admin
        .from('federation_audit_log')
        .select('id')
        .limit(1);
      expect(auditErr).toBeNull();
      expect(Array.isArray(auditRows)).toBe(true);
    });

    it('security_admin reads grants/requests/reviews/audit', async () => {
      expect(await canRead(securityAdmin, 'access_grants', fixtures.foreignGrantId)).toBe(true);
      expect(await canRead(securityAdmin, 'grant_requests', fixtures.foreignRequestId)).toBe(true);
      expect(await canRead(securityAdmin, 'access_reviews', fixtures.reviewId)).toBe(true);

      const { error: auditErr } = await securityAdmin.from('federation_audit_log').select('id').limit(1);
      expect(auditErr).toBeNull();
    });

    it('admin can write the capability_matrix directly (RLS admin-write policy)', async () => {
      const { data, error } = await admin
        .from('capability_matrix')
        .upsert(
          { role_key: CAP_ROLE, resource_class: CAP_RESOURCE, permission_level: 'read' },
          { onConflict: 'role_key,resource_class' },
        )
        .select('id')
        .single();
      expect(error).toBeNull();
      expect((data as { id: string } | null)?.id).toBeTruthy();
      createdCapabilityKeys.push({ role: CAP_ROLE, resource: CAP_RESOURCE });
    });

    it('admin can create a grant through the privileged SECURITY DEFINER RPC', async () => {
      // Use a SoD-safe distinct principal target and a governance role (no last-admin guard).
      const { data, error } = await admin.rpc('create_access_grant', {
        p_principal_id: fixtures.otherPrincipalId,
        p_role_key: 'operations',
        p_site_code: null,
        p_source_request_id: null,
      });
      expect(error).toBeNull();
      expect(typeof data === 'string' ? data : '').toMatch(UUID_RE);
      if (typeof data === 'string') createdGrantIds.push(data);
    });
  },
);

// ===========================================================================
// Requirement 11.2 — non-privileged callers cannot perform privileged writes.
// ===========================================================================

describe.skipIf(!DB_READY)(
  'Feature: security-access-federation, RLS — non-privileged writes denied (Req 11.2)',
  () => {
    it('branch role cannot create a grant via RPC', async () => {
      const { data, error } = await branch.rpc('create_access_grant', {
        p_principal_id: fixtures.otherPrincipalId,
        p_role_key: SAFE_GOV_ROLE,
        p_site_code: null,
        p_source_request_id: null,
      });
      expect(data).toBeNull();
      expect(isPermissionDenied(toErr(error))).toBe(true);
    });

    it('branch role cannot write the capability_matrix directly (no admin-write policy)', async () => {
      const { error } = await branch.from('capability_matrix').insert({
        role_key: CAP_ROLE,
        resource_class: 'production_batch',
        permission_level: 'write',
      });
      expect(error).not.toBeNull();
    });

    it('plain principal cannot revoke a grant via RPC', async () => {
      const { error } = await principal.rpc('revoke_grant', { p_grant_id: fixtures.foreignGrantId });
      expect(isPermissionDenied(toErr(error))).toBe(true);

      // Confirm the foreign grant is still active (no write applied).
      const { data: row } = await svc
        .from('access_grants')
        .select('status')
        .eq('id', fixtures.foreignGrantId)
        .single();
      expect((row as { status: string } | null)?.status).toBe('active');
    });
  },
);

// ===========================================================================
// Requirement 11.3 — plain principal: read-only access to OWN grants only.
// ===========================================================================

describe.skipIf(!DB_READY)(
  'Feature: security-access-federation, RLS — principal self-read only (Req 11.3)',
  () => {
    it('reads its OWN grant but NOT a foreign grant', async () => {
      expect(await canRead(principal, 'access_grants', fixtures.ownGrantId)).toBe(true);
      expect(await canRead(principal, 'access_grants', fixtures.foreignGrantId)).toBe(false);
    });

    it('every grant row the principal can see belongs to the principal', async () => {
      const { data, error } = await principal.from('access_grants').select('principal_id');
      expect(error).toBeNull();
      for (const row of data ?? []) {
        expect((row as { principal_id: string }).principal_id).toBe(fixtures.principalId);
      }
    });

    it('reads its OWN projection but NOT a foreign projection', async () => {
      expect(await canRead(principal, 'app_metadata_projections', fixtures.principalId)).toBe(true);
      expect(await canRead(principal, 'app_metadata_projections', fixtures.otherPrincipalId)).toBe(
        false,
      );
    });

    it('can resolve its OWN effective access from auth.uid()', async () => {
      const { data, error } = await principal.rpc('resolve_effective_access');
      expect(error).toBeNull();
      const eff = Array.isArray(data) ? data[0] : data;
      expect(eff).toBeTruthy();
      expect(((eff?.roles ?? []) as string[]).includes(SAFE_GOV_ROLE)).toBe(true);
    });

    it('cannot INSERT a grant directly (no client write policy)', async () => {
      const { error } = await principal.from('access_grants').insert({
        principal_id: fixtures.principalId,
        role_key: SAFE_GOV_ROLE,
        site_code: null,
        status: 'active',
        granted_by: 'self-hack',
      });
      expect(error).not.toBeNull();
    });

    it('cannot UPDATE its own readable grant (no client UPDATE policy)', async () => {
      const { data, error } = await principal
        .from('access_grants')
        .update({ status: 'revoked' })
        .eq('id', fixtures.ownGrantId)
        .select('id');
      // No UPDATE policy: either an RLS error or simply 0 affected rows.
      if (error) {
        expect(isPermissionDenied(toErr(error))).toBe(true);
      } else {
        expect((data ?? []).length).toBe(0);
      }

      const { data: row } = await svc
        .from('access_grants')
        .select('status')
        .eq('id', fixtures.ownGrantId)
        .single();
      expect((row as { status: string } | null)?.status).toBe('active');
    });

    it('cannot read grant_requests it does not own', async () => {
      expect(await canRead(principal, 'grant_requests', fixtures.foreignRequestId)).toBe(false);
    });
  },
);

// ===========================================================================
// Requirement 11.4 — read-only governance (operations|finance|executive_owner):
// full read of grants + audit; no write to grants or the capability_matrix.
// ===========================================================================

describe.skipIf(!DB_READY)(
  'Feature: security-access-federation, RLS — read-only governance (Req 11.4)',
  () => {
    it('reads all grants, requests, reviews, decisions, and the audit log', async () => {
      expect(await canRead(governance, 'access_grants', fixtures.foreignGrantId)).toBe(true);
      expect(await canRead(governance, 'access_grants', fixtures.ownGrantId)).toBe(true);
      expect(await canRead(governance, 'grant_requests', fixtures.foreignRequestId)).toBe(true);
      expect(await canRead(governance, 'access_reviews', fixtures.reviewId)).toBe(true);
      expect(await canRead(governance, 'access_review_decisions', fixtures.reviewDecisionId)).toBe(
        true,
      );

      const { error: auditErr } = await governance.from('federation_audit_log').select('id').limit(1);
      expect(auditErr).toBeNull();
    });

    it('cannot create a grant via RPC (read-only)', async () => {
      const { data, error } = await governance.rpc('create_access_grant', {
        p_principal_id: fixtures.otherPrincipalId,
        p_role_key: SAFE_GOV_ROLE,
        p_site_code: null,
        p_source_request_id: null,
      });
      expect(data).toBeNull();
      expect(isPermissionDenied(toErr(error))).toBe(true);
    });

    it('cannot write the capability_matrix directly (no admin-write policy)', async () => {
      const { error } = await governance.from('capability_matrix').insert({
        role_key: CAP_ROLE,
        resource_class: 'release_projection',
        permission_level: 'write',
      });
      expect(error).not.toBeNull();
    });

    it('does NOT reduce admin write capability (Req 11.4 / 11.1 coexistence)', async () => {
      const { error } = await admin
        .from('capability_matrix')
        .upsert(
          { role_key: CAP_ROLE, resource_class: CAP_RESOURCE, permission_level: 'read' },
          { onConflict: 'role_key,resource_class' },
        )
        .select('id')
        .single();
      expect(error).toBeNull();
      createdCapabilityKeys.push({ role: CAP_ROLE, resource: CAP_RESOURCE });
    });
  },
);

// ===========================================================================
// Requirement 11.5 — enforcement is via RLS gated `to authenticated`; there is
// NO client service_role path. Every client above is an anon-key + Bearer-JWT
// client; the service_role key is used only by the harness to seed/teardown.
// ===========================================================================

describe.skipIf(!DB_READY)(
  'Feature: security-access-federation, RLS — no client service_role path (Req 11.5)',
  () => {
    it('all role-scoped clients are anon-key clients carrying only a Bearer JWT', () => {
      // Structural guarantee: the role clients are built from ANON_KEY (not the
      // service_role key). A service_role bearer would bypass RLS — the tests
      // above prove RLS *is* enforced (branch/principal denied, scoped reads),
      // which is only possible when the client is NOT service_role.
      expect(ANON_KEY).toBeTruthy();
      expect(SERVICE_KEY).toBeTruthy();
      expect(ANON_KEY).not.toBe(SERVICE_KEY);
    });

    it('an authenticated branch client is subject to RLS (cannot read a foreign grant)', async () => {
      // If any client path silently used service_role, RLS would be bypassed and
      // this read would succeed. It must be filtered out instead.
      expect(await canRead(branch, 'access_grants', fixtures.foreignGrantId)).toBe(false);
    });

    it('an authenticated non-admin client cannot bypass RLS to write the capability_matrix', async () => {
      const { error } = await branch.from('capability_matrix').insert({
        role_key: CAP_ROLE,
        resource_class: 'audit_event',
        permission_level: 'write',
      });
      expect(error).not.toBeNull();
    });
  },
);
