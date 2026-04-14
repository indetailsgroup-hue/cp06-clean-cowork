import { type AppAccessClaims } from './accessControl';
import { type CapaCaseSummary } from './capaBackend';
import { getEnvironmentalCheckTypeLabel, getEnvironmentalStationLabel, getEnvironmentalZoneLabel, getMeasurePassFailLabel } from './environmentalChecks';
import { type EnvironmentalCheckSummary } from './environmentalChecksBackend';
import { type CapaDispatchTriggerSummary, type CapaOperationalOverrideTriggerSummary } from './capaDashboardBackend';

export type CapaOpenFormState = {
  capaCode: string;
  title: string;
  ownerEmployeeCode: string;
  dueAt: string;
  problemStatement: string;
  containmentAction: string;
};

export const capaAttentionLevels = ['overdue', 'due_soon', 'scheduled', 'no_due', 'completed'] as const;

export type CapaAttentionLevel = typeof capaAttentionLevels[number];

export type CapaAttentionSummary = {
  overdueCount: number;
  dueSoonCount: number;
  scheduledCount: number;
  noDueCount: number;
  completedCount: number;
};

const hourInMilliseconds = 60 * 60 * 1000;
const dueSoonThresholdHours = 24;

function formatEnumLabel(value: string | null | undefined): string {
  if (!value) {
    return 'unknown';
  }

  return value.replace(/_/g, ' ');
}

function toValidDate(value: string | Date | null | undefined): Date | null {
  if (!value) {
    return null;
  }

  const parsedDate = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsedDate.getTime()) ? null : parsedDate;
}

function addHours(baseDate: Date, hours: number): Date {
  return new Date(baseDate.getTime() + (hours * hourInMilliseconds));
}

function trimOrEmpty(value: string | null | undefined): string {
  return value?.trim() ?? '';
}

function getSuggestedOwnerEmployeeCode(claims: Pick<AppAccessClaims, 'employeeCode'>): string {
  return trimOrEmpty(claims.employeeCode);
}

function clampDueDateByDeadline(candidateDate: Date, deadline: string | null | undefined): Date {
  const deadlineDate = toValidDate(deadline);
  if (!deadlineDate) {
    return candidateDate;
  }

  return deadlineDate.getTime() < candidateDate.getTime() ? deadlineDate : candidateDate;
}

export function formatDateTimeLocalInputValue(value: string | Date | null | undefined): string {
  const parsedDate = toValidDate(value);
  if (!parsedDate) {
    return '';
  }

  const year = parsedDate.getFullYear();
  const month = String(parsedDate.getMonth() + 1).padStart(2, '0');
  const day = String(parsedDate.getDate()).padStart(2, '0');
  const hours = String(parsedDate.getHours()).padStart(2, '0');
  const minutes = String(parsedDate.getMinutes()).padStart(2, '0');

  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

export function buildEnvironmentalCapaOpenFormState(
  check: EnvironmentalCheckSummary,
  claims: Pick<AppAccessClaims, 'employeeCode'>,
  now: Date = new Date(),
): CapaOpenFormState {
  const stationLabel = getEnvironmentalStationLabel(check.stationCode);
  const zoneLabel = getEnvironmentalZoneLabel(check.zoneCode);
  const resultLabel = getMeasurePassFailLabel(check.resultStatus);
  const anchorDate = toValidDate(check.observedAt) ?? now;

  let dueInHours = 24;
  if (check.resultStatus === 'fail') {
    dueInHours = check.followUpRequired ? 4 : 6;
  } else if (check.resultStatus === 'warning') {
    dueInHours = check.followUpRequired ? 8 : 12;
  } else if (check.followUpRequired) {
    dueInHours = 12;
  }

  return {
    capaCode: `CAPA-${check.checkCode}`,
    title: `Environmental follow-up ${check.checkCode}`,
    ownerEmployeeCode: getSuggestedOwnerEmployeeCode(claims),
    dueAt: formatDateTimeLocalInputValue(addHours(anchorDate, dueInHours)),
    problemStatement: `${getEnvironmentalCheckTypeLabel(check.checkType)} at ${zoneLabel} / ${stationLabel} returned ${resultLabel}.`,
    containmentAction: check.followUpRequired ? 'Hold the affected area, reclean, and verify before the next batch starts.' : '',
  };
}

export function buildDispatchCapaOpenFormState(
  handover: CapaDispatchTriggerSummary,
  claims: Pick<AppAccessClaims, 'employeeCode'>,
  now: Date = new Date(),
): CapaOpenFormState {
  const anchorDate = toValidDate(handover.recordedAt) ?? now;
  const handoverStatus = trimOrEmpty(handover.handoverStatus).toLowerCase();
  const sealCheck = trimOrEmpty(handover.sealCheck).toLowerCase();

  let dueInHours = 8;
  if (
    handoverStatus.includes('reject')
    || handoverStatus.includes('fail')
    || handoverStatus.includes('exception')
    || sealCheck === 'fail'
    || (typeof handover.finalTempC === 'number' && handover.finalTempC < 60)
  ) {
    dueInHours = 2;
  } else if (
    handoverStatus.includes('delay')
    || handoverStatus.includes('warning')
    || sealCheck === 'warning'
    || (typeof handover.delayMinutes === 'number' && handover.delayMinutes > 0)
  ) {
    dueInHours = 4;
  }

  return {
    capaCode: `CAPA-${handover.orderReference}`,
    title: `Dispatch handover follow-up ${handover.orderReference}`,
    ownerEmployeeCode: getSuggestedOwnerEmployeeCode(claims),
    dueAt: formatDateTimeLocalInputValue(addHours(anchorDate, dueInHours)),
    problemStatement: `Dispatch handover ${handover.orderReference} for ${handover.menuKey} is currently ${formatEnumLabel(handover.handoverStatus)} with seal ${formatEnumLabel(handover.sealCheck)}${typeof handover.delayMinutes === 'number' ? ` and ${handover.delayMinutes} minute delay` : ''}.`,
    containmentAction: 'Hold release, verify packaging and temperature controls, then document the next approved handover decision.',
  };
}

export function buildOperationalOverrideCapaOpenFormState(
  overrideRequest: CapaOperationalOverrideTriggerSummary,
  claims: Pick<AppAccessClaims, 'employeeCode'>,
  now: Date = new Date(),
): CapaOpenFormState {
  const anchorDate = toValidDate(overrideRequest.effectiveFrom) ?? toValidDate(overrideRequest.createdAt) ?? now;

  let dueInHours = 12;
  if (overrideRequest.riskLevel === 'high') {
    dueInHours = 4;
  } else if (overrideRequest.riskLevel === 'medium') {
    dueInHours = 8;
  }

  if (overrideRequest.requestStatus === 'submitted' || overrideRequest.requestStatus === 'pending_review') {
    dueInHours = Math.min(dueInHours, 8);
  }

  const suggestedDueDate = clampDueDateByDeadline(addHours(anchorDate, dueInHours), overrideRequest.effectiveUntil);

  return {
    capaCode: `CAPA-${overrideRequest.overrideCode}`,
    title: `Operational override follow-up ${overrideRequest.overrideCode}`,
    ownerEmployeeCode: getSuggestedOwnerEmployeeCode(claims),
    dueAt: formatDateTimeLocalInputValue(suggestedDueDate),
    problemStatement: `Operational override ${overrideRequest.overrideCode} for ${formatEnumLabel(overrideRequest.targetScope)} ${overrideRequest.targetKey ?? overrideRequest.siteCode} is ${formatEnumLabel(overrideRequest.requestStatus)} at ${formatEnumLabel(overrideRequest.riskLevel)} risk.`,
    containmentAction: 'Validate the approved window, confirm evidence sufficiency, and revert the override if risk or justification can no longer be defended.',
  };
}

export function getCapaAttentionLevel(capaCase: Pick<CapaCaseSummary, 'status' | 'dueAt'>, now: Date = new Date()): CapaAttentionLevel {
  if (capaCase.status === 'closed' || capaCase.status === 'void') {
    return 'completed';
  }

  const dueDate = toValidDate(capaCase.dueAt);
  if (!dueDate) {
    return 'no_due';
  }

  const timeToDue = dueDate.getTime() - now.getTime();
  if (timeToDue < 0) {
    return 'overdue';
  }

  if (timeToDue <= dueSoonThresholdHours * hourInMilliseconds) {
    return 'due_soon';
  }

  return 'scheduled';
}

export function getCapaAttentionLabel(level: CapaAttentionLevel): string {
  switch (level) {
    case 'overdue':
      return 'Overdue';
    case 'due_soon':
      return 'Due soon';
    case 'scheduled':
      return 'Scheduled';
    case 'no_due':
      return 'No due date';
    case 'completed':
      return 'Completed';
    default:
      return level;
  }
}

export function summarizeCapaAttention(
  capaCases: readonly Pick<CapaCaseSummary, 'status' | 'dueAt'>[],
  now: Date = new Date(),
): CapaAttentionSummary {
  return capaCases.reduce<CapaAttentionSummary>((summary, capaCase) => {
    const level = getCapaAttentionLevel(capaCase, now);

    if (level === 'overdue') {
      summary.overdueCount += 1;
    } else if (level === 'due_soon') {
      summary.dueSoonCount += 1;
    } else if (level === 'scheduled') {
      summary.scheduledCount += 1;
    } else if (level === 'no_due') {
      summary.noDueCount += 1;
    } else {
      summary.completedCount += 1;
    }

    return summary;
  }, {
    overdueCount: 0,
    dueSoonCount: 0,
    scheduledCount: 0,
    noDueCount: 0,
    completedCount: 0,
  });
}