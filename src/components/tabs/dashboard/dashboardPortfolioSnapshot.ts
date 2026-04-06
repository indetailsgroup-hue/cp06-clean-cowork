import type { MenuLinkedRow, RecipeLinkedRow } from '../../../types';

export type DashboardPortfolioStatus = 'passing' | 'at-risk' | 'missing-recipe';

export interface DashboardPortfolioRow {
  id: string;
  menuName: string;
  category: string;
  linkedRecipeName: string;
  ingredientCount: number;
  recipeCost: number | null;
  costDelta: number | null;
  marginLabel: string;
  marginValue: number | null;
  status: DashboardPortfolioStatus;
}

export interface DashboardPortfolioSnapshot {
  rows: DashboardPortfolioRow[];
  passingCount: number;
  atRiskCount: number;
  missingRecipeCount: number;
  orphanRecipeCount: number;
  topRiskRows: DashboardPortfolioRow[];
  orphanRecipes: RecipeLinkedRow[];
}

function parseMarginValue(value: string) {
  const numericValue = Number(String(value).replace(/[^0-9.-]/g, ''));
  return Number.isFinite(numericValue) ? numericValue : null;
}

function normalizeRecipeCost(value: string) {
  const numericValue = Number(String(value).replace(/[^0-9.-]/g, ''));
  return Number.isFinite(numericValue) ? numericValue : 0;
}

export function deriveDashboardPortfolioSnapshot(
  mainMenuRows: MenuLinkedRow[],
  recipeLinkedData: RecipeLinkedRow[],
): DashboardPortfolioSnapshot {
  const recipesByName = new Map(recipeLinkedData.map((recipe) => [recipe.name, recipe]));

  const rows = mainMenuRows.map<DashboardPortfolioRow>((menu) => {
    const hasRecipeLink = menu.linkedRecipeName !== '-';
    const linkedRecipe = hasRecipeLink ? recipesByName.get(menu.linkedRecipeName) : undefined;
    const marginValue = parseMarginValue(menu.margin);
    const status: DashboardPortfolioStatus = !hasRecipeLink || !linkedRecipe
      ? 'missing-recipe'
      : marginValue !== null && marginValue < 62
        ? 'at-risk'
        : 'passing';

    return {
      id: menu.id,
      menuName: menu.name,
      category: menu.category,
      linkedRecipeName: menu.linkedRecipeName,
      ingredientCount: linkedRecipe?.ingredientCount ?? 0,
      recipeCost: menu.recipeCost,
      costDelta: menu.costDelta,
      marginLabel: menu.margin,
      marginValue,
      status,
    };
  });

  const topRiskRows = [...rows]
    .filter((row) => row.status === 'at-risk')
    .sort((left, right) => (left.marginValue ?? Number.POSITIVE_INFINITY) - (right.marginValue ?? Number.POSITIVE_INFINITY));

  const orphanRecipes = recipeLinkedData
    .filter((recipe) => recipe.linkedMenuName === '-')
    .sort((left, right) => right.ingredientCount - left.ingredientCount || left.name.localeCompare(right.name, 'th'));

  return {
    rows,
    passingCount: rows.filter((row) => row.status === 'passing').length,
    atRiskCount: rows.filter((row) => row.status === 'at-risk').length,
    missingRecipeCount: rows.filter((row) => row.status === 'missing-recipe').length,
    orphanRecipeCount: orphanRecipes.length,
    topRiskRows,
    orphanRecipes: orphanRecipes.map((recipe) => ({
      ...recipe,
      totalCost: String(normalizeRecipeCost(recipe.totalCost)),
    })),
  };
}