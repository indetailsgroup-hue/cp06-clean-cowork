import { spawn } from 'node:child_process';
import { config as loadEnv } from 'dotenv';

import { buildPilotRolloutReadinessSteps } from './lib/pilotRolloutReadiness.mjs';

loadEnv();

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

function hasFlag(flagName) {
  return process.argv.includes(flagName);
}

function runStep(step) {
  return new Promise((resolve, reject) => {
    console.log(`\n==> ${step.label}`);

    const child = spawn(step.command, step.args, {
      stdio: 'inherit',
      shell: true,
    });

    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`${step.label} failed with exit code ${code ?? 'unknown'}`));
    });
  });
}

async function main() {
  const readinessPlan = buildPilotRolloutReadinessSteps({
    authSmokeReportPath: readArgValue('--auth-smoke-report') || process.env.SUPABASE_AUTH_SMOKE_REPORT_PATH?.trim() || undefined,
    controlPlaneReportPath: readArgValue('--control-plane-report') || process.env.PILOT_CONTROL_PLANE_EVIDENCE_PATH?.trim() || undefined,
    approvalLedgerPath: readArgValue('--approval-ledger') || process.env.PILOT_APPROVAL_LEDGER_PATH?.trim() || undefined,
    outputPath: readArgValue('--output') || undefined,
    markdownOutputPath: readArgValue('--markdown-output') || undefined,
    approvalLedgerTemplateOutputPath: readArgValue('--approval-ledger-template-output') || undefined,
    branchSiteCode: readArgValue('--branch-site-code') || process.env.SUPABASE_BOOTSTRAP_SITE_CODE?.trim() || undefined,
    governanceSiteCode: readArgValue('--governance-site-code')
      || process.env.SUPABASE_BOOTSTRAP_GOVERNANCE_SITE_CODE?.trim()
      || process.env.SUPABASE_SMOKE_GOVERNANCE_SITE_CODE?.trim()
      || undefined,
    marketScope: readArgValue('--market-scope') || process.env.SUPABASE_BOOTSTRAP_MARKET_SCOPE?.trim() || undefined,
    skipBootstrapAuthUsers: hasFlag('--skip-bootstrap-auth-users'),
    skipAuthSmoke: hasFlag('--skip-auth-smoke'),
    skipControlPlane: hasFlag('--skip-control-plane'),
    skipPacketBuild: hasFlag('--skip-packet-build'),
  });

  if (readinessPlan.steps.length === 0) {
    throw new Error('No rollout readiness steps selected. Remove one of the skip flags before running this command.');
  }

  console.log('Pilot rollout readiness outputs:');
  console.log(`- auth smoke report: ${readinessPlan.authSmokeReportPath}`);
  console.log(`- control-plane report: ${readinessPlan.controlPlaneReportPath}`);
  console.log(`- approval ledger: ${readinessPlan.approvalLedgerPath ?? 'not supplied'}`);

  for (const step of readinessPlan.steps) {
    await runStep(step);
  }

  console.log('\nPilot rollout readiness flow completed successfully.');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});