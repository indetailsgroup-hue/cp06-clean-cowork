export const DEFAULT_AUTH_SMOKE_REPORT_PATH = 'artifacts/auth-smoke-summary.json';
export const DEFAULT_CONTROL_PLANE_REPORT_PATH = 'artifacts/control-plane-verification-summary.json';

function appendOptionalArg(args, flagName, value) {
  if (!value) {
    return;
  }

  args.push(flagName, value);
}

export function buildPilotRolloutReadinessSteps(options = {}) {
  const authSmokeReportPath = options.authSmokeReportPath?.trim() || DEFAULT_AUTH_SMOKE_REPORT_PATH;
  const controlPlaneReportPath = options.controlPlaneReportPath?.trim() || DEFAULT_CONTROL_PLANE_REPORT_PATH;
  const approvalLedgerPath = options.approvalLedgerPath?.trim() || null;
  const outputPath = options.outputPath?.trim() || null;
  const markdownOutputPath = options.markdownOutputPath?.trim() || null;
  const approvalLedgerTemplateOutputPath = options.approvalLedgerTemplateOutputPath?.trim() || null;
  const branchSiteCode = options.branchSiteCode?.trim() || null;
  const governanceSiteCode = options.governanceSiteCode?.trim() || null;
  const marketScope = options.marketScope?.trim() || null;
  const skipBootstrapAuthUsers = options.skipBootstrapAuthUsers === true;
  const skipAuthSmoke = options.skipAuthSmoke === true;
  const skipControlPlane = options.skipControlPlane === true;
  const skipPacketBuild = options.skipPacketBuild === true;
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

  if (!skipControlPlane) {
    steps.push({
      key: 'control_plane_verification',
      label: 'Control-plane full verification',
      command: 'npm',
      args: ['run', 'verify:control-plane:full', '--', '--report-file', controlPlaneReportPath],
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
    ];

    appendOptionalArg(packetBuildArgs, '--approval-ledger', approvalLedgerPath);
    appendOptionalArg(packetBuildArgs, '--output', outputPath);
    appendOptionalArg(packetBuildArgs, '--markdown-output', markdownOutputPath);
    appendOptionalArg(packetBuildArgs, '--approval-ledger-template-output', approvalLedgerTemplateOutputPath);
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
    approvalLedgerPath,
    outputPath,
    markdownOutputPath,
    approvalLedgerTemplateOutputPath,
    branchSiteCode,
    governanceSiteCode,
    marketScope,
    steps,
  };
}