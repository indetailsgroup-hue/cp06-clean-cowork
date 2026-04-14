export const DEFAULT_AUTH_SMOKE_REPORT_PATH = 'artifacts/auth-smoke-summary.json';
export const DEFAULT_CONTROL_PLANE_REPORT_PATH = 'artifacts/control-plane-verification-summary.json';
export const DEFAULT_RUNTIME_SMOKE_REPORT_PATH = 'artifacts/runtime-tabs-smoke-summary.json';
export const DEFAULT_SUPPLIER_COMPLIANCE_REPORT_PATH = 'artifacts/supplier-compliance-readiness-summary.json';
export const DEFAULT_PILOT_PACKET_OUTPUT_PATH = 'artifacts/pilot-rollout-packet.json';
export const DEFAULT_PILOT_PACKET_MARKDOWN_OUTPUT_PATH = 'artifacts/pilot-rollout-packet.md';
export const DEFAULT_PILOT_APPROVAL_LEDGER_TEMPLATE_OUTPUT_PATH = 'artifacts/pilot-rollout-approval-ledger.template.json';

function appendOptionalArg(args, flagName, value) {
  if (!value) {
    return;
  }

  args.push(flagName, value);
}

export function buildPilotRolloutReadinessSteps(options = {}) {
  const authSmokeReportPath = options.authSmokeReportPath?.trim() || DEFAULT_AUTH_SMOKE_REPORT_PATH;
  const controlPlaneReportPath = options.controlPlaneReportPath?.trim() || DEFAULT_CONTROL_PLANE_REPORT_PATH;
  const runtimeSmokeReportPath = options.runtimeSmokeReportPath?.trim() || DEFAULT_RUNTIME_SMOKE_REPORT_PATH;
  const requestedSupplierComplianceReportPath = options.supplierComplianceReportPath?.trim() || null;
  const supplierComplianceReportPath = requestedSupplierComplianceReportPath || DEFAULT_SUPPLIER_COMPLIANCE_REPORT_PATH;
  const approvalLedgerPath = options.approvalLedgerPath?.trim() || null;
  const requestedOutputPath = options.outputPath?.trim() || null;
  const requestedMarkdownOutputPath = options.markdownOutputPath?.trim() || null;
  const requestedApprovalLedgerTemplateOutputPath = options.approvalLedgerTemplateOutputPath?.trim() || null;
  const outputPath = requestedOutputPath || DEFAULT_PILOT_PACKET_OUTPUT_PATH;
  const markdownOutputPath = requestedMarkdownOutputPath || DEFAULT_PILOT_PACKET_MARKDOWN_OUTPUT_PATH;
  const approvalLedgerTemplateOutputPath = requestedApprovalLedgerTemplateOutputPath || DEFAULT_PILOT_APPROVAL_LEDGER_TEMPLATE_OUTPUT_PATH;
  const branchSiteCode = options.branchSiteCode?.trim() || null;
  const governanceSiteCode = options.governanceSiteCode?.trim() || null;
  const marketScope = options.marketScope?.trim() || null;
  const skipBootstrapAuthUsers = options.skipBootstrapAuthUsers === true;
  const skipAuthSmoke = options.skipAuthSmoke === true;
  const skipControlPlane = options.skipControlPlane === true;
  const skipRuntimeSmoke = options.skipRuntimeSmoke === true;
  const skipPacketBuild = options.skipPacketBuild === true;
  const includeSupplierCompliance = options.includeSupplierCompliance === true;
  const steps = [];

  if (!skipBootstrapAuthUsers) {
    steps.push({
      key: 'bootstrap_auth_users',
      label: 'Bootstrap pilot auth users',
      command: 'npm',
      args: ['run', 'supabase:bootstrap-auth-users'],
    });
  }

  if (!skipAuthSmoke) {
    steps.push({
      key: 'auth_smoke',
      label: 'Supabase auth smoke',
      command: 'npm',
      args: ['run', 'supabase:smoke-auth', '--', '--report-file', authSmokeReportPath],
    });
  }

  if (!skipRuntimeSmoke) {
    steps.push({
      key: 'runtime_smoke',
      label: 'Runtime browser smoke',
      command: 'npm',
      args: ['run', 'e2e:runtime-smoke', '--', '--report-file', runtimeSmokeReportPath],
    });
  }

  if (!skipControlPlane) {
    steps.push({
      key: 'control_plane_verification',
      label: 'Control-plane full verification',
      command: 'npm',
      args: ['run', 'verify:control-plane:full', '--', '--report-file', controlPlaneReportPath],
    });
  }

  if (includeSupplierCompliance) {
    steps.push({
      key: 'supplier_compliance_readiness',
      label: 'Supplier compliance readiness summary',
      command: 'npm',
      args: ['run', 'verify:supplier-compliance', '--', '--report-file', supplierComplianceReportPath],
    });
  }

  if (!skipPacketBuild) {
    const packetBuildArgs = [
      'run',
      'pilot:build-rollout-packet',
      '--',
      '--auth-smoke-report',
      authSmokeReportPath,
      '--control-plane-evidence-file',
      controlPlaneReportPath,
      '--runtime-smoke-evidence-file',
      runtimeSmokeReportPath,
    ];

    appendOptionalArg(packetBuildArgs, '--approval-ledger', approvalLedgerPath);
    if (includeSupplierCompliance || requestedSupplierComplianceReportPath) {
      appendOptionalArg(packetBuildArgs, '--supplier-compliance-evidence-file', supplierComplianceReportPath);
    }
    appendOptionalArg(packetBuildArgs, '--output', requestedOutputPath);
    appendOptionalArg(packetBuildArgs, '--markdown-output', requestedMarkdownOutputPath);
    appendOptionalArg(packetBuildArgs, '--approval-ledger-template-output', requestedApprovalLedgerTemplateOutputPath);
    appendOptionalArg(packetBuildArgs, '--branch-site-code', branchSiteCode);
    appendOptionalArg(packetBuildArgs, '--governance-site-code', governanceSiteCode);
    appendOptionalArg(packetBuildArgs, '--market-scope', marketScope);

    steps.push({
      key: 'build_rollout_packet',
      label: 'Build pilot rollout packet',
      command: 'npm',
      args: packetBuildArgs,
    });
  }

  return {
    authSmokeReportPath,
    controlPlaneReportPath,
    runtimeSmokeReportPath,
    supplierComplianceReportPath,
    approvalLedgerPath,
    outputPath,
    markdownOutputPath,
    approvalLedgerTemplateOutputPath,
    branchSiteCode,
    governanceSiteCode,
    marketScope,
    skipRuntimeSmoke,
    includeSupplierCompliance,
    steps,
  };
}