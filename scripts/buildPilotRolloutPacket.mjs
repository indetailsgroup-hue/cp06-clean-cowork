import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';

import {
  buildPilotRolloutPacket,
  buildPilotApprovalLedgerTemplate,
  DEFAULT_PILOT_APPROVAL_LEDGER_TEMPLATE_PATH,
  DEFAULT_PILOT_PACKET_JSON_PATH,
  DEFAULT_PILOT_PACKET_MARKDOWN_PATH,
  DEFAULT_RUNTIME_SMOKE_EVIDENCE_PATH,
  DEFAULT_SUPPLIER_COMPLIANCE_EVIDENCE_PATH,
  renderPilotRolloutPacketMarkdown,
} from './lib/pilotRolloutPacket.mjs';
import { DEFAULT_PILOT_APPROVAL_LEDGER_PATH } from './lib/pilotApprovalLedger.mjs';

const DEFAULT_AUTH_SMOKE_REPORT_PATH = 'artifacts/auth-smoke-summary.json';
const DEFAULT_CONTROL_PLANE_EVIDENCE_PATH = 'artifacts/control-plane-verification-summary.json';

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

function parseJsonFileContents(raw) {
  return JSON.parse(raw.replace(/^\uFEFF/, ''));
}

async function ensureFileExists(filePath, label) {
  try {
    await stat(filePath);
  } catch {
    throw new Error(`${label} not found at ${filePath}`);
  }
}

async function readJsonFile(filePath, label) {
  await ensureFileExists(filePath, label);
  const raw = await readFile(filePath, 'utf8');
  return parseJsonFileContents(raw);
}

async function fileExists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

async function resolveOptionalEvidencePath(requestedPath, defaultPath) {
  if (requestedPath) {
    return requestedPath;
  }

  if (!defaultPath) {
    return null;
  }

  return (await fileExists(defaultPath)) ? defaultPath : null;
}

async function writeOutputFile(filePath, content) {
  const resolvedPath = resolve(filePath);
  await mkdir(dirname(resolvedPath), { recursive: true });
  await writeFile(resolvedPath, content, 'utf8');
  return resolvedPath;
}

async function main() {
  const requestedAuthSmokeReportPath = readArgValue('--auth-smoke-report')
    || process.env.SUPABASE_AUTH_SMOKE_REPORT_PATH?.trim()
    || null;
  const requestedApprovalLedgerPath = readArgValue('--approval-ledger')
    || process.env.PILOT_APPROVAL_LEDGER_PATH?.trim()
    || null;
  const requestedControlPlaneEvidencePath = readArgValue('--control-plane-evidence-file')
    || process.env.PILOT_CONTROL_PLANE_EVIDENCE_PATH?.trim()
    || null;
  const requestedRuntimeSmokeEvidencePath = readArgValue('--runtime-smoke-evidence-file')
    || process.env.PILOT_RUNTIME_SMOKE_EVIDENCE_PATH?.trim()
    || null;
  const requestedSupplierComplianceEvidencePath = readArgValue('--supplier-compliance-evidence-file')
    || process.env.PILOT_SUPPLIER_COMPLIANCE_EVIDENCE_PATH?.trim()
    || null;
  const outputPath = readArgValue('--output') || DEFAULT_PILOT_PACKET_JSON_PATH;
  const markdownOutputPath = readArgValue('--markdown-output') || DEFAULT_PILOT_PACKET_MARKDOWN_PATH;
  const approvalLedgerTemplateOutputPath = readArgValue('--approval-ledger-template-output') || DEFAULT_PILOT_APPROVAL_LEDGER_TEMPLATE_PATH;
  const branchSiteCode = readArgValue('--branch-site-code') || process.env.SUPABASE_BOOTSTRAP_SITE_CODE?.trim() || undefined;
  const governanceSiteCode = readArgValue('--governance-site-code')
    || process.env.SUPABASE_BOOTSTRAP_GOVERNANCE_SITE_CODE?.trim()
    || process.env.SUPABASE_SMOKE_GOVERNANCE_SITE_CODE?.trim()
    || undefined;
  const marketScope = readArgValue('--market-scope') || process.env.SUPABASE_BOOTSTRAP_MARKET_SCOPE?.trim() || undefined;

  const authSmokeReportPath = await resolveOptionalEvidencePath(
    requestedAuthSmokeReportPath,
    DEFAULT_AUTH_SMOKE_REPORT_PATH,
  );
  const approvalLedgerPath = await resolveOptionalEvidencePath(
    requestedApprovalLedgerPath,
    DEFAULT_PILOT_APPROVAL_LEDGER_PATH,
  );
  const controlPlaneEvidencePath = await resolveOptionalEvidencePath(
    requestedControlPlaneEvidencePath,
    DEFAULT_CONTROL_PLANE_EVIDENCE_PATH,
  );
  const runtimeSmokeEvidencePath = await resolveOptionalEvidencePath(
    requestedRuntimeSmokeEvidencePath,
    DEFAULT_RUNTIME_SMOKE_EVIDENCE_PATH,
  );
  const supplierComplianceEvidencePath = requestedSupplierComplianceEvidencePath
    ? await resolveOptionalEvidencePath(requestedSupplierComplianceEvidencePath, null)
    : null;

  const authSmokeReport = authSmokeReportPath
    ? await readJsonFile(authSmokeReportPath, 'Auth smoke report')
    : null;
  const approvalLedger = approvalLedgerPath
    ? await readJsonFile(approvalLedgerPath, 'Approval ledger')
    : null;
  const controlPlaneReport = controlPlaneEvidencePath
    ? await readJsonFile(controlPlaneEvidencePath, 'Control-plane evidence file')
    : null;
  const runtimeSmokeReport = runtimeSmokeEvidencePath
    ? await readJsonFile(runtimeSmokeEvidencePath, 'Runtime smoke evidence file')
    : null;
  const supplierComplianceReport = supplierComplianceEvidencePath
    ? await readJsonFile(supplierComplianceEvidencePath, 'Supplier compliance evidence file')
    : null;

  const approvalLedgerTemplate = buildPilotApprovalLedgerTemplate({
    branchSiteCode,
    governanceSiteCode,
    marketScope,
  });

  const packet = buildPilotRolloutPacket({
    branchSiteCode,
    governanceSiteCode,
    marketScope,
    authSmokeReport,
    authSmokeReportPath,
    approvalLedger,
    approvalLedgerPath,
    controlPlaneEvidencePath,
    controlPlaneReport,
    runtimeSmokeEvidencePath,
    runtimeSmokeReport,
    supplierComplianceEvidencePath,
    supplierComplianceReport,
  });

  const jsonPath = await writeOutputFile(outputPath, `${JSON.stringify(packet, null, 2)}\n`);
  const markdownPath = await writeOutputFile(markdownOutputPath, renderPilotRolloutPacketMarkdown(packet));
  const approvalTemplatePath = await writeOutputFile(
    approvalLedgerTemplateOutputPath,
    `${JSON.stringify(approvalLedgerTemplate, null, 2)}\n`,
  );

  console.log(`Wrote pilot rollout packet JSON to ${jsonPath}`);
  console.log(`Wrote pilot rollout packet Markdown to ${markdownPath}`);
  console.log(`Wrote pilot rollout approval ledger template to ${approvalTemplatePath}`);
}

main().catch((error) => {
  console.error('Failed to build pilot rollout packet.');
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});