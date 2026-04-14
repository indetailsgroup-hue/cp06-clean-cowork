import type { IngredientRow, IngredientTaxonomyDefinition, RecipeRow, SupplierSyncItem } from '../../types';
import { nextIngredientId } from '../../utils/ingredientCatalog';
import { buildSupplierIngredientRow } from './buildSupplierIngredientRow';

type MergeSupplierItemsArgs = {
  previousRows: IngredientRow[];
  supplierItems: SupplierSyncItem[];
  recipeRows: RecipeRow[];
  taxonomyDefinitions?: IngredientTaxonomyDefinition[];
};

export function mergeSupplierItems({ previousRows, supplierItems, recipeRows, taxonomyDefinitions }: MergeSupplierItemsArgs) {
  const nextRows = [...previousRows];
  const skuIndex = new Map<string, number>();

  nextRows.forEach((row, index) => {
    if (row.supplierSku) {
      skuIndex.set(row.supplierSku, index);
    }
  });

  let sequenceId = nextIngredientId(nextRows);
  let added = 0;
  let updated = 0;

  const generateId = () => {
    const currentId = sequenceId;
    const nextNumber = Number(currentId.replace('RM-', '')) + 1;
    sequenceId = `RM-${String(nextNumber).padStart(3, '0')}`;
    return currentId;
  };

  supplierItems.forEach((item) => {
    const supplierSku = (item.supplier_sku || '').trim();

    if (!supplierSku || !item.name) return;

    const mappedRow = buildSupplierIngredientRow({
      item: {
        ...item,
        supplier_sku: supplierSku,
      },
      recipeRows,
      taxonomyDefinitions,
      id: generateId(),
      existingRow: skuIndex.has(supplierSku) ? nextRows[skuIndex.get(supplierSku)!] : undefined,
    });

    if (skuIndex.has(supplierSku)) {
      const rowIndex = skuIndex.get(supplierSku)!;
      nextRows[rowIndex] = mappedRow;
      updated++;
      return;
    }

    nextRows.push(mappedRow);
    skuIndex.set(supplierSku, nextRows.length - 1);
    added++;
  });

  return {
    nextRows,
    added,
    updated,
  };
}