import { buildPilotApprovalLedgerTemplate } from './pilotRolloutPacket.mjs';

export const DEFAULT_PILOT_APPROVAL_LEDGER_PATH = 'artifacts/pilot-rollout-approval-ledger.json';
export const PILOT_APPROVAL_LEDGER_STATUSES = ['pending', 'approved'];

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeOptionalString(value) {
  if (typeof value !== 'string') {
    return null;
  }

  const normalized = value.trim();
  return normalized.length > 0 ? normalized : null;
}

function listLedgerEntries(ledger) {
  return [
    ...(Array.isArray(ledger?.approvals) ? ledger.approvals : []),
    ...(Array.isArray(ledger?.optionalApprovals) ? ledger.optionalApprovals : []),
  ].filter((entry) => entry && typeof entry === 'object' && typeof entry.role === 'string');
}

export function ensurePilotApprovalLedger(ledger, options = {}) {
  if (ledger && typeof ledger === 'object') {
    return ledger;
  }

  return buildPilotApprovalLedgerTemplate(options);
}

export function resolvePilotApprovalLedgerRole(ledger, requestedRole) {
  const normalizedRole = normalizeOptionalString(requestedRole);
  if (!normalizedRole) {
    throw new Error('Missing approval role. Pass --role with one of the roles from the approval ledger.');
  }

  const ledgerEntries = listLedgerEntries(ledger);
  const exactMatch = ledgerEntries.find((entry) => entry.role.trim() === normalizedRole) ?? null;
  if (exactMatch) {
    return exactMatch.role.trim();
  }

  if (!normalizedRole.includes('@')) {
    const shorthandMatches = ledgerEntries.filter((entry) => entry.role.trim().startsWith(`${normalizedRole}@`));
    if (shorthandMatches.length === 1) {
      return shorthandMatches[0].role.trim();
    }
  }

  const availableRoles = ledgerEntries.map((entry) => entry.role.trim()).sort();
  throw new Error(`Approval role ${normalizedRole} not found in the ledger. Available roles: ${availableRoles.join(', ')}`);
}

export function updatePilotApprovalLedgerEntry(ledgerInput, options = {}) {
  const ledger = ensurePilotApprovalLedger(ledgerInput, options.templateOptions);
  const resolvedRole = resolvePilotApprovalLedgerRole(ledger, options.role);
  const status = normalizeOptionalString(options.status) || 'approved';

  if (!PILOT_APPROVAL_LEDGER_STATUSES.includes(status)) {
    throw new Error(`Unsupported approval status ${status}. Allowed values: ${PILOT_APPROVAL_LEDGER_STATUSES.join(', ')}`);
  }

  const providedApprovedBy = normalizeOptionalString(options.approvedBy);
  const providedApprovedAt = normalizeOptionalString(options.approvedAt);
  const hasNotesOverride = Object.prototype.hasOwnProperty.call(options, 'notes');
  const nextNotes = hasNotesOverride ? normalizeOptionalString(options.notes) : undefined;
  const clearNotes = options.clearNotes === true;

  if (status === 'approved' && !providedApprovedBy) {
    throw new Error('Missing --approved-by for approved status. Record the approval owner explicitly for traceability.');
  }

  let updatedEntry = null;
  let updatedSection = null;

  const updateEntries = (entries, sectionName) => entries.map((entry) => {
    if (entry.role !== resolvedRole) {
      return entry;
    }

    const nextEntry = {
      ...entry,
      status,
      approvedBy: status === 'approved' ? providedApprovedBy : null,
      approvedAt: status === 'approved' ? (providedApprovedAt || new Date().toISOString()) : null,
      notes: clearNotes ? null : (hasNotesOverride ? nextNotes : (entry.notes ?? null)),
    };

    updatedEntry = nextEntry;
    updatedSection = sectionName;
    return nextEntry;
  });

  const approvals = Array.isArray(ledger.approvals) ? updateEntries(ledger.approvals, 'approvals') : [];
  const optionalApprovals = Array.isArray(ledger.optionalApprovals)
    ? updateEntries(ledger.optionalApprovals, 'optionalApprovals')
    : [];

  if (!updatedEntry || !updatedSection) {
    throw new Error(`Approval role ${resolvedRole} was resolved but no writable entry was found in the ledger.`);
  }

  return {
    ledger: {
      ...ledger,
      approvals,
      optionalApprovals,
    },
    resolvedRole,
    updatedSection,
    updatedEntry,
  };
}

function normalizePilotApprovalLedgerUpdate(update, index) {
  if (!isPlainObject(update)) {
    throw new Error(`Invalid approval update at index ${index}. Each update must be a JSON object.`);
  }

  const role = normalizeOptionalString(update.role);
  if (!role) {
    throw new Error(`Missing approval role at index ${index}. Each update must include a role.`);
  }

  const normalizedUpdate = {
    role,
    status: update.status,
    approvedBy: update.approvedBy,
    approvedAt: update.approvedAt,
    clearNotes: update.clearNotes === true,
  };

  if (Object.prototype.hasOwnProperty.call(update, 'notes')) {
    normalizedUpdate.notes = update.notes;
  }

  return normalizedUpdate;
}

export function updatePilotApprovalLedgerEntries(ledgerInput, updates, options = {}) {
  if (!Array.isArray(updates) || updates.length === 0) {
    throw new Error('Missing approval updates. Pass at least one update item.');
  }

  let nextLedger = ensurePilotApprovalLedger(ledgerInput, options.templateOptions);
  const appliedUpdates = [];

  for (const [index, update] of updates.entries()) {
    const normalizedUpdate = normalizePilotApprovalLedgerUpdate(update, index);
    const result = updatePilotApprovalLedgerEntry(nextLedger, {
      ...normalizedUpdate,
      templateOptions: options.templateOptions,
    });

    nextLedger = result.ledger;
    appliedUpdates.push({
      resolvedRole: result.resolvedRole,
      updatedSection: result.updatedSection,
      updatedEntry: result.updatedEntry,
    });
  }

  return {
    ledger: nextLedger,
    updates: appliedUpdates,
  };
}