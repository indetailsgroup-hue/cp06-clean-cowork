import assert from 'node:assert/strict';
import { config as loadEnv } from 'dotenv';
import { createClient } from '@supabase/supabase-js';

loadEnv();

const projectUrl = process.env.SUPABASE_PROJECT_URL?.trim()
  || process.env.VITE_SUPABASE_URL?.trim()
  || null;
const publicKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  || process.env.VITE_SUPABASE_ANON_KEY?.trim()
  || null;
const bootstrapPassword = process.env.SUPABASE_BOOTSTRAP_USER_PASSWORD?.trim() || null;
const siteCode = process.env.SUPABASE_BOOTSTRAP_SITE_CODE?.trim() || 'BKK-SILOM-01';
const marketScope = process.env.SUPABASE_BOOTSTRAP_MARKET_SCOPE?.trim() || 'th';
const otherSiteCode = process.env.SUPABASE_SMOKE_OTHER_SITE_CODE?.trim() || 'BKK-RAMA9-02';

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

const siteSlug = siteCode.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const personas = [
  {
    label: 'Branch Operator',
    email: `branch.operator.${siteSlug}@example.com`,
    claims: {
      roles: ['branch_operator'],
      workspaceAudiences: ['branch'],
      siteCodes: [siteCode],
      capabilities: ['dispatch.handover', 'environmental.record'],
      marketScopes: [marketScope],
      employeeCode: 'EMP-BR-1001',
    },
    checks: {
      releaseAuthority: false,
      highRiskReleaseAuthority: false,
      requestOperationalOverrideHome: false,
      requestOperationalOverrideOther: false,
      approveOperationalOverrideHome: false,
      approveOperationalOverrideOther: false,
      trainingVerificationHome: false,
      trainingVerificationOther: false,
      stationCertificationHome: false,
      stationCertificationOther: false,
      dispatchHome: true,
      dispatchOther: false,
      sensoryHome: false,
      sensoryOther: false,
      environmentalHome: true,
      environmentalOther: false,
      capaHome: false,
      capaOther: false,
      vendorApproval: false,
      supplierCoa: false,
      digitalLabels: false,
    },
  },
  {
    label: 'Branch Manager',
    email: `branch.manager.${siteSlug}@example.com`,
    claims: {
      roles: ['branch_manager'],
      workspaceAudiences: ['branch'],
      siteCodes: [siteCode],
      capabilities: [
        'override.approve_site',
        'training.verify',
        'station.certify',
        'dispatch.handover',
        'sensory.record',
        'environmental.record',
        'capa.manage',
      ],
      marketScopes: [marketScope],
      employeeCode: 'EMP-BM-1001',
    },
    checks: {
      releaseAuthority: false,
      highRiskReleaseAuthority: false,
      requestOperationalOverrideHome: true,
      requestOperationalOverrideOther: false,
      approveOperationalOverrideHome: true,
      approveOperationalOverrideOther: false,
      trainingVerificationHome: true,
      trainingVerificationOther: false,
      stationCertificationHome: true,
      stationCertificationOther: false,
      dispatchHome: true,
      dispatchOther: false,
      sensoryHome: true,
      sensoryOther: false,
      environmentalHome: true,
      environmentalOther: false,
      capaHome: true,
      capaOther: false,
      vendorApproval: false,
      supplierCoa: false,
      digitalLabels: false,
    },
  },
  {
    label: 'QA Release',
    email: `qa.release.${siteSlug}@example.com`,
    claims: {
      roles: ['qa_release'],
      workspaceAudiences: ['central'],
      siteCodes: [siteCode],
      capabilities: ['batch.release_local'],
      marketScopes: [marketScope],
      employeeCode: 'EMP-QA-2001',
    },
    checks: {
      releaseAuthority: true,
      highRiskReleaseAuthority: false,
      requestOperationalOverrideHome: true,
      requestOperationalOverrideOther: true,
      approveOperationalOverrideHome: true,
      approveOperationalOverrideOther: true,
      trainingVerificationHome: true,
      trainingVerificationOther: true,
      stationCertificationHome: true,
      stationCertificationOther: true,
      dispatchHome: true,
      dispatchOther: true,
      sensoryHome: true,
      sensoryOther: true,
      environmentalHome: true,
      environmentalOther: true,
      capaHome: true,
      capaOther: true,
      vendorApproval: true,
      supplierCoa: true,
      digitalLabels: true,
    },
  },
  {
    label: 'Food Science',
    email: `food.science.${siteSlug}@example.com`,
    claims: {
      roles: ['food_science'],
      workspaceAudiences: ['central'],
      siteCodes: [],
      capabilities: [],
      marketScopes: [marketScope],
      employeeCode: 'EMP-FS-3001',
    },
    checks: {
      releaseAuthority: false,
      highRiskReleaseAuthority: false,
      requestOperationalOverrideHome: true,
      requestOperationalOverrideOther: true,
      approveOperationalOverrideHome: false,
      approveOperationalOverrideOther: false,
      trainingVerificationHome: true,
      trainingVerificationOther: true,
      stationCertificationHome: true,
      stationCertificationOther: true,
      dispatchHome: true,
      dispatchOther: true,
      sensoryHome: true,
      sensoryOther: true,
      environmentalHome: true,
      environmentalOther: true,
      capaHome: true,
      capaOther: true,
      vendorApproval: true,
      supplierCoa: true,
      digitalLabels: false,
    },
  },
  {
    label: 'Admin',
    email: `admin.${siteSlug}@example.com`,
    claims: {
      roles: ['admin'],
      workspaceAudiences: ['central', 'branch'],
      siteCodes: [siteCode],
      capabilities: [
        'batch.release_local',
        'override.approve_site',
        'training.verify',
        'station.certify',
        'dispatch.handover',
        'sensory.record',
        'environmental.record',
        'capa.manage',
      ],
      marketScopes: [marketScope],
      employeeCode: 'EMP-ADM-9001',
    },
    checks: {
      releaseAuthority: true,
      highRiskReleaseAuthority: true,
      requestOperationalOverrideHome: true,
      requestOperationalOverrideOther: true,
      approveOperationalOverrideHome: true,
      approveOperationalOverrideOther: true,
      trainingVerificationHome: true,
      trainingVerificationOther: true,
      stationCertificationHome: true,
      stationCertificationOther: true,
      dispatchHome: true,
      dispatchOther: true,
      sensoryHome: true,
      sensoryOther: true,
      environmentalHome: true,
      environmentalOther: true,
      capaHome: true,
      capaOther: true,
      vendorApproval: true,
      supplierCoa: true,
      digitalLabels: true,
    },
  },
];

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

async function runPersonaSmoke(persona) {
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

  const releaseProjectionProbe = await client
    .from('release_projections')
    .select('id', { count: 'exact', head: true });

  if (releaseProjectionProbe.error) {
    throw new Error(`release_projections probe: ${releaseProjectionProbe.error.message}`);
  }

  console.log(
    `OK ${persona.label}: releaseAuthority=${String(releaseAuthority)}, dispatchHome=${String(dispatchHome)}, visibleReleaseProjections=${releaseProjectionProbe.count ?? 0}`,
  );

  await client.auth.signOut();
}

async function main() {
  console.log(`Running Supabase auth smoke checks against ${projectUrl}`);
  console.log(`Using site code ${siteCode}, market scope ${marketScope}, and comparison site ${otherSiteCode}`);

  for (const persona of personas) {
    await runPersonaSmoke(persona);
  }

  console.log('Finished Supabase auth smoke checks.');
}

main().catch((error) => {
  console.error('Supabase auth smoke checks failed.');
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});