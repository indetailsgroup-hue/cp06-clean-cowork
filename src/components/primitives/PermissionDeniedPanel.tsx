import React from 'react';
import { ShieldAlert } from 'lucide-react';

interface Props {
  message?: string;
}

export const PermissionDeniedPanel: React.FC<Props> = ({ message = "You do not have permission to view this content." }) => {
  return (
    <div className="flex flex-col items-center justify-center p-8 border border-red-900/30 bg-red-900/10 rounded-lg text-red-400">
      <ShieldAlert size={32} className="mb-4 text-red-500" />
      <h3 className="text-lg font-semibold text-red-200">Permission Denied</h3>
      <p className="text-sm mt-2 text-red-300/80 text-center">{message}</p>
    </div>
  );
};
