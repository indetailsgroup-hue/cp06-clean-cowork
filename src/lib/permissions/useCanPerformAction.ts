import { useUserCapability } from './useUserCapability';
import { UserLevel, Capability } from '../../types/user';

export const useCanPerformAction = (level: UserLevel, action: Capability): boolean => {
  const { canApprove, canReview, canPassGate, canPromote } = useUserCapability(level);
  
  if (level === 'S2') return false; // AI cannot approve/pass/promote

  switch (action) {
    case 'gate_pass': return canPassGate;
    case 'promote': return canPromote;
    case 'accept_candidate': return canApprove;
    case 'submit_review': return canReview;
    default: return true;
  }
};
