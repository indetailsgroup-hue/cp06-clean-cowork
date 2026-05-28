import React from 'react';
import { ShieldAlert } from 'lucide-react';

interface Props {
  message?: string;
  actionRequired?: string;
}

export const PermissionDeniedPanel: React.FC<Props> = ({ 
  message = "You don't have permission to view this section.",
  actionRequired
}) => {
  return (
    <div className="flex flex-col items-center justify-center p-8 rounded-lg border border-red-500/20 bg-red-500/5 text-center">
      <div className="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center mb-4">
        <ShieldAlert size={24} className="text-red-400" />
      </div>
      <h3 className="text-sm font-medium text-neutral-200 mb-1">Access Denied</h3>
      <p className="text-xs text-neutral-400 mb-4">{message}</p>
      {actionRequired && (
        <div className="text-[10px] uppercase tracking-wider font-semibold text-red-400 border border-red-500/20 bg-red-500/10 px-3 py-1 rounded">
          {actionRequired}
        </div>
      )}
    </div>
  );
};
