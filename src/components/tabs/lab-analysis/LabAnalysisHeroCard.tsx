import { FlaskConical } from 'lucide-react';
import { Card } from '../../ui/Card';

export function LabAnalysisHeroCard() {
  return (
    <Card className="col-span-12 bg-stone-900 text-white shadow-2xl relative overflow-hidden">
      <div className="absolute top-0 right-0 w-64 h-64 bg-green-500/10 rounded-full blur-3xl -z-10" />
      <div className="flex items-center gap-4">
        <div className="p-3 bg-white/10 rounded-2xl"><FlaskConical size={30} className="text-emerald-400" /></div>
        <div>
          <h3 className="text-2xl font-bold">Lab Analysis Engine</h3>
          <p className="text-stone-400 text-sm">ระบบคำนวณ Yield Loss, True Food Cost และ GP simulator ต่อกิโล โดยยึด guardrail 62% เป็น baseline</p>
        </div>
      </div>
    </Card>
  );
}