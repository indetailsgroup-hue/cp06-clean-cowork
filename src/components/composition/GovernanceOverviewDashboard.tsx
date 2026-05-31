import React from 'react';
import { RiskSignalCard } from '../shell/RiskSignalCard';
import { NextActionCard } from '../shell/NextActionCard';
import { GateQueue } from '../gate/GateQueue';
import { GateRecord } from '../../types/gate';

interface Props {
  activeRiskSignals: { id: string; level: 'critical' | 'high' | 'medium'; title: string; description: string }[];
  nextActions: { id: string; type: string; title: string; deadline?: string }[];
  urgentGates: GateRecord[];
  onSelectGate: (id: string) => void;
  onSelectAction: (id: string) => void;
}

export const GovernanceOverviewDashboard: React.FC<Props> = ({
  activeRiskSignals,
  nextActions,
  urgentGates,
  onSelectGate,
  onSelectAction
}) => {
  return (
    <div className="p-6 min-h-screen bg-[#0D0D0F] space-y-8">
      <header>
        <h1 className="text-3xl font-bold text-neutral-100">Governance Overview</h1>
        <p className="text-neutral-400 mt-2">Central hub for compliance, risk, and artifact readiness.</p>
      </header>

      {activeRiskSignals.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold text-neutral-200 mb-4">Active Risk Signals</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {activeRiskSignals.map(signal => (
              <RiskSignalCard 
                key={signal.id} 
                riskLevel={signal.level as any} 
                signals={[signal.title, signal.description]} 
              />
            ))}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <section>
          <h2 className="text-lg font-semibold text-neutral-200 mb-4">Action Center</h2>
          <div className="space-y-4">
            {nextActions.map(action => (
              <div key={action.id} onClick={() => onSelectAction(action.id)} className="cursor-pointer">
                <NextActionCard 
                  actionName={action.title} 
                  assignee="System" 
                  isCurrentUser={true}
                />
              </div>
            ))}
            {nextActions.length === 0 && (
              <div className="p-4 border border-neutral-800 rounded-lg text-neutral-500 text-sm text-center">
                No pending actions.
              </div>
            )}
          </div>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-neutral-200 mb-4">Urgent Gates Awaiting Review</h2>
          <GateQueue gates={urgentGates} onSelect={onSelectGate} />
        </section>
      </div>
    </div>
  );
};
