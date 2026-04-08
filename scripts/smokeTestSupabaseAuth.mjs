import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { createClient } from '@supabase/supabase-js';

import {
  buildPilotAuthSmokePersonas,
  DEFAULT_BRANCH_SITE_CODE,
  DEFAULT_GOVERNANCE_SITE_CODE,
  DEFAULT_MARKET_SCOPE,
} from './lib/pilotAuthPersonas.mjs';

loadEnv();

const projectUrl = process.env.SUPABASE_PROJECT_URL?.trim()
  || process.env.VITE_SUPABASE_URL?.trim()
  || null;
const publicKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  || process.env.VITE_SUPABASE_ANON_KEY?.trim()
  || null;
const adminKey = process.env.SUPABASE_SECRET_KEY?.trim()
  || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  || null;
const bootstrapPassword = process.env.SUPABASE_BOOTSTRAP_USER_PASSWORD?.trim() || null;
const siteCode = process.env.SUPABASE_BOOTSTRAP_SITE_CODE?.trim() || DEFAULT_BRANCH_SITE_CODE;
const governanceSiteCode = process.env.SUPABASE_SMOKE_GOVERNANCE_SITE_CODE?.trim()
  || process.env.SUPABASE_BOOTSTRAP_GOVERNANCE_SITE_CODE?.trim()
  || DEFAULT_GOVERNANCE_SITE_CODE;
const marketScope = process.env.SUPABASE_BOOTSTRAP_MARKET_SCOPE?.trim() || DEFAULT_MARKET_SCOPE;
const otherSiteCode = process.env.SUPABASE_SMOKE_OTHER_SITE_CODE?.trim() || 'BKK-RAMA9-02';
const smokeRunCode = Date.now().toString(36);
const smokePackageFamilyCode = `PF-AUTH-SMOKE-${smokeRunCode}`.toUpperCase();
const smokeRuntimeKey = `auth-smoke-${smokeRunCode}`;
const smokeHomeBatchCode = `AUTH-SMOKE-HOME-${smokeRunCode}`.toUpperCase();
const smokeOtherBatchCode = `AUTH-SMOKE-OTHER-${smokeRunCode}`.toUpperCase();
const smokeHomeActiveOverrideCode = `AUTH-SMOKE-HOME-ACTIVE-${smokeRunCode}`.toUpperCase();
const smokeHomeDraftOverrideCode = `AUTH-SMOKE-HOME-DRAFT-${smokeRunCode}`.toUpperCase();
const smokeOtherActiveOverrideCode = `AUTH-SMOKE-OTHER-ACTIVE-${smokeRunCode}`.toUpperCase();
const smokeHomeTrainingVerificationCode = `AUTH-SMOKE-TV-HOME-${smokeRunCode}`.toUpperCase();
const smokeOtherTrainingVerificationCode = `AUTH-SMOKE-TV-OTHER-${smokeRunCode}`.toUpperCase();
const smokeHomeStationCertificationCode = `AUTH-SMOKE-SC-HOME-${smokeRunCode}`.toUpperCase();
const smokeOtherStationCertificationCode = `AUTH-SMOKE-SC-OTHER-${smokeRunCode}`.toUpperCase();
const smokeHomeDispatchOrderReference = `AUTH-SMOKE-ORDER-HOME-${smokeRunCode}`.toUpperCase();
const smokeOtherDispatchOrderReference = `AUTH-SMOKE-ORDER-OTHER-${smokeRunCode}`.toUpperCase();
const smokeStationCode = 'CURRY-LINE-01';
const smokeOtherStationCode = 'PACK-LINE-02';
const smokeHomeOperatorEmployeeCode = 'EMP-BR-1001';
const smokeOtherOperatorEmployeeCode = 'EMP-OTHER-1002';

function readArgValue(flagName) {
  const exactIndex = process.argv.findIndex((argument) => argument === flagName);
  if (exactIndex >= 0) {
    return process.argv[exactIndex + 1]?.trim() || null;
  }

  const prefix = `${flagName}=`;
  const inlineArgument = process.argv.find((argument) => argument.startsWith(prefix));
  if (inlineArgument) {
    return inlineArgument.slice(prefix.length).trim() || null;
  }

  return null;
}

const authSmokeReportPath = readArgValue('--report-file')
  || process.env.SUPABASE_AUTH_SMOKE_REPORT_PATH?.trim()
  || null;
const shouldPrintJsonSummary = process.argv.includes('--report-json');

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!projectUrl) {
  fail('Missing SUPABASE_PROJECT_URL or VITE_SUPABASE_URL in the environment.');
}

if (!publicKey) {
  fail('Missing VITE_SUPABASE_PUBLISHABLE_KEY or VITE_SUPABASE_ANON_KEY in the environment.');
}

if (!bootstrapPassword) {
  fail('Missing SUPABASE_BOOTSTRAP_USER_PASSWORD in the environment.');
}

const personas = buildPilotAuthSmokePersonas({
  branchSiteCode: siteCode,
  governanceSiteCode,
  marketScope,
});

function normalizeStringList(value) {
  if (Array.isArray(value)) {
    return [...new Set(value.map((entry) => String(entry).trim()).filter((entry) => entry.length > 0))].sort();
  }

  if (typeof value === 'string') {
    try {
      return normalizeStringList(JSON.parse(value));
    } catch {
      return normalizeStringList(value.split(','));
    }
  }

  if (value === null || value === undefined) {
    return [];
  }

  throw new Error(`Expected a string list, received ${typeof value}`);
}

function createPublicClient() {
  return createClient(projectUrl, publicKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

function createAdminClient() {
  if (!adminKey) {
    return null;
  }

  return createClient(projectUrl, adminKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

async function callRpc(client, fn, args = {}) {
  const { data, error } = await client.rpc(fn, args);
  if (error) {
    throw new Error(`${fn}: ${error.message}`);
  }

  return data;
}

function assertStringListEqual(label, actual, expected) {
  assert.deepEqual(normalizeStringList(actual), normalizeStringList(expected), label);
}

async function countVisibleRows(client, table, filters = {}) {
  let query = client.from(table).select('id', { count: 'exact', head: true });

  for (const [column, value] of Object.entries(filters)) {
    query = query.eq(column, value);
  }

  const { count, error } = await query;
  if (error) {
    throw new Error(`${table} visibility probe: ${error.message}`);
  }

  return count ?? 0;
}

async function insertSingleOrFail(adminClient, table, payload, columns = 'id') {
  const { data, error } = await adminClient.from(table).insert(payload).select(columns).single();
  if (error) {
    throw new Error(`${table} insert: ${error.message}`);
  }

  return data;
}

async function insertManyOrFail(adminClient, table, payloads, columns = 'id') {
  const { data, error } = await adminClient.from(table).insert(payloads).select(columns);
  if (error) {
    throw new Error(`${table} insert: ${error.message}`);
  }

  return data ?? [];
}

async function deleteRowsOrFail(adminClient, table, column, values) {
  if (!adminClient || values.length === 0) {
    return;
  }

  const { error } = await adminClient.from(table).delete().in(column, values);
  if (error) {
    throw new Error(`${table} cleanup: ${error.message}`);
  }
}

async function writeAuthSmokeSummary(summary) {
  if (!authSmokeReportPath) {
    return null;
  }

  const resolvedPath = resolve(authSmokeReportPath);
  await mkdir(dirname(resolvedPath), { recursive: true });
  await writeFile(resolvedPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
  return resolvedPath;
}

async function seedRlsProbeFixtures(adminClient) {
  const family = await insertSingleOrFail(adminClient, 'package_families', {
    family_code: smokePackageFamilyCode,
    canonical_name: `Auth Smoke ${smokeRunCode}`,
    domain_type: 'auth_smoke',
    owner_role: 'qa_release',
  }, 'id, family_code');

  const packageRow = await insertSingleOrFail(adminClient, 'knowledge_packages', {
    family_id: family.id,
    version_label: `v-${smokeRunCode}`,
    title: `Auth Smoke Package ${smokeRunCode}`,
    objective: 'Temporary package for auth RLS smoke rehearsal',
    source_channel: 'human_authored',
    package_status: 'in_review',
    risk_level: 'low',
    change_summary: 'Temporary auth RLS smoke rehearsal fixture',
    created_by: 'auth-smoke',
    human_owner: 'qa_release',
  }, 'id');

  await insertManyOrFail(adminClient, 'review_tasks', [
    { package_id: packageRow.id, stage: 'auth_smoke', review_role: 'knowledge_curator' },
    { package_id: packageRow.id, stage: 'auth_smoke', review_role: 'food_science' },
    { package_id: packageRow.id, stage: 'auth_smoke', review_role: 'operations' },
    { package_id: packageRow.id, stage: 'auth_smoke', review_role: 'finance' },
    { package_id: packageRow.id, stage: 'auth_smoke', review_role: 'qa_release' },
    { package_id: packageRow.id, stage: 'auth_smoke', review_role: 'executive_owner' },
  ], 'id');

  const releaseProjection = await insertSingleOrFail(adminClient, 'release_projections', {
    package_id: packageRow.id,
    runtime_key: smokeRuntimeKey,
    bundle_type: 'auth_smoke_bundle',
    projection_scope: 'runtime_manual',
    bundle_snapshot: { smoke: true, runCode: smokeRunCode },
    release_status: 'active',
    released_by: 'auth-smoke',
    released_at: new Date().toISOString(),
  }, 'id');

  const batches = await insertManyOrFail(adminClient, 'production_batches', [
    {
      batch_code: smokeHomeBatchCode,
      runtime_key: smokeRuntimeKey,
      release_projection_id: releaseProjection.id,
      package_id: packageRow.id,
      stage_type: 'smoke_home',
      site_code: siteCode,
      operator_id: 'auth-smoke',
      process_state: 'in_process',
      notes: 'Temporary auth smoke home-site batch',
    },
    {
      batch_code: smokeOtherBatchCode,
      runtime_key: smokeRuntimeKey,
      release_projection_id: releaseProjection.id,
      package_id: packageRow.id,
      stage_type: 'smoke_other',
      site_code: otherSiteCode,
      operator_id: 'auth-smoke',
      process_state: 'in_process',
      notes: 'Temporary auth smoke other-site batch',
    },
  ], 'id, batch_code, site_code');

  const effectiveUntil = new Date(Date.now() + (60 * 60 * 1000)).toISOString();
  const overrides = await insertManyOrFail(adminClient, 'operational_override_requests', [
    {
      override_code: smokeHomeActiveOverrideCode,
      site_code: siteCode,
      runtime_key: smokeRuntimeKey,
      package_id: packageRow.id,
      request_type: 'dispatch_window',
      title: 'Auth smoke active override home',
      requested_by: 'auth-smoke',
      request_status: 'active',
      effective_until: effectiveUntil,
    },
    {
      override_code: smokeHomeDraftOverrideCode,
      site_code: siteCode,
      runtime_key: smokeRuntimeKey,
      package_id: packageRow.id,
      request_type: 'station_buffer',
      title: 'Auth smoke draft override home',
      requested_by: 'auth-smoke',
      request_status: 'draft',
      effective_until: effectiveUntil,
    },
    {
      override_code: smokeOtherActiveOverrideCode,
      site_code: otherSiteCode,
      runtime_key: smokeRuntimeKey,
      package_id: packageRow.id,
      request_type: 'dispatch_window',
      title: 'Auth smoke active override other',
      requested_by: 'auth-smoke',
      request_status: 'active',
      effective_until: effectiveUntil,
    },
  ], 'id, override_code');

  const trainingVerifications = await insertManyOrFail(adminClient, 'training_verifications', [
    {
      verification_code: smokeHomeTrainingVerificationCode,
      operator_employee_code: smokeHomeOperatorEmployeeCode,
      site_code: siteCode,
      station_code: smokeStationCode,
      runtime_key: smokeRuntimeKey,
      release_projection_id: releaseProjection.id,
      training_step: 'check_it',
      verification_status: 'passed',
      quiz_score: 96,
      target_score: 90,
      verified_by: 'auth-smoke',
      verified_at: new Date().toISOString(),
    },
    {
      verification_code: smokeOtherTrainingVerificationCode,
      operator_employee_code: smokeOtherOperatorEmployeeCode,
      site_code: otherSiteCode,
      station_code: smokeOtherStationCode,
      runtime_key: smokeRuntimeKey,
      release_projection_id: releaseProjection.id,
      training_step: 'check_it',
      verification_status: 'passed',
      quiz_score: 94,
      target_score: 90,
      verified_by: 'auth-smoke',
      verified_at: new Date().toISOString(),
    },
  ], 'id, verification_code');

  const stationCertifications = await insertManyOrFail(adminClient, 'station_certifications', [
    {
      certification_code: smokeHomeStationCertificationCode,
      operator_employee_code: smokeHomeOperatorEmployeeCode,
      site_code: siteCode,
      station_code: smokeStationCode,
      runtime_key: smokeRuntimeKey,
      release_projection_id: releaseProjection.id,
      certification_status: 'active',
      issued_by: 'auth-smoke',
      issued_at: new Date().toISOString(),
    },
    {
      certification_code: smokeOtherStationCertificationCode,
      operator_employee_code: smokeOtherOperatorEmployeeCode,
      site_code: otherSiteCode,
      station_code: smokeOtherStationCode,
      runtime_key: smokeRuntimeKey,
      release_projection_id: releaseProjection.id,
      certification_status: 'active',
      issued_by: 'auth-smoke',
      issued_at: new Date().toISOString(),
    },
  ], 'id, certification_code');

  const dispatchEvents = await insertManyOrFail(adminClient, 'dispatch_handover_events', [
    {
      order_reference: smokeHomeDispatchOrderReference,
      site_code: siteCode,
      menu_key: 'smoke-menu-home',
      runtime_key: smokeRuntimeKey,
      batch_id: batches.find((row) => row.batch_code === smokeHomeBatchCode)?.id,
      release_projection_id: releaseProjection.id,
      handover_status: 'handed_over',
      seal_check: 'pass',
      recorded_by: 'auth-smoke',
    },
    {
      order_reference: smokeOtherDispatchOrderReference,
      site_code: otherSiteCode,
      menu_key: 'smoke-menu-other',
      runtime_key: smokeRuntimeKey,
      batch_id: batches.find((row) => row.batch_code === smokeOtherBatchCode)?.id,
      release_projection_id: releaseProjection.id,
      handover_status: 'handed_over',
      seal_check: 'pass',
      recorded_by: 'auth-smoke',
    },
  ], 'id, order_reference');

  return {
    familyId: family.id,
    packageId: packageRow.id,
    homeBatchId: batches.find((row) => row.batch_code === smokeHomeBatchCode)?.id ?? null,
    otherBatchId: batches.find((row) => row.batch_code === smokeOtherBatchCode)?.id ?? null,
    homeActiveOverrideId: overrides.find((row) => row.override_code === smokeHomeActiveOverrideCode)?.id ?? null,
    homeDraftOverrideId: overrides.find((row) => row.override_code === smokeHomeDraftOverrideCode)?.id ?? null,
    otherActiveOverrideId: overrides.find((row) => row.override_code === smokeOtherActiveOverrideCode)?.id ?? null,
    homeTrainingVerificationId: trainingVerifications.find((row) => row.verification_code === smokeHomeTrainingVerificationCode)?.id ?? null,
    otherTrainingVerificationId: trainingVerifications.find((row) => row.verification_code === smokeOtherTrainingVerificationCode)?.id ?? null,
    homeStationCertificationId: stationCertifications.find((row) => row.certification_code === smokeHomeStationCertificationCode)?.id ?? null,
    otherStationCertificationId: stationCertifications.find((row) => row.certification_code === smokeOtherStationCertificationCode)?.id ?? null,
    homeDispatchEventId: dispatchEvents.find((row) => row.order_reference === smokeHomeDispatchOrderReference)?.id ?? null,
    otherDispatchEventId: dispatchEvents.find((row) => row.order_reference === smokeOtherDispatchOrderReference)?.id ?? null,
  };
}

async function cleanupRlsProbeFixtures(adminClient, fixtureIds) {
  if (!adminClient || !fixtureIds) {
    return;
  }

  await deleteRowsOrFail(adminClient, 'dispatch_handover_events', 'order_reference', [
    smokeHomeDispatchOrderReference,
    smokeOtherDispatchOrderReference,
  ]);
  await deleteRowsOrFail(adminClient, 'station_certifications', 'certification_code', [
    smokeHomeStationCertificationCode,
    smokeOtherStationCertificationCode,
  ]);
  await deleteRowsOrFail(adminClient, 'training_verifications', 'verification_code', [
    smokeHomeTrainingVerificationCode,
    smokeOtherTrainingVerificationCode,
  ]);
  await deleteRowsOrFail(adminClient, 'operational_override_requests', 'override_code', [
    smokeHomeActiveOverrideCode,
    smokeHomeDraftOverrideCode,
    smokeOtherActiveOverrideCode,
  ]);
  await deleteRowsOrFail(adminClient, 'production_batches', 'batch_code', [smokeHomeBatchCode, smokeOtherBatchCode]);

  if (fixtureIds.packageId) {
    await deleteRowsOrFail(adminClient, 'knowledge_packages', 'id', [fixtureIds.packageId]);
  }

  if (fixtureIds.familyId) {
    await deleteRowsOrFail(adminClient, 'package_families', 'id', [fixtureIds.familyId]);
  }
}

async function runPersonaRlsRehearsal(client, persona, fixtures) {
  const [
    visibleKnowledgePackages,
    visibleReviewTasks,
    visibleHomeBatch,
    visibleOtherBatch,
    visibleHomeActiveOverride,
    visibleHomeDraftOverride,
    visibleOtherActiveOverride,
    visibleHomeTrainingVerification,
    visibleOtherTrainingVerification,
    visibleHomeStationCertification,
    visibleOtherStationCertification,
    visibleHomeDispatchEvent,
    visibleOtherDispatchEvent,
  ] = await Promise.all([
    countVisibleRows(client, 'knowledge_packages', { id: fixtures.packageId }),
    countVisibleRows(client, 'review_tasks', { package_id: fixtures.packageId }),
    countVisibleRows(client, 'production_batches', { id: fixtures.homeBatchId }),
    countVisibleRows(client, 'production_batches', { id: fixtures.otherBatchId }),
    countVisibleRows(client, 'operational_override_requests', { id: fixtures.homeActiveOverrideId }),
    countVisibleRows(client, 'operational_override_requests', { id: fixtures.homeDraftOverrideId }),
    countVisibleRows(client, 'operational_override_requests', { id: fixtures.otherActiveOverrideId }),
    countVisibleRows(client, 'training_verifications', { id: fixtures.homeTrainingVerificationId }),
    countVisibleRows(client, 'training_verifications', { id: fixtures.otherTrainingVerificationId }),
    countVisibleRows(client, 'station_certifications', { id: fixtures.homeStationCertificationId }),
    countVisibleRows(client, 'station_certifications', { id: fixtures.otherStationCertificationId }),
    countVisibleRows(client, 'dispatch_handover_events', { id: fixtures.homeDispatchEventId }),
    countVisibleRows(client, 'dispatch_handover_events', { id: fixtures.otherDispatchEventId }),
  ]);

  assert.equal(
    visibleKnowledgePackages,
    persona.checks.rlsVisibility.knowledgePackageCount,
    `${persona.label} knowledge_packages RLS visibility`,
  );
  assert.equal(
    visibleReviewTasks,
    persona.checks.rlsVisibility.reviewTaskCount,
    `${persona.label} review_tasks RLS visibility`,
  );
  assert.equal(
    visibleHomeBatch,
    persona.checks.rlsVisibility.homeBatchCount,
    `${persona.label} production_batches(home) RLS visibility`,
  );
  assert.equal(
    visibleOtherBatch,
    persona.checks.rlsVisibility.otherBatchCount,
    `${persona.label} production_batches(other) RLS visibility`,
  );
  assert.equal(
    visibleHomeActiveOverride,
    persona.checks.rlsVisibility.homeActiveOverrideCount,
    `${persona.label} operational_override_requests(home active) RLS visibility`,
  );
  assert.equal(
    visibleHomeDraftOverride,
    persona.checks.rlsVisibility.homeDraftOverrideCount,
    `${persona.label} operational_override_requests(home draft) RLS visibility`,
  );
  assert.equal(
    visibleOtherActiveOverride,
    persona.checks.rlsVisibility.otherActiveOverrideCount,
    `${persona.label} operational_override_requests(other active) RLS visibility`,
  );
  assert.equal(
    visibleHomeTrainingVerification,
    persona.checks.rlsVisibility.homeTrainingVerificationCount,
    `${persona.label} training_verifications(home) RLS visibility`,
  );
  assert.equal(
    visibleOtherTrainingVerification,
    persona.checks.rlsVisibility.otherTrainingVerificationCount,
    `${persona.label} training_verifications(other) RLS visibility`,
  );
  assert.equal(
    visibleHomeStationCertification,
    persona.checks.rlsVisibility.homeStationCertificationCount,
    `${persona.label} station_certifications(home) RLS visibility`,
  );
  assert.equal(
    visibleOtherStationCertification,
    persona.checks.rlsVisibility.otherStationCertificationCount,
    `${persona.label} station_certifications(other) RLS visibility`,
  );
  assert.equal(
    visibleHomeDispatchEvent,
    persona.checks.rlsVisibility.homeDispatchEventCount,
    `${persona.label} dispatch_handover_events(home) RLS visibility`,
  );
  assert.equal(
    visibleOtherDispatchEvent,
    persona.checks.rlsVisibility.otherDispatchEventCount,
    `${persona.label} dispatch_handover_events(other) RLS visibility`,
  );

  return {
    knowledgePackageCount: visibleKnowledgePackages,
    reviewTaskCount: visibleReviewTasks,
    homeBatchCount: visibleHomeBatch,
    otherBatchCount: visibleOtherBatch,
    homeActiveOverrideCount: visibleHomeActiveOverride,
    homeDraftOverrideCount: visibleHomeDraftOverride,
    otherActiveOverrideCount: visibleOtherActiveOverride,
    homeTrainingVerificationCount: visibleHomeTrainingVerification,
    otherTrainingVerificationCount: visibleOtherTrainingVerification,
    homeStationCertificationCount: visibleHomeStationCertification,
    otherStationCertificationCount: visibleOtherStationCertification,
    homeDispatchEventCount: visibleHomeDispatchEvent,
    otherDispatchEventCount: visibleOtherDispatchEvent,
  };
}

async function runPersonaSmoke(persona, fixtures) {
  const client = createPublicClient();
  console.log(`Checking ${persona.label} <${persona.email}>`);

  const signInResult = await client.auth.signInWithPassword({
    email: persona.email,
    password: bootstrapPassword,
  });

  if (signInResult.error) {
    throw new Error(`signInWithPassword: ${signInResult.error.message}`);
  }

  const session = signInResult.data.session;
  const user = signInResult.data.user ?? session?.user;

  if (!session || !user) {
    throw new Error('Expected an authenticated Supabase session after sign-in.');
  }

  const appMetadata = user.app_metadata ?? {};
  assertStringListEqual(`${persona.label} app_metadata.roles`, appMetadata.roles ?? [], persona.claims.roles);
  assertStringListEqual(
    `${persona.label} app_metadata.workspace_audiences`,
    appMetadata.workspace_audiences ?? [],
    persona.claims.workspaceAudiences,
  );
  assertStringListEqual(`${persona.label} app_metadata.site_codes`, appMetadata.site_codes ?? [], persona.claims.siteCodes);
  assertStringListEqual(`${persona.label} app_metadata.capabilities`, appMetadata.capabilities ?? [], persona.claims.capabilities);
  assertStringListEqual(`${persona.label} app_metadata.market_scopes`, appMetadata.market_scopes ?? [], persona.claims.marketScopes);
  assert.equal(appMetadata.employee_code ?? null, persona.claims.employeeCode, `${persona.label} app_metadata.employee_code`);

  const [
    roles,
    workspaceAudiences,
    siteCodes,
    capabilities,
    marketScopes,
    employeeCode,
    actor,
    releaseAuthority,
    highRiskReleaseAuthority,
    batchDispositionHome,
    batchDispositionOther,
    requestOperationalOverrideHome,
    requestOperationalOverrideOther,
    approveOperationalOverrideHome,
    approveOperationalOverrideOther,
    trainingVerificationHome,
    trainingVerificationOther,
    stationCertificationHome,
    stationCertificationOther,
    dispatchHome,
    dispatchOther,
    sensoryHome,
    sensoryOther,
    environmentalHome,
    environmentalOther,
    capaHome,
    capaOther,
    vendorApproval,
    supplierCoa,
    digitalLabels,
    reviewKnowledgeCurator,
    reviewFoodScience,
    reviewOperations,
    reviewFinance,
    reviewQaRelease,
    reviewExecutiveOwner,
  ] = await Promise.all([
    callRpc(client, 'current_app_roles'),
    callRpc(client, 'current_workspace_audiences'),
    callRpc(client, 'current_site_codes'),
    callRpc(client, 'current_capabilities'),
    callRpc(client, 'current_market_scopes'),
    callRpc(client, 'current_employee_code'),
    callRpc(client, 'resolve_actor', { p_fallback: 'supabase-smoke' }),
    callRpc(client, 'is_release_authority'),
    callRpc(client, 'is_high_risk_release_authority'),
    callRpc(client, 'can_manage_batch_disposition_for_site', { p_site_code: siteCode }),
    callRpc(client, 'can_manage_batch_disposition_for_site', { p_site_code: otherSiteCode }),
    callRpc(client, 'can_request_operational_override_for_site', { p_site_code: siteCode }),
    callRpc(client, 'can_request_operational_override_for_site', { p_site_code: otherSiteCode }),
    callRpc(client, 'can_approve_operational_override_for_site', { p_site_code: siteCode }),
    callRpc(client, 'can_approve_operational_override_for_site', { p_site_code: otherSiteCode }),
    callRpc(client, 'can_manage_training_verification_for_site', { p_site_code: siteCode }),
    callRpc(client, 'can_manage_training_verification_for_site', { p_site_code: otherSiteCode }),
    callRpc(client, 'can_manage_station_certification_for_site', { p_site_code: siteCode }),
    callRpc(client, 'can_manage_station_certification_for_site', { p_site_code: otherSiteCode }),
    callRpc(client, 'can_record_dispatch_handover_for_site', { p_site_code: siteCode }),
    callRpc(client, 'can_record_dispatch_handover_for_site', { p_site_code: otherSiteCode }),
    callRpc(client, 'can_record_sensory_session_for_site', { p_site_code: siteCode }),
    callRpc(client, 'can_record_sensory_session_for_site', { p_site_code: otherSiteCode }),
    callRpc(client, 'can_record_environmental_check_for_site', { p_site_code: siteCode }),
    callRpc(client, 'can_record_environmental_check_for_site', { p_site_code: otherSiteCode }),
    callRpc(client, 'can_manage_capa_for_site', { p_site_code: siteCode }),
    callRpc(client, 'can_manage_capa_for_site', { p_site_code: otherSiteCode }),
    callRpc(client, 'can_manage_vendor_approval'),
    callRpc(client, 'can_verify_supplier_coa'),
    callRpc(client, 'can_manage_digital_labels'),
    callRpc(client, 'can_review_task_role', { p_review_role: 'knowledge_curator' }),
    callRpc(client, 'can_review_task_role', { p_review_role: 'food_science' }),
    callRpc(client, 'can_review_task_role', { p_review_role: 'operations' }),
    callRpc(client, 'can_review_task_role', { p_review_role: 'finance' }),
    callRpc(client, 'can_review_task_role', { p_review_role: 'qa_release' }),
    callRpc(client, 'can_review_task_role', { p_review_role: 'executive_owner' }),
  ]);

  assertStringListEqual(`${persona.label} current_app_roles()`, roles, persona.claims.roles);
  assertStringListEqual(`${persona.label} current_workspace_audiences()`, workspaceAudiences, persona.claims.workspaceAudiences);
  assertStringListEqual(`${persona.label} current_site_codes()`, siteCodes, persona.claims.siteCodes);
  assertStringListEqual(`${persona.label} current_capabilities()`, capabilities, persona.claims.capabilities);
  assertStringListEqual(`${persona.label} current_market_scopes()`, marketScopes, persona.claims.marketScopes);
  assert.equal(employeeCode ?? null, persona.claims.employeeCode, `${persona.label} current_employee_code()`);
  assert.equal(actor, persona.email, `${persona.label} resolve_actor()`);
  assert.equal(releaseAuthority, persona.checks.releaseAuthority, `${persona.label} is_release_authority()`);
  assert.equal(
    highRiskReleaseAuthority,
    persona.checks.highRiskReleaseAuthority,
    `${persona.label} is_high_risk_release_authority()`,
  );
  assert.equal(
    batchDispositionHome,
    persona.checks.batchDispositionHome,
    `${persona.label} can_manage_batch_disposition_for_site(home)`,
  );
  assert.equal(
    batchDispositionOther,
    persona.checks.batchDispositionOther,
    `${persona.label} can_manage_batch_disposition_for_site(other)`,
  );
  assert.equal(
    requestOperationalOverrideHome,
    persona.checks.requestOperationalOverrideHome,
    `${persona.label} can_request_operational_override_for_site(home)`,
  );
  assert.equal(
    requestOperationalOverrideOther,
    persona.checks.requestOperationalOverrideOther,
    `${persona.label} can_request_operational_override_for_site(other)`,
  );
  assert.equal(
    approveOperationalOverrideHome,
    persona.checks.approveOperationalOverrideHome,
    `${persona.label} can_approve_operational_override_for_site(home)`,
  );
  assert.equal(
    approveOperationalOverrideOther,
    persona.checks.approveOperationalOverrideOther,
    `${persona.label} can_approve_operational_override_for_site(other)`,
  );
  assert.equal(
    trainingVerificationHome,
    persona.checks.trainingVerificationHome,
    `${persona.label} can_manage_training_verification_for_site(home)`,
  );
  assert.equal(
    trainingVerificationOther,
    persona.checks.trainingVerificationOther,
    `${persona.label} can_manage_training_verification_for_site(other)`,
  );
  assert.equal(
    stationCertificationHome,
    persona.checks.stationCertificationHome,
    `${persona.label} can_manage_station_certification_for_site(home)`,
  );
  assert.equal(
    stationCertificationOther,
    persona.checks.stationCertificationOther,
    `${persona.label} can_manage_station_certification_for_site(other)`,
  );
  assert.equal(dispatchHome, persona.checks.dispatchHome, `${persona.label} can_record_dispatch_handover_for_site(home)`);
  assert.equal(dispatchOther, persona.checks.dispatchOther, `${persona.label} can_record_dispatch_handover_for_site(other)`);
  assert.equal(sensoryHome, persona.checks.sensoryHome, `${persona.label} can_record_sensory_session_for_site(home)`);
  assert.equal(sensoryOther, persona.checks.sensoryOther, `${persona.label} can_record_sensory_session_for_site(other)`);
  assert.equal(
    environmentalHome,
    persona.checks.environmentalHome,
    `${persona.label} can_record_environmental_check_for_site(home)`,
  );
  assert.equal(
    environmentalOther,
    persona.checks.environmentalOther,
    `${persona.label} can_record_environmental_check_for_site(other)`,
  );
  assert.equal(capaHome, persona.checks.capaHome, `${persona.label} can_manage_capa_for_site(home)`);
  assert.equal(capaOther, persona.checks.capaOther, `${persona.label} can_manage_capa_for_site(other)`);
  assert.equal(vendorApproval, persona.checks.vendorApproval, `${persona.label} can_manage_vendor_approval()`);
  assert.equal(supplierCoa, persona.checks.supplierCoa, `${persona.label} can_verify_supplier_coa()`);
  assert.equal(digitalLabels, persona.checks.digitalLabels, `${persona.label} can_manage_digital_labels()`);
  assert.equal(
    reviewKnowledgeCurator,
    persona.checks.reviewRoles.knowledge_curator,
    `${persona.label} can_review_task_role(knowledge_curator)`,
  );
  assert.equal(
    reviewFoodScience,
    persona.checks.reviewRoles.food_science,
    `${persona.label} can_review_task_role(food_science)`,
  );
  assert.equal(
    reviewOperations,
    persona.checks.reviewRoles.operations,
    `${persona.label} can_review_task_role(operations)`,
  );
  assert.equal(
    reviewFinance,
    persona.checks.reviewRoles.finance,
    `${persona.label} can_review_task_role(finance)`,
  );
  assert.equal(
    reviewQaRelease,
    persona.checks.reviewRoles.qa_release,
    `${persona.label} can_review_task_role(qa_release)`,
  );
  assert.equal(
    reviewExecutiveOwner,
    persona.checks.reviewRoles.executive_owner,
    `${persona.label} can_review_task_role(executive_owner)`,
  );

  const rlsRehearsalSummary = fixtures ? await runPersonaRlsRehearsal(client, persona, fixtures) : null;

  const releaseProjectionProbe = await client
    .from('release_projections')
    .select('id', { count: 'exact', head: true });

  if (releaseProjectionProbe.error) {
    throw new Error(`release_projections probe: ${releaseProjectionProbe.error.message}`);
  }

  console.log(
    `OK ${persona.label}: releaseAuthority=${String(releaseAuthority)}, batchDispositionHome=${String(batchDispositionHome)}, dispatchHome=${String(dispatchHome)}, visibleReleaseProjections=${releaseProjectionProbe.count ?? 0}`,
  );

  await client.auth.signOut();

  return {
    key: persona.key,
    label: persona.label,
    email: persona.email,
    releaseAuthority,
    highRiskReleaseAuthority,
    visibleReleaseProjections: releaseProjectionProbe.count ?? 0,
    rlsRehearsal: rlsRehearsalSummary,
  };
}

async function main() {
  console.log(`Running Supabase auth smoke checks against ${projectUrl}`);
  console.log(
    `Using branch site code ${siteCode}, governance site code ${governanceSiteCode}, market scope ${marketScope}, and comparison site ${otherSiteCode}`,
  );
  console.log(`Validating ${personas.length} personas from the shared pilot manifest.`);

  const adminClient = createAdminClient();
  let fixtures = null;
  let cleanedUpFixtures = false;
  const personaSummaries = [];

  if (adminClient) {
    fixtures = await seedRlsProbeFixtures(adminClient);
    console.log('Seeded temporary auth RLS rehearsal fixtures for knowledge, review, batch, and override visibility checks.');
  } else {
    console.log('Admin key not present; skipping live RLS rehearsal fixture seeding and running helper-only auth smoke checks.');
  }

  try {
    for (const persona of personas) {
      personaSummaries.push(await runPersonaSmoke(persona, fixtures));
    }
  } finally {
    if (adminClient && fixtures) {
      await cleanupRlsProbeFixtures(adminClient, fixtures);
      cleanedUpFixtures = true;
      console.log('Cleaned up temporary auth RLS rehearsal fixtures.');
    }
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    smokeRunCode,
    branchSiteCode: siteCode,
    governanceSiteCode,
    otherSiteCode,
    marketScope,
    personaCount: personas.length,
    rlsRehearsalEnabled: Boolean(adminClient),
    cleanup: {
      fixturesSeeded: Boolean(fixtures),
      fixturesCleanedUp: cleanedUpFixtures,
    },
    personas: personaSummaries,
  };

  const writtenSummaryPath = await writeAuthSmokeSummary(summary);
  if (writtenSummaryPath) {
    console.log(`Wrote auth smoke summary to ${writtenSummaryPath}`);
  }

  if (shouldPrintJsonSummary) {
    console.log(JSON.stringify(summary, null, 2));
  }

  console.log('Finished Supabase auth smoke checks.');
}

main().catch((error) => {
  console.error('Supabase auth smoke checks failed.');
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});