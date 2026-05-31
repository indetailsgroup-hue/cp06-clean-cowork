import React, { useState } from 'react';
import { AppShell } from '../../../app/layouts/AppShell';
import { GateQueue } from '../../../components/gate/GateQueue';
import { GatePanel } from '../../../components/gate/GatePanel';
import { mockRecipeGate } from '../../../lib/mock-data/tcck';
import { LayoutTemplate } from 'lucide-react';

export const GateControlTowerScreen: React.FC = () => {
  const [selectedGateId, setSelectedGateId] = useState<string | null>(null);
  const [gates, setGates] = useState([mockRecipeGate]);
  
  const selectedGate = gates.find(g => g.id === selectedGateId);

  return (
    <AppShell currentUserLevel="L4">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-neutral-100">Gate Control Tower</h1>
        <p className="text-sm text-neutral-400 mt-1">Pending releases requiring Domain Owner authorization.</p>
      </div>

      <GateQueue 
        gates={gates} 
        onSelect={(id) => setSelectedGateId(id)} 
      />

      {!selectedGate && gates.length > 0 && (
        <div className="mt-8 border border-neutral-800/50 border-dashed rounded-xl bg-neutral-900/20 flex flex-col items-center justify-center py-16 text-neutral-500">
          <LayoutTemplate size={48} className="text-neutral-800 mb-4" />
          <p className="text-sm font-medium text-neutral-400">No Gate Selected</p>
          <p className="text-xs mt-1">Select a gate from the queue above to review details and evidence.</p>
        </div>
      )}

      {selectedGate && (
        <div className="mt-8">
          <h2 className="text-xl font-bold text-neutral-200 mb-4">Gate Review</h2>
          <GatePanel 
            gate={selectedGate} 
            userLevel="L4" 
            onApprovalSuccess={() => {
              setGates(prev => prev.filter(g => g.id !== selectedGate.id));
              setSelectedGateId(null);
            }}
          />
        </div>
      )}
    </AppShell>
  );
};
