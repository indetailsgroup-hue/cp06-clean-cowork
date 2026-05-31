import React from 'react';
import { UserLevel } from '../../types/user';
import { useGateAuthority } from '../../lib/permissions/useGateAuthority';
import { ActionDisabledReason } from '../primitives/ActionDisabledReason';

interface Props {
  userLevel: UserLevel;
  domainAssigned?: boolean;
  gateType?: string;
  children: React.ReactNode;
}

export const GateAuthorityGuard: React.FC<Props> = ({ userLevel, domainAssigned = false, gateType, children }) => {
  const { canPassGate } = useGateAuthority(userLevel, domainAssigned);

  if (!canPassGate) {
    let reason = "You do not have authority to pass this gate.";
    if (userLevel === 'L1' || userLevel === 'L2') reason = "L1/L2 cannot pass gates.";
    if (userLevel === 'L3') reason = "L3 can review/recommend but cannot pass gate.";
    if (userLevel === 'S2') reason = "S2 AI actor cannot pass gates.";
    if ((userLevel === 'L4' || userLevel === 'L5') && !domainAssigned) reason = `${userLevel} can pass only assigned domain gates.`;

    return (
      <div className="opacity-50 pointer-events-none cursor-not-allowed">
        {children}
        <ActionDisabledReason reason={reason} />
      </div>
    );
  }

  return <>{children}</>;
};
