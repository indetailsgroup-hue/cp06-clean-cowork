import type { AssemblyPhase, ChiliSpecies, Sweetener } from '../../../types';
import { MasterSauceChiliMatrixCard } from './sidebar/MasterSauceChiliMatrixCard';
import { MasterSauceSweetenersCard } from './sidebar/MasterSauceSweetenersCard';
import { MasterSauceTimerCard } from './sidebar/MasterSauceTimerCard';

interface MasterSauceSidebarProps {
  timerElapsed: number;
  timerRunning: boolean;
  assemblyPhases: AssemblyPhase[];
  sweeteners: Sweetener[];
  selectedPasteId: string;
  chiliSpecies: ChiliSpecies[];
  onToggleTimer: () => void;
  onResetTimer: () => void;
  onOpenMatrix: () => void;
}

export function MasterSauceSidebar({
  timerElapsed,
  timerRunning,
  assemblyPhases,
  sweeteners,
  selectedPasteId,
  chiliSpecies,
  onToggleTimer,
  onResetTimer,
  onOpenMatrix,
}: MasterSauceSidebarProps) {
  return (
    <div className="col-span-12 lg:col-span-4 space-y-6">
      <MasterSauceTimerCard
        timerElapsed={timerElapsed}
        timerRunning={timerRunning}
        assemblyPhases={assemblyPhases}
        onToggleTimer={onToggleTimer}
        onResetTimer={onResetTimer}
        onOpenMatrix={onOpenMatrix}
      />

      <MasterSauceSweetenersCard
        sweeteners={sweeteners}
        selectedPasteId={selectedPasteId}
      />

      <MasterSauceChiliMatrixCard chiliSpecies={chiliSpecies} />
    </div>
  );
}