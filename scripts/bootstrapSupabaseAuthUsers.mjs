import { config as loadEnv } from 'dotenv';
import { createClient } from '@supabase/supabase-js';

loadEnv();

const projectUrl = process.env.SUPABASE_PROJECT_URL?.trim()
  || process.env.VITE_SUPABASE_URL?.trim()
  || null;
const adminKey = process.env.SUPABASE_SECRET_KEY?.trim()
  || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  || null;
const bootstrapPassword = process.env.SUPABASE_BOOTSTRAP_USER_PASSWORD?.trim() || null;
const siteCode = process.env.SUPABASE_BOOTSTRAP_SITE_CODE?.trim() || 'BKK-SILOM-01';
const marketScope = process.env.SUPABASE_BOOTSTRAP_MARKET_SCOPE?.trim() || 'th';

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!projectUrl) {
  fail('Missing SUPABASE_PROJECT_URL or VITE_SUPABASE_URL in the environment.');
}

if (!adminKey) {
  fail('Missing SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY in the environment. Use a server-side admin key, never the publishable or anon key.');
}

if (!bootstrapPassword) {
  fail('Missing SUPABASE_BOOTSTRAP_USER_PASSWORD in the environment.');
}

const siteSlug = siteCode.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const personas = [
  {
    label: 'Branch Operator',
    email: `branch.operator.${siteSlug}@example.com`,
    app_metadata: {
      roles: ['branch_operator'],
      workspace_audiences: ['branch'],
      site_codes: [siteCode],
      capabilities: ['dispatch.handover', 'environmental.record'],
      market_scopes: [marketScope],
      employee_code: 'EMP-BR-1001',
    },
  },
  {
    label: 'Branch Manager',
    email: `branch.manager.${siteSlug}@example.com`,
    app_metadata: {
      roles: ['branch_manager'],
      workspace_audiences: ['branch'],
      site_codes: [siteCode],
      capabilities: [
        'override.approve_site',
        'training.verify',
        'station.certify',
        'dispatch.handover',
        'sensory.record',
        'environmental.record',
        'capa.manage',
      ],
      market_scopes: [marketScope],
      employee_code: 'EMP-BM-1001',
    },
  },
  {
    label: 'QA Release',
    email: `qa.release.${siteSlug}@example.com`,
    app_metadata: {
      roles: ['qa_release'],
      workspace_audiences: ['central'],
      site_codes: [siteCode],
      capabilities: ['batch.release_local'],
      market_scopes: [marketScope],
      employee_code: 'EMP-QA-2001',
    },
  },
  {
    label: 'Food Science',
    email: `food.science.${siteSlug}@example.com`,
    app_metadata: {
      roles: ['food_science'],
      workspace_audiences: ['central'],
      site_codes: [],
      capabilities: [],
      market_scopes: [marketScope],
      employee_code: 'EMP-FS-3001',
    },
  },
  {
    label: 'Admin',
    email: `admin.${siteSlug}@example.com`,
    app_metadata: {
      roles: ['admin'],
      workspace_audiences: ['central', 'branch'],
      site_codes: [siteCode],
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
      market_scopes: [marketScope],
      employee_code: 'EMP-ADM-9001',
    },
  },
];

const adminClient = createClient(projectUrl, adminKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

async function listExistingUsers() {
  const users = [];
  let page = 1;

  while (true) {
    const { data, error } = await adminClient.auth.admin.listUsers({
      page,
      perPage: 200,
    });

    if (error) {
      throw error;
    }

    users.push(...data.users);

    if (data.users.length < 200) {
      return users;
    }

    page += 1;
  }
}

async function upsertPersona(persona, existingUser) {
  const payload = {
    email: persona.email,
    password: bootstrapPassword,
    email_confirm: true,
    app_metadata: persona.app_metadata,
    user_metadata: {
      display_name: persona.label,
    },
  };

  if (!existingUser) {
    const { data, error } = await adminClient.auth.admin.createUser(payload);
    if (error) {
      throw error;
    }

    return {
      action: 'created',
      id: data.user.id,
      email: persona.email,
    };
  }

  const { data, error } = await adminClient.auth.admin.updateUserById(existingUser.id, payload);
  if (error) {
    throw error;
  }

  return {
    action: 'updated',
    id: data.user.id,
    email: persona.email,
  };
}

async function main() {
  console.log(`Bootstrapping auth users for ${projectUrl}`);
  console.log(`Using site code ${siteCode} and market scope ${marketScope}`);

  const existingUsers = await listExistingUsers();
  const existingByEmail = new Map(existingUsers.map((user) => [user.email?.toLowerCase(), user]));

  for (const persona of personas) {
    const existingUser = existingByEmail.get(persona.email.toLowerCase());
    const result = await upsertPersona(persona, existingUser);
    console.log(`${result.action.toUpperCase()} ${persona.label} <${result.email}> (${result.id})`);
  }

  console.log('Finished bootstrapping Supabase auth personas.');
}

main().catch((error) => {
  console.error('Failed to bootstrap Supabase auth personas.');
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});