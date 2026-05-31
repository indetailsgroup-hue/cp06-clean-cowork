import React, { useState } from 'react';
import { AppShell } from '../../../app/layouts/AppShell';
import { GateQueue } from '../../../components/gate/GateQueue';
import { GatePanel } from '../../../components/gate/GatePanel';
import { mockRecipeGate } from '../../../lib/mock-data/tcck';
import { SavedViewFilterBar } from '../../../components/shell/SavedViewFilterBar';

export const GateControlTowerScreen: React.FC = () => {
  const [selectedGateId, setSelectedGateId] = useState<string | null>(null);
  
  // In a real app this would be fetched from an API/store
  const gates = [mockRecipeGate];
  const selectedGate = gates.find(g => g.id === selectedGateId);

  return (
    <AppShell currentUserLevel="L4">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-neutral-100">Gate Control Tower</h1>
        <p className="text-sm text-neutral-400 mt-1">Pending releases requiring Domain Owner authorization.</p>
      </div>

      <SavedViewFilterBar />

      <GateQueue 
        gates={gates} 
        onSelect={(id) => setSelectedGateId(id)} 
      />

      {selectedGate && (
        <div className="mt-8">
          <h2 className="text-xl font-bold text-neutral-200 mb-4">Gate Review</h2>
          <GatePanel 
            gate={selectedGate} 
            userLevel="L4" 
            onApprovalSuccess={() => {
              // Usually we'd refetch gates here, but for now just clear selection
              setSelectedGateId(null);
            }}
          />
        </div>
      )}
    </AppShell>
  );
};
