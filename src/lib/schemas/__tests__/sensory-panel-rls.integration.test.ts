/**
 * sensory-panel-rls.integration.test.ts
 * -------------------------------------
 * Closes test-cov-H4 (RLS negative tests) from Round 2 test-coverage review.
 *
 * Harness choice: vitest-integration
 *   • No pgTAP / pg_prove / *.test.sql harness exists in this repo
 *     (`grep -r pg_prove .` returns nothing; no `.test.sql` files are present).
 *   • The closest existing pattern is `src/lib/supabaseClient.test.ts`, which
 *     uses Vitest + `@supabase/supabase-js`. We follow that shape.
 *
 * Execution model
 * ---------------
 * These tests talk to a real Supabase instance (either supabase-local started
 * via `supabase start` or a dedicated staging project). They are GATED behind
 * the `SUPABASE_INTEGRATION_URL` env var so that:
 *   • the default `npm test` run (unit-only) is NOT affected, and
 *   • CI can opt-in via a separate job that spins up the local stack first.
 *
 * Required env when SUPABASE_INTEGRATION_URL is set:
 *   SUPABASE_INTEGRATION_URL              — e.g. http://127.0.0.1:54321
 *   SUPABASE_INTEGRATION_ANON_KEY         — anon/publishable key
 *   SUPABASE_INTEGRATION_SERVICE_ROLE_KEY — service role key (seed + teardown)
 *   SUPABASE_INTEGRATION_FOOD_SCIENCE_JWT — JWT with app_metadata.roles=['food_science']
 *   SUPABASE_INTEGRATION_ANALYST_JWT      — JWT with app_metadata.roles=['analyst']
 *                                           (i.e. a non-food-science role)
 *   SUPABASE_INTEGRATION_ADMIN_JWT        — JWT with app_metadata.roles=['admin']
 *
 * Stream-γ gate
 * -------------
 * Several assertions depend on data-integrity hardening from Round 3 Stream γ
 * (panelist_count CHECK on arms[*], production_binding UPDATE freeze). Those
 * cases are wrapped in `itGamma()` and skipped unless `ROUND3_GAMMA_DONE=1`
 * so they don't false-positive if Stream γ lands after Stream δ.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/* ------------------------------------------------------------------------- */
/*  Harness setup                                                             */
/* ------------------------------------------------------------------------- */

const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const FOOD_SCIENCE_JWT = process.env.SUPABASE_INTEGRATION_FOOD_SCIENCE_JWT;
const ANALYST_JWT = process.env.SUPABASE_INTEGRATION_ANALYST_JWT;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;

const INTEGRATION_READY =
  typeof URL === 'string' &&
  URL.length > 0 &&
  typeof ANON_KEY === 'string' &&
  ANON_KEY.length > 0;

const GAMMA_DONE = process.env.ROUND3_GAMMA_DONE === '1';

/**
 * Skip the whole describe when the integration env is not set — keeps
 * `npm test` green on dev laptops that haven't run `supabase start`.
 */
const describeIntegration = INTEGRATION_READY ? describe : describe.skip;

/**
 * Skip individual cases that depend on Round 3 Stream γ landing.
 * Uses `it.skipIf` so the test row still appears in the reporter with a
 * reason ("skipped: ROUND3_GAMMA_DONE not set") instead of being silently
 * elided — closes the same "CI-green-but-zero-checks" failure-mode as H1.
 */
const itGamma = it.skipIf(!GAMMA_DONE);

function makeClient(jwt?: string): SupabaseClient {
  // Each test uses a fresh client so a prior session() doesn't leak across
  // auth contexts. We attach the JWT via Authorization header on every call
  // by configuring `global.headers` at client-create time.
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: jwt ? { headers: { Authorization: `Bearer ${jwt}` } } : undefined,
  });
}

/**
 * Minimal-valid row that satisfies the migration's CHECK constraints
 * (panelist_count >= 24, non-empty arms, regex on linked_proposal, etc).
 * panel_lead is intentionally left to the test to fill in — each role path
 * needs a different uuid.
 */
function seedRow(overrides: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    panel_id: `CP06-RLS-TEST-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    cp_series: 'CP-06',
    session_date: '2026-04-25',
    panelist_count: 24,
    water_hardness: 'soft',
    arms: [
      {
        arm_name: 'Control vs 0.15%',
        citrate_pct: 0.15,
        salt_offset_pct: 0,
        correct_responses: 10,
        total_panelists: 24,
        p_value: 0.12,
        verdict: 'PASS',
      },
    ],
    qda: { 'Control vs 0.15%': { heat: 6, salinity: 5, bitterness: 2, metallic: 0.4, sweet_creamy: 6.8, color_vividness: 8.7 } },
    hedonic: {
      'Control vs 0.15%': { mean_delta: -0.12, ci_lower: -0.42, ci_upper: 0.18, verdict: 'PASS' },
    },
    recommendation: 'ship_0_15',
    linked_proposal: 'CP-06-2026-04-25-citrate-overlay',
    ...overrides,
  };
}

/* ------------------------------------------------------------------------- */
/*  Decoded JWT helper — pull the `sub` claim to use as panel_lead /          */
/*  created_by, so the INSERT WITH CHECK self-signing predicate passes.       */
/* ------------------------------------------------------------------------- */

function decodeJwtSub(jwt: string | undefined): string | null {
  if (!jwt) return null;
  try {
    const payload = jwt.split('.')[1];
    const json = JSON.parse(
      Buffer.from(payload.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'),
    );
    return typeof json.sub === 'string' ? json.sub : null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------------- */
/*  Tests                                                                     */
/* ------------------------------------------------------------------------- */

describeIntegration('sensory_panel_results RLS — negative cases', () => {
  const createdIds: string[] = [];

  /**
   * Teardown uses service_role — the regular app has no DELETE policy
   * (5-year immutable audit trail per Thai FDA GMP 420), so we MUST bypass
   * RLS via the service key to clean up test rows.
   */
  afterAll(async () => {
    if (!SERVICE_KEY || createdIds.length === 0) return;
    const admin = createClient(URL as string, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    await admin.from('sensory_panel_results').delete().in('id', createdIds);
  });

  beforeAll(() => {
    // Fail loudly if the env is half-configured — silent misconfig is the
    // exact failure-mode test-cov-H1 was filed against.
    if (!SERVICE_KEY) {
      // eslint-disable-next-line no-console
      console.warn(
        '[sensory-panel-rls] SUPABASE_INTEGRATION_SERVICE_ROLE_KEY not set — ' +
          'afterAll teardown will leak test rows. Set it in CI.',
      );
    }
  });

  /* -------------------------------------------------------------------- */
  /*  (a) Anonymous INSERT → rejected (42501 / 403)                        */
  /* -------------------------------------------------------------------- */
  it('anonymous (no JWT) INSERT is rejected by RLS', async () => {
    const anon = makeClient(undefined);
    const { error } = await anon.from('sensory_panel_results').insert(seedRow());

    expect(error).not.toBeNull();
    // PostgREST surfaces RLS rejection as PGRST301 / status 401/403.
    // Postgres error code 42501 ("insufficient_privilege") may also appear
    // depending on the deployment; any non-null error is acceptable.
    expect(error?.code ?? '').toMatch(/42501|PGRST|^$/);
  });

  /* -------------------------------------------------------------------- */
  /*  (b) Authenticated user WITHOUT food_science → INSERT rejected        */
  /* -------------------------------------------------------------------- */
  it('authenticated user without food_science role cannot INSERT', async (ctx) => {
    if (!ANALYST_JWT) {
      ctx.skip();
      return;
    }
    const analyst = makeClient(ANALYST_JWT);
    const sub = decodeJwtSub(ANALYST_JWT);
    const { error } = await analyst.from('sensory_panel_results').insert(
      seedRow({ panel_lead: sub, created_by: sub }),
    );
    expect(error).not.toBeNull();
  });

  /* -------------------------------------------------------------------- */
  /*  (c) food_science INSERT accepted; subsequent DELETE rejected         */
  /*      (no DELETE policy exists — the 5-year audit trail is immutable). */
  /* -------------------------------------------------------------------- */
  it('food_science user can INSERT, but DELETE is rejected (immutable audit)', async (ctx) => {
    if (!FOOD_SCIENCE_JWT) {
      ctx.skip();
      return;
    }
    const fs = makeClient(FOOD_SCIENCE_JWT);
    const sub = decodeJwtSub(FOOD_SCIENCE_JWT);
    expect(sub).not.toBeNull();

    const { data: inserted, error: insertErr } = await fs
      .from('sensory_panel_results')
      .insert(seedRow({ panel_lead: sub, created_by: sub }))
      .select('id')
      .single();

    expect(insertErr).toBeNull();
    expect(inserted?.id).toBeTruthy();
    if (inserted?.id) createdIds.push(inserted.id as string);

    // Attempt DELETE — must fail (no DELETE policy defined).
    const { error: deleteErr } = await fs
      .from('sensory_panel_results')
      .delete()
      .eq('id', inserted?.id);
    // PostgREST returns either an explicit error or a 0-row response with an
    // error object depending on version — both count as "DELETE rejected".
    expect(deleteErr).not.toBeNull();
  });

  /* -------------------------------------------------------------------- */
  /*  (d) admin also cannot DELETE — there is no DELETE policy for ANY     */
  /*      role. Purge must flow through service_role + retention job.      */
  /* -------------------------------------------------------------------- */
  it('admin role DELETE is also rejected — no DELETE policy exists for any role', async (ctx) => {
    if (!ADMIN_JWT || !FOOD_SCIENCE_JWT) {
      ctx.skip();
      return;
    }
    // First insert a row as food_science so there is something to target.
    const fs = makeClient(FOOD_SCIENCE_JWT);
    const sub = decodeJwtSub(FOOD_SCIENCE_JWT);
    const { data: inserted } = await fs
      .from('sensory_panel_results')
      .insert(seedRow({ panel_lead: sub, created_by: sub }))
      .select('id')
      .single();
    if (inserted?.id) createdIds.push(inserted.id as string);

    const admin = makeClient(ADMIN_JWT);
    const { error } = await admin
      .from('sensory_panel_results')
      .delete()
      .eq('id', inserted?.id);
    expect(error).not.toBeNull();
  });

  /* -------------------------------------------------------------------- */
  /*  (e) CHECK constraint: arms[0].panelist_count = 23 → rejected         */
  /*      FORWARD-LOOKING — Stream γ adds this constraint.                 */
  /* -------------------------------------------------------------------- */
  itGamma('INSERT with arms[0].panelist_count = 23 is rejected by CHECK constraint', async (ctx) => {
    if (!FOOD_SCIENCE_JWT) {
      ctx.skip();
      return;
    }
    const fs = makeClient(FOOD_SCIENCE_JWT);
    const sub = decodeJwtSub(FOOD_SCIENCE_JWT);
    const row = seedRow({ panel_lead: sub, created_by: sub });
    // Corrupt the arms blob — Stream γ adds a jsonb_path CHECK that rejects
    // any arm with total_panelists / panelist_count < 24.
    (row.arms as Array<Record<string, unknown>>)[0].total_panelists = 23;
    (row.arms as Array<Record<string, unknown>>)[0].panelist_count = 23;

    const { error } = await fs.from('sensory_panel_results').insert(row);
    expect(error).not.toBeNull();
    // Postgres CHECK violation → SQLSTATE 23514.
    expect(error?.code ?? '').toMatch(/23514|PGRST/);
  });

  /* -------------------------------------------------------------------- */
  /*  (f) UPDATE on a row with production_binding = true → rejected        */
  /*      FORWARD-LOOKING — Stream γ adds the WITH CHECK freeze.           */
  /* -------------------------------------------------------------------- */
  itGamma('UPDATE on production_binding=true row is rejected (freeze policy)', async (ctx) => {
    if (!FOOD_SCIENCE_JWT || !SERVICE_KEY) {
      ctx.skip();
      return;
    }
    // Seed a row and use service_role to flip all 5 signoffs in one shot
    // (the app flow would require 5 separate elevated users; for the test
    // harness we take the shortcut of bypassing RLS to set the state).
    const admin = createClient(URL as string, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const sub = decodeJwtSub(FOOD_SCIENCE_JWT);
    const { data: inserted } = await admin
      .from('sensory_panel_results')
      .insert(
        seedRow({
          panel_lead: sub,
          created_by: sub,
          signoff_rd_lead: true,
          signoff_panel_lead: true,
          signoff_qa: true,
          signoff_food_safety: true,
          signoff_gm: true,
        }),
      )
      .select('id, production_binding')
      .single();
    expect(inserted?.production_binding).toBe(true);
    if (inserted?.id) createdIds.push(inserted.id as string);

    // Now attempt an app-level UPDATE — must be frozen out by the RLS
    // USING-clause gate that blocks any update against production_binding=true.
    const fs = makeClient(FOOD_SCIENCE_JWT);
    const { error, data } = await fs
      .from('sensory_panel_results')
      .update({ recommendation: 'reformulate' })
      .eq('id', inserted?.id)
      .select('id');

    // Either an explicit error OR a zero-row update counts as "frozen".
    const frozen = error !== null || (Array.isArray(data) && data.length === 0);
    expect(frozen).toBe(true);
  });
});
