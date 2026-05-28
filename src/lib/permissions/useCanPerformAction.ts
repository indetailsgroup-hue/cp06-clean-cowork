import { UserLevel, Capability } from '../../types/user';
import { useUserCapability } from './useUserCapability';

export function useCanPerformAction(userLevel: UserLevel, action: Capability): boolean {
  const capabilities = useUserCapability(userLevel);
  return capabilities.includes(action);
}
