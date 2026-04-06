import { Clock } from 'lucide-react';
import type { PoundingStep } from '../../../../types';
import { Card } from '../../../ui/Card';

interface MasterSaucePoundingStepsCardProps {
  steps: PoundingStep[];
}

export function MasterSaucePoundingStepsCard({
  steps,
}: MasterSaucePoundingStepsCardProps) {
  return (
    <Card>
      <h4 className="text-lg font-bold text-stone-800 mb-4 flex items-center gap-2">
        <Clock size={20} className="text-[#2D5A27]" /> ขั้นตอนการโขลก (Pounding SOP)
      </h4>
      <div className="space-y-3">
        {steps.map((step) => (
          <div key={step.step} className="flex gap-4 p-4 bg-stone-50 rounded-2xl border border-stone-100">
            <div className="w-10 h-10 rounded-xl bg-[#2D5A27] text-white flex items-center justify-center font-black text-lg shrink-0">{step.step}</div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-3 mb-1 flex-wrap">
                <span className="text-xs font-bold text-stone-400 shrink-0">{step.time_min} นาที</span>
                <span className="font-bold text-stone-800">{step.action}</span>
              </div>
              <p className="text-xs text-stone-500 mb-1"><span className="font-bold text-stone-700">กลไก:</span> {step.chem_mechanism}</p>
              <p className="text-xs text-[#2D5A27] font-bold">✓ {step.physical_sign}</p>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}