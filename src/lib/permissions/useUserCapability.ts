import { UserLevel, Capability } from '../../types/user';
import { mockCapabilitiesByRole } from './mockCapabilities';

export function useUserCapability(userLevel: UserLevel): Capability[] {
  return mockCapabilitiesByRole[userLevel] || [];
}
