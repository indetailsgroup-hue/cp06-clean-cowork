import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';

import {
  DEFAULT_PILOT_PACKET_JSON_PATH,
} from './lib/pilotRolloutPacket.mjs';
import {
  evaluatePilotRolloutGate,
  renderPilotRolloutGateSummary,
} from './lib/pilotRolloutGate.mjs';
import {
  DEFAULT_PILOT_APPROVAL_LEDGER_PATH,
  updatePilotApprovalLedgerEntries,
  updatePilotApprovalLedgerEntry,
} from './lib/pilotApprovalLedger.mjs';

loadEnv();

const buildPilotRolloutPacketScriptPath = fileURLToPath(new URL('./buildPilotRolloutPacket.mjs', import.meta.url));

function parseJsonFileContents(raw) {
  return JSON.parse(raw.replace(/^\uFEFF/, ''));
}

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

function hasArg(flagName) {
  return process.argv.includes(flagName) || process.argv.some((argument) => argument.startsWith(`${flagName}=`));
}

async function fileExists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

async function readJsonFileIfExists(filePath) {
  if (!(await fileExists(filePath))) {
    return null;
  }

  const raw = await readFile(filePath, 'utf8');
  return parseJsonFileContents(raw);
}

async function readJsonFile(filePath, label) {
  if (!(await fileExists(filePath))) {
    throw new Error(`${label} not found at ${filePath}`);
  }

  const raw = await readFile(filePath, 'utf8');
  return parseJsonFileContents(raw);
}

function normalizeApprovalUpdatesPayload(payload) {
  if (Array.isArray(payload)) {
    return payload;
  }

  if (payload && typeof payload === 'object' && Array.isArray(payload.updates)) {
    return payload.updates;
  }

  throw new Error('Approval updates file must contain either a JSON array or an object with an updates array.');
}

async function writeJsonFile(filePath, value) {
  const resolvedPath = resolve(filePath);
  await mkdir(dirname(resolvedPath), { recursive: true });
  await writeFile(resolvedPath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return resolvedPath;
}

function appendOptionalArg(args, flagName, value) {
  if (!value) {
    return;
  }

  args.push(flagName, value);
}

async function checkPilotRolloutGate({ packetPath, mode, jsonOutput }) {
  console.log('\n==> Checking pilot rollout gate');

  const raw = await readFile(packetPath, 'utf8');
  const packet = parseJsonFileContents(raw);
  const result = evaluatePilotRolloutGate(packet, { mode });

  if (jsonOutput) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(renderPilotRolloutGateSummary(result));
  }

  return result;
}

function runBuildPilotRolloutPacket(args) {
  return new Promise((resolve, reject) => {
    console.log('\n==> Rebuilding pilot rollout packet');

    const child = spawn(process.execPath, [buildPilotRolloutPacketScriptPath, ...args], {
      stdio: 'inherit',
      shell: false,
    });

    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`pilot rollout packet rebuild failed with exit code ${code ?? 'unknown'}`));
    });
  });
}

async function main() {
  const ledgerPath = readArgValue('--approval-ledger')
    || process.env.PILOT_APPROVAL_LEDGER_PATH?.trim()
    || DEFAULT_PILOT_APPROVAL_LEDGER_PATH;
  const existingLedger = await readJsonFileIfExists(ledgerPath);
  const branchSiteCode = readArgValue('--branch-site-code') || process.env.SUPABASE_BOOTSTRAP_SITE_CODE?.trim() || undefined;
  const governanceSiteCode = readArgValue('--governance-site-code')
    || process.env.SUPABASE_BOOTSTRAP_GOVERNANCE_SITE_CODE?.trim()
    || process.env.SUPABASE_SMOKE_GOVERNANCE_SITE_CODE?.trim()
    || undefined;
  const marketScope = readArgValue('--market-scope') || process.env.SUPABASE_BOOTSTRAP_MARKET_SCOPE?.trim() || undefined;
  const updatesFilePath = readArgValue('--updates-file');
  const role = readArgValue('--role');
  const status = readArgValue('--status') || 'approved';
  const approvedBy = readArgValue('--approved-by');
  const approvedAt = readArgValue('--approved-at');
  const notes = readArgValue('--notes');
  const hasNotesOverride = hasArg('--notes');
  const dryRun = hasFlag('--dry-run');
  const clearNotes = hasFlag('--clear-notes');
  const rebuildPacket = hasFlag('--rebuild-packet');
  const shouldCheckGate = hasFlag('--check-gate');
  const gateMode = readArgValue('--gate-mode') || 'go-no-go';
  const gateJson = hasFlag('--gate-json');
  const authSmokeReportPath = readArgValue('--auth-smoke-report') || process.env.SUPABASE_AUTH_SMOKE_REPORT_PATH?.trim() || null;
  const controlPlaneEvidencePath = readArgValue('--control-plane-evidence-file') || process.env.PILOT_CONTROL_PLANE_EVIDENCE_PATH?.trim() || null;
  const runtimeSmokeEvidencePath = readArgValue('--runtime-smoke-evidence-file') || process.env.PILOT_RUNTIME_SMOKE_EVIDENCE_PATH?.trim() || null;
  const supplierComplianceEvidencePath = readArgValue('--supplier-compliance-evidence-file') || process.env.PILOT_SUPPLIER_COMPLIANCE_EVIDENCE_PATH?.trim() || null;
  const outputPath = readArgValue('--output');
  const markdownOutputPath = readArgValue('--markdown-output');
  const approvalLedgerTemplateOutputPath = readArgValue('--approval-ledger-template-output');
  const effectiveRebuildPacket = rebuildPacket || shouldCheckGate;

  if (updatesFilePath && role) {
    throw new Error('Pass either --role for a single update or --updates-file for batch updates, not both.');
  }

  if (!updatesFilePath && !role) {
    throw new Error('Missing approval update input. Pass --role for a single update or --updates-file for batch updates.');
  }

  if (dryRun && shouldCheckGate) {
    throw new Error('Cannot use --check-gate with --dry-run. Remove --dry-run to rebuild the packet and evaluate the updated gate state.');
  }

  const templateOptions = {
    branchSiteCode,
    governanceSiteCode,
    marketScope,
  };

  const approvalUpdates = updatesFilePath
    ? normalizeApprovalUpdatesPayload(await readJsonFile(updatesFilePath, 'Approval updates file'))
    : null;

  const updateResult = approvalUpdates
    ? updatePilotApprovalLedgerEntries(existingLedger, approvalUpdates, { templateOptions })
    : (() => {
      const result = updatePilotApprovalLedgerEntry(existingLedger, {
        role,
        status,
        approvedBy,
        approvedAt,
        ...(hasNotesOverride ? { notes } : {}),
        clearNotes,
        templateOptions,
      });

      return {
        ledger: result.ledger,
        updates: [
          {
            resolvedRole: result.resolvedRole,
            updatedSection: result.updatedSection,
            updatedEntry: result.updatedEntry,
          },
        ],
      };
    })();

  const { ledger, updates } = updateResult;

  if (dryRun) {
    console.log('Dry run only. No files were written.');
    console.log(JSON.stringify({
      ledgerPath,
      updatesFilePath,
      updates,
    }, null, 2));
    return;
  }

  const writtenLedgerPath = await writeJsonFile(ledgerPath, ledger);
  console.log(`Wrote pilot approval ledger to ${writtenLedgerPath}`);
  for (const update of updates) {
    console.log(`Updated ${update.resolvedRole} in ${update.updatedSection} with status ${update.updatedEntry.status}`);
  }

  if (!effectiveRebuildPacket) {
    return;
  }

  const buildArgs = [];
  appendOptionalArg(buildArgs, '--auth-smoke-report', authSmokeReportPath);
  appendOptionalArg(buildArgs, '--approval-ledger', ledgerPath);
  appendOptionalArg(buildArgs, '--control-plane-evidence-file', controlPlaneEvidencePath);
  appendOptionalArg(buildArgs, '--runtime-smoke-evidence-file', runtimeSmokeEvidencePath);
  appendOptionalArg(buildArgs, '--supplier-compliance-evidence-file', supplierComplianceEvidencePath);
  appendOptionalArg(buildArgs, '--output', outputPath);
  appendOptionalArg(buildArgs, '--markdown-output', markdownOutputPath);
  appendOptionalArg(buildArgs, '--approval-ledger-template-output', approvalLedgerTemplateOutputPath);
  appendOptionalArg(buildArgs, '--branch-site-code', branchSiteCode);
  appendOptionalArg(buildArgs, '--governance-site-code', governanceSiteCode);
  appendOptionalArg(buildArgs, '--market-scope', marketScope);

  await runBuildPilotRolloutPacket(buildArgs);

  if (!shouldCheckGate) {
    return;
  }

  const gateResult = await checkPilotRolloutGate({
    packetPath: outputPath || DEFAULT_PILOT_PACKET_JSON_PATH,
    mode: gateMode,
    jsonOutput: gateJson,
  });

  if (!gateResult.ready) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});