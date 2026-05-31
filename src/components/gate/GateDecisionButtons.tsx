import React, { useState } from 'react';
import { GateDecision } from '../../types/gate';
import { Loader2 } from 'lucide-react';

interface Props {
  onDecision: (decision: GateDecision, reason?: string) => void;
  isSubmitting?: boolean;
}

export const GateDecisionButtons: React.FC<Props> = ({ onDecision, isSubmitting }) => {
  const [activeDecision, setActiveDecision] = useState<GateDecision | null>(null);
  const [reason, setReason] = useState('');
  const [confirmText, setConfirmText] = useState('');

  const handleDecisionClick = (decision: GateDecision) => {
    setActiveDecision(decision);
    setReason('');
    setConfirmText('');
  };

  const handleConfirm = () => {
    if (!activeDecision) return;
    if ((activeDecision === 'BLOCK' || activeDecision === 'HOLD') && !reason.trim()) {
      alert('Reason is required for BLOCK or HOLD');
      return;
    }
    if (activeDecision === 'PASS' && confirmText !== 'PASS GATE') {
      alert('Please type "PASS GATE" to confirm this high-risk action.');
      return;
    }
    
    // Simulation Constraint: Decision callbacks can be invoked in isolated UI only. No backend mutation occurs.
    onDecision(activeDecision, reason);
  };

  const decisions: GateDecision[] = ['ACCEPT', 'REVISE', 'HOLD', 'DEFER', 'BLOCK', 'PASS', 'FAIL'];

  const getButtonClass = (decision: GateDecision, isActive: boolean, isSubmitting: boolean) => {
    let base = "px-4 py-2 text-xs font-bold rounded border transition-colors relative overflow-hidden";
    
    if (isActive) {
      if (decision === 'PASS') return `${base} bg-green-500/20 text-green-400 border-green-500/50`;
      if (decision === 'BLOCK' || decision === 'FAIL') return `${base} bg-red-500/20 text-red-400 border-red-500/50`;
      return `${base} bg-indigo-500/20 text-indigo-400 border-indigo-500/50`;
    }
    
    if (isSubmitting) return `${base} bg-neutral-900 text-neutral-600 border-neutral-800 opacity-50`;
    return `${base} bg-neutral-900 text-neutral-400 border-neutral-700 hover:border-neutral-500 hover:text-neutral-300`;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {decisions.map(decision => (
          <button
            key={decision}
            onClick={() => handleDecisionClick(decision)}
            disabled={isSubmitting}
            className={getButtonClass(decision, activeDecision === decision, isSubmitting ?? false)}
          >
            {decision === 'PASS' ? 'PASS GATE' : decision}
          </button>
        ))}
      </div>

      {activeDecision && (
        <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-md mt-4">
          <label className="block text-sm font-medium text-neutral-300 mb-2">
            Reason / Comments 
            {(activeDecision === 'BLOCK' || activeDecision === 'HOLD') && <span className="text-red-500 ml-1">* required</span>}
          </label>
          <textarea
            value={reason}
            disabled={isSubmitting}
            onChange={(e) => setReason(e.target.value)}
            className="w-full h-24 bg-[#0a0a0c] border border-neutral-700 rounded p-3 text-sm text-neutral-200 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            placeholder="Enter reason or context for audit logs..."
          />
          
          {activeDecision === 'PASS' && (
            <div className="mt-4 p-4 bg-red-950/20 border border-red-900/50 rounded-md">
              <label className="block text-xs font-bold text-red-400 mb-2 uppercase tracking-wider">
                High Risk Action: Type "PASS GATE" to confirm
              </label>
              <input 
                type="text" 
                value={confirmText}
                disabled={isSubmitting}
                onChange={(e) => setConfirmText(e.target.value)}
                className="w-full bg-[#0a0a0c] border border-red-900/50 rounded p-2 text-sm text-neutral-200 focus:outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500/50 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                placeholder="PASS GATE"
              />
            </div>
          )}

          <div className="mt-4 flex justify-end">
            <button
              onClick={handleConfirm}
              disabled={isSubmitting}
              className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
            >
              {isSubmitting && <Loader2 size={16} className="animate-spin" />}
              {isSubmitting ? 'Processing...' : 'Confirm Decision'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
