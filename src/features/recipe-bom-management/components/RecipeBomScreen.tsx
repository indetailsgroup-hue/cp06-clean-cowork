// src/features/recipe-bom-management/components/RecipeBomScreen.tsx
// Top-level composition for Recipe / BOM Management (A3). Wires the authoring →
// publish → propagation flow in operator order and threads the selection state
// (Brand_Scope → selected menu → selected recipe → selected version → Sales_Type)
// through the already-built, RLS-scoped panels: MenuForm / MenuList → MenuItemEditor
// → RecipeList → RecipeVersionPanel → BomLineEditor / PackagingSpecEditor →
// ExplosionViewer → ReadinessGatePanel → DependentsPanel → RecipeAuditViewer. Each
// section reads the SECURITY INVOKER read RPCs and writes through the SECURITY
// DEFINER mutation RPCs; this screen only arranges them and manages selection with
// useState (mirroring AutonomyLadderScreen).
// Validates: Requirements 9.1, 9.2, 9.3, 10.3, 10.4, 12.5

import { useEffect, useMemo, useState } from 'react';
import { useMenu } from '../hooks/useMenu';
import { useRecipe } from '../hooks/useRecipe';
import type { SalesType } from '../types/recipe';
import { MenuForm } from './MenuForm';
import { MenuList } from './MenuList';
import { MenuItemEditor } from './MenuItemEditor';
import { RecipeList } from './RecipeList';
import { RecipeVersionPanel } from './RecipeVersionPanel';
import { BomLineEditor } from './BomLineEditor';
import { PackagingSpecEditor } from './PackagingSpecEditor';
import { ExplosionViewer } from './ExplosionViewer';
import { ReadinessGatePanel } from './ReadinessGatePanel';
import { DependentsPanel } from './DependentsPanel';
import { RecipeAuditViewer } from './RecipeAuditViewer';

const SALES_TYPE_OPTIONS: { value: SalesType; label: string }[] = [
  { value: 'dine_in', label: 'ทานที่ร้าน (Dine-in)' },
  { value: 'delivery', label: 'เดลิเวอรี (Delivery)' },
  { value: 'takeaway', label: 'กลับบ้าน (Takeaway)' },
];

interface RecipeBomScreenProps {
  /** Optional initial Brand_Scope (A1 company_id) to pre-fill the scope field. */
  initialBrandScope?: string;
}

export function RecipeBomScreen({ initialBrandScope = '' }: RecipeBomScreenProps) {
  // ===== Selection state (Brand_Scope → menu → recipe → version → sales type) =====
  const [brandScope, setBrandScope] = useState(initialBrandScope);
  const [selectedMenuId, setSelectedMenuId] = useState('');
  const [selectedRecipeId, setSelectedRecipeId] = useState('');
  const [selectedVersionId, setSelectedVersionId] = useState('');
  const [salesType, setSalesType] = useState<SalesType>('dine_in');

  // The selected menu's items drive the recipe list; the selected recipe's versions
  // drive the version selector.
  const menuQuery = useMenu(selectedMenuId);
  const recipeQuery = useRecipe(selectedRecipeId);

  const recipeIds = useMemo(
    () => (menuQuery.data?.items ?? []).map((item) => item.recipe_id),
    [menuQuery.data],
  );

  const versions = useMemo(
    () =>
      [...(recipeQuery.data?.versions ?? [])].sort(
        (a, b) => b.version_number - a.version_number,
      ),
    [recipeQuery.data],
  );

  // Reset downstream selections whenever an upstream selection changes so the panels
  // never show a stale child of a different parent.
  const onSelectMenu = (menuId: string) => {
    setSelectedMenuId(menuId);
    setSelectedRecipeId('');
    setSelectedVersionId('');
  };

  const onSelectRecipe = (recipeId: string) => {
    setSelectedRecipeId(recipeId);
    setSelectedVersionId('');
  };

  // Default the version selection to the recipe's active version (or latest) once the
  // recipe loads and nothing is selected yet.
  useEffect(() => {
    if (selectedVersionId.length > 0) return;
    if (versions.length === 0) return;
    const activeId = recipeQuery.data?.active_published_version_id ?? null;
    setSelectedVersionId(activeId ?? versions[0].id);
  }, [versions, recipeQuery.data, selectedVersionId]);

  const selectClass =
    'rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20';

  return (
    <div className="min-h-screen bg-stone-50">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
        {/* Header */}
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold text-stone-900">
            การจัดการสูตร / BOM (Recipe / BOM Management)
          </h1>
          <p className="text-sm text-stone-500">
            แหล่งความจริงเดียวของการประกอบเมนูแต่ละรายการ — สูตรมาตรฐาน วงจรเวอร์ชัน และ
            BOM หลายระดับ จนถึงวัตถุดิบปลายทางและบรรจุภัณฑ์ การเผยแพร่ถูกกำกับด้วยด่านความพร้อม
            HACCP / R-02 และความครบถ้วนของสารก่อภูมิแพ้ และทุกการเปลี่ยนแปลงถูกบันทึกแบบผนวกอย่างเดียว
          </p>
        </header>

        {/* Scope + sales-type controls */}
        <section className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="screen-brand-scope" className="text-xs font-medium text-stone-700">
                ขอบเขตแบรนด์ (Brand_Scope / company_id)
              </label>
              <input
                id="screen-brand-scope"
                type="text"
                value={brandScope}
                onChange={(e) => {
                  setBrandScope(e.target.value);
                  onSelectMenu('');
                }}
                placeholder="00000000-0000-0000-0000-000000000000"
                className={`${selectClass} font-mono`}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="screen-sales-type" className="text-xs font-medium text-stone-700">
                ช่องทางการขายสำหรับการกระจาย BOM (Sales Type)
              </label>
              <select
                id="screen-sales-type"
                value={salesType}
                onChange={(e) => setSalesType(e.target.value as SalesType)}
                className={selectClass}
              >
                {SALES_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* 1. Create menu */}
        <MenuForm brandScope={brandScope} onCreated={onSelectMenu} />

        {/* 2. Menus in the brand scope */}
        <MenuList brandScope={brandScope} onSelectMenu={onSelectMenu} />

        {/* 3. Items of the selected menu (+ sales-type variants) */}
        {selectedMenuId.length > 0 && <MenuItemEditor menuId={selectedMenuId} />}

        {/* 4. Recipes linked from the selected menu */}
        {selectedMenuId.length > 0 && (
          <RecipeList recipeIds={recipeIds} onSelectRecipe={onSelectRecipe} />
        )}

        {/* 5. Versions of the selected recipe + the version selector */}
        {selectedRecipeId.length > 0 && (
          <>
            <RecipeVersionPanel recipeId={selectedRecipeId} />

            <section className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
              <label
                htmlFor="screen-version"
                className="mb-2 block text-sm font-bold text-stone-800"
              >
                เลือกเวอร์ชันสำหรับแก้ไข BOM / กระจาย / เผยแพร่ (Selected version)
              </label>
              {versions.length === 0 ? (
                <p className="text-sm text-stone-500">ยังไม่มีเวอร์ชันสำหรับสูตรนี้</p>
              ) : (
                <select
                  id="screen-version"
                  value={selectedVersionId}
                  onChange={(e) => setSelectedVersionId(e.target.value)}
                  className={selectClass}
                >
                  {versions.map((version) => (
                    <option key={version.id} value={version.id}>
                      เวอร์ชัน {version.version_number} — {version.status}
                    </option>
                  ))}
                </select>
              )}
            </section>
          </>
        )}

        {/* 6. BOM + packaging editors for the selected version */}
        {selectedVersionId.length > 0 && (
          <>
            <BomLineEditor recipeVersionId={selectedVersionId} />
            <PackagingSpecEditor recipeVersionId={selectedVersionId} />
          </>
        )}

        {/* 7. Explosion of the selected version for the chosen sales type */}
        {selectedVersionId.length > 0 && (
          <ExplosionViewer
            target={{ kind: 'version', recipeVersionId: selectedVersionId }}
            salesType={salesType}
          />
        )}

        {/* 8. Readiness gate + publish control */}
        {selectedVersionId.length > 0 && (
          <ReadinessGatePanel
            recipeVersionId={selectedVersionId}
            salesType={salesType}
          />
        )}

        {/* 9. Auto-propagation dependents backlog */}
        {selectedRecipeId.length > 0 && (
          <DependentsPanel recipeId={selectedRecipeId} />
        )}

        {/* 10. Filterable audit trail */}
        <RecipeAuditViewer />
      </div>
    </div>
  );
}
