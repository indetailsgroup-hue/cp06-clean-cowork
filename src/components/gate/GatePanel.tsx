import React, { useState } from 'react';
import { GateRecord } from '../../types/gate';
import { UserLevel } from '../../types/user';
import { GateDecisionButtons } from './GateDecisionButtons';
import { GateAuthorityGuard } from '../primitives/GateAuthorityGuard';
import { BoundaryGuard } from '../primitives/BoundaryGuard';
import { GateEvidenceChecklist } from './GateEvidenceChecklist';
import { GateBoundaryCaveat } from './GateBoundaryCaveat';
import { GateStatusBadge } from './GateStatusBadge';
import { ShieldCheck, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useApproveGate } from '../../hooks/useApproveGate';

interface Props {
  gate: GateRecord;
  userLevel: UserLevel;
  onApprovalSuccess?: () => void;
}

export const GatePanel: React.FC<Props> = ({ gate, userLevel, onApprovalSuccess }) => {
  const { execute, isLoading } = useApproveGate();
  const [inlineMessage, setInlineMessage] = useState<{ type: 'success' | 'error' | 'info', text: string } | null>(null);

  const handleDecision = async (decision: string, reason?: string) => {
    setInlineMessage(null);
    if (decision === 'PASS') {
      const res = await execute({ gateId: gate.id, artifactId: gate.artifactId });
      if (res.success) {
        setInlineMessage({ type: 'success', text: res.message || 'Gate approved successfully.' });
        onApprovalSuccess?.();
      } else {
        setInlineMessage({ type: 'error', text: res.message });
      }
    } else {
      setInlineMessage({ type: 'info', text: `Action "${decision}" is not implemented in FE-10B.` });
    }
  };

  return (
    <div className="border border-indigo-500/30 bg-[#0D0D0F] rounded-xl overflow-hidden shadow-lg">
      <div className="bg-indigo-500/10 border-b border-indigo-500/20 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <ShieldCheck className="text-indigo-400" size={24} />
          <div>
            <h3 className="text-lg font-semibold text-indigo-300 capitalize">{gate.gateType} Gate</h3>
            <p className="text-xs text-neutral-400 font-mono">ID: {gate.id}</p>
          </div>
        </div>
        <GateStatusBadge status={gate.currentState} />
      </div>

      <div className="p-6 space-y-6">
        <BoundaryGuard caveats={gate.caveat ? [gate.caveat] : []}>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <GateEvidenceChecklist 
              requiredEvidence={gate.requiredEvidence} 
              attachedEvidence={gate.attachedEvidence} 
            />
            {gate.caveat && (
              <GateBoundaryCaveat caveat={gate.caveat} />
            )}
          </div>
          
          <div className="mt-8 pt-6 border-t border-neutral-800">
            <h4 className="text-sm font-semibold text-neutral-300 mb-4">Gate Decision</h4>
            
            {inlineMessage && (
              <div className={`mb-5 p-4 rounded-lg flex items-start gap-3 shadow-sm border ${
                inlineMessage.type === 'success' ? 'bg-green-950/30 border-green-500/30 text-green-400' :
                inlineMessage.type === 'error' ? 'bg-red-950/30 border-red-500/30 text-red-400' :
                'bg-indigo-950/30 border-indigo-500/30 text-indigo-400'
              }`}>
                {inlineMessage.type === 'success' ? <CheckCircle2 size={18} className="mt-0.5 shrink-0" /> : <AlertCircle size={18} className="mt-0.5 shrink-0" />}
                <span className="text-sm font-medium leading-relaxed">{inlineMessage.text}</span>
              </div>
            )}

            <GateAuthorityGuard userLevel={userLevel} gateType={gate.gateType}>
              {/* Note: GateAuthorityGuard is a UI-level guard wrapper only. It does not provide backend authorization, DB/RLS enforcement, or security enforcement. */}
              <GateDecisionButtons 
                isSubmitting={isLoading}
                onDecision={handleDecision} 
              />
            </GateAuthorityGuard>
          </div>
        </BoundaryGuard>
      </div>
    </div>
  );
};
