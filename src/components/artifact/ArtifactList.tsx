import React from 'react';
import { ArtifactRecord } from '../../types/artifact';
import { ArtifactStateBadge } from './ArtifactStateBadge';
import { ChevronRight } from 'lucide-react';

interface Props {
  artifacts: ArtifactRecord[];
  onSelect: (id: string) => void;
}

export const ArtifactList: React.FC<Props> = ({ artifacts, onSelect }) => {
  return (
    <div className="rounded-lg border border-neutral-800 bg-[#0a0a0c] overflow-hidden">
      <table className="w-full text-sm text-left text-neutral-400">
        <thead className="text-xs text-neutral-500 uppercase bg-neutral-900 border-b border-neutral-800">
          <tr>
            <th className="px-6 py-3 font-medium">Artifact</th>
            <th className="px-6 py-3 font-medium">State</th>
            <th className="px-6 py-3 font-medium">Owner</th>
            <th className="px-6 py-3 font-medium">Risk</th>
            <th className="px-6 py-3 font-medium text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {artifacts.map((artifact) => (
            <tr key={artifact.id} className="border-b border-neutral-800 hover:bg-neutral-800/50 transition-colors">
              <td className="px-6 py-4">
                <div className="font-medium text-neutral-200">{artifact.displayName}</div>
                <div className="text-xs text-neutral-500">{artifact.module} • {artifact.id}</div>
              </td>
              <td className="px-6 py-4">
                <ArtifactStateBadge state={artifact.state} />
              </td>
              <td className="px-6 py-4">{artifact.ownerId}</td>
              <td className="px-6 py-4">
                <span className={`uppercase text-[10px] font-bold tracking-wider ${artifact.riskLevel === 'high' || artifact.riskLevel === 'critical' ? 'text-amber-500' : 'text-neutral-500'}`}>
                  {artifact.riskLevel}
                </span>
              </td>
              <td className="px-6 py-4 text-right">
                <button 
                  onClick={() => onSelect(artifact.id)}
                  className="text-neutral-400 hover:text-neutral-200 p-1 rounded hover:bg-neutral-700 transition-colors"
                >
                  <ChevronRight size={18} />
                </button>
              </td>
            </tr>
          ))}
          {artifacts.length === 0 && (
            <tr>
              <td colSpan={5} className="px-6 py-8 text-center text-neutral-500">
                No artifacts found.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
};
