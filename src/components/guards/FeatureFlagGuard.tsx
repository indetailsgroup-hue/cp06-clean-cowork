import React from 'react';

interface Props {
  feature: string;
  enabled?: boolean;
  children: React.ReactNode;
}

export const FeatureFlagGuard: React.FC<Props> = ({ feature, enabled = false, children }) => {
  if (!enabled) return null;
  return <>{children}</>;
};
