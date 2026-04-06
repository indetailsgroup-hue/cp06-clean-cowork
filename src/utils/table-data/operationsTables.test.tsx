import type { ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { InventoryRow } from '../../types';
import { createCrudCollections } from '../../test/factories';
import {
  buildConfigTable,
  buildExpenseTable,
  buildInventoryTable,
  buildPurchaseTable,
  buildSalesTable,
} from './operationsTables';

function renderRows(rows: ReactNode[][]) {
  return render(
    <div>
      {rows.map((row, rowIndex) => (
        <div key={rowIndex}>
          {row.map((cell, cellIndex) => <div key={`${rowIndex}-${cellIndex}`}>{cell}</div>)}
        </div>
      ))}
    </div>,
  );
}

describe('operations table builders', () => {
  it('buildInventoryTable maps raw data and renders each inventory status badge', () => {
    const inventoryRows: InventoryRow[] = [
      { id: 'RM-INV-001', name: 'พริกแห้ง', qty: 0, unit: 'g', min: 5, status: 'critical' },
      { id: 'RM-INV-002', name: 'น้ำปลา', qty: 1, unit: 'ml', min: 5, status: 'low' },
      { id: 'RM-INV-003', name: 'กะทิ', qty: 10, unit: 'ml', min: 5, status: 'normal' },
    ];

    const result = buildInventoryTable(inventoryRows);

    expect(result.columns).toEqual(['รหัส', 'ชื่อ', 'คงเหลือ', 'หน่วย', 'ขั้นต่ำ', 'สถานะ']);
    expect(result.rawData[0]).toEqual({
      id: 'RM-INV-001',
      ingredient: 'พริกแห้ง',
      qty: 0,
      reason: '',
      user: '',
    });

    renderRows(result.data);

    expect(screen.getByText('🔴 วิกฤต')).toBeTruthy();
    expect(screen.getByText('🟡 ใกล้หมด')).toBeTruthy();
    expect(screen.getByText('🟢 ปกติ')).toBeTruthy();
  });

  it('buildPurchaseTable formats purchase quantities and totals', () => {
    const collections = createCrudCollections();

    const result = buildPurchaseTable(collections.purchaseRows);

    expect(result.rawData).toEqual([
      {
        id: 'PO-001',
        date: '2026-04-01',
        supplier: 'Makro',
        ingredient: 'อกไก่',
        qty: 1,
        unit: 'kg',
        total: 100,
      },
    ]);

    renderRows(result.data);

    expect(screen.getByText('Makro')).toBeTruthy();
    expect(screen.getByText('1 kg')).toBeTruthy();
    expect(screen.getByText('฿100')).toBeTruthy();
  });

  it('buildSalesTable formats positive sales totals with emphasis', () => {
    const collections = createCrudCollections();

    const result = buildSalesTable(collections.salesRows);

    expect(result.rawData).toEqual([
      {
        id: 'INV-001',
        datetime: '2026-04-01 10:00',
        menu: 'ข้าวไก่',
        qty: 1,
        payment: 'เงินสด',
        total: 80,
      },
    ]);

    renderRows(result.data);

    expect(screen.getByText('ข้าวไก่')).toBeTruthy();
    expect(screen.getByText('+฿80')).toBeTruthy();
  });

  it('buildExpenseTable and buildConfigTable preserve raw values and formatted display cells', () => {
    const collections = createCrudCollections();
    const expenseResult = buildExpenseTable(collections.expenseRows);
    const configResult = buildConfigTable(collections.configRows);

    expect(expenseResult.rawData).toEqual([
      {
        id: 'EX-001',
        date: '2026-04-01',
        category: 'ค่าแรง',
        note: 'staff',
        amount: 500,
      },
    ]);
    expect(configResult.rawData).toEqual([
      {
        category: 'หมวดหมู่เมนู',
        value: 'อาหารหลัก',
      },
    ]);

    render(
      <div>
        {expenseResult.data[0].map((cell, index) => <div key={`expense-${index}`}>{cell}</div>)}
        {configResult.data[0].map((cell, index) => <div key={`config-${index}`}>{cell}</div>)}
      </div>,
    );

    expect(screen.getByText('-฿500')).toBeTruthy();
    expect(screen.getByText('หมวดหมู่เมนู')).toBeTruthy();
    expect(screen.getByText('อาหารหลัก')).toBeTruthy();
  });
});