import React from 'react';
import { ScopeItem } from './CloseOutScopeTable';
import { AlertCircle } from 'lucide-react';

interface Props {
  items: ScopeItem[];
}

export const CloseOutDeferredBlocked: React.FC<Props> = ({ items }) => {
  if (items.length === 0) return null;

  return (
    <div className="p-4 bg-amber-950/10 border border-amber-900/30 rounded-lg mb-6">
      <div className="flex items-center gap-2 mb-3">
        <AlertCircle size={16} className="text-amber-500" />
        <h4 className="text-sm font-semibold text-amber-400">Deferred / Blocked Exclusions</h4>
      </div>
      <ul className="space-y-2">
        {items.map(item => (
          <li key={item.id} className="text-xs flex gap-3 text-neutral-400">
            <span className={`font-bold w-16 uppercase ${item.status === 'BLOCKED' ? 'text-red-400' : 'text-amber-400'}`}>
              {item.status}
            </span>
            <span className="font-mono text-neutral-500">{item.id}</span>
            <span className="text-neutral-300 truncate">{item.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};
