import { config as loadEnv } from 'dotenv';
import { createClient } from '@supabase/supabase-js';

loadEnv();

const projectUrl = process.env.SUPABASE_PROJECT_URL?.trim()
  || process.env.VITE_SUPABASE_URL?.trim()
  || null;
const adminKey = process.env.SUPABASE_SECRET_KEY?.trim()
  || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  || null;
const applyChanges = process.argv.includes('--apply');
const smokeRuntimePrefix = 'control-plane-smoke-';
const smokeFamilyPrefix = 'PF-CONTROL-PLANE-SMOKE-';

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!projectUrl) {
  fail('Missing SUPABASE_PROJECT_URL or VITE_SUPABASE_URL in the environment.');
}

if (!adminKey) {
  fail('Missing SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY in the environment.');
}

const adminClient = createClient(projectUrl, adminKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

async function listSmokeWorkflows() {
  const { data, error } = await adminClient
    .from('agent_workflows')
    .select('id, workflow_code, workflow_status, request_summary, requested_by, site_code, runtime_key, created_at')
    .like('runtime_key', `${smokeRuntimePrefix}%`)
    .order('created_at', { ascending: false });

  if (error) {
    throw error;
  }

  return data ?? [];
}

async function listSmokePackageFamilies() {
  const { data, error } = await adminClient
    .from('package_families')
    .select('id, family_code, canonical_name, active_package_id, created_at')
    .like('family_code', `${smokeFamilyPrefix}%`)
    .order('created_at', { ascending: false });

  if (error) {
    throw error;
  }

  return data ?? [];
}

async function deleteSmokeWorkflows() {
  const { data, error } = await adminClient
    .from('agent_workflows')
    .delete()
    .like('runtime_key', `${smokeRuntimePrefix}%`)
    .select('id, workflow_code, runtime_key');

  if (error) {
    throw error;
  }

  return data ?? [];
}

async function deleteSmokePackageFamilies() {
  const families = await listSmokePackageFamilies();
  if (families.length === 0) {
    return {
      deletedPackages: [],
      deletedFamilies: [],
    };
  }

  const familyIds = families.map((family) => family.id);

  const { data: deletedPackages, error: packageError } = await adminClient
    .from('knowledge_packages')
    .delete()
    .in('family_id', familyIds)
    .select('id, family_id, version_label');

  if (packageError) {
    throw packageError;
  }

  const { data: deletedFamilies, error: familyError } = await adminClient
    .from('package_families')
    .delete()
    .in('id', familyIds)
    .select('id, family_code');

  if (familyError) {
    throw familyError;
  }

  return {
    deletedPackages: deletedPackages ?? [],
    deletedFamilies: deletedFamilies ?? [],
  };
}

async function main() {
  const workflows = await listSmokeWorkflows();
  const packageFamilies = await listSmokePackageFamilies();

  if (workflows.length === 0 && packageFamilies.length === 0) {
    console.log('No control-plane smoke workflows found.');
    return;
  }

  if (workflows.length > 0) {
    console.log(`Found ${workflows.length} control-plane smoke workflows matching runtime_key prefix ${smokeRuntimePrefix}`);
    for (const workflow of workflows) {
      console.log(`${workflow.created_at} | ${workflow.workflow_code} | ${workflow.workflow_status} | ${workflow.requested_by} | ${workflow.site_code ?? 'governance'} | ${workflow.runtime_key}`);
    }
  }

  if (packageFamilies.length > 0) {
    console.log(`Found ${packageFamilies.length} control-plane smoke package families matching family_code prefix ${smokeFamilyPrefix}`);
    for (const family of packageFamilies) {
      console.log(`${family.created_at} | ${family.family_code} | ${family.canonical_name} | active_package=${family.active_package_id ?? 'none'}`);
    }
  }

  if (!applyChanges) {
    console.log('Dry run only. Re-run with --apply to delete these smoke workflows plus smoke-created knowledge packages/package families and their cascaded review/document/release records.');
    return;
  }

  const deletedRows = await deleteSmokeWorkflows();
  const deletedBusinessRows = await deleteSmokePackageFamilies();
  console.log(`Deleted ${deletedRows.length} control-plane smoke workflows.`);
  console.log(`Deleted ${deletedBusinessRows.deletedPackages.length} smoke knowledge packages and ${deletedBusinessRows.deletedFamilies.length} smoke package families.`);
}

main().catch((error) => {
  console.error('Failed to clean up control-plane smoke workflows.');
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});