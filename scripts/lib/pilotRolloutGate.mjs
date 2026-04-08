export const PILOT_ROLLOUT_GATE_MODES = ['review', 'go-no-go'];

function normalizeGateMode(mode) {
  const normalizedMode = typeof mode === 'string' ? mode.trim() : '';
  if (!PILOT_ROLLOUT_GATE_MODES.includes(normalizedMode)) {
    throw new Error(`Unsupported gate mode ${normalizedMode || '<empty>'}. Allowed values: ${PILOT_ROLLOUT_GATE_MODES.join(', ')}`);
  }

  return normalizedMode;
}

function normalizeList(items) {
  return Array.isArray(items) ? items : [];
}

function normalizeRoleToPersonaKey(role) {
  if (typeof role !== 'string') {
    return null;
  }

  const normalizedRole = role.trim();
  if (normalizedRole.length === 0) {
    return null;
  }

  return normalizedRole.split('@')[0] || null;
}

function buildApprovalOwnerHints(packet) {
  const personas = Array.isArray(packet?.authManifest?.personas)
    ? packet.authManifest.personas.filter((persona) => persona && typeof persona === 'object')
    : [];
  const personaEmailByKey = new Map(
    personas
      .filter((persona) => typeof persona.key === 'string' && typeof persona.email === 'string')
      .map((persona) => [persona.key.trim(), persona.email.trim()]),
  );

  const requiredSignOffRoles = normalizeList(packet?.requiredSignOffRoles);
  return Object.fromEntries(requiredSignOffRoles.map((role) => {
    const personaKey = normalizeRoleToPersonaKey(role);
    const suggestedApprovedBy = personaKey ? (personaEmailByKey.get(personaKey) ?? null) : null;
    return [role, suggestedApprovedBy];
  }));
}

export function evaluatePilotRolloutGate(packet, options = {}) {
  if (!packet || typeof packet !== 'object') {
    throw new Error('Invalid pilot rollout packet. Expected a JSON object.');
  }

  const mode = normalizeGateMode(options.mode || 'go-no-go');
  const readiness = packet.readiness && typeof packet.readiness === 'object' ? packet.readiness : {};
  const missingEvidence = normalizeList(readiness.missingEvidence);
  const missingApprovals = normalizeList(readiness.missingApprovals);
  const ready = mode === 'review'
    ? readiness.readyForReview === true
    : readiness.readyForGoNoGo === true;

  return {
    mode,
    ready,
    generatedAt: typeof packet.generatedAt === 'string' ? packet.generatedAt : null,
    branchSiteCode: typeof packet?.rollout?.branchSiteCode === 'string' ? packet.rollout.branchSiteCode : null,
    governanceSiteCode: typeof packet?.rollout?.governanceSiteCode === 'string' ? packet.rollout.governanceSiteCode : null,
    marketScope: typeof packet?.rollout?.marketScope === 'string' ? packet.rollout.marketScope : null,
    missingEvidence,
    missingApprovals,
    evidence: normalizeList(packet.evidence),
    requiredSignOffRoles: normalizeList(packet.requiredSignOffRoles),
    approvalSummary: packet.approvals && typeof packet.approvals === 'object' ? packet.approvals : null,
    approvalOwnerHints: buildApprovalOwnerHints(packet),
  };
}

export function renderPilotRolloutGateSummary(result) {
  const header = `Pilot rollout gate: ${result.mode}`;
  const readinessLine = `Ready: ${result.ready ? 'yes' : 'no'}`;
  const envelopeLine = [
    result.branchSiteCode ? `branch=${result.branchSiteCode}` : null,
    result.governanceSiteCode ? `governance=${result.governanceSiteCode}` : null,
    result.marketScope ? `market=${result.marketScope}` : null,
  ].filter(Boolean).join(' | ');
  const missingEvidenceLine = result.missingEvidence.length > 0
    ? `Missing evidence: ${result.missingEvidence.map((item) => item.label || item.key || 'unknown').join(', ')}`
    : 'Missing evidence: none';
  const missingApprovalsLine = result.missingApprovals.length > 0
    ? `Missing approvals: ${result.missingApprovals.map((item) => item.role || 'unknown').join(', ')}`
    : 'Missing approvals: none';

  return [header, readinessLine, envelopeLine, missingEvidenceLine, missingApprovalsLine]
    .filter((line) => typeof line === 'string' && line.trim().length > 0)
    .join('\n');
}

export function buildPilotRolloutApprovalUpdatesTemplate(result, options = {}) {
  return {
    generatedAt: options.generatedAt ?? new Date().toISOString(),
    gateMode: result.mode,
    branchSiteCode: result.branchSiteCode,
    governanceSiteCode: result.governanceSiteCode,
    marketScope: result.marketScope,
    updates: result.missingApprovals.map((item) => ({
      role: item.role || '',
      status: 'approved',
      approvedBy: '',
      suggestedApprovedBy: item.role ? (result.approvalOwnerHints?.[item.role] ?? null) : null,
      approvedAt: null,
      notes: item.notes ?? null,
    })),
  };
}