import { spawn } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';

import { buildPilotRolloutReadinessSteps } from './lib/pilotRolloutReadiness.mjs';
import {
  buildPilotRolloutApprovalUpdatesTemplate,
  evaluatePilotRolloutGate,
  renderPilotRolloutGateSummary,
} from './lib/pilotRolloutGate.mjs';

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

function parseJsonFileContents(raw) {
  return JSON.parse(raw.replace(/^\uFEFF/, ''));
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

async function removeFileIfExists(filePath) {
  try {
    await rm(filePath, { force: true });
    return true;
  } catch {
    return false;
  }
}

async function writeJsonFile(filePath, value) {
  const resolvedPath = resolve(filePath);
  await mkdir(dirname(resolvedPath), { recursive: true });
  await writeFile(resolvedPath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return resolvedPath;
}

function collectStaleReadinessOutputPaths(readinessPlan, extraOutputPaths = []) {
  const staleOutputPaths = new Set(extraOutputPaths.filter(Boolean));
  const selectedStepKeys = new Set(readinessPlan.steps.map((step) => step.key));

  if (selectedStepKeys.has('auth_smoke')) {
    staleOutputPaths.add(readinessPlan.authSmokeReportPath);
  }

  if (selectedStepKeys.has('runtime_smoke')) {
    staleOutputPaths.add(readinessPlan.runtimeSmokeReportPath);
  }

  if (selectedStepKeys.has('control_plane_verification')) {
    staleOutputPaths.add(readinessPlan.controlPlaneReportPath);
  }

  if (selectedStepKeys.has('supplier_compliance_readiness')) {
    staleOutputPaths.add(readinessPlan.supplierComplianceReportPath);
  }

  if (selectedStepKeys.has('build_rollout_packet')) {
    staleOutputPaths.add(readinessPlan.outputPath);
    staleOutputPaths.add(readinessPlan.markdownOutputPath);
    staleOutputPaths.add(readinessPlan.approvalLedgerTemplateOutputPath);
  }

  return [...staleOutputPaths];
}

async function checkPilotRolloutGate({
  packetPath,
  mode,
  jsonOutput,
  updatesTemplateOutputPath,
}) {
  console.log('\n==> Checking pilot rollout gate');

  const raw = await readFile(packetPath, 'utf8');
  const packet = parseJsonFileContents(raw);
  const result = evaluatePilotRolloutGate(packet, { mode });

  if (updatesTemplateOutputPath) {
    const templatePath = await writeJsonFile(
      updatesTemplateOutputPath,
      buildPilotRolloutApprovalUpdatesTemplate(result),
    );
    console.log(`Wrote pending approval updates template to ${templatePath}`);
  }

  if (jsonOutput) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(renderPilotRolloutGateSummary(result));
  }

  return result;
}

async function invalidateStaleReadinessOutputs(readinessPlan, extraOutputPaths = []) {
  const removedPaths = [];

  for (const filePath of collectStaleReadinessOutputPaths(readinessPlan, extraOutputPaths)) {
    if (!filePath) {
      continue;
    }

    if (await removeFileIfExists(filePath)) {
      removedPaths.push(filePath);
    }
  }

  if (removedPaths.length === 0) {
    return;
  }

  console.log('Invalidated stale pilot rollout outputs before rerun:');
  for (const filePath of removedPaths) {
    console.log(`- ${filePath}`);
  }
}

async function main() {
  const shouldCheckGate = hasFlag('--check-gate');
  const gateMode = readArgValue('--gate-mode') || 'review';
  const gateJson = hasFlag('--gate-json');
  const updatesTemplateOutputPath = readArgValue('--updates-template-output');

  if (!shouldCheckGate && (gateJson || updatesTemplateOutputPath || readArgValue('--gate-mode'))) {
    throw new Error('Use --check-gate before passing --gate-mode, --gate-json, or --updates-template-output to pilot:verify-readiness.');
  }

  const readinessPlan = buildPilotRolloutReadinessSteps({
    authSmokeReportPath: readArgValue('--auth-smoke-report') || process.env.SUPABASE_AUTH_SMOKE_REPORT_PATH?.trim() || undefined,
    controlPlaneReportPath: readArgValue('--control-plane-report') || process.env.PILOT_CONTROL_PLANE_EVIDENCE_PATH?.trim() || undefined,
    runtimeSmokeReportPath: readArgValue('--runtime-smoke-report') || process.env.PILOT_RUNTIME_SMOKE_EVIDENCE_PATH?.trim() || undefined,
    supplierComplianceReportPath: readArgValue('--supplier-compliance-report') || process.env.PILOT_SUPPLIER_COMPLIANCE_EVIDENCE_PATH?.trim() || undefined,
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
    skipRuntimeSmoke: hasFlag('--skip-runtime-smoke'),
    skipPacketBuild: hasFlag('--skip-packet-build'),
    includeSupplierCompliance: hasFlag('--include-supplier-compliance'),
  });

  if (readinessPlan.steps.length === 0) {
    throw new Error('No rollout readiness steps selected. Remove one of the skip flags before running this command.');
  }

  console.log('Pilot rollout readiness outputs:');
  console.log(`- auth smoke report: ${readinessPlan.authSmokeReportPath}`);
  console.log(`- control-plane report: ${readinessPlan.controlPlaneReportPath}`);
  console.log(`- runtime smoke report: ${readinessPlan.skipRuntimeSmoke ? 'skipped' : readinessPlan.runtimeSmokeReportPath}`);
  console.log(`- supplier compliance report: ${readinessPlan.includeSupplierCompliance || process.argv.includes('--supplier-compliance-report') ? readinessPlan.supplierComplianceReportPath : 'not supplied'}`);
  console.log(`- approval ledger: ${readinessPlan.approvalLedgerPath ?? 'not supplied'}`);

  await invalidateStaleReadinessOutputs(
    readinessPlan,
    shouldCheckGate && updatesTemplateOutputPath ? [updatesTemplateOutputPath] : [],
  );

  for (const step of readinessPlan.steps) {
    await runStep(step);
  }

  if (shouldCheckGate) {
    const gateResult = await checkPilotRolloutGate({
      packetPath: readinessPlan.outputPath,
      mode: gateMode,
      jsonOutput: gateJson,
      updatesTemplateOutputPath,
    });

    if (!gateResult.ready) {
      console.error(`Pilot rollout readiness flow completed, but gate ${gateMode} is not ready.`);
      process.exitCode = 1;
      return;
    }
  }

  console.log('\nPilot rollout readiness flow completed successfully.');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});