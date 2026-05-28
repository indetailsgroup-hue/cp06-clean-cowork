import React from 'react';
import { EvidenceRecord } from '../../types/evidence';
import { FileText, CheckCircle2, XCircle, Clock } from 'lucide-react';

interface Props {
  evidence: EvidenceRecord;
}

export const EvidenceCard: React.FC<Props> = ({ evidence }) => {
  const getStatusIcon = () => {
    switch (evidence.reviewStatus) {
      case 'accepted': return <CheckCircle2 size={16} className="text-emerald-500" />;
      case 'rejected': return <XCircle size={16} className="text-red-500" />;
      case 'held': return <Clock size={16} className="text-amber-500" />;
      default: return <Clock size={16} className="text-blue-400" />;
    }
  };

  return (
    <div className="flex items-start gap-4 p-4 rounded-lg border border-neutral-800 bg-[#0D0D0F] hover:border-neutral-700 transition-colors">
      <div className="p-2 rounded bg-neutral-800/50 text-neutral-400">
        <FileText size={20} />
      </div>
      
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between mb-1">
          <h4 className="text-sm font-medium text-neutral-200 truncate">{evidence.type} Evidence</h4>
          <div className="flex items-center gap-1.5 text-xs">
            {getStatusIcon()}
            <span className="text-neutral-400 uppercase tracking-wider text-[10px] font-bold">
              {evidence.reviewStatus}
            </span>
          </div>
        </div>
        
        <div className="text-xs text-neutral-500 mb-2 flex items-center gap-2">
          <span>Source: {evidence.source}</span>
          <span>•</span>
          <span>By: {evidence.uploadedBy}</span>
        </div>
        
        {evidence.caveat && (
          <div className="mt-2 text-xs text-amber-500/80 bg-amber-500/5 border border-amber-500/10 p-2 rounded">
            <strong>Boundary Caveat:</strong> {evidence.caveat.label}
          </div>
        )}
      </div>
    </div>
  );
};
