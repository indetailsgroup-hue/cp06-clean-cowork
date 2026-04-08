import {
  buildPilotAuthManifestPacket,
  DEFAULT_BRANCH_SITE_CODE,
  DEFAULT_GOVERNANCE_SITE_CODE,
  DEFAULT_MARKET_SCOPE,
} from './pilotAuthPersonas.mjs';

export const DEFAULT_PILOT_PACKET_JSON_PATH = 'artifacts/pilot-rollout-packet.json';
export const DEFAULT_PILOT_PACKET_MARKDOWN_PATH = 'artifacts/pilot-rollout-packet.md';
export const DEFAULT_PILOT_APPROVAL_LEDGER_TEMPLATE_PATH = 'artifacts/pilot-rollout-approval-ledger.template.json';

export const PILOT_PACKET_SOURCE_DOCS = [
  {
    key: 'pilot_scope',
    label: 'Pilot Scope Sheet',
    path: 'docs/PILOT_SCOPE_SHEET_TH.md',
  },
  {
    key: 'auth_claim_matrix',
    label: 'Auth Claim Matrix',
    path: 'docs/AUTH_CLAIM_MATRIX_TH.md',
  },
  {
    key: 'phase2b_cut_list',
    label: 'Phase-2B Backlog Cut List',
    path: 'docs/FRANCHISE_EXECUTION_PHASE2B_BACKLOG_CUT_LIST_TH.md',
  },
  {
    key: 'persona_provisioning',
    label: 'Pilot Persona And Site Provisioning Checklist',
    path: 'docs/PILOT_PERSONA_AND_SITE_PROVISIONING_CHECKLIST_TH.md',
  },
  {
    key: 'pilot_signoff',
    label: 'Pilot Sign-Off Checklist',
    path: 'docs/PILOT_SIGNOFF_CHECKLIST_TH.md',
  },
  {
    key: 'auth_bootstrap',
    label: 'Supabase Auth Bootstrap',
    path: 'docs/SUPABASE_AUTH_BOOTSTRAP_TH.md',
  },
  {
    key: 'control_plane_verification',
    label: 'Control Plane Verification',
    path: 'docs/CONTROL_PLANE_VERIFICATION_TH.md',
  },
];

const REQUIRED_SIGNOFF_ROLES = [
  'operations',
  'food_science',
  'qa_release',
  'branch_manager@BKK-SILOM-01',
];

function normalizeRoleKey(role, branchSiteCode) {
  return role === 'branch_manager@BKK-SILOM-01' ? `branch_manager@${branchSiteCode}` : role;
}

function createEvidenceDescriptor({
  key,
  label,
  status,
  path = null,
  summary = null,
  note = null,
}) {
  return {
    key,
    label,
    status,
    path,
    summary,
    note,
  };
}

function buildMissingEvidence(evidenceItems) {
  return evidenceItems
    .filter((item) => item.status !== 'ready')
    .map((item) => ({
      key: item.key,
      label: item.label,
      status: item.status,
      note: item.note,
    }));
}

function summarizeAuthSmokeReport(authSmokeReport) {
  if (!authSmokeReport) {
    return null;
  }

  return {
    generatedAt: authSmokeReport.generatedAt ?? null,
    smokeRunCode: authSmokeReport.smokeRunCode ?? null,
    personaCount: authSmokeReport.personaCount ?? null,
    rlsRehearsalEnabled: authSmokeReport.rlsRehearsalEnabled ?? false,
    cleanup: authSmokeReport.cleanup ?? null,
  };
}

function summarizeControlPlaneReport(controlPlaneReport) {
  if (!controlPlaneReport || typeof controlPlaneReport !== 'object') {
    return null;
  }

  const steps = Array.isArray(controlPlaneReport.steps)
    ? controlPlaneReport.steps.filter((step) => step && typeof step === 'object')
    : [];
  const cleanup = controlPlaneReport.cleanup && typeof controlPlaneReport.cleanup === 'object'
    ? controlPlaneReport.cleanup
    : null;

  return {
    generatedAt: controlPlaneReport.generatedAt ?? controlPlaneReport.completedAt ?? null,
    mode: typeof controlPlaneReport.mode === 'string' ? controlPlaneReport.mode : null,
    includeSmoke: controlPlaneReport.includeSmoke ?? false,
    overallStatus: typeof controlPlaneReport.overallStatus === 'string'
      ? controlPlaneReport.overallStatus
      : null,
    passedStepCount: steps.filter((step) => step.status === 'passed').length,
    failedStepCount: steps.filter((step) => step.status === 'failed').length + (cleanup?.status === 'failed' ? 1 : 0),
    totalStepCount: steps.length + (cleanup?.attempted ? 1 : 0),
    cleanupStatus: typeof cleanup?.status === 'string' ? cleanup.status : null,
  };
}

function deriveControlPlaneEvidenceStatus(controlPlaneEvidencePath, controlPlaneReport) {
  if (!controlPlaneEvidencePath) {
    return 'missing';
  }

  if (!controlPlaneReport || typeof controlPlaneReport !== 'object') {
    return 'ready';
  }

  const overallStatus = typeof controlPlaneReport.overallStatus === 'string'
    ? controlPlaneReport.overallStatus.trim()
    : '';

  if (overallStatus.length === 0) {
    return 'ready';
  }

  return overallStatus === 'passed' ? 'ready' : 'failed';
}

function normalizeApprovalEntry(entry, branchSiteCode) {
  if (!entry || typeof entry !== 'object') {
    return null;
  }

  const role = typeof entry.role === 'string' ? entry.role.trim() : '';
  if (role.length === 0) {
    return null;
  }

  return {
    role: normalizeRoleKey(role, branchSiteCode),
    status: typeof entry.status === 'string' ? entry.status.trim() : 'pending',
    approvedBy: typeof entry.approvedBy === 'string' ? entry.approvedBy.trim() : null,
    approvedAt: typeof entry.approvedAt === 'string' ? entry.approvedAt.trim() : null,
    notes: typeof entry.notes === 'string' ? entry.notes.trim() : null,
  };
}

export function buildPilotApprovalLedgerTemplate(options = {}) {
  const branchSiteCode = options.branchSiteCode?.trim() || DEFAULT_BRANCH_SITE_CODE;
  const governanceSiteCode = options.governanceSiteCode?.trim() || DEFAULT_GOVERNANCE_SITE_CODE;
  const marketScope = options.marketScope?.trim() || DEFAULT_MARKET_SCOPE;
  const generatedAt = options.generatedAt ?? new Date().toISOString();

  return {
    generatedAt,
    branchSiteCode,
    governanceSiteCode,
    marketScope,
    approvals: REQUIRED_SIGNOFF_ROLES.map((role) => ({
      role: normalizeRoleKey(role, branchSiteCode),
      status: 'pending',
      approvedBy: null,
      approvedAt: null,
      notes: null,
    })),
    optionalApprovals: [
      {
        role: 'executive_owner',
        status: 'pending',
        approvedBy: null,
        approvedAt: null,
        notes: 'ใช้เฉพาะ escalation หรือ high-risk path',
      },
    ],
    notes: [
      'Update status to approved only after sign-off is confirmed by the named role owner.',
      'Keep this ledger with the rollout packet so go/no-go readiness can be evaluated from one artifact set.',
    ],
  };
}

function summarizeApprovalLedger(approvalLedger, branchSiteCode) {
  const approvalEntries = Array.isArray(approvalLedger?.approvals)
    ? approvalLedger.approvals.map((entry) => normalizeApprovalEntry(entry, branchSiteCode)).filter(Boolean)
    : [];
  const approvalMap = new Map(approvalEntries.map((entry) => [entry.role, entry]));
  const requiredApprovals = REQUIRED_SIGNOFF_ROLES.map((role) => {
    const normalizedRole = normalizeRoleKey(role, branchSiteCode);
    const entry = approvalMap.get(normalizedRole) ?? null;

    return {
      role: normalizedRole,
      status: entry?.status ?? 'missing',
      approvedBy: entry?.approvedBy ?? null,
      approvedAt: entry?.approvedAt ?? null,
      notes: entry?.notes ?? null,
      ready: entry?.status === 'approved',
    };
  });

  return {
    provided: approvalEntries.length > 0,
    requiredApprovals,
    missingRequiredApprovals: requiredApprovals.filter((entry) => entry.ready !== true).map((entry) => ({
      role: entry.role,
      status: entry.status,
      notes: entry.notes,
    })),
  };
}

export function buildPilotRolloutPacket(options = {}) {
  const branchSiteCode = options.branchSiteCode?.trim() || DEFAULT_BRANCH_SITE_CODE;
  const governanceSiteCode = options.governanceSiteCode?.trim() || DEFAULT_GOVERNANCE_SITE_CODE;
  const marketScope = options.marketScope?.trim() || DEFAULT_MARKET_SCOPE;
  const authManifest = options.authManifest ?? buildPilotAuthManifestPacket({
    branchSiteCode,
    governanceSiteCode,
    marketScope,
  });
  const authSmokeReport = options.authSmokeReport ?? null;
  const authSmokeReportPath = options.authSmokeReportPath?.trim() || null;
  const controlPlaneEvidencePath = options.controlPlaneEvidencePath?.trim() || null;
  const controlPlaneReport = options.controlPlaneReport ?? null;
  const approvalLedger = options.approvalLedger ?? null;
  const approvalLedgerPath = options.approvalLedgerPath?.trim() || null;
  const extraEvidencePaths = options.extraEvidencePaths ?? [];
  const generatedAt = options.generatedAt ?? new Date().toISOString();
  const approvalSummary = summarizeApprovalLedger(approvalLedger, branchSiteCode);
  const controlPlaneEvidenceStatus = deriveControlPlaneEvidenceStatus(controlPlaneEvidencePath, controlPlaneReport);
  const controlPlaneSummary = summarizeControlPlaneReport(controlPlaneReport);

  const evidence = [
    createEvidenceDescriptor({
      key: 'auth_manifest',
      label: 'Auth Manifest Packet',
      status: 'ready',
      path: null,
      summary: {
        personaCount: authManifest.personaCount,
        smokePersonaCount: authManifest.smokePersonaCount,
        branchSiteCode: authManifest.branchSiteCode,
        governanceSiteCode: authManifest.governanceSiteCode,
        marketScope: authManifest.marketScope,
      },
      note: 'Generated directly from the shared pilot auth manifest source in the repo.',
    }),
    createEvidenceDescriptor({
      key: 'auth_smoke',
      label: 'Auth Smoke Summary',
      status: authSmokeReport ? 'ready' : 'missing',
      path: authSmokeReportPath,
      summary: summarizeAuthSmokeReport(authSmokeReport),
      note: authSmokeReport
        ? 'Smoke summary loaded successfully.'
        : 'Run npm run supabase:smoke-auth -- --report-file artifacts/auth-smoke-summary.json and attach the generated JSON summary.',
    }),
    createEvidenceDescriptor({
      key: 'control_plane',
      label: 'Control Plane Verification Evidence',
      status: controlPlaneEvidenceStatus,
      path: controlPlaneEvidencePath,
      summary: controlPlaneSummary,
      note: controlPlaneEvidenceStatus === 'ready'
        ? 'Control-plane verification evidence loaded successfully.'
        : controlPlaneEvidenceStatus === 'failed'
          ? 'Control-plane verification report shows a failing step. Fix the failing step and rerun verification before go/no-go.'
          : 'Run npm run verify:control-plane:full -- --report-file artifacts/control-plane-verification-summary.json and attach the generated JSON summary.',
    }),
    createEvidenceDescriptor({
      key: 'approval_ledger',
      label: 'Approval Ledger',
      status: approvalLedger ? 'ready' : 'missing',
      path: approvalLedgerPath,
      summary: approvalSummary.provided
        ? {
          approvedRequiredRoles: approvalSummary.requiredApprovals.filter((entry) => entry.ready).length,
          totalRequiredRoles: approvalSummary.requiredApprovals.length,
        }
        : null,
      note: approvalLedger
        ? 'Approval ledger loaded successfully.'
        : 'Attach a filled approval ledger JSON when sign-off owners start approving the packet.',
    }),
  ];

  for (const extraPath of extraEvidencePaths) {
    evidence.push(createEvidenceDescriptor({
      key: `extra:${extraPath}`,
      label: 'Additional Evidence',
      status: 'ready',
      path: extraPath,
      summary: null,
      note: 'Additional attachment supplied by the operator.',
    }));
  }

  const missingEvidence = buildMissingEvidence(evidence);

  return {
    schemaVersion: 1,
    generatedAt,
    rollout: {
      type: 'first-production-rollout',
      branchSiteCode,
      governanceSiteCode,
      marketScope,
      runtimeAuthority: 'active release_projections',
      governanceAuthority: [
        'knowledge_packages',
        'review_tasks',
        'knowledge_documents',
        'release workflow at HQ',
      ],
      observedExecutionTruth: [
        'production_batches',
        'operational_override_requests',
        'training_verifications',
        'station_certifications',
        'dispatch_handover_events',
      ],
    },
    sourceDocuments: PILOT_PACKET_SOURCE_DOCS,
    requiredSignOffRoles: REQUIRED_SIGNOFF_ROLES.map((role) => normalizeRoleKey(role, branchSiteCode)),
    evidence,
    authManifest,
    authSmokeReport,
    approvalLedger,
    approvals: approvalSummary,
    readiness: {
      missingEvidence,
      missingApprovals: approvalSummary.missingRequiredApprovals,
      readyForReview: missingEvidence.length === 0,
      readyForGoNoGo: missingEvidence.length === 0 && approvalSummary.missingRequiredApprovals.length === 0,
    },
  };
}

export function renderPilotRolloutPacketMarkdown(packet) {
  const evidenceRows = packet.evidence
    .map((item) => `| ${item.label} | ${item.status} | ${item.path ?? '-'} | ${item.note ?? '-'} |`)
    .join('\n');
  const sourceDocLines = packet.sourceDocuments
    .map((document, index) => `${index + 1}. ${document.label}: ${document.path}`)
    .join('\n');
  const signoffLines = packet.requiredSignOffRoles
    .map((role) => `- [ ] ${role}`)
    .join('\n');
  const approvalRows = packet.approvals.requiredApprovals
    .map((entry) => `| ${entry.role} | ${entry.status} | ${entry.approvedBy ?? '-'} | ${entry.approvedAt ?? '-'} | ${entry.notes ?? '-'} |`)
    .join('\n');
  const missingLines = packet.readiness.missingEvidence.length > 0
    ? packet.readiness.missingEvidence
      .map((item) => `- ${item.label}: ${item.note ?? item.status}`)
      .join('\n')
    : '- ไม่มี evidence ที่ขาดอยู่ใน packet ปัจจุบัน';
  const missingApprovalLines = packet.readiness.missingApprovals.length > 0
    ? packet.readiness.missingApprovals
      .map((item) => `- ${item.role}: ${item.notes ?? item.status}`)
      .join('\n')
    : '- approval จาก required roles ครบแล้ว';

  return `# Pilot Rollout Packet\n\nGenerated at: ${packet.generatedAt}\n\n## Rollout Envelope\n\n- Branch site: ${packet.rollout.branchSiteCode}\n- Governance site: ${packet.rollout.governanceSiteCode}\n- Market scope: ${packet.rollout.marketScope}\n- Runtime authority: ${packet.rollout.runtimeAuthority}\n- Ready for review: ${packet.readiness.readyForReview ? 'yes' : 'no'}\n- Ready for go/no-go: ${packet.readiness.readyForGoNoGo ? 'yes' : 'no'}\n\n## Evidence Status\n\n| Evidence | Status | Path | Note |\n| --- | --- | --- | --- |\n${evidenceRows}\n\n## Required Sign-Off Roles\n\n${signoffLines}\n\n## Approval Status\n\n| Role | Status | Approved By | Approved At | Notes |\n| --- | --- | --- | --- | --- |\n${approvalRows}\n\n## Source Documents\n\n${sourceDocLines}\n\n## Missing Evidence\n\n${missingLines}\n\n## Missing Approvals\n\n${missingApprovalLines}\n`;
}