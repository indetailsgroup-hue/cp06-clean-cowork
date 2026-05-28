import React from 'react';
import { Building2 } from 'lucide-react';

export const WorkspaceSwitcher: React.FC = () => {
  return (
    <div className="flex items-center gap-2 px-3 py-1.5 rounded-md hover:bg-neutral-800 cursor-pointer text-sm font-medium text-neutral-200">
      <Building2 size={16} className="text-neutral-400" />
      <span>TCCK Monolith</span>
    </div>
  );
};
