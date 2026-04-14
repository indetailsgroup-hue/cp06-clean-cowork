import type { FormRecord } from '../../types';
import { getConfigCrudConstraint } from '../../data/configCrudGuards';
import {
  type AppDataCollections,
  type AppDataPatch,
  getNextId,
  toNumber,
} from './shared';

export function createSalesRecord(formData: FormRecord, collections: AppDataCollections): AppDataPatch {
  return {
    salesRows: [
      ...collections.salesRows,
      {
        id: getNextId(collections.salesRows, 'INV'),
        date: String(formData.datetime || ''),
        menu: String(formData.menu || ''),
        qty: toNumber(formData.qty, 0),
        payment: String(formData.payment || 'เงินสด'),
        total: toNumber(formData.total, 0),
      },
    ],
  };
}

export function editSalesRecord(formData: FormRecord, editData: FormRecord, collections: AppDataCollections): AppDataPatch {
  const id = String(editData.id || '');
  return {
    salesRows: collections.salesRows.map((row) => row.id === id ? {
      ...row,
      date: String(formData.datetime || row.date),
      menu: String(formData.menu || row.menu),
      qty: toNumber(formData.qty, row.qty),
      payment: String(formData.payment || row.payment),
      total: toNumber(formData.total, row.total),
    } : row),
  };
}

export function createExpenseRecord(formData: FormRecord, collections: AppDataCollections): AppDataPatch {
  return {
    expenseRows: [
      ...collections.expenseRows,
      {
        id: getNextId(collections.expenseRows, 'EX'),
        date: String(formData.date || ''),
        category: String(formData.category || ''),
        note: String(formData.note || ''),
        amount: toNumber(formData.amount, 0),
      },
    ],
  };
}

export function editExpenseRecord(formData: FormRecord, editData: FormRecord, collections: AppDataCollections): AppDataPatch {
  const id = String(editData.id || '');
  return {
    expenseRows: collections.expenseRows.map((row) => row.id === id ? {
      ...row,
      date: String(formData.date || row.date),
      category: String(formData.category || row.category),
      note: String(formData.note || row.note),
      amount: toNumber(formData.amount, row.amount),
    } : row),
  };
}

export function createConfigRecord(formData: FormRecord, collections: AppDataCollections): AppDataPatch {
  if (getConfigCrudConstraint(formData.category)) {
    return {};
  }

  return {
    configRows: [
      ...collections.configRows,
      {
        category: String(formData.category || ''),
        value: String(formData.values || formData.value || ''),
      },
    ],
  };
}

export function editConfigRecord(formData: FormRecord, editData: FormRecord, collections: AppDataCollections): AppDataPatch {
  const category = String(editData.category || '');

  if (getConfigCrudConstraint(category) || getConfigCrudConstraint(formData.category)) {
    return {};
  }

  return {
    configRows: collections.configRows.map((row) => row.category === category ? {
      ...row,
      category: String(formData.category || row.category),
      value: String(formData.value || formData.values || row.value),
    } : row),
  };
}