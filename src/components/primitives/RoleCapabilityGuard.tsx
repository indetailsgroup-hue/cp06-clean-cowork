import React from 'react';
import { UserLevel, Capability } from '../../types/user';
import { useCanPerformAction } from '../../lib/permissions/useCanPerformAction';
import { PermissionDeniedPanel } from './PermissionDeniedPanel';

interface Props {
  userLevel: UserLevel;
  requiredAction: Capability;
  children: React.ReactNode;
  fallbackMode?: 'hide' | 'panel' | 'disable';
  disabledReason?: string;
}

export const RoleCapabilityGuard: React.FC<Props> = ({
  userLevel,
  requiredAction,
  children,
  fallbackMode = 'hide',
  disabledReason
}) => {
  const canPerform = useCanPerformAction(userLevel, requiredAction);

  if (canPerform) return <>{children}</>;

  if (fallbackMode === 'hide') return null;
  if (fallbackMode === 'panel') {
    return (
      <PermissionDeniedPanel 
        message={disabledReason || `Missing capability: ${requiredAction}`}
        actionRequired={`Requires ${requiredAction} authority`}
      />
    );
  }

  return (
    <div className="opacity-50 pointer-events-none cursor-not-allowed" title={disabledReason || 'Action disabled'}>
      {children}
    </div>
  );
};
