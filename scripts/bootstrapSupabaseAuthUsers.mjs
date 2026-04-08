import { config as loadEnv } from 'dotenv';
import { createClient } from '@supabase/supabase-js';

import {
  buildPilotAuthPersonas,
  DEFAULT_BRANCH_SITE_CODE,
  DEFAULT_GOVERNANCE_SITE_CODE,
  DEFAULT_MARKET_SCOPE,
} from './lib/pilotAuthPersonas.mjs';

loadEnv();

const projectUrl = process.env.SUPABASE_PROJECT_URL?.trim()
  || process.env.VITE_SUPABASE_URL?.trim()
  || null;
const adminKey = process.env.SUPABASE_SECRET_KEY?.trim()
  || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  || null;
const bootstrapPassword = process.env.SUPABASE_BOOTSTRAP_USER_PASSWORD?.trim() || null;
const siteCode = process.env.SUPABASE_BOOTSTRAP_SITE_CODE?.trim() || DEFAULT_BRANCH_SITE_CODE;
const governanceSiteCode = process.env.SUPABASE_BOOTSTRAP_GOVERNANCE_SITE_CODE?.trim()
  || process.env.SUPABASE_SMOKE_GOVERNANCE_SITE_CODE?.trim()
  || DEFAULT_GOVERNANCE_SITE_CODE;
const marketScope = process.env.SUPABASE_BOOTSTRAP_MARKET_SCOPE?.trim() || DEFAULT_MARKET_SCOPE;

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

const personas = buildPilotAuthPersonas({
  branchSiteCode: siteCode,
  governanceSiteCode,
  marketScope,
});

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
    app_metadata: persona.appMetadata,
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
  console.log(`Using branch site code ${siteCode}, governance site code ${governanceSiteCode}, and market scope ${marketScope}`);
  console.log(`Provisioning ${personas.length} pilot personas from the shared manifest.`);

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