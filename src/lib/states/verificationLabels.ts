import { VerificationLabel } from '../../types/evidence';

export const VERIFICATION_LABELS: Record<VerificationLabel, VerificationLabel> = {
  'operator-stated': 'operator-stated',
  'verified-by-inspection': 'verified-by-inspection',
  'verified-by-gate': 'verified-by-gate',
  'NOT re-verified at runtime': 'NOT re-verified at runtime',
  'NOT test-run': 'NOT test-run',
  'NOT E2E-verified': 'NOT E2E-verified',
  'NOT migration-executed': 'NOT migration-executed',
  'NOT production-release': 'NOT production-release'
};
