// src/features/recipe-bom-management/components/index.ts
// Public barrel for the Recipe / BOM Management (A3) UI composition layer. Exports the
// full component surface — the menu/recipe browsing components (16.1), the BOM /
// explosion / allergen components (16.2), and the readiness / dependents / audit
// components plus the top-level screen (16.3). RecipeBomScreen is also re-exported as
// the default feature entry.

// ===== 16.1 — menu & recipe browsing =====
export { MenuList } from './MenuList';
export { MenuForm } from './MenuForm';
export { MenuItemEditor } from './MenuItemEditor';
export { RecipeList } from './RecipeList';
export { RecipeVersionPanel } from './RecipeVersionPanel';

// ===== 16.2 — BOM, explosion & allergen =====
export { BomLineEditor } from './BomLineEditor';
export { PackagingSpecEditor } from './PackagingSpecEditor';
export { ExplosionViewer } from './ExplosionViewer';
export { ExplosionErrorList } from './ExplosionErrorList';
export { AllergenMapPanel } from './AllergenMapPanel';

// ===== 16.3 — readiness, dependents, audit & top-level screen =====
export { ReadinessGatePanel } from './ReadinessGatePanel';
export { DependentsPanel } from './DependentsPanel';
export { RecipeAuditViewer } from './RecipeAuditViewer';
export { RecipeBomScreen } from './RecipeBomScreen';

// Default feature entry point.
export { RecipeBomScreen as default } from './RecipeBomScreen';
