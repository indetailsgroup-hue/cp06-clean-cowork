import type { FormRecord } from '../../types';
import {
  type AppDataCollections,
  type AppDataPatch,
  computeInventoryStatus,
  getNextId,
  rebuildDependentCosts,
  toNumber,
} from './shared';

export function createIngredientRecord(formData: FormRecord, collections: AppDataCollections): AppDataPatch {
  const nextIngredientRows = [
    ...collections.ingredientRows,
    {
      id: getNextId(collections.ingredientRows, 'RM'),
      name: String(formData.name || ''),
      category: String(formData.category || 'ของสด'),
      buyUnit: String(formData.buyUnit || 'kg'),
      useUnit: String(formData.useUnit || 'g'),
      ratio: toNumber(formData.ratio, 1000),
      costPerUse: 0,
      minAlert: toNumber(formData.minAlert, 1),
    },
  ];

  return {
    ...rebuildDependentCosts(collections, nextIngredientRows),
  };
}

export function editIngredientRecord(formData: FormRecord, editData: FormRecord, collections: AppDataCollections): AppDataPatch {
  const id = String(editData.id || '');
  const nextIngredientRows = collections.ingredientRows.map((row) => row.id === id ? {
    ...row,
    name: String(formData.name || row.name),
    category: String(formData.category || row.category),
    buyUnit: String(formData.buyUnit || row.buyUnit),
    useUnit: String(formData.useUnit || row.useUnit),
    ratio: toNumber(formData.ratio, row.ratio),
    costPerUse: toNumber(formData.costPerUse, row.costPerUse),
    minAlert: toNumber(formData.minAlert, row.minAlert),
  } : row);

  return {
    ...rebuildDependentCosts(collections, nextIngredientRows),
  };
}

export function createInventoryRecord(formData: FormRecord, collections: AppDataCollections): AppDataPatch {
  const ingredientName = String(formData.ingredient || '');
  const matchedIngredient = collections.ingredientRows.find((row) => row.name === ingredientName);
  const qty = toNumber(formData.qty, 0);
  const min = toNumber(matchedIngredient?.minAlert, 1);

  return {
    inventoryRows: [
      ...collections.inventoryRows,
      {
        id: getNextId(collections.inventoryRows, 'RM'),
        name: ingredientName,
        qty,
        unit: matchedIngredient?.useUnit || 'หน่วย',
        min,
        status: computeInventoryStatus(qty, min),
      },
    ],
  };
}

export function editInventoryRecord(formData: FormRecord, editData: FormRecord, collections: AppDataCollections): AppDataPatch {
  const id = String(editData.id || '');
  return {
    inventoryRows: collections.inventoryRows.map((row) => row.id === id ? {
      ...row,
      name: String(formData.ingredient || row.name),
      qty: toNumber(formData.qty, row.qty),
    } : row).map((row) => ({
      ...row,
      status: computeInventoryStatus(row.qty, row.min),
    })),
  };
}

export function createPurchaseRecord(formData: FormRecord, collections: AppDataCollections): AppDataPatch {
  return {
    purchaseRows: [
      ...collections.purchaseRows,
      {
        id: getNextId(collections.purchaseRows, 'PO'),
        date: String(formData.date || ''),
        supplier: String(formData.supplier || ''),
        item: String(formData.ingredient || ''),
        qty: toNumber(formData.qty, 0),
        unit: String(formData.unit || 'kg'),
        total: toNumber(formData.total, 0),
      },
    ],
  };
}

export function editPurchaseRecord(formData: FormRecord, editData: FormRecord, collections: AppDataCollections): AppDataPatch {
  const id = String(editData.id || '');
  return {
    purchaseRows: collections.purchaseRows.map((row) => row.id === id ? {
      ...row,
      date: String(formData.date || row.date),
      supplier: String(formData.supplier || row.supplier),
      item: String(formData.ingredient || row.item),
      qty: toNumber(formData.qty, row.qty),
      unit: String(formData.unit || row.unit),
      total: toNumber(formData.total, row.total),
    } : row),
  };
}