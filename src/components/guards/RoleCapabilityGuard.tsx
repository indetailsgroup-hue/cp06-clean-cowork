import React from 'react';
import { UserLevel, Capability } from '../../types/user';
import { useCanPerformAction } from '../../lib/permissions/useCanPerformAction';
import { PermissionDeniedPanel } from '../primitives/PermissionDeniedPanel';

interface Props {
  userLevel: UserLevel;
  requiredAction: Capability;
  children: React.ReactNode;
  fallbackMode?: 'hide' | 'panel';
}

export const RoleCapabilityGuard: React.FC<Props> = ({ 
  userLevel, 
  requiredAction, 
  children, 
  fallbackMode = 'hide' 
}) => {
  const canPerform = useCanPerformAction(userLevel, requiredAction);

  if (!canPerform) {
    if (fallbackMode === 'panel') {
      return <PermissionDeniedPanel message={`Role ${userLevel} cannot perform action: ${requiredAction}`} />;
    }
    return null;
  }

  return <>{children}</>;
};
