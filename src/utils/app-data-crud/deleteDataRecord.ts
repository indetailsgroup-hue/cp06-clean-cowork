import type { FormRecord } from '../../types';
import { getConfigCrudConstraint } from '../../data/configCrudGuards';
import { reconcileMenuRows } from '../appDataCosting';
import type { AppDataCollections, AppDataPatch } from './shared';
import { rebuildDependentCosts } from './shared';

export function deleteDataRecord(
  activeTab: string,
  selectedRow: FormRecord,
  collections: AppDataCollections,
): AppDataPatch {
  switch (activeTab) {
    case 'ingredients': {
      const id = String(selectedRow.id || '');
      return rebuildDependentCosts(
        collections,
        collections.ingredientRows.filter((row) => row.id !== id),
      );
    }
    case 'inventory': {
      const id = String(selectedRow.id || '');
      return { inventoryRows: collections.inventoryRows.filter((row) => row.id !== id) };
    }
    case 'purchase': {
      const id = String(selectedRow.id || '');
      return { purchaseRows: collections.purchaseRows.filter((row) => row.id !== id) };
    }
    case 'menu': {
      const id = String(selectedRow.id || '');
      return { menuRows: collections.menuRows.filter((row) => row.id !== id) };
    }
    case 'recipe': {
      const menuName = String(selectedRow.menu || '');
      const recipeRows = collections.recipeRows.filter((row) => String(row.name || row.menu || '') !== menuName);
      return {
        recipeRows,
        menuRows: reconcileMenuRows(collections.menuRows, recipeRows),
      };
    }
    case 'master_sauce': {
      const id = String(selectedRow.id || '');
      return { masterSauceRows: collections.masterSauceRows.filter((row) => row.id !== id) };
    }
    case 'sales': {
      const id = String(selectedRow.id || '');
      return { salesRows: collections.salesRows.filter((row) => row.id !== id) };
    }
    case 'expenses': {
      const id = String(selectedRow.id || '');
      return { expenseRows: collections.expenseRows.filter((row) => row.id !== id) };
    }
    case 'config': {
      const category = String(selectedRow.category || '');

       if (getConfigCrudConstraint(category)) {
        return {};
      }

      return { configRows: collections.configRows.filter((row) => row.category !== category) };
    }
    default:
      return {};
  }
}