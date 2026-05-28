import React from 'react';
import { GovernanceOverviewDashboard } from './GovernanceOverviewDashboard';

// Minimal mock data for isolated preview purposes
const MOCK_CAVEAT = {
  code: 'NOT_PRODUCTION_RELEASE',
  label: 'NOT production-release',
  description: 'Mock data for preview only'
};

const MOCK_GATES = [
  { 
    id: 'g1', 
    gateType: 'compliance', 
    artifactId: 'art1', 
    currentState: 'pending', 
    requiredEvidence: ['Code review', 'Runtime check'], 
    attachedEvidence: ['ev1', 'ev2'], 
    gateOwnerId: 'system', 
    caveat: MOCK_CAVEAT
  }
] as any[];

const MOCK_SIGNALS = [
  { id: 's1', level: 'high', title: 'Route Testing', description: 'Ensure manual preview routes work' }
];

const MOCK_ACTIONS = [
  { id: 'a1', type: 'verification', title: 'Verify isolated UI', deadline: '2026-06-01' }
];

export const GovernancePreviewRoute: React.FC = () => {
  return (
    <GovernanceOverviewDashboard 
      activeRiskSignals={MOCK_SIGNALS as any} 
      nextActions={MOCK_ACTIONS} 
      urgentGates={MOCK_GATES} 
      onSelectGate={() => {}} 
      onSelectAction={() => {}} 
    />
  );
};
