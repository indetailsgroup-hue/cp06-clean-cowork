import { UserLevel } from '../../types/user';

export const useGateAuthority = (level: UserLevel, domainAssigned: boolean = false) => {
  // L4 can pass only assigned domain gates.
  // L5 cannot bypass domain gates (must also be assigned)
  return {
    canPassGate: (level === 'L4' || level === 'L5') ? domainAssigned : (level !== 'S2' && level !== 'L1' && level !== 'L2' && level !== 'L3')
  };
};
