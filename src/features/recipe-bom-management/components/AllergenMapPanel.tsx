// src/features/recipe-bom-management/components/AllergenMapPanel.tsx
// Allergen rollup panel for a successful explosion. Renders the sorted union of
// every reached-leaf allergen (allergen_rollup) plus the Allergen_Completeness
// signal: when one or more reached leaves lack a resolved A2 declaration the panel
// flags the version incomplete and lists the unresolved ingredient refs so they can
// be fixed in A2 before publish (Req 8.1, 8.5). This panel only displays data
// already present in the Explosion_Contract — it neither defines nor maintains the
// allergen master (A2 owns it, Req 8.4).
// Requirements: 8.1, 8.5

interface AllergenMapPanelProps {
  /** Sorted, deduped union of all reached-leaf allergens (Explosion_Contract.allergen_rollup). */
  allergens: string[];
  /** Leaf ingredient refs whose A2 allergen declaration is unresolved. */
  unresolvedIngredients: string[];
  /** Whether every reached leaf has a resolved A2 declaration (Explosion_Contract.allergen_complete). */
  complete: boolean;
}

export function AllergenMapPanel({
  allergens,
  unresolvedIngredients,
  complete,
}: AllergenMapPanelProps) {
  return (
    <div className="rounded-[1.5rem] border border-stone-100 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-stone-800">
          แผนที่สารก่อภูมิแพ้ (Allergen Map)
        </h3>
        {complete ? (
          <span className="inline-flex items-center rounded-full border border-green-200 bg-green-50 px-2.5 py-0.5 text-xs font-medium text-green-700">
            ครบถ้วน (Complete)
          </span>
        ) : (
          <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
            ยังไม่ครบ (Incomplete)
          </span>
        )}
      </div>

      {/* Rolled-up allergen union */}
      <div className="mb-4">
        <p className="mb-2 text-xs font-medium text-stone-500">
          สารก่อภูมิแพ้ที่รวมแล้ว (Allergen Rollup)
        </p>
        {allergens.length === 0 ? (
          <p className="text-sm text-stone-500">
            ไม่พบสารก่อภูมิแพ้จากวัตถุดิบที่เข้าถึงได้
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {allergens.map((allergen) => (
              <span
                key={allergen}
                className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700"
              >
                {allergen}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Unresolved ingredients (Allergen_Completeness = false) */}
      {!complete && unresolvedIngredients.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3">
          <p className="mb-2 text-xs font-medium text-amber-800">
            วัตถุดิบที่ยังไม่มีข้อมูลสารก่อภูมิแพ้ใน A2 (Unresolved ingredients)
          </p>
          <ul className="flex flex-col gap-1">
            {unresolvedIngredients.map((ref) => (
              <li key={ref} className="font-mono text-xs text-amber-800">
                {ref}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-amber-600">
            ต้องแก้ไขข้อมูลใน A2 ให้ครบก่อนจึงจะเผยแพร่สูตรได้
          </p>
        </div>
      )}
    </div>
  );
}
