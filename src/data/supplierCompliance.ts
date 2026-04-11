export const vendorApprovalStatuses = [
  'pending_review',
  'approved',
  'conditionally_approved',
  'suspended',
  'revoked',
] as const;

export type VendorApprovalStatus = typeof vendorApprovalStatuses[number];
export const SUPPLIER_VENDOR_APPROVAL_RESELECT_MESSAGE = 'Live vendor approval state changed after refresh. Reload the current status before submitting.';

export const coaVerificationStatuses = [
  'pending',
  'accepted',
  'accepted_with_deviation',
  'rejected',
  'superseded',
] as const;

export type CoaVerificationStatus = typeof coaVerificationStatuses[number];
export const SUPPLIER_COA_VERIFICATION_RESELECT_MESSAGE = 'Live supplier COA state changed after refresh. Reload the current verification status before submitting.';

export const riskLevels = ['low', 'medium', 'high', 'red_zone'] as const;

export type RiskLevel = typeof riskLevels[number];

export function getVendorApprovalStatusLabel(status: VendorApprovalStatus | string): string {
  switch (status) {
    case 'pending_review':
      return 'Pending review';
    case 'approved':
      return 'Approved';
    case 'conditionally_approved':
      return 'Conditionally approved';
    case 'suspended':
      return 'Suspended';
    case 'revoked':
      return 'Revoked';
    default:
      return status;
  }
}

export function getCoaVerificationStatusLabel(status: CoaVerificationStatus | string): string {
  switch (status) {
    case 'pending':
      return 'Pending';
    case 'accepted':
      return 'Accepted';
    case 'accepted_with_deviation':
      return 'Accepted with deviation';
    case 'rejected':
      return 'Rejected';
    case 'superseded':
      return 'Superseded';
    default:
      return status;
  }
}

export function getRiskLevelLabel(level: RiskLevel | string): string {
  switch (level) {
    case 'low':
      return 'Low risk';
    case 'medium':
      return 'Medium risk';
    case 'high':
      return 'High risk';
    case 'red_zone':
      return 'Red zone';
    default:
      return level;
  }
}

export function getAllowedVendorApprovalStatuses(currentStatus: VendorApprovalStatus | string): readonly VendorApprovalStatus[] {
  switch (currentStatus) {
    case 'approved':
    case 'conditionally_approved':
    case 'suspended':
      return ['approved', 'conditionally_approved', 'suspended', 'revoked'];
    case 'revoked':
      return ['revoked'];
    case 'pending_review':
    default:
      return vendorApprovalStatuses;
  }
}

export function requiresCoaDeviationSummary(status: CoaVerificationStatus | string): boolean {
  return status === 'accepted_with_deviation' || status === 'rejected';
}