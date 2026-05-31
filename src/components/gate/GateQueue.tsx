import React from 'react';
import { GateRecord } from '../../types/gate';
import { ArtifactStateBadge } from '../artifact/ArtifactStateBadge';
import { ChevronRight, Inbox } from 'lucide-react';

interface Props {
  gates: GateRecord[];
  onSelect: (id: string) => void;
}

export const GateQueue: React.FC<Props> = ({ gates, onSelect }) => {
  return (
    <div className="rounded-lg border border-neutral-800 bg-[#0a0a0c] overflow-hidden">
      <table className="w-full text-sm text-left text-neutral-400">
        <thead className="text-xs text-neutral-500 uppercase bg-neutral-900 border-b border-neutral-800">
          <tr>
            <th className="px-6 py-3 font-medium">Gate Type</th>
            <th className="px-6 py-3 font-medium">Target Artifact</th>
            <th className="px-6 py-3 font-medium">Status</th>
            <th className="px-6 py-3 font-medium">Risk</th>
            <th className="px-6 py-3 font-medium text-right">Review</th>
          </tr>
        </thead>
        <tbody>
          {gates.map((gate) => (
            <tr key={gate.id} className="border-b border-neutral-800 hover:bg-neutral-800/50 transition-colors">
              <td className="px-6 py-4">
                <div className="font-medium text-neutral-200 capitalize">{gate.gateType}</div>
                <div className="text-[10px] text-neutral-500">{gate.id}</div>
              </td>
              <td className="px-6 py-4 font-mono text-xs">{gate.artifactId}</td>
              <td className="px-6 py-4">
                <ArtifactStateBadge state={gate.currentState as any} />
              </td>
              <td className="px-6 py-4">
                <div className="flex gap-1 flex-wrap">
                  {((gate as any).riskLabels || []).map((risk: string) => (
                    <span key={risk} className="text-[10px] bg-red-500/10 text-red-400 px-1.5 py-0.5 rounded border border-red-500/20 uppercase">
                      {risk}
                    </span>
                  ))}
                </div>
              </td>
              <td className="px-6 py-4 text-right">
                <button 
                  onClick={() => onSelect(gate.id)}
                  className="text-indigo-400 hover:text-indigo-300 p-1.5 rounded bg-indigo-500/10 hover:bg-indigo-500/20 transition-colors"
                >
                  <ChevronRight size={18} />
                </button>
              </td>
            </tr>
          ))}
          {gates.length === 0 && (
            <tr>
              <td colSpan={5} className="px-6 py-12 text-center text-neutral-500">
                <div className="flex flex-col items-center justify-center space-y-3">
                  <Inbox size={32} className="text-neutral-800" />
                  <p className="text-sm font-medium text-neutral-400">Gate queue is empty.</p>
                  <p className="text-xs text-neutral-600">No pending gates require your authorization.</p>
                </div>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
};
