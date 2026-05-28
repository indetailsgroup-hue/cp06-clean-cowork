import React from 'react';
import { GateRecord } from '../../types/gate';
import { UserLevel } from '../../types/user';
import { GateDecisionButtons } from './GateDecisionButtons';
import { GateAuthorityGuard } from '../primitives/GateAuthorityGuard';
import { BoundaryGuard } from '../primitives/BoundaryGuard';
import { ShieldCheck } from 'lucide-react';

interface Props {
  gate: GateRecord;
  userLevel: UserLevel;
}

export const GatePanel: React.FC<Props> = ({ gate, userLevel }) => {
  return (
    <div className="border border-indigo-500/30 bg-[#0D0D0F] rounded-xl overflow-hidden shadow-lg">
      <div className="bg-indigo-500/10 border-b border-indigo-500/20 px-6 py-4 flex items-center gap-3">
        <ShieldCheck className="text-indigo-400" size={24} />
        <div>
          <h3 className="text-lg font-semibold text-indigo-300 capitalize">{gate.gateType} Gate</h3>
          <p className="text-xs text-neutral-400">ID: {gate.id}</p>
        </div>
      </div>

      <div className="p-6 space-y-6">
        <BoundaryGuard caveats={gate.caveat ? [gate.caveat] : []}>
          {/* Missing evidence list if any */}
          {(gate as any).missingEvidence && (gate as any).missingEvidence.length > 0 && (
            <div className="mb-4 text-sm text-amber-500 bg-amber-500/10 p-3 rounded border border-amber-500/20">
              <strong>Missing Requirements:</strong> {(gate as any).missingEvidence.join(', ')}
            </div>
          )}
          
          <GateAuthorityGuard userLevel={userLevel} gateType={gate.gateType}>
            <GateDecisionButtons 
              onDecision={(decision, reason) => {
                console.log(`Decision: ${decision}, Reason: ${reason}`);
              }} 
            />
          </GateAuthorityGuard>
        </BoundaryGuard>
      </div>
    </div>
  );
};
