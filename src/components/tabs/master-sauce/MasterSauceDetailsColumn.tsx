import type { CurryPaste } from '../../../types';
import { MasterSauceCriticalStepsCard } from './details/MasterSauceCriticalStepsCard';
import { MasterSauceFlavorNotesCard } from './details/MasterSauceFlavorNotesCard';
import { MasterSauceIngredientsCard } from './details/MasterSauceIngredientsCard';
import { MasterSaucePoundingStepsCard } from './details/MasterSaucePoundingStepsCard';

interface MasterSauceDetailsColumnProps {
  paste: CurryPaste;
}

export function MasterSauceDetailsColumn({ paste }: MasterSauceDetailsColumnProps) {
  return (
    <div className="space-y-6">
      <MasterSauceIngredientsCard paste={paste} />

      <MasterSauceFlavorNotesCard paste={paste} />

      {paste.pounding_steps && paste.pounding_steps.length > 0 && (
        <MasterSaucePoundingStepsCard steps={paste.pounding_steps} />
      )}

      {paste.critical_steps.length > 0 && (
        <MasterSauceCriticalStepsCard steps={paste.critical_steps} />
      )}
    </div>
  );
}