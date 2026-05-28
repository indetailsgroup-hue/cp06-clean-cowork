import React from 'react';

export interface ScopeItem {
  id: string;
  name: string;
  status: 'ACCEPTED' | 'BLOCKED' | 'DEFERRED';
  reason?: string;
}

interface Props {
  scopeItems: ScopeItem[];
}

export const CloseOutScopeTable: React.FC<Props> = ({ scopeItems }) => {
  return (
    <div className="rounded-lg border border-neutral-800 bg-[#0a0a0c] overflow-hidden mb-6">
      <div className="px-6 py-4 border-b border-neutral-800 bg-neutral-900/50">
        <h3 className="text-sm font-semibold text-neutral-200">Close-Out Scope</h3>
      </div>
      <table className="w-full text-sm text-left text-neutral-400">
        <thead className="text-xs text-neutral-500 uppercase bg-neutral-900 border-b border-neutral-800">
          <tr>
            <th className="px-6 py-3 font-medium">Item</th>
            <th className="px-6 py-3 font-medium">Status</th>
            <th className="px-6 py-3 font-medium">Notes</th>
          </tr>
        </thead>
        <tbody>
          {scopeItems.map((item) => (
            <tr key={item.id} className="border-b border-neutral-800 hover:bg-neutral-800/50 transition-colors">
              <td className="px-6 py-4">
                <div className="font-medium text-neutral-200">{item.name}</div>
                <div className="text-[10px] font-mono text-neutral-500">{item.id}</div>
              </td>
              <td className="px-6 py-4">
                <span className={`px-2 py-1 text-[10px] font-bold tracking-wider rounded uppercase ${
                  item.status === 'ACCEPTED' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' :
                  item.status === 'BLOCKED' ? 'bg-red-500/10 text-red-400 border border-red-500/20' :
                  'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                }`}>
                  {item.status}
                </span>
              </td>
              <td className="px-6 py-4 text-xs italic text-neutral-500">
                {item.reason || '-'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
