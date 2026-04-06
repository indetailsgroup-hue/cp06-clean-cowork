import { describe, expect, it } from 'vitest';
import { createCrudCollections } from '../../test/factories';
import {
  createConfigRecord,
  createExpenseRecord,
  createSalesRecord,
  editConfigRecord,
  editExpenseRecord,
  editSalesRecord,
} from './operationsHandlers';

describe('app-data-crud operations handlers', () => {
  it('creates and edits sales rows with the expected field mapping', () => {
    const collections = createCrudCollections();
    const createPatch = createSalesRecord(
      { datetime: '2026-04-02 12:30', menu: 'ข้าวไก่', qty: 2, payment: 'โอน', total: 160 },
      collections,
    );
    const editPatch = editSalesRecord(
      { datetime: '2026-04-03 08:00', qty: 3, payment: 'บัตร', total: 240 },
      { id: 'INV-001' },
      collections,
    );

    expect(createPatch.salesRows?.[1]).toMatchObject({
      id: 'INV-002',
      date: '2026-04-02 12:30',
      menu: 'ข้าวไก่',
      qty: 2,
      payment: 'โอน',
      total: 160,
    });
    expect(editPatch.salesRows?.[0]).toMatchObject({
      date: '2026-04-03 08:00',
      menu: 'ข้าวไก่',
      qty: 3,
      payment: 'บัตร',
      total: 240,
    });
  });

  it('creates and edits expense rows', () => {
    const collections = createCrudCollections();
    const createPatch = createExpenseRecord(
      { date: '2026-04-02', category: 'ค่าน้ำ', note: 'bill', amount: 300 },
      collections,
    );
    const editPatch = editExpenseRecord(
      { note: 'staff meal', amount: 650 },
      { id: 'EX-001' },
      collections,
    );

    expect(createPatch.expenseRows?.[1]).toMatchObject({
      id: 'EX-002',
      category: 'ค่าน้ำ',
      note: 'bill',
      amount: 300,
    });
    expect(editPatch.expenseRows?.[0]).toMatchObject({
      category: 'ค่าแรง',
      note: 'staff meal',
      amount: 650,
    });
  });

  it('creates and edits config rows using value or values inputs', () => {
    const collections = createCrudCollections();
    const createPatch = createConfigRecord(
      { category: 'ช่องทางชำระเงิน', values: 'QR พร้อมเพย์' },
      collections,
    );
    const editPatch = editConfigRecord(
      { category: 'หมวดหมู่เมนู', value: 'เมนูพิเศษ' },
      { category: 'หมวดหมู่เมนู' },
      collections,
    );

    expect(createPatch.configRows?.[1]).toEqual({
      category: 'ช่องทางชำระเงิน',
      value: 'QR พร้อมเพย์',
    });
    expect(editPatch.configRows?.[0]).toEqual({
      category: 'หมวดหมู่เมนู',
      value: 'เมนูพิเศษ',
    });
  });
});