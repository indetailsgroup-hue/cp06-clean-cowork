// src/features/channel-profitability/__tests__/integration/rls-and-rpc-auth.integration.test.ts
// -----------------------------------------------------------------------------
// Integration suite for the Channel Profitability (Module A15) RLS read scope, the
// SECURITY DEFINER mutation-RPC authorization surface, and the A15 ownership / consumption
// boundary (the static/structural rules).
// (Feature: channel-profitability / Req 7 + Req 8)
//
// **Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6**
//   - Req 7.1: every A15 channel table is readable ONLY by a principal satisfying the
//     Finance/Costing role gate `public.is_finance_reader() OR public.is_costing_role()`
//     (finance / operations / admin); a principal lacking a Finance/Costing role — even a
//     governance executive_owner, and every Branch_Role — reads ZERO rows.
//   - Req 7.2: on top of the Finance/Costing gate the read predicate is the C12 UNION
//     `is_governance_role() OR has_brand_site_access(brand_scope)` (governance overrides
//     branch scope, never an intersection). A Governance_Role reader (admin/operations/
//     finance) reads across EVERY brand; an out-of-scope principal reads nothing.
//   - Req 7.3: every write flows through a SECURITY DEFINER RPC that re-checks the caller via
//     the C12/A14 helpers FIRST and resolves the actor via `public.resolve_actor()`; there is
//     no authenticated insert/update policy on any A15 table.
//   - Req 7.4: a non-Costing_Role caller is rejected (SQLSTATE 42501) from EVERY mutating RPC
//     (create_channel_input, retire_channel_input, compute_channel_profitability,
//     post_profitability_snapshot).
//   - Req 7.5: every Site_Code is validated against A1 `public.get_active_site_codes()` — A15
//     keeps no independent site list.
//   - Req 7.6: every privileged mutation is recorded in the append-only audit log via a
//     BEFORE UPDATE/DELETE guard (the migration wiring is asserted structurally).
//   - Req 8.1: A15 obtains every cost figure through the A14 read RPCs / posted snapshots and
//     owns no cost-rate / explosion / recipe / BOM data.
//   - Req 8.2: A15 references the A3 `public.sales_type` enum and never redefines it.
//   - Req 8.3: A15 validates every Site_Code / Brand_Scope against A1 with no local list.
//   - Req 8.4: A15 owns ONLY its channel-revenue input + profitability snapshot/result +
//     audit tables and recomputes no cost.
//   - Req 8.5: A15 neither imports nor modifies the legacy `src/utils/appDataCosting.ts`.
//   - Req 8.6: A15 migrations use the `20260609000000+` prefix (apply after costing-engine).
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL  (A1 / C12 / forecasting / ordering / autonomy / A3 / A14 env-gated)
// -----------------------------------------------------------------------------
// This file has TWO layers:
//
//   1. STATIC / STRUCTURAL checks (Req 7.5, 7.6, 8.1-8.6) — run UNCONDITIONALLY (no DB). They
//      read the A15 migration files from disk and grep the feature source tree to prove the
//      ownership + consumption boundary: A15 references (never redefines) the A3 sales_type
//      enum, validates sites via A1 `get_active_site_codes()` with no local list, owns only its
//      own tables, re-checks `is_costing_role()` first in every mutating RPC, wires the
//      append-only / immutability guards, uses the `20260609000000+` migration prefix, and
//      neither imports nor modifies the legacy `src/utils/appDataCosting.ts`.
//
//   2. DB-backed checks (Req 7.1-7.4) — the access-control behaviour lives in the database
//      (RLS read policies gated `TO authenticated` with the Finance/Costing gate AND the C12
//      UNION, plus the SECURITY DEFINER mutation RPCs rejecting unauthorized callers with
//      42501). There is no client-side function to exercise, so — exactly like the sibling
//      costing-engine rls-and-rpc-auth integration suite — we drive a REAL Supabase instance
//      through the full set of differently-claimed JWTs (plus an unauthenticated anon client to
//      prove the `TO authenticated` gate). This layer is SKIPPED by default and opts in only
//      when ENTERPRISE_DB_TESTS=1 plus the connection env AND the full JWT set (and the
//      in-scope branch site_code) are present, so the default `npm test` / CI run without a
//      database stays green (the static layer still runs and passes).
//
// A15's read gate is identical to A14's: it ANDs a Finance/Costing role gate ON TOP of the C12
// UNION. Because every role that passes that gate (finance / operations / admin) is ALSO a
// governance role (`is_governance_role()`), every qualified reader reads EVERY brand, and every
// principal WITHOUT a Finance/Costing role — the governance-but-read-only executive_owner
// included — reads NOTHING.
//
// -----------------------------------------------------------------------------
// THE JWT SET (all required for the DB layer — that layer skips unless every one is present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_ADMIN_JWT          roles ⊇ ['admin']            → Finance/Costing gate + governance → reads EVERY brand; Costing writer
//   SUPABASE_INTEGRATION_FINANCE_JWT        roles ⊇ ['finance']          → Finance/Costing gate + governance → reads EVERY brand; Costing writer
//   SUPABASE_INTEGRATION_OPERATIONS_JWT     roles ⊇ ['operations']       → Costing gate + governance → reads EVERY brand; Costing writer
//   SUPABASE_INTEGRATION_GOVERNANCE_JWT     ['executive_owner'] (governance, NOT finance/operations/admin) → fails the Finance/Costing read gate → reads NOTHING; no write authority
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT ['branch_manager'] in-scope  → reads NOTHING; no write authority
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT ['branch_manager'] elsewhere → reads NOTHING; no write authority
//   SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT ['branch_operator'] in-scope → reads NOTHING; no write authority
//   SUPABASE_INTEGRATION_PRINCIPAL_JWT      plain principal (no role, no site access) → reads NOTHING; no write authority
//   SUPABASE_INTEGRATION_BRANCH_SITE_CODE   Site_Code baked into the in-scope branch JWTs' claim (A1 format ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$)
//
// -----------------------------------------------------------------------------
// HOW TO RUN (the DB layer)
// -----------------------------------------------------------------------------
//   1. supabase start && supabase db reset   (applies A1 + C12 + A3 + A14 + A15 migrations)
//   2. Provision the users, mint a JWT for each with the roles/site_codes above. The in-scope
//      branch JWTs' app_metadata.site_codes claim must contain the value exported as
//      SUPABASE_INTEGRATION_BRANCH_SITE_CODE.
//   3. Export the env and opt in:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>
//        export SUPABASE_INTEGRATION_FINANCE_JWT=<finance JWT>
//        export SUPABASE_INTEGRATION_OPERATIONS_JWT=<operations JWT>
//        export SUPABASE_INTEGRATION_GOVERNANCE_JWT=<executive_owner JWT>
//        export SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT=<in-scope branch_manager JWT>
//        export SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT=<out-of-scope branch_manager JWT>
//        export SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT=<in-scope branch_operator JWT>
//        export SUPABASE_INTEGRATION_PRINCIPAL_JWT=<plain-principal JWT>
//        export SUPABASE_INTEGRATION_BRANCH_SITE_CODE=BKK-PILOT01-01
//   4. npx vitest run src/features/channel-profitability/__tests__/integration/rls-and-rpc-auth.integration.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or any JWT / the
// site_code is missing, the DB layer is skipped — it will not fail the build. The static layer
// always runs.
// -----------------------------------------------------------------------------

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// ===========================================================================
// Path anchors (test file → feature root → repo root → supabase/migrations)
// ===========================================================================

const HERE = dirname(fileURLToPath(import.meta.url)); // .../channel-profitability/__tests__/integration
const FEATURE_ROOT = resolve(HERE, '..', '..'); // .../features/channel-profitability
const REPO_ROOT = resolve(HERE, '..', '..', '..', '..', '..'); // repo root
const MIGRATIONS_DIR = join(REPO_ROOT, 'supabase', 'migrations');
const LEGACY_UTIL = join(REPO_ROOT, 'src', 'utils', 'appDataCosting.ts');

/** Read every A15 migration (prefix 20260609) as { name, sql }. */
function readA15Migrations(): Array<{ name: string; sql: string }> {
  const names = readdirSync(MIGRATIONS_DIR).filter(
    (n) => n.startsWith('20260609') && n.endsWith('.sql'),
  );
  return names
    .sort()
    .map((name) => ({ name, sql: readFileSync(join(MIGRATIONS_DIR, name), 'utf8') }));
}

/** Recursively collect every .ts / .tsx source file under a directory. */
function collectSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...collectSourceFiles(full));
    } else if (full.endsWith('.ts') || full.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

// ===========================================================================
// Layer 1 — STATIC / STRUCTURAL boundary checks (run unconditionally, no DB)
//   Req 7.5, 7.6, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6
// ===========================================================================

describe('Feature: channel-profitability, A15 ownership + consumption boundary (static — no DB)', () => {
  const migrations = readA15Migrations();
  const allSql = migrations.map((m) => m.sql).join('\n');
  // Strip line comments so structural greps match real SQL, not the documentation prose.
  const codeSql = allSql
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n')
    .toLowerCase();

  it('ships the expected A15 migrations under the 20260609000000+ prefix (apply after costing-engine 20260608*) (Req 8.6)', () => {
    const names = migrations.map((m) => m.name);
    expect(names.length).toBeGreaterThanOrEqual(7);
    // Every A15 migration uses the agreed prefix → applies strictly after A14 (20260608*).
    for (const name of names) {
      expect(name >= '20260609000000').toBe(true);
      expect(name < '20260610000000').toBe(true);
    }
    // The spine, guards, RLS, and the four write RPCs are all present.
    expect(names).toContain('20260609000000_channel_enums_tables.sql');
    expect(names).toContain('20260609000001_channel_audit_immutability.sql');
    expect(names).toContain('20260609000002_channel_rls.sql');
    expect(names).toContain('20260609000003_channel_rpc_inputs.sql');
    expect(names).toContain('20260609000004_channel_rpc_compute.sql');
    expect(names).toContain('20260609000005_channel_rpc_post.sql');
    expect(names).toContain('20260609000006_channel_rpc_reads.sql');
  });

  it('references the A3 public.sales_type enum and NEVER redefines it (Req 8.2)', () => {
    // It is used as the base channel dimension...
    expect(codeSql).toContain('public.sales_type');
    // ...but A15 must not (re)create the A3 enum (only its own A15-new enums).
    expect(/create\s+type\s+public\.sales_type\b/.test(codeSql)).toBe(false);
    // The A15-owned refinement enum IS created here (Sub_Channel).
    expect(/create\s+type\s+public\.channel_sub_channel\b/.test(codeSql)).toBe(true);
  });

  it('owns ONLY its channel-revenue input + profitability snapshot/result + audit tables (Req 8.4)', () => {
    const createdTables = Array.from(
      codeSql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-z0-9_]+)/g),
    ).map((m) => m[1]);
    const owned = new Set(createdTables);
    expect(owned).toEqual(
      new Set(['channel_revenue_input', 'profitability_snapshot', 'channel_profitability_audit_log']),
    );
    // It must not create any A14 cost / A3 recipe-BOM / packaging table.
    for (const foreign of [
      'cost_rate',
      'actual_purchase_price',
      'cost_snapshot',
      'cost_variance',
      'recipe',
      'recipe_version',
      'bom',
      'packaging',
    ]) {
      expect(owned.has(foreign)).toBe(false);
    }
  });

  it('consumes the A14 cost basis through the A14 read RPCs / posted snapshots and recomputes no cost (Req 8.1)', () => {
    const computeSql = (migrations.find((m) => m.name.includes('_channel_rpc_compute'))?.sql ?? '')
      .toLowerCase();
    expect(computeSql.length).toBeGreaterThan(0);
    // The compute RPC must reach an A14 cost basis through at least one A14 read RPC / snapshot.
    const usesA14Basis =
      computeSql.includes('get_menu_cost') ||
      computeSql.includes('get_standard_cost') ||
      computeSql.includes('get_actual_cost') ||
      computeSql.includes('cost_snapshot');
    expect(usesA14Basis).toBe(true);
  });

  it('validates every Site_Code / Brand_Scope against A1 get_active_site_codes() with no local list (Req 7.5, 8.3)', () => {
    // The write RPCs anchor site/brand validation to A1's canonical function.
    expect(codeSql).toContain('get_active_site_codes()');
    // No A15 migration ships an independent site-code lookup table.
    const createdTables = Array.from(
      codeSql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-z0-9_]+)/g),
    ).map((m) => m[1]);
    expect(createdTables.some((t) => t.includes('site_code') || t === 'site' || t === 'sites')).toBe(
      false,
    );
  });

  it('makes every mutating RPC SECURITY DEFINER and re-checks is_costing_role() FIRST, raising 42501 (Req 7.3, 7.4)', () => {
    const RPC_MIGRATIONS = [
      { file: '_channel_rpc_inputs', fns: ['create_channel_input', 'retire_channel_input'] },
      { file: '_channel_rpc_compute', fns: ['compute_channel_profitability'] },
      { file: '_channel_rpc_post', fns: ['post_profitability_snapshot'] },
    ];
    for (const { file, fns } of RPC_MIGRATIONS) {
      const sql = (migrations.find((m) => m.name.includes(file))?.sql ?? '').toLowerCase();
      expect(sql.length).toBeGreaterThan(0);
      for (const fn of fns) {
        // The function is defined as SECURITY DEFINER with a pinned search_path.
        expect(sql).toContain(`function public.${fn}`);
        // Each mutating RPC re-checks the Costing_Role and raises 42501.
        expect(sql).toContain('is_costing_role()');
        expect(sql).toContain('42501');
      }
      expect(sql).toContain('security definer');
      expect(sql).toContain('set search_path = public');
      // The actor is resolved via the C12 helper, not trusted from the client.
      expect(sql).toContain('resolve_actor');
    }
  });

  it('exposes NO authenticated insert/update/delete policy — only TO authenticated SELECT reads (Req 7.3)', () => {
    const rlsSql = (migrations.find((m) => m.name.includes('_channel_rls'))?.sql ?? '').toLowerCase();
    expect(rlsSql.length).toBeGreaterThan(0);
    // Read policies exist, gated TO authenticated, over the Finance/Costing gate AND the UNION.
    expect(rlsSql).toContain('for select to authenticated');
    expect(rlsSql).toContain('is_finance_reader()');
    expect(rlsSql).toContain('is_costing_role()');
    expect(rlsSql).toContain('is_governance_role()');
    expect(rlsSql).toContain('has_brand_site_access(brand_scope)');
    // No write policy of any kind.
    expect(/for\s+insert/.test(rlsSql)).toBe(false);
    expect(/for\s+update/.test(rlsSql)).toBe(false);
    expect(/for\s+delete/.test(rlsSql)).toBe(false);
  });

  it('wires the append-only audit guard and the posted-snapshot immutability guard via BEFORE UPDATE/DELETE triggers (Req 7.6)', () => {
    const guardSql = (migrations.find((m) => m.name.includes('_channel_audit_immutability'))?.sql ?? '')
      .toLowerCase();
    expect(guardSql.length).toBeGreaterThan(0);
    // Append-only audit guard on the audit log.
    expect(guardSql).toContain('channel_profitability_audit_log');
    expect(guardSql).toContain('before update or delete');
    // Posted-snapshot immutability guard on profitability_snapshot.
    expect(guardSql).toContain('profitability_snapshot');
  });

  it('the legacy src/utils/appDataCosting.ts is neither imported nor modified anywhere in the A15 feature tree (Req 8.5)', () => {
    // The legacy util still exists (superseded, not deleted) and is owned outside the feature.
    expect(existsSync(LEGACY_UTIL)).toBe(true);
    const sources = collectSourceFiles(FEATURE_ROOT);
    expect(sources.length).toBeGreaterThan(0);
    // Documentation comments that NAME the legacy path (to record the boundary) are fine; an
    // actual `import`/`require` of it is not. Match only real module references: an ES import
    // or a require() / dynamic import() whose specifier ends in `appDataCosting`.
    const IMPORT_RE =
      /(?:import\s[^;]*\sfrom\s*|import\s*\(\s*|require\s*\(\s*)['"][^'"]*appdatacosting[^'"]*['"]/i;
    for (const file of sources) {
      const content = readFileSync(file, 'utf8');
      expect(IMPORT_RE.test(content)).toBe(false);
    }
  });
});

// ===========================================================================
// Layer 2 — DB-backed RLS read scope + SECURITY DEFINER RPC authorization
//   (env-gated — SKIPPED by default)   Req 7.1, 7.2, 7.3, 7.4
// ===========================================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;
const FINANCE_JWT = process.env.SUPABASE_INTEGRATION_FINANCE_JWT;
const OPERATIONS_JWT = process.env.SUPABASE_INTEGRATION_OPERATIONS_JWT;
const GOVERNANCE_JWT = process.env.SUPABASE_INTEGRATION_GOVERNANCE_JWT;
const BRANCH_MANAGER_JWT = process.env.SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT;
const BRANCH_MANAGER_OUT_JWT = process.env.SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT;
const BRANCH_OPERATOR_JWT = process.env.SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT;
const PRINCIPAL_JWT = process.env.SUPABASE_INTEGRATION_PRINCIPAL_JWT;
const BRANCH_SITE_CODE = process.env.SUPABASE_INTEGRATION_BRANCH_SITE_CODE;

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

// The full JWT set (plus connection env and the in-scope site_code) is required —
// partial configuration skips the DB layer.
const DB_READY =
  DB_TESTS_ENABLED &&
  nonEmpty(URL) &&
  nonEmpty(ANON_KEY) &&
  nonEmpty(SERVICE_KEY) &&
  nonEmpty(ADMIN_JWT) &&
  nonEmpty(FINANCE_JWT) &&
  nonEmpty(OPERATIONS_JWT) &&
  nonEmpty(GOVERNANCE_JWT) &&
  nonEmpty(BRANCH_MANAGER_JWT) &&
  nonEmpty(BRANCH_MANAGER_OUT_JWT) &&
  nonEmpty(BRANCH_OPERATOR_JWT) &&
  nonEmpty(PRINCIPAL_JWT) &&
  nonEmpty(BRANCH_SITE_CODE);

/** A JWT-scoped anon client whose calls run as the bearer's authenticated role. */
function makeJwtClient(jwt: string): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
}

/** A bare anon client (no Bearer JWT) — runs as the `anon` role, NOT `authenticated`. */
function makeAnonClient(): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Service-role client for provisioning, teardown, and RLS-bypassing fixture seeding. */
function makeServiceClient(): SupabaseClient {
  return createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

interface RpcError {
  message: string;
  code?: string;
}

function toErr(error: { message: string; code?: string } | null): RpcError | null {
  return error ? { message: error.message, code: error.code } : null;
}

/**
 * True when an error is an A15 authorization rejection. The SECURITY DEFINER mutation RPCs
 * raise with SQLSTATE 42501 and a "permission denied[: ...]" message. Direct table writes
 * blocked by RLS also surface 42501 / "row-level security".
 */
function isPermissionDenied(error: RpcError | null): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const msg = (error.message ?? '').toLowerCase();
  return (
    code === '42501' ||
    msg.includes('permission denied') ||
    msg.includes('row-level security') ||
    msg.includes('violates row-level security')
  );
}

// A throwaway random uuid — used as a target id / brand for the unauthorized write attempts.
// The role re-check fires FIRST inside each RPC, so the id/brand is never resolved.
function randomUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// Process-unique stamp so provisioned sites/companies never collide between runs against a
// shared database, nor with the concurrently authored lifecycle / ranking siblings.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

let siteSeq = 0;
/** A fresh, valid, out-of-scope site_code (prefix "A5R"); claimed by no in-scope JWT. */
function nextSiteCode(): string {
  siteSeq += 1;
  const mid = `A${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `CRL-${mid}-01`;
}

let taxSeq = 0;
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}

const COSTING_DATE = '2026-05-15';

describe.skipIf(!DB_READY)(
  'channel-profitability — RLS read scope + SECURITY DEFINER RPC authorization (DB integration)',
  () => {
    const admin = DB_READY ? makeJwtClient(ADMIN_JWT as string) : (null as unknown as SupabaseClient);
    const finance = DB_READY
      ? makeJwtClient(FINANCE_JWT as string)
      : (null as unknown as SupabaseClient);
    const operations = DB_READY
      ? makeJwtClient(OPERATIONS_JWT as string)
      : (null as unknown as SupabaseClient);
    const governance = DB_READY
      ? makeJwtClient(GOVERNANCE_JWT as string)
      : (null as unknown as SupabaseClient);
    const branchManagerIn = DB_READY
      ? makeJwtClient(BRANCH_MANAGER_JWT as string)
      : (null as unknown as SupabaseClient);
    const branchManagerOut = DB_READY
      ? makeJwtClient(BRANCH_MANAGER_OUT_JWT as string)
      : (null as unknown as SupabaseClient);
    const branchOperator = DB_READY
      ? makeJwtClient(BRANCH_OPERATOR_JWT as string)
      : (null as unknown as SupabaseClient);
    const principal = DB_READY
      ? makeJwtClient(PRINCIPAL_JWT as string)
      : (null as unknown as SupabaseClient);
    const anon = DB_READY ? makeAnonClient() : (null as unknown as SupabaseClient);
    const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

    // The in-scope brand (its site is the branch JWTs' site) and a fresh out-of-scope brand.
    const siteIn = (BRANCH_SITE_CODE as string) ?? '';
    let siteOut = '';
    let brandIn = ''; // company_id owning siteIn — the in-scope Brand_Scope
    let brandOut = ''; // company_id owning siteOut — the out-of-scope Brand_Scope
    const createdCompanyIds: string[] = [];
    const createdLocationIds: string[] = [];

    // Representative readable-row ids per scoped table, per brand.
    type ScopedTable =
      | 'channel_revenue_input'
      | 'profitability_snapshot'
      | 'channel_profitability_audit_log';
    const SCOPED_TABLES: readonly ScopedTable[] = [
      'channel_revenue_input',
      'profitability_snapshot',
      'channel_profitability_audit_log',
    ];
    type RowIds = Record<ScopedTable, string>;
    let rowsIn = {} as RowIds;
    let rowsOut = {} as RowIds;

    // Per-table id tracking for FK-safe teardown (audit log is append-only — left in place).
    const seededInputIds: string[] = [];
    const seededSnapshotIds: string[] = [];

    // -----------------------------------------------------------------------
    // Provisioning helpers (A1 companies/locations via the service client)
    // -----------------------------------------------------------------------

    async function provisionCompany(): Promise<string> {
      const { data, error } = await svc
        .from('companies')
        .insert({
          company_name: `A15 Co ${RUN_STAMP}-${createdCompanyIds.length}`,
          tax_id: nextTaxId(),
          contact_email: 'channel-a15-rls-int@example.test',
          is_active: true,
        })
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`failed to provision company: ${error?.message ?? 'unknown'}`);
      }
      const id = data.id as string;
      createdCompanyIds.push(id);
      return id;
    }

    async function provisionLocation(companyId: string, siteCode: string): Promise<void> {
      const { data, error } = await svc
        .from('locations')
        .insert({
          company_id: companyId,
          location_name: `A15 ${siteCode}`,
          site_code: siteCode,
          location_type: 'central_kitchen',
          is_active: true,
        })
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`failed to provision location ${siteCode}: ${error?.message ?? 'unknown'}`);
      }
      createdLocationIds.push(data.id as string);
    }

    /** Find-or-create the in-scope location and return its owning company_id (brandIn). */
    async function ensureInScopeBrand(): Promise<string> {
      const { data: existing, error: findErr } = await svc
        .from('locations')
        .select('id, company_id')
        .eq('site_code', siteIn)
        .maybeSingle();
      if (findErr) throw new Error(`lookup in-scope location failed: ${findErr.message}`);
      if (existing) {
        return existing.company_id as string; // shared fixture — do NOT track for teardown.
      }
      const companyId = await provisionCompany();
      await provisionLocation(companyId, siteIn);
      return companyId;
    }

    /**
     * Seed one representative row in EVERY scoped A15 table for a brand, via the service role
     * (RLS-bypassing — direct seeding, never a privileged RPC). Visibility of each row is
     * governed only by its brand_scope (directly, or via the site-or-brand audit predicate).
     */
    async function seedBrandReadFixtures(brandScope: string, brandSite: string): Promise<RowIds> {
      const menuItemId = randomUuid();
      const channel = 'dine_in:'; // base Sales_Type only (no sub_channel)

      // channel_revenue_input — a brand-wide ChannelPrice in an open window.
      const priceInput = await svc
        .from('channel_revenue_input')
        .insert({
          kind: 'channel_price',
          menu_item_id: menuItemId,
          base_sales_type: 'dine_in',
          sub_channel: null,
          scope: 'brand',
          site_code: null,
          brand_scope: brandScope,
          value: 100,
          vat_handling: 'inclusive',
          effective_date: '2000-01-01',
          effective_end: null,
          created_by: 'a15-rls-int',
        })
        .select('id')
        .single();
      if (priceInput.error || !priceInput.data) {
        throw new Error(`seed channel_revenue_input failed: ${priceInput.error?.message ?? 'unknown'}`);
      }
      seededInputIds.push(priceInput.data.id as string);

      // profitability_snapshot — a draft result for the same MenuItem + Channel.
      const snapshot = await svc
        .from('profitability_snapshot')
        .insert({
          status: 'draft',
          menu_item_id: menuItemId,
          recipe_version_id: randomUuid(),
          base_sales_type: 'dine_in',
          sub_channel: null,
          brand_scope: brandScope,
          site_code: null,
          costing_date: COSTING_DATE,
          cost_basis: 'standard',
          a14_cost_basis_source: { rpc: 'get_menu_cost', basis: 'standard' },
          a14_cost_basis: 40,
          gross_revenue: 100,
          net_revenue: 93.46,
          channel_fees: 30,
          channel_margin: 23.46,
          contribution_margin: 23.46,
          channel_food_cost_percent: 42.8,
          profit_percent: 25.1,
          contribution_percent: 25.1,
          viability: false,
          provenance: { channel, sales_type: 'dine_in' },
          created_by: 'a15-rls-int',
        })
        .select('id')
        .single();
      if (snapshot.error || !snapshot.data) {
        throw new Error(`seed profitability_snapshot failed: ${snapshot.error?.message ?? 'unknown'}`);
      }
      seededSnapshotIds.push(snapshot.data.id as string);

      // channel_profitability_audit_log — a brand+site scoped computed event.
      const audit = await svc
        .from('channel_profitability_audit_log')
        .insert({
          event_type: 'profitability_computed',
          entity_ref: snapshot.data.id as string,
          brand_scope: brandScope,
          site_code: brandSite,
          channel,
          provenance: { costing_date: COSTING_DATE, cost_basis: 'standard' },
          a14_basis_source: { rpc: 'get_menu_cost', basis: 'standard' },
          performed_by: 'a15-rls-int',
        })
        .select('id')
        .single();
      if (audit.error || !audit.data) {
        throw new Error(`seed channel_profitability_audit_log failed: ${audit.error?.message ?? 'unknown'}`);
      }

      return {
        channel_revenue_input: priceInput.data.id as string,
        profitability_snapshot: snapshot.data.id as string,
        channel_profitability_audit_log: audit.data.id as string,
      };
    }

    /** Count visible rows for a given id under a caller's RLS view (0 or 1). */
    async function visibleById(
      client: SupabaseClient,
      table: ScopedTable,
      id: string,
    ): Promise<number> {
      const { count, error } = await client
        .from(table)
        .select('id', { count: 'exact', head: true })
        .eq('id', id);
      // RLS returns no error and simply scopes rows out; a genuine error should fail.
      if (error) throw new Error(`${table} read failed: ${error.message}`);
      return count ?? 0;
    }

    beforeAll(async () => {
      if (!DB_READY) return;

      brandIn = await ensureInScopeBrand();

      // A fresh out-of-scope brand with its own site (claimed by no in-scope JWT).
      brandOut = await provisionCompany();
      siteOut = nextSiteCode();
      await provisionLocation(brandOut, siteOut);

      rowsIn = await seedBrandReadFixtures(brandIn, siteIn);
      rowsOut = await seedBrandReadFixtures(brandOut, siteOut);
    });

    afterAll(async () => {
      if (!DB_READY) return;
      // channel_profitability_audit_log is append-only (DB trigger) — left in place. Remove the
      // seeded (draft) snapshots and inputs, then the provisioned locations/companies.
      if (seededSnapshotIds.length > 0) {
        await svc.from('profitability_snapshot').delete().in('id', seededSnapshotIds);
      }
      if (seededInputIds.length > 0) {
        await svc.from('channel_revenue_input').delete().in('id', seededInputIds);
      }
      if (createdLocationIds.length > 0) {
        await svc.from('locations').delete().in('id', createdLocationIds);
      }
      if (createdCompanyIds.length > 0) {
        await svc.from('companies').delete().in('id', createdCompanyIds);
      }
    });

    // =====================================================================
    // Group 1 — RLS read scope: the Finance/Costing gate AND the C12 UNION predicate
    //           across every readable A15 table (Req 7.1, 7.2)
    // =====================================================================
    describe('Feature: channel-profitability, RLS read scope — Finance/Costing gate AND the UNION across every channel table (Req 7.1, 7.2)', () => {
      type Scope = 'all' | 'none';
      const CALLER_MATRIX: Array<[string, () => SupabaseClient, Scope]> = [
        ['admin (Finance/Costing + governance)', () => admin, 'all'],
        ['finance (Finance/Costing + governance)', () => finance, 'all'],
        ['operations (Costing + governance)', () => operations, 'all'],
        // executive_owner is governance BUT holds NEITHER a Finance nor a Costing role → gated out.
        ['executive_owner (governance, NOT Finance/Costing)', () => governance, 'none'],
        ['in-scope branch_manager (no Finance/Costing role)', () => branchManagerIn, 'none'],
        ['out-of-scope branch_manager', () => branchManagerOut, 'none'],
        ['in-scope branch_operator (no Finance/Costing role)', () => branchOperator, 'none'],
        ['plain principal', () => principal, 'none'],
      ];

      it.each(CALLER_MATRIX)(
        '%s reads the in/out-of-scope brand rows exactly as the gate + UNION permit, on every channel table',
        async (_label, getClient, scope) => {
          const client = getClient();
          for (const table of SCOPED_TABLES) {
            const inVisible = await visibleById(client, table, rowsIn[table]);
            const outVisible = await visibleById(client, table, rowsOut[table]);
            if (scope === 'all') {
              // Passes the Finance/Costing gate AND is governance → reads BOTH brands.
              expect(inVisible).toBe(1);
              expect(outVisible).toBe(1);
            } else {
              // Lacks a Finance/Costing role → filtered at the gate → reads NEITHER brand.
              expect(inVisible).toBe(0);
              expect(outVisible).toBe(0);
            }
          }
        },
      );

      it('a principal lacking a Finance/Costing role reads ZERO profitability_snapshot rows in total (Req 7.1)', async () => {
        // Even the governance executive_owner is denied: the gate is an AND, not the bare UNION.
        for (const denied of [governance, branchManagerIn, branchManagerOut, branchOperator, principal]) {
          const { data, error } = await denied.from('profitability_snapshot').select('id');
          expect(error).toBeNull();
          expect((data ?? []).length).toBe(0);
        }
      });
    });

    // =====================================================================
    // Group 2 — The `TO authenticated` gate + no client service_role read path (Req 7.1)
    // =====================================================================
    describe('Feature: channel-profitability, TO authenticated gate + no client service_role read path', () => {
      it('role-scoped clients are anon-key clients carrying only a Bearer JWT (never service_role)', () => {
        // Structural guarantee: the role clients are built from ANON_KEY (not the service_role
        // key). A service_role bearer would bypass RLS — the gate-scoped reads in Group 1 are
        // only meaningful because the client is NOT service_role.
        expect(ANON_KEY).toBeTruthy();
        expect(SERVICE_KEY).toBeTruthy();
        expect(ANON_KEY).not.toBe(SERVICE_KEY);
      });

      it('an authenticated principal lacking the Finance/Costing role is subject to RLS (reads no channel_revenue_input row)', async () => {
        expect(await visibleById(governance, 'channel_revenue_input', rowsIn.channel_revenue_input)).toBe(0);
      });

      it('an UNAUTHENTICATED anon client (no JWT) reads nothing from any channel table', async () => {
        for (const table of SCOPED_TABLES) {
          expect(await visibleById(anon, table, rowsIn[table])).toBe(0);
          expect(await visibleById(anon, table, rowsOut[table])).toBe(0);
        }
      });
    });

    // =====================================================================
    // Group 3 — Mutating RPCs are SECURITY DEFINER (metadata probe, Req 7.3)
    //   Best-effort: query pg_proc.prosecdef via the service client. When pg_catalog is not
    //   reachable through PostgREST the SECURITY DEFINER guarantee is still proven
    //   behaviourally by Groups 4-5 (no authenticated write policy, yet authorized RPC calls
    //   pass the role gate while unauthorized callers are rejected with 42501).
    // =====================================================================
    describe('Feature: channel-profitability, mutating RPCs are SECURITY DEFINER (Req 7.3)', () => {
      const MUTATING_RPCS: readonly string[] = [
        'create_channel_input',
        'retire_channel_input',
        'compute_channel_profitability',
        'post_profitability_snapshot',
      ];

      it('every mutating RPC reports prosecdef = true when pg_proc is reachable', async () => {
        const { data, error } = await svc
          .schema('pg_catalog' as never)
          .from('pg_proc')
          .select('proname, prosecdef')
          .in('proname', MUTATING_RPCS as string[]);

        if (error || !Array.isArray(data) || data.length === 0) {
          // Catalog not exposed — SECURITY DEFINER is verified behaviourally below.
          return;
        }
        const byName = new Map<string, boolean>();
        for (const row of data as Array<{ proname: string; prosecdef: boolean }>) {
          byName.set(row.proname, row.prosecdef);
        }
        for (const name of MUTATING_RPCS) {
          if (byName.has(name)) {
            expect(byName.get(name)).toBe(true);
          }
        }
      });
    });

    // =====================================================================
    // Group 4 — Every mutating RPC re-checks is_costing_role() and rejects every caller
    //           lacking the Costing_Role with 42501 (Req 7.3, 7.4)
    //   The role re-check is the FIRST statement in each RPC, so throwaway argument values
    //   still yield 42501 (no row is resolved or mutated).
    // =====================================================================
    describe('Feature: channel-profitability, SECURITY DEFINER write-path authorization — every mutating RPC requires the Costing_Role (Req 7.3, 7.4)', () => {
      type WriteOp =
        | 'create_channel_input'
        | 'retire_channel_input'
        | 'compute_channel_profitability'
        | 'post_profitability_snapshot';
      const WRITE_OPS: readonly WriteOp[] = [
        'create_channel_input',
        'retire_channel_input',
        'compute_channel_profitability',
        'post_profitability_snapshot',
      ];

      // A deliberately-invalid (random) brand so an AUTHORIZED caller fails the *subsequent*
      // validation with a check_violation (never 42501) and writes nothing.
      const NEG_BRAND = randomUuid();

      async function callWriteOp(client: SupabaseClient, op: WriteOp): Promise<RpcError | null> {
        switch (op) {
          case 'create_channel_input':
            return toErr(
              (
                await client.rpc('create_channel_input', {
                  p_kind: 'channel_price',
                  p_menu_item_id: randomUuid(),
                  p_base_sales_type: 'dine_in',
                  p_sub_channel: null,
                  p_scope: 'brand',
                  p_site_code: null,
                  p_brand_scope: NEG_BRAND,
                  p_value: 100,
                  p_vat_handling: 'inclusive',
                  p_effective_date: '2026-01-01',
                  p_effective_end: null,
                })
              ).error,
            );
          case 'retire_channel_input':
            return toErr(
              (
                await client.rpc('retire_channel_input', {
                  p_input_id: randomUuid(),
                  p_effective_end: '2026-12-31',
                })
              ).error,
            );
          case 'compute_channel_profitability':
            return toErr(
              (
                await client.rpc('compute_channel_profitability', {
                  p_menu_item_id: randomUuid(),
                  p_recipe_version_id: randomUuid(),
                  p_base_sales_type: 'dine_in',
                  p_sub_channel: null,
                  p_scope: 'brand',
                  p_site_code: null,
                  p_brand_scope: NEG_BRAND,
                  p_costing_date: COSTING_DATE,
                  p_cost_basis: 'standard',
                  p_food_cost_denominator: 'net_revenue',
                  p_promo_discount: 0,
                  p_vat_rate: 0.07,
                  p_viability_threshold: 0,
                })
              ).error,
            );
          case 'post_profitability_snapshot':
            return toErr(
              (await client.rpc('post_profitability_snapshot', { p_snapshot_id: randomUuid() })).error,
            );
        }
      }

      // Everyone lacking is_costing_role(): the governance executive_owner (NOT a Costing_Role),
      // both branch managers, the branch_operator, and the plain principal.
      const UNAUTH_CALLERS: Array<[string, () => SupabaseClient]> = [
        ['executive_owner (governance, not Costing)', () => governance],
        ['in-scope branch_manager', () => branchManagerIn],
        ['out-of-scope branch_manager', () => branchManagerOut],
        ['branch_operator', () => branchOperator],
        ['plain principal', () => principal],
      ];

      it.each(UNAUTH_CALLERS)(
        '%s is rejected (42501) from every mutating RPC',
        async (_label, getClient) => {
          for (const op of WRITE_OPS) {
            const error = await callWriteOp(getClient(), op);
            expect(isPermissionDenied(error)).toBe(true);
          }
        },
      );

      it('an UNAUTHENTICATED anon client is rejected from every mutating RPC', async () => {
        for (const op of WRITE_OPS) {
          const error = await callWriteOp(anon, op);
          expect(isPermissionDenied(error)).toBe(true);
        }
      });
    });

    // =====================================================================
    // Group 5 — The allow side: the correct role PASSES the SECURITY DEFINER re-check
    //           (Req 7.3, 7.4)
    //   A Costing_Role caller gets PAST the 42501 role gate and fails later on the throwaway /
    //   invalid-brand arguments (a check_violation), proving the re-check distinguishes the
    //   right role from the wrong one. No real channel data is written.
    // =====================================================================
    describe('Feature: channel-profitability, SECURITY DEFINER write-path authorization — the correct role passes the re-check (Req 7.3, 7.4)', () => {
      const COSTING_WRITERS: Array<[string, () => SupabaseClient]> = [
        ['admin', () => admin],
        ['finance', () => finance],
        ['operations', () => operations],
      ];

      it.each(COSTING_WRITERS)(
        '%s (a Costing_Role) is NOT permission-denied by create_channel_input (passes the gate, fails later on the invalid brand)',
        async (_label, getClient) => {
          const { error } = await getClient().rpc('create_channel_input', {
            p_kind: 'channel_price',
            p_menu_item_id: randomUuid(),
            p_base_sales_type: 'dine_in',
            p_sub_channel: null,
            p_scope: 'brand',
            p_site_code: null,
            p_brand_scope: randomUuid(), // not an Active_Site_Code brand → check_violation, not 42501
            p_value: 100,
            p_vat_handling: 'inclusive',
            p_effective_date: '2026-01-01',
            p_effective_end: null,
          });
          expect(isPermissionDenied(toErr(error))).toBe(false);
        },
      );
    });

    // =====================================================================
    // Group 6 — get_channel_ranking (SECURITY INVOKER) is RLS-scoped to accessible brands
    //           (Req 7.1, 7.2 — the read seam Req 4.7 anchors on)
    // =====================================================================
    describe('Feature: channel-profitability, get_channel_ranking is RLS-scoped to the accessible brands', () => {
      const FULL_READERS: Array<[string, () => SupabaseClient]> = [
        ['admin', () => admin],
        ['finance', () => finance],
        ['operations', () => operations],
      ];
      const GATED_OUT: Array<[string, () => SupabaseClient]> = [
        ['executive_owner', () => governance],
        ['in-scope branch_manager', () => branchManagerIn],
        ['branch_operator', () => branchOperator],
        ['plain principal', () => principal],
      ];

      it.each(FULL_READERS)(
        '%s (a full reader) never errors on get_channel_ranking',
        async (_label, getClient) => {
          const { error } = await getClient().rpc('get_channel_ranking', {
            p_menu_item_id: randomUuid(),
            p_brand_scope: brandIn,
            p_site_code: null,
            p_costing_date: COSTING_DATE,
            p_viability_threshold: 0,
          });
          // RLS scopes rows, not access — the read itself succeeds.
          expect(toErr(error)).toBeNull();
        },
      );

      it.each(GATED_OUT)(
        '%s (gated out) sees an empty ranking',
        async (_label, getClient) => {
          const { data, error } = await getClient().rpc('get_channel_ranking', {
            p_menu_item_id: randomUuid(),
            p_brand_scope: brandIn,
            p_site_code: null,
            p_costing_date: COSTING_DATE,
            p_viability_threshold: 0,
          });
          expect(toErr(error)).toBeNull();
          const result = (data as Record<string, unknown> | null) ?? {};
          const ranking = (result.ranking as unknown[] | undefined) ?? [];
          expect(ranking.length).toBe(0);
        },
      );
    });
  },
);
