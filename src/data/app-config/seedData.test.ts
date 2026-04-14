import { describe, expect, it } from 'vitest';
import {
  configData,
  expenseData,
  inventoryData,
  masterSauceData,
  purchaseData,
  salesRecordData,
} from './seedData';

describe('seedData', () => {
  it('preserves the seeded collections and representative rows after splitting', () => {
    expect(inventoryData).toHaveLength(5);
    expect(inventoryData[0]).toMatchObject({ id: 'RM-001', name: 'น้ำมันปาล์ม', status: 'critical' });

    expect(masterSauceData).toHaveLength(48);
    expect(masterSauceData[0]).toMatchObject({ id: 'CP-01', name: 'น้ำสต๊อกไก่', ingredients: 'โครงไก่ 5ชิ้น' });
    expect(masterSauceData[23]).toMatchObject({ id: 'CP-24', name: 'ซอสผัดน้ำพริกเผา' });
    expect(masterSauceData[5]?.ingredients).toContain('ซอสหอยนางรม 1000ml');
    expect(masterSauceData.at(-1)).toMatchObject({ id: 'CP-48', name: 'เครื่องแกงส้มภาคใต้' });
    expect(masterSauceData.at(-1)?.ingredients).toContain('พริกขี้หนูแห้ง (ยอดสน) 4000g');
    expect(masterSauceData.at(-1)?.yield).toBe('8,800 g');

    expect(purchaseData).toHaveLength(2);
    expect(purchaseData[1]).toMatchObject({ id: 'PO-260302', supplier: 'ตลาดสด' });

    expect(salesRecordData).toHaveLength(3);
    expect(salesRecordData[0]).toMatchObject({ id: 'INV-001', payment: 'QR Code' });

    expect(expenseData).toHaveLength(2);
    expect(expenseData[0]).toMatchObject({ id: 'EX-001', category: 'ค่าแรง' });

    expect(configData).toHaveLength(4);
    expect(configData[1]).toMatchObject({ category: 'หมวดหมู่เมนู' });
    expect(configData[3]).toMatchObject({ category: 'supplier_sync_source:makro_search_api' });
  });

  it('keeps ids unique within each seeded collection', () => {
    expect(new Set(inventoryData.map((row) => row.id)).size).toBe(inventoryData.length);
    expect(new Set(masterSauceData.map((row) => row.id)).size).toBe(masterSauceData.length);
    expect(new Set(purchaseData.map((row) => row.id)).size).toBe(purchaseData.length);
    expect(new Set(salesRecordData.map((row) => row.id)).size).toBe(salesRecordData.length);
    expect(new Set(expenseData.map((row) => row.id)).size).toBe(expenseData.length);
  });
});