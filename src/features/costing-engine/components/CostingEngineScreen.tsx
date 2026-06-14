// src/features/costing-engine/components/CostingEngineScreen.tsx
// Top-level composition for the Costing Engine (A14). Wires the costing flow in operator
// order and threads the selection state (Brand_Scope → Ingredient → RecipeVersion +
// Sales_Type + costing date / period) through the already-built, RLS-scoped panels:
//   CostRateForm / CostRateList + ActualPriceEditor   (effective-dated rates + A11 seam)
//   → StandardCostPanel → ActualCostPanel              (compute snapshots)
//   → SnapshotList                                     (draft/posted; post — composed
//                                                        from the standard/actual reads)
//   → VariancePanel → TopDriftItems → MenuCostPanel    (variance + KPIs + menu cost)
//   → RetroAdjustmentPanel → CostAuditViewer           (retro A16 gate + audit trail)
// Each section reads the SECURITY INVOKER read RPCs and writes through the SECURITY
// DEFINER mutation RPCs; this screen only arranges them and manages selection with
// useState (mirroring RecipeBomScreen). It neither imports nor modifies the legacy
// src/utils/appDataCosting.ts (Req 11.5).
// Validates: Requirements 5.1, 6.1, 8.4, 8.6, 9.1, 11.5

import { useMemo, useState } from 'react';
import { useStandardCost } from '../hooks/useStandardCost';
import { useActualCost } from '../hooks/useActualCost';
import type { CostSnapshot, SalesType } from '../types/costing';
import { CostRateForm } from './CostRateForm';
import { CostRateList } from './CostRateList';
import { ActualPriceEditor } from './ActualPriceEditor';
import { StandardCostPanel } from './StandardCostPanel';
import { ActualCostPanel } from './ActualCostPanel';
import { SnapshotList } from './SnapshotList';
import { VariancePanel } from './VariancePanel';
import { TopDriftItems } from './TopDriftItems';
import { MenuCostPanel } from './MenuCostPanel';
import { RetroAdjustmentPanel } from './RetroAdjustmentPanel';
import { CostAuditViewer } from './CostAuditViewer';

const SALES_TYPE_OPTIONS: { value: SalesType; label: string }[] = [
  { value: 'dine_in', label: 'ทานที่ร้าน (Dine-in)' },
  { value: 'delivery', label: 'เดลิเวอรี (Delivery)' },
  { value: 'takeaway', label: 'กลับบ้าน (Takeaway)' },
];

interface CostingEngineScreenProps {
  /** Optional initial Brand_Scope (A1 company_id) to pre-fill the scope field. */
  initialBrandScope?: string;
}

export function CostingEngineScreen({
  initialBrandScope = '',
}: CostingEngineScreenProps) {
  // ===== Selection state (Brand_Scope → Ingredient → costing subject) =====
  const [brandScope, setBrandScope] = useState(initialBrandScope);
  const [ingredientRef, setIngredientRef] = useState('');
  // Costing subject for the snapshot reads (StandardCost / ActualCost roll-up).
  const [recipeVersionId, setRecipeVersionId] = useState('');
  const [salesType, setSalesType] = useState<SalesType>('dine_in');
  const [costingDate, setCostingDate] = useState('');
  const [period, setPeriod] = useState('');

  // Compose the SnapshotList input from the standard + actual reads for the selected
  // subject; posting only ever acts on a single snapshot id, so the list is assembled
  // here from the RLS-scoped reads rather than owning its own fetch.
  const standardQuery = useStandardCost(recipeVersionId, salesType, costingDate);
  const actualQuery = useActualCost(recipeVersionId, salesType, period);

  const snapshots = useMemo<CostSnapshot[]>(() => {
    const composed: CostSnapshot[] = [];
    if (standardQuery.data) composed.push(standardQuery.data);
    if (actualQuery.data) composed.push(actualQuery.data);
    return composed;
  }, [standardQuery.data, actualQuery.data]);

  const inputClass =
    'rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20';

  return (
    <div className="min-h-screen bg-stone-50">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
        {/* Header */}
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold text-stone-900">
            เครื่องมือคิดต้นทุน (Costing Engine)
          </h1>
          <p className="text-sm text-stone-500">
            แหล่งความจริงเดียวของต้นทุนสูตร แบตช์ และเมนู — ต้นทุนมาตรฐาน ต้นทุนจริง ส่วนต่างที่แยกเป็น
            ราคาและการใช้/ผลผลิต และการคำนวณ COGS ย้อนหลัง A14 คิดต้นทุนจากการกระจาย BOM ของ A3 เท่านั้น
            (ไม่คำนวณ BOM เอง) หยุดทันทีเมื่อการกระจายล้มเหลว และสแนปช็อตที่เผยแพร่แล้วแก้ไขไม่ได้
          </p>
        </header>

        {/* Scope + costing-subject controls */}
        <section className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
          <h2 className="mb-4 text-sm font-bold text-stone-800">
            ขอบเขตและวัตถุที่คิดต้นทุน (Scope & costing subject)
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="ce-brand-scope" className="text-xs font-medium text-stone-700">
                ขอบเขตแบรนด์ (Brand_Scope / company_id)
              </label>
              <input
                id="ce-brand-scope"
                type="text"
                value={brandScope}
                onChange={(event) => setBrandScope(event.target.value)}
                placeholder="00000000-0000-0000-0000-000000000000"
                className={`${inputClass} font-mono`}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="ce-ingredient" className="text-xs font-medium text-stone-700">
                รหัสวัตถุดิบ A2 (Ingredient ref)
              </label>
              <input
                id="ce-ingredient"
                type="text"
                value={ingredientRef}
                onChange={(event) => setIngredientRef(event.target.value)}
                placeholder="00000000-0000-0000-0000-000000000000"
                className={`${inputClass} font-mono`}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="ce-recipe-version" className="text-xs font-medium text-stone-700">
                Recipe Version ID (วัตถุที่คิดต้นทุน)
              </label>
              <input
                id="ce-recipe-version"
                type="text"
                value={recipeVersionId}
                onChange={(event) => setRecipeVersionId(event.target.value)}
                placeholder="00000000-0000-0000-0000-000000000000"
                className={`${inputClass} font-mono`}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="ce-sales-type" className="text-xs font-medium text-stone-700">
                ช่องทางการขาย (Sales_Type)
              </label>
              <select
                id="ce-sales-type"
                value={salesType}
                onChange={(event) => setSalesType(event.target.value as SalesType)}
                className={inputClass}
              >
                {SALES_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="ce-costing-date" className="text-xs font-medium text-stone-700">
                วันคิดต้นทุน (Costing Date) — สำหรับ StandardCost
              </label>
              <input
                id="ce-costing-date"
                type="date"
                value={costingDate}
                onChange={(event) => setCostingDate(event.target.value)}
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="ce-period" className="text-xs font-medium text-stone-700">
                รอบ (Period) — สำหรับ ActualCost
              </label>
              <input
                id="ce-period"
                type="text"
                value={period}
                onChange={(event) => setPeriod(event.target.value)}
                placeholder="2026-05"
                className={inputClass}
              />
            </div>
          </div>
        </section>

        {/* 1. Effective-dated cost rates (create + list/retire) */}
        <CostRateForm ingredientRef={ingredientRef} brandScope={brandScope} />
        <CostRateList ingredientRef={ingredientRef} brandScope={brandScope} />

        {/* 2. Actual purchase prices (A11 upgrade-point seam) */}
        <ActualPriceEditor ingredientRef={ingredientRef} brandScope={brandScope} />

        {/* 3. Compute standard + actual costs */}
        <StandardCostPanel />
        <ActualCostPanel />

        {/* 4. Draft vs posted snapshots (composed from the standard/actual reads) */}
        <SnapshotList snapshots={snapshots} />

        {/* 5. Variance (price + usage/yield decomposition) */}
        <VariancePanel />

        {/* 6. Top drift items KPI */}
        <TopDriftItems initialBrandScope={brandScope} />

        {/* 7. Per-menu-item cost per sales type */}
        <MenuCostPanel initialSalesType={salesType} />

        {/* 8. Retroactive COGS adjustments + A16 approval gate */}
        <RetroAdjustmentPanel />

        {/* 9. Filterable, RLS-scoped audit trail */}
        <CostAuditViewer initialBrandScope={brandScope} />
      </div>
    </div>
  );
}
