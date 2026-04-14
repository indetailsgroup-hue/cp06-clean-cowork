import fs from 'node:fs';

try {
  const { config: loadEnv } = await import('dotenv');
  loadEnv();
} catch (error) {
  if (error && typeof error === 'object' && 'code' in error && error.code === 'ERR_MODULE_NOT_FOUND') {
    // CI gate jobs can rely entirely on injected env vars and do not need dotenv.
  } else {
    throw error;
  }
}

const profiles = {
  'browser-e2e': {
    label: 'control-plane browser e2e',
    requirements: [
      ['SUPABASE_PROJECT_URL', 'VITE_SUPABASE_URL'],
      ['VITE_SUPABASE_PUBLISHABLE_KEY', 'VITE_SUPABASE_ANON_KEY'],
      ['SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY'],
      ['SUPABASE_BOOTSTRAP_USER_PASSWORD'],
    ],
  },
  'smoke-control-plane': {
    label: 'control-plane live smoke',
    requirements: [
      ['SUPABASE_PROJECT_URL', 'VITE_SUPABASE_URL'],
      ['VITE_SUPABASE_PUBLISHABLE_KEY', 'VITE_SUPABASE_ANON_KEY'],
      ['SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY'],
      ['SUPABASE_BOOTSTRAP_USER_PASSWORD'],
    ],
  },
  'pilot-rollout-review': {
    label: 'pilot rollout review',
    requirements: [
      ['SUPABASE_PROJECT_URL', 'VITE_SUPABASE_URL'],
      ['VITE_SUPABASE_PUBLISHABLE_KEY', 'VITE_SUPABASE_ANON_KEY'],
      ['SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY'],
      ['SUPABASE_BOOTSTRAP_USER_PASSWORD'],
    ],
  },
};

function normalizeValue(name) {
  const value = process.env[name];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : '';
}

function formatRequirement(group) {
  return group.join('|');
}

function evaluateProfile(profile) {
  const missing = profile.requirements
    .filter((group) => !group.some((name) => normalizeValue(name)))
    .map(formatRequirement);

  return {
    ok: missing.length === 0,
    missing,
    reason: missing.length === 0
      ? `${profile.label} prerequisites satisfied.`
      : `Missing ${missing.join(', ')} for ${profile.label}.`,
  };
}

function writeGithubOutput(result) {
  const outputFile = normalizeValue('GITHUB_OUTPUT');
  const summaryFile = normalizeValue('GITHUB_STEP_SUMMARY');
  const lines = [
    `ready=${result.ok}`,
    `should_run=${result.ok}`,
    `reason=${result.reason}`,
    `missing_keys=${result.missing.join(',')}`,
  ];

  if (outputFile) {
    fs.appendFileSync(outputFile, `${lines.join('\n')}\n`, 'utf8');
  } else {
    console.log(lines.join('\n'));
  }

  if (summaryFile) {
    const summaryLines = [
      `- result: ${result.ok ? 'ready' : 'blocked'}`,
      `- reason: ${result.reason}`,
    ];

    if (result.missing.length > 0) {
      summaryLines.push(`- missing: ${result.missing.join(', ')}`);
    }

    fs.appendFileSync(summaryFile, `${summaryLines.join('\n')}\n`, 'utf8');
  }
}

function readArgValue(prefix) {
  const arg = process.argv.find((candidate) => candidate.startsWith(prefix));
  return arg ? arg.slice(prefix.length) : '';
}

function printUsage() {
  console.error('Usage: node scripts/checkControlPlaneEnv.mjs <browser-e2e|smoke-control-plane|pilot-rollout-review> [--format=text|json|github-output] [--soft-fail] [--require-flag-env=NAME] [--require-flag-value=value]');
}

const profileName = process.argv[2] ?? 'browser-e2e';
const format = readArgValue('--format=') || 'text';
const softFail = process.argv.includes('--soft-fail');
const requireFlagEnv = readArgValue('--require-flag-env=');
const requireFlagValue = readArgValue('--require-flag-value=') || 'true';
const profile = profiles[profileName];

if (!profile) {
  printUsage();
  process.exit(2);
}

const result = evaluateProfile(profile);

if (requireFlagEnv) {
  const currentValue = normalizeValue(requireFlagEnv);
  if (currentValue !== requireFlagValue) {
    result.ok = false;
    result.reason = `Missing required flag ${requireFlagEnv}=${requireFlagValue} for ${profile.label}.`;
    result.missing = [requireFlagEnv, ...result.missing.filter((entry) => entry !== requireFlagEnv)];
  }
}

if (format === 'json') {
  console.log(JSON.stringify({ profile: profileName, ...result }, null, 2));
} else if (format === 'github-output') {
  writeGithubOutput(result);
  console.log(result.reason);
} else {
  console.log(result.reason);
  if (!result.ok) {
    console.log('Required groups:');
    for (const group of profile.requirements) {
      console.log(`- ${formatRequirement(group)}`);
    }
  }
}

if (!result.ok && !softFail) {
  process.exit(1);
}