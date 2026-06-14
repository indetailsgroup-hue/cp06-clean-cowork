// src/features/recipe-bom-management/components/RecipeList.tsx
// RLS-scoped list of recipes (fanned out over get_recipe via useRecipes). Each row
// shows the recipe name, its version count, and the Active_Published_Version pointer
// — the single published version currently in effect (published, effective_date <=
// today, latest effective_date), or "no active version" when none is in effect. A
// recipe row is selectable so a parent screen can drill into its RecipeVersionPanel.
// Handles the loading / empty / error states (mirrors AutonomousActionList).
// Validates: Requirements 2.1, 3.1

import { useRecipes } from '../hooks/useRecipes';
import type { RecipeWithVersions } from '../hooks/useRecipe';
import type { RecipeVersion } from '../types/recipe';

// ===== Helpers =====

function formatDate(isoString: string | null): string {
  if (!isoString) return '—';
  try {
    return new Date(isoString).toLocaleDateString('th-TH', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  } catch {
    return isoString;
  }
}

function countByStatus(versions: RecipeVersion[]): {
  draft: number;
  published: number;
  archived: number;
} {
  return versions.reduce(
    (acc, v) => {
      acc[v.status] += 1;
      return acc;
    },
    { draft: 0, published: 0, archived: 0 },
  );
}

// ===== Sub-component: a single recipe row =====

interface RecipeRowProps {
  recipe: RecipeWithVersions;
  onSelectRecipe?: (recipeId: string) => void;
}

function RecipeRow({ recipe, onSelectRecipe }: RecipeRowProps) {
  const counts = countByStatus(recipe.versions);
  const activeVersion =
    recipe.active_published_version_id === null
      ? null
      : recipe.versions.find((v) => v.id === recipe.active_published_version_id) ?? null;

  return (
    <li className="flex flex-col gap-2 rounded-xl border border-stone-100 bg-stone-50/60 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {onSelectRecipe ? (
          <button
            type="button"
            onClick={() => onSelectRecipe(recipe.id)}
            className="text-sm font-semibold text-stone-800 underline-offset-2 hover:text-[#2D5A27] hover:underline"
          >
            {recipe.name}
          </button>
        ) : (
          <span className="text-sm font-semibold text-stone-800">{recipe.name}</span>
        )}

        {activeVersion ? (
          <span
            className="inline-flex items-center gap-1 rounded-full border border-green-200 bg-green-50 px-2.5 py-0.5 text-xs font-medium text-green-700"
            aria-label="เวอร์ชันที่ใช้งานอยู่ (Active_Published_Version)"
          >
            ใช้งานอยู่: v{activeVersion.version_number} · มีผล {formatDate(activeVersion.effective_date)}
          </span>
        ) : (
          <span
            className="inline-flex items-center rounded-full border border-stone-200 bg-white px-2.5 py-0.5 text-xs font-medium text-stone-500"
            aria-label="ไม่มีเวอร์ชันที่ใช้งานอยู่"
          >
            ยังไม่มีเวอร์ชันใช้งาน (no active version)
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
        <span>{recipe.versions.length} เวอร์ชัน</span>
        <span aria-hidden="true" className="text-stone-300">·</span>
        <span>ร่าง {counts.draft}</span>
        <span aria-hidden="true" className="text-stone-300">·</span>
        <span>เผยแพร่ {counts.published}</span>
        <span aria-hidden="true" className="text-stone-300">·</span>
        <span>เก็บถาวร {counts.archived}</span>
      </div>
    </li>
  );
}

// ===== Main component =====

interface RecipeListProps {
  recipeIds: readonly string[];
  onSelectRecipe?: (recipeId: string) => void;
}

export function RecipeList({ recipeIds, onSelectRecipe }: RecipeListProps) {
  const { data, isLoading, isError, error } = useRecipes(recipeIds);
  const recipes = data ?? [];

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <h2 className="mb-4 text-lg font-bold text-stone-800">สูตร (Recipes)</h2>

      {recipeIds.length === 0 && (
        <div className="py-8 text-center text-sm text-stone-500">
          เลือกเมนูเพื่อดูสูตรที่เชื่อมโยง
        </div>
      )}

      {recipeIds.length > 0 && (
        <>
          {isLoading && (
            <div className="py-8 text-center text-stone-500" aria-live="polite">
              กำลังโหลดข้อมูล...
            </div>
          )}

          {isError && (
            <div className="py-8 text-center text-red-600" role="alert">
              เกิดข้อผิดพลาด: {error?.message ?? 'ไม่สามารถโหลดสูตรได้'}
            </div>
          )}

          {!isLoading && !isError && (
            <>
              {recipes.length === 0 ? (
                <div className="py-8 text-center text-stone-500">
                  ไม่พบสูตรที่มองเห็นได้สำหรับรายการเหล่านี้
                </div>
              ) : (
                <ul className="flex flex-col gap-3" aria-label="รายการสูตร">
                  {recipes.map((recipe) => (
                    <RecipeRow
                      key={recipe.id}
                      recipe={recipe}
                      onSelectRecipe={onSelectRecipe}
                    />
                  ))}
                </ul>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
