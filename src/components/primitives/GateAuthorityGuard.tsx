import React from 'react';
import { UserLevel } from '../../types/user';

import { RoleCapabilityGuard } from './RoleCapabilityGuard';
import { PermissionDeniedPanel } from './PermissionDeniedPanel';

interface Props {
  userLevel: UserLevel;
  gateType: string;
  children: React.ReactNode;
}

export const GateAuthorityGuard: React.FC<Props> = ({
  userLevel,
  gateType,
  children
}) => {
  const isGateOwner = userLevel === 'L4' || userLevel === 'L6';

  if (!isGateOwner) {
    return (
      <PermissionDeniedPanel 
        message={`You do not own the ${gateType} gate.`}
        actionRequired="Requires Gate Owner Authority (L4)"
      />
    );
  }

  return (
    <RoleCapabilityGuard userLevel={userLevel} requiredAction="gate_pass" fallbackMode="panel">
      {children}
    </RoleCapabilityGuard>
  );
};
