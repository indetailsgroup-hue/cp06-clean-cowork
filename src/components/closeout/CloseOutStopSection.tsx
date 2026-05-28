import React, { useState } from 'react';
import { Hand } from 'lucide-react';

interface Props {
  onSignOff: () => void;
}

export const CloseOutStopSection: React.FC<Props> = ({ onSignOff }) => {
  const [checked, setChecked] = useState(false);

  return (
    <div className="mt-8 p-6 bg-red-950/10 border border-red-900/30 rounded-xl">
      <div className="flex items-start gap-4">
        <div className="w-12 h-12 rounded-full bg-red-950/50 flex items-center justify-center text-red-500 shrink-0 mt-1">
          <Hand size={24} />
        </div>
        <div className="flex-1">
          <h3 className="text-lg font-bold text-red-400 mb-2">FINAL APPROVAL STOP-GATE</h3>
          <p className="text-sm text-neutral-400 mb-4">
            This action creates a permanent close-out record. All attached evidence and baselines will be locked. 
            No further structural changes can be made within this boundary without a new version increment.
          </p>
          
          <label className="flex items-start gap-3 cursor-pointer p-3 bg-neutral-900/50 border border-neutral-800 rounded-lg hover:bg-neutral-900 transition-colors">
            <input 
              type="checkbox" 
              checked={checked} 
              onChange={(e) => setChecked(e.target.checked)}
              className="mt-1"
            />
            <span className="text-sm text-neutral-300">
              I acknowledge that I am simulating a close-out signature. 
              <strong> UI simulation only. No persistence or backend mutation occurs.</strong>
            </span>
          </label>

          <div className="mt-6 flex justify-end">
            <button
              disabled={!checked}
              onClick={onSignOff}
              className="px-6 py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-bold tracking-wider rounded transition-colors"
            >
              AUTHORIZE CLOSE-OUT
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
