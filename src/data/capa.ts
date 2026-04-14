export const capaCaseStatuses = ['open', 'in_progress', 'awaiting_verification', 'closed', 'void'] as const;

export type CapaCaseStatus = typeof capaCaseStatuses[number];
export const CAPA_TRANSITION_RESELECT_MESSAGE = 'Live CAPA case state changed after refresh. Choose a current transition before submitting.';
export const CAPA_ASSIGNMENT_RESELECT_MESSAGE = 'Live CAPA case assignment changed after refresh. Reload the current owner and due date before submitting.';

export type ResolvedCapaTransitionState = {
  transitionOptions: readonly CapaCaseStatus[];
  selectedNextStatus: CapaCaseStatus | '';
  nextStatusIsValid: boolean;
  nextStatusNeedsReview: boolean;
  isTerminalCase: boolean;
};

export const capaTriggerTypes = ['environmental_check', 'dispatch_handover_event', 'operational_override_request'] as const;

export type CapaTriggerType = typeof capaTriggerTypes[number];

export const capaEvidenceTypeSuggestions = [
  'photo',
  'cleaning_log',
  'atp_reswab',
  'training_brief',
  'verification_record',
  'root_cause_note',
] as const;

function humanizeKey(value: string): string {
  return value
    .split('_')
    .filter((part) => part.length > 0)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(' ');
}

export function isCapaCaseStatus(value: unknown): value is CapaCaseStatus {
  return typeof value === 'string' && capaCaseStatuses.includes(value as CapaCaseStatus);
}

export function getCapaCaseStatusLabel(status: CapaCaseStatus | string): string {
  switch (status) {
    case 'open':
      return 'Open';
    case 'in_progress':
      return 'In progress';
    case 'awaiting_verification':
      return 'Awaiting verification';
    case 'closed':
      return 'Closed';
    case 'void':
      return 'Void';
    default:
      return status;
  }
}

export function getCapaTriggerTypeLabel(triggerType: CapaTriggerType | string): string {
  switch (triggerType) {
    case 'environmental_check':
      return 'Environmental check';
    case 'dispatch_handover_event':
      return 'Dispatch handover event';
    case 'operational_override_request':
      return 'Operational override request';
    default:
      return humanizeKey(triggerType);
  }
}

export function getCapaEvidenceTypeLabel(value: string): string {
  if (value.trim().length === 0) {
    return 'Unknown evidence';
  }

  return humanizeKey(value);
}

export function isTerminalCapaCaseStatus(status: CapaCaseStatus | string): boolean {
  return status === 'closed' || status === 'void';
}

export function getNextCapaCaseStatuses(status: CapaCaseStatus): readonly CapaCaseStatus[] {
  switch (status) {
    case 'open':
      return ['in_progress', 'void'];
    case 'in_progress':
      return ['awaiting_verification', 'void'];
    case 'awaiting_verification':
      return ['in_progress', 'closed', 'void'];
    case 'closed':
    case 'void':
      return [];
    default:
      return [];
  }
}

export function resolveCapaTransitionState(
  currentStatus: CapaCaseStatus | string,
  draftNextStatus: CapaCaseStatus | string | null | undefined,
): ResolvedCapaTransitionState {
  const transitionOptions = isCapaCaseStatus(currentStatus)
    ? getNextCapaCaseStatuses(currentStatus)
    : [];
  const nextStatusIsValid = typeof draftNextStatus === 'string'
    && isCapaCaseStatus(draftNextStatus)
    && transitionOptions.includes(draftNextStatus);

  return {
    transitionOptions,
    selectedNextStatus: nextStatusIsValid ? draftNextStatus : '',
    nextStatusIsValid,
    nextStatusNeedsReview: transitionOptions.length > 0 && !nextStatusIsValid,
    isTerminalCase: isTerminalCapaCaseStatus(currentStatus),
  };
}