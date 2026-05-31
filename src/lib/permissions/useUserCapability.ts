import { UserLevel } from '../../types/user';

export const useUserCapability = (level: UserLevel) => {
  const canApprove = level !== 'S2' && level !== 'L1' && level !== 'L2';
  const canReview = level !== 'S2';
  const canPassGate = level !== 'S2' && level !== 'L1' && level !== 'L2' && level !== 'L3';
  const canPromote = level !== 'S2' && level !== 'L1' && level !== 'L2' && level !== 'L3' && level !== 'L4';
  
  return {
    canApprove,
    canReview,
    canPassGate,
    canPromote,
    level,
  };
};
