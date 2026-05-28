import React, { useState } from 'react';
import { GateDecision } from '../../types/gate';

interface Props {
  onDecision: (decision: GateDecision, reason?: string) => void;
}

export const GateDecisionButtons: React.FC<Props> = ({ onDecision }) => {
  const [activeDecision, setActiveDecision] = useState<GateDecision | null>(null);
  const [reason, setReason] = useState('');

  const handleDecisionClick = (decision: GateDecision) => {
    setActiveDecision(decision);
    setReason('');
  };

  const handleConfirm = () => {
    if (!activeDecision) return;
    if ((activeDecision === 'BLOCK' || activeDecision === 'HOLD') && !reason.trim()) {
      alert('Reason is required for BLOCK or HOLD');
      return;
    }
    onDecision(activeDecision, reason);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => handleDecisionClick('PASS')}
          className={`px-4 py-2 text-sm font-medium rounded-md border transition-colors ${
            activeDecision === 'PASS' 
              ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50' 
              : 'bg-neutral-900 text-neutral-400 border-neutral-700 hover:border-emerald-500/30 hover:text-emerald-400'
          }`}
        >
          PASS GATE
        </button>
        <button
          onClick={() => handleDecisionClick('REVISE')}
          className={`px-4 py-2 text-sm font-medium rounded-md border transition-colors ${
            activeDecision === 'REVISE' 
              ? 'bg-blue-500/20 text-blue-400 border-blue-500/50' 
              : 'bg-neutral-900 text-neutral-400 border-neutral-700 hover:border-blue-500/30 hover:text-blue-400'
          }`}
        >
          REVISE
        </button>
        <button
          onClick={() => handleDecisionClick('HOLD')}
          className={`px-4 py-2 text-sm font-medium rounded-md border transition-colors ${
            activeDecision === 'HOLD' 
              ? 'bg-amber-500/20 text-amber-400 border-amber-500/50' 
              : 'bg-neutral-900 text-neutral-400 border-neutral-700 hover:border-amber-500/30 hover:text-amber-400'
          }`}
        >
          HOLD
        </button>
        <button
          onClick={() => handleDecisionClick('BLOCK')}
          className={`px-4 py-2 text-sm font-medium rounded-md border transition-colors ${
            activeDecision === 'BLOCK' 
              ? 'bg-red-500/20 text-red-400 border-red-500/50' 
              : 'bg-neutral-900 text-neutral-400 border-neutral-700 hover:border-red-500/30 hover:text-red-400'
          }`}
        >
          BLOCK
        </button>
      </div>

      {activeDecision && (
        <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-md">
          <label className="block text-sm font-medium text-neutral-300 mb-2">
            Reason for decision 
            {(activeDecision === 'BLOCK' || activeDecision === 'HOLD') && <span className="text-red-500 ml-1">*</span>}
          </label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full h-24 bg-[#0a0a0c] border border-neutral-700 rounded-md p-3 text-sm text-neutral-200 focus:outline-none focus:border-indigo-500/50"
            placeholder="Enter reason for audit logs..."
          />
          <div className="mt-4 flex justify-end">
            <button
              onClick={handleConfirm}
              className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-md transition-colors"
            >
              Confirm Decision
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
