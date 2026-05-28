import React, { useEffect, useState } from 'react';
import { GovernanceOverviewDashboard } from './GovernanceOverviewDashboard';
import { supabase } from '../../lib/supabaseClient';

// Minimal mock data for isolated preview purposes
const MOCK_CAVEAT = {
  code: 'NOT_PRODUCTION_RELEASE',
  label: 'NOT production-release',
  description: 'Mock data for preview only'
};

const MOCK_SIGNALS = [
  { id: 's1', level: 'high', title: 'Route Testing', description: 'Ensure manual preview routes work' }
];

const MOCK_ACTIONS = [
  { id: 'a1', type: 'verification', title: 'Verify isolated UI', deadline: '2026-06-01' }
];

export const GovernancePreviewRoute: React.FC = () => {
  const [liveGates, setLiveGates] = useState<any[]>([]);

  useEffect(() => {
    supabase.from('tcck_gates')
      .select('*, artifact:tcck_artifacts(display_name)')
      .then(({ data }) => setLiveGates(data || []));
  }, []);

  const mappedGates = liveGates.map(gate => ({
    id: gate.id,
    gateType: gate.gate_type || 'compliance',
    artifactId: gate.artifact_id,
    currentState: gate.status || gate.state || 'pending',
    requiredEvidence: [],
    attachedEvidence: [],
    gateOwnerId: gate.owner_id || 'system',
    caveat: MOCK_CAVEAT,
    artifact: gate.artifact
  }));

  const noop = () => undefined;

  return (
    <GovernanceOverviewDashboard 
      activeRiskSignals={MOCK_SIGNALS as any} 
      nextActions={MOCK_ACTIONS} 
      urgentGates={mappedGates as any[]} 
      onSelectGate={noop} 
      onSelectAction={noop} 
    />
  );
};
