import React from 'react';
import { useBoundaryRequirement } from '../../lib/permissions/useBoundaryRequirement';
import { ActionDisabledReason } from '../primitives/ActionDisabledReason';

interface Props {
  hasRuntimeEvidence?: boolean;
  children: React.ReactNode;
}

export const RuntimeVerificationGuard: React.FC<Props> = ({ hasRuntimeEvidence = false, children }) => {
  const { canRuntimeVerify } = useBoundaryRequirement(hasRuntimeEvidence, false);

  if (!canRuntimeVerify) {
    return (
      <div className="opacity-50 pointer-events-none">
        {children}
        <ActionDisabledReason reason="Runtime verification is disabled without runtime evidence." />
      </div>
    );
  }

  return <>{children}</>;
};
