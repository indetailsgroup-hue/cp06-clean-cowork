import React from 'react';
import { GateReviewDashboard } from './GateReviewDashboard';
import { ArtifactCloseOutDashboard } from './ArtifactCloseOutDashboard';
import { GovernanceOverviewDashboard } from './GovernanceOverviewDashboard';

// Minimal mock data for preview purposes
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
  { id: 's1', level: 'high', title: 'Route Testing', description: 'Ensure routes work' }
];

const MOCK_ACTIONS = [
  { id: 'a1', type: 'verification', title: 'Verify UI', deadline: '2026-05-30' }
];

const MOCK_ARTIFACT = { 
  id: 'art1', 
  displayName: 'FE-06 Plan', 
  module: 'core', 
  state: 'reviewing', 
  ownerId: 'system',
  riskLevel: 'medium',
  evidenceCount: 3,
  gateStatus: 'pending',
  updatedAt: '2026-05-30T10:00:00Z',
  verificationLabel: 'verified-by-inspection',
  boundaryCaveats: [MOCK_CAVEAT]
} as any;

export const FoundationPreviewRoute: React.FC = () => {
  const currentPathname = typeof window === 'undefined' ? '/' : window.location.pathname;

  if (currentPathname === '/foundation-preview/gate-review') {
    return <GateReviewDashboard pendingGates={MOCK_GATES} activeGate={MOCK_GATES[0]} userLevel="S2" onSelectGate={() => {}} />;
  }
  
  if (currentPathname === '/foundation-preview/close-out') {
    return <ArtifactCloseOutDashboard 
             artifact={MOCK_ARTIFACT} 
             scopeItems={[]} 
             evidenceCount={3} 
             verificationLabels={['operator-stated']} 
             deferredItems={[]} 
           />;
  }
  
  if (currentPathname === '/foundation-preview/governance') {
    return <GovernanceOverviewDashboard activeRiskSignals={MOCK_SIGNALS as any} nextActions={MOCK_ACTIONS} urgentGates={MOCK_GATES} onSelectGate={() => {}} onSelectAction={() => {}} />;
  }

  // Default index for /foundation-preview
  return (
    <div className="p-8 min-h-screen bg-[#0D0D0F] text-neutral-200">
      <h1 className="text-3xl font-bold mb-6">Foundation Preview Showcase</h1>
      <p className="mb-4 text-neutral-400">Select a mocked dashboard to preview:</p>
      <ul className="space-y-4">
        <li>
          <a href="/foundation-preview/governance" className="text-indigo-400 hover:underline">Governance Overview Dashboard</a>
        </li>
        <li>
          <a href="/foundation-preview/gate-review" className="text-indigo-400 hover:underline">Gate Review Dashboard</a>
        </li>
        <li>
          <a href="/foundation-preview/close-out" className="text-indigo-400 hover:underline">Artifact Close-Out Dashboard</a>
        </li>
      </ul>
    </div>
  );
};
