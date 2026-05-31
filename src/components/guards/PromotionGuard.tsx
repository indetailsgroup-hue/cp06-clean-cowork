import React from 'react';
import { ActionDisabledReason } from '../primitives/ActionDisabledReason';

interface Props {
  children: React.ReactNode;
}

export const PromotionGuard: React.FC<Props> = ({ children }) => {
  return (
    <div className="opacity-50 pointer-events-none cursor-not-allowed">
      {children}
      <ActionDisabledReason reason="Production release / promotion is unavailable by default." />
    </div>
  );
};
