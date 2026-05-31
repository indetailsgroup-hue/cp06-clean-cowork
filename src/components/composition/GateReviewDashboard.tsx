import React from 'react';
import { GateQueue } from '../gate/GateQueue';
import { GatePanel } from '../gate/GatePanel';
import { GateRecord } from '../../types/gate';
import { UserLevel } from '../../types/user';

interface Props {
  pendingGates: GateRecord[];
  activeGate: GateRecord | null;
  userLevel: UserLevel;
  onSelectGate: (id: string) => void;
}

export const GateReviewDashboard: React.FC<Props> = ({ 
  pendingGates, 
  activeGate, 
  userLevel, 
  onSelectGate 
}) => {
  return (
    <div className="flex flex-col md:flex-row gap-6 p-6 min-h-screen bg-[#0D0D0F]">
      <div className="w-full md:w-1/3 flex flex-col gap-4">
        <h2 className="text-xl font-bold text-neutral-100">Review Queue</h2>
        <GateQueue gates={pendingGates} onSelect={onSelectGate} />
      </div>
      <div className="w-full md:w-2/3 flex flex-col gap-4">
        <h2 className="text-xl font-bold text-neutral-100">Gate Execution</h2>
        {activeGate ? (
          <GatePanel gate={activeGate} userLevel={userLevel} />
        ) : (
          <div className="flex items-center justify-center h-64 border border-dashed border-neutral-700 rounded-xl text-neutral-500">
            Select a gate from the queue to review
          </div>
        )}
      </div>
    </div>
  );
};
