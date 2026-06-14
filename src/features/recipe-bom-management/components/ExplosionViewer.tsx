// src/features/recipe-bom-management/components/ExplosionViewer.tsx
// BOM explosion viewer. Runs an explosion for a target (a recipe_version or a
// recipe's Active_Published_Version) and a Sales_Type via useExplosion, then renders
// EITHER the explosion_ok contract — the rolled-up leaves (ingredient, quantity in
// base UOM, source paths) plus the allergen rollup via AllergenMapPanel — OR the
// hard explosion_failed state, delegating the complete accumulated error set to
// ExplosionErrorList. The failed state is visually distinct and shows NO partial
// leaves, honouring the all-errors-no-partial-result contract (Req 6.5, 6.6). The
// explosion emits quantities + allergens only — never cost or supplier data.
// Requirements: 6.5, 6.6, 8.1

import { useExplosion, type ExplosionTarget } from '../hooks/useExplosion';
import type { ExplosionContract, ExplosionLeaf, SalesType } from '../types/recipe';
import { AllergenMapPanel } from './AllergenMapPanel';
import { ExplosionErrorList } from './ExplosionErrorList';

interface ExplosionViewerProps {
  /** Explode a recipe_version directly, or resolve a recipe's active version first. */
  target: ExplosionTarget;
  /** The Sales_Type the explosion is evaluated for. */
  salesType: SalesType;
}

const SALES_TYPE_LABELS: Record<SalesType, string> = {
  dine_in: 'ทานที่ร้าน (Dine-in)',
  delivery: 'เดลิเวอรี (Delivery)',
  takeaway: 'กลับบ้าน (Takeaway)',
};

// ===== Sub-component: a rolled-up leaf row =====

function LeafRow({ leaf }: { leaf: ExplosionLeaf }) {
  return (
    <li className="flex flex-col gap-1 rounded-xl border border-stone-100 bg-stone-50/60 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-xs text-stone-500">{leaf.ingredient_ref}</span>
        <span className="text-sm font-bold text-stone-800">
          {leaf.quantity} {leaf.base_uom}
        </span>
      </div>
      {leaf.allergens.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {leaf.allergens.map((allergen) => (
            <span
              key={allergen}
              className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs text-rose-700"
            >
              {allergen}
            </span>
          ))}
        </div>
      )}
      <span className="text-xs text-stone-400">
        {leaf.source_paths.length} เส้นทาง (paths)
      </span>
    </li>
  );
}

// ===== Sub-component: the explosion_ok contract =====

function ExplosionOk({ contract }: { contract: ExplosionContract }) {
  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-[1.5rem] border border-emerald-200 bg-emerald-50/60 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-emerald-800">
            กระจาย BOM สำเร็จ (Explosion OK)
          </h3>
          <span className="inline-flex items-center rounded-full border border-emerald-300 bg-white px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
            {contract.leaves.length} วัตถุดิบปลายทาง (leaves)
          </span>
        </div>

        <ul className="mt-4 flex flex-col gap-2">
          {contract.leaves.map((leaf) => (
            <LeafRow key={leaf.ingredient_ref} leaf={leaf} />
          ))}
        </ul>
      </div>

      {/* Allergen rollup + completeness from the same contract. */}
      <AllergenMapPanel
        allergens={contract.allergen_rollup}
        unresolvedIngredients={contract.unresolved_ingredients}
        complete={contract.allergen_complete}
      />
    </div>
  );
}

// ===== Main component =====

export function ExplosionViewer({ target, salesType }: ExplosionViewerProps) {
  const { data, isLoading, isError, error } = useExplosion(target, salesType);

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-stone-800">
          ผลการกระจาย BOM (BOM Explosion)
        </h2>
        <span className="inline-flex items-center rounded-full border border-stone-200 bg-stone-50 px-2.5 py-0.5 text-xs font-medium text-stone-600">
          {SALES_TYPE_LABELS[salesType]}
        </span>
      </div>

      {/* Loading State */}
      {isLoading && (
        <div className="py-8 text-center text-stone-500" aria-live="polite">
          กำลังคำนวณการกระจาย BOM...
        </div>
      )}

      {/* Transport/RPC error (distinct from the explosion_failed contract). */}
      {isError && (
        <div className="py-8 text-center text-red-600" role="alert">
          เกิดข้อผิดพลาด: {error?.message ?? 'ไม่สามารถกระจาย BOM ได้'}
        </div>
      )}

      {/* Result: explosion_ok contract OR the hard explosion_failed state. */}
      {!isLoading && !isError && data && (
        <>
          {data.outcome === 'explosion_ok' ? (
            <ExplosionOk contract={data} />
          ) : (
            // Visually distinct hard-fail state: ONLY the full error set, no leaves.
            <ExplosionErrorList errors={data.errors} />
          )}
        </>
      )}

      {!isLoading && !isError && !data && (
        <div className="py-8 text-center text-stone-500">
          ไม่พบผลการกระจาย BOM
        </div>
      )}
    </div>
  );
}
