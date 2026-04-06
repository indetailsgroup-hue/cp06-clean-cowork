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
const liveWorkflowCodePrefix = 'AWF-LIVE-';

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

async function listLiveWorkflows() {
  const { data, error } = await adminClient
    .from('agent_workflows')
    .select('id, workflow_code, workflow_status, request_summary, requested_by, site_code, runtime_key, created_at')
    .like('workflow_code', `${liveWorkflowCodePrefix}%`)
    .order('created_at', { ascending: false });

  if (error) {
    throw error;
  }

  return data ?? [];
}

async function deleteLiveWorkflows() {
  const { data, error } = await adminClient
    .from('agent_workflows')
    .delete()
    .like('workflow_code', `${liveWorkflowCodePrefix}%`)
    .select('id, workflow_code, runtime_key');

  if (error) {
    throw error;
  }

  return data ?? [];
}

async function main() {
  const workflows = await listLiveWorkflows();

  if (workflows.length === 0) {
    console.log('No UI-started live control-plane workflows found.');
    return;
  }

  console.log(`Found ${workflows.length} UI-started live workflows matching workflow_code prefix ${liveWorkflowCodePrefix}`);
  for (const workflow of workflows) {
    console.log(`${workflow.created_at} | ${workflow.workflow_code} | ${workflow.workflow_status} | ${workflow.requested_by} | ${workflow.site_code ?? 'governance'} | ${workflow.runtime_key ?? '—'}`);
  }

  if (!applyChanges) {
    console.log('Dry run only. Re-run with --apply to delete these UI-started live workflows and cascade related runs, handoffs, and artifacts.');
    return;
  }

  const deletedRows = await deleteLiveWorkflows();
  console.log(`Deleted ${deletedRows.length} UI-started live workflows.`);
}

main().catch((error) => {
  console.error('Failed to clean up UI-started live control-plane workflows.');
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});