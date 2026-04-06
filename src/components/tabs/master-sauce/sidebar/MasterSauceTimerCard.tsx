import { Clock, ExternalLink, Pause, Play, RotateCcw } from 'lucide-react';
import type { AssemblyPhase } from '../../../../types';
import { Card } from '../../../ui/Card';
import { MasterSauceTimerRing } from '../MasterSauceTimerRing';

interface MasterSauceTimerCardProps {
  timerElapsed: number;
  timerRunning: boolean;
  assemblyPhases: AssemblyPhase[];
  onToggleTimer: () => void;
  onResetTimer: () => void;
  onOpenMatrix: () => void;
  showMatrixAction?: boolean;
}

export function MasterSauceTimerCard({
  timerElapsed,
  timerRunning,
  assemblyPhases,
  onToggleTimer,
  onResetTimer,
  onOpenMatrix,
  showMatrixAction = true,
}: MasterSauceTimerCardProps) {
  return (
    <Card>
      <h4 className="text-base font-bold text-stone-800 mb-4 flex items-center gap-2">
        <Clock size={18} className="text-[#2D5A27]" /> 300s Assembly Timer
      </h4>
      <div className="flex flex-col items-center gap-4">
        <MasterSauceTimerRing elapsed={timerElapsed} total={300} phases={assemblyPhases} />
        <div className="flex gap-2">
          <button
            onClick={onToggleTimer}
            disabled={timerElapsed >= 300}
            className="flex items-center gap-2 px-5 py-2.5 bg-[#2D5A27] hover:bg-[#1f3f1b] text-white rounded-xl font-bold text-sm transition-colors disabled:opacity-40"
          >
            {timerRunning ? <><Pause size={15} />หยุด</> : <><Play size={15} />เริ่ม</>}
          </button>
          <button
            onClick={onResetTimer}
            className="flex items-center gap-2 px-4 py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-600 rounded-xl font-bold text-sm transition-colors"
          >
            <RotateCcw size={15} /> Reset
          </button>
        </div>
        <div className="w-full space-y-2">
          {assemblyPhases.map((phase) => {
            const isActive = timerElapsed >= phase.startSec && timerElapsed < phase.endSec;
            const isDone = timerElapsed >= phase.endSec;

            return (
              <div
                key={phase.phase}
                className={`p-3 rounded-xl border text-xs transition-all ${
                  isActive
                    ? 'bg-green-50 border-[#2D5A27] shadow-sm'
                    : isDone
                      ? 'bg-stone-50 border-stone-100 opacity-50'
                      : 'border-stone-100'
                }`}
              >
                <div className="flex items-center gap-2 mb-0.5">
                  <span className={`w-5 h-5 rounded-full text-[10px] flex items-center justify-center font-black shrink-0 ${
                    isActive ? 'bg-[#2D5A27] text-white' : isDone ? 'bg-emerald-100 text-emerald-600' : 'bg-stone-100 text-stone-400'
                  }`}>
                    {isDone ? '✓' : phase.phase}
                  </span>
                  <span className={`font-bold ${isActive ? 'text-[#2D5A27]' : 'text-stone-500'}`}>{phase.range}</span>
                  <span className={`ml-auto px-1.5 py-0.5 rounded text-[10px] font-black ${isActive ? 'bg-[#2D5A27] text-white' : 'bg-stone-100 text-stone-400'}`}>
                    {phase.temp}
                  </span>
                </div>
                <p className={`pl-7 leading-snug ${isActive ? 'text-stone-700' : 'text-stone-400'}`}>{phase.action}</p>
              </div>
            );
          })}
        </div>
        {showMatrixAction && (
          <button
            onClick={onOpenMatrix}
            className="w-full py-2.5 border border-stone-200 rounded-xl text-sm font-bold text-stone-500 hover:bg-stone-50 flex items-center justify-center gap-2 transition-colors"
          >
            <ExternalLink size={14} /> Thermal Kinetics Matrix
          </button>
        )}
      </div>
    </Card>
  );
}