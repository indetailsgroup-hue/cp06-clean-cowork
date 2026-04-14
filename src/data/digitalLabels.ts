import { digitalLabelStatuses, type DigitalLabelStatus } from './accessControl';

export { digitalLabelStatuses };
export type { DigitalLabelStatus };
export const DIGITAL_LABEL_STATUS_RESELECT_MESSAGE = 'Live digital label state changed after refresh. Reload the current status before submitting.';

export function getDigitalLabelStatusLabel(status: DigitalLabelStatus | string): string {
  switch (status) {
    case 'draft':
      return 'Draft';
    case 'approved':
      return 'Approved';
    case 'released':
      return 'Released';
    case 'superseded':
      return 'Superseded';
    case 'retired':
      return 'Retired';
    default:
      return status;
  }
}