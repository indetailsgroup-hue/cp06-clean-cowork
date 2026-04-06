import { Shield } from 'lucide-react';
import type { CriticalStep } from '../../../../types';
import { Card } from '../../../ui/Card';

interface MasterSauceCriticalStepsCardProps {
  steps: CriticalStep[];
}

export function MasterSauceCriticalStepsCard({
  steps,
}: MasterSauceCriticalStepsCardProps) {
  return (
    <Card>
      <h4 className="text-lg font-bold text-stone-800 mb-4 flex items-center gap-2">
        <Shield size={20} className="text-red-500" /> Critical Control Points (CCPs)
      </h4>
      <div className="space-y-3">
        {steps.map((step, index) => {
          const isCritical = step.type.includes('CRITICAL');

          return (
            <div key={index} className={`p-5 rounded-2xl border ${isCritical ? 'bg-red-50 border-red-200' : 'bg-amber-50 border-amber-200'}`}>
              <div className="flex items-center gap-2 mb-2 flex-wrap">
                <span className={`px-2.5 py-1 rounded-lg text-xs font-black ${isCritical ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`}>
                  {step.type}
                </span>
                {step.enzyme && <span className="text-xs text-stone-500 font-medium">Enzyme: {step.enzyme}</span>}
              </div>
              <p className="text-sm font-medium text-stone-800 mb-2">{step.description}</p>
              <p className="text-xs font-black text-stone-700">⬛ Critical Limit: {step.limit}</p>
            </div>
          );
        })}
      </div>
    </Card>
  );
}