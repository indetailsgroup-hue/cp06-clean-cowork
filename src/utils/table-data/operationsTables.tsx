import type {
  ConfigRow,
  ExpenseRow,
  FormRecord,
  InventoryRow,
  PurchaseRow,
  SalesRecordRow,
  TableDataResult,
} from '../../types';

export function buildInventoryTable(inventoryData: InventoryRow[]): TableDataResult {
  return {
    columns: ['รหัส', 'ชื่อ', 'คงเหลือ', 'หน่วย', 'ขั้นต่ำ', 'สถานะ'],
    rawData: inventoryData.map((d): FormRecord => ({ id: d.id, ingredient: d.name, qty: d.qty, reason: '', user: '' })),
    data: inventoryData.map((d) => [
      d.id,
      d.name,
      <span key="qty" className="font-bold">{d.qty}</span>,
      d.unit,
      d.min,
      <span key="st" className={`px-2.5 py-1 rounded-full text-xs font-bold ${d.status === 'critical' ? 'bg-red-50 text-red-600' : d.status === 'low' ? 'bg-amber-50 text-amber-600' : 'bg-emerald-50 text-emerald-600'}`}>
        {d.status === 'critical' ? '🔴 วิกฤต' : d.status === 'low' ? '🟡 ใกล้หมด' : '🟢 ปกติ'}
      </span>,
    ]),
  };
}

export function buildPurchaseTable(purchaseData: PurchaseRow[]): TableDataResult {
  return {
    columns: ['รหัสบิล', 'วันที่', 'ผู้ขาย', 'รายการ', 'จำนวน', 'รวมเป็นเงิน'],
    rawData: purchaseData.map((d): FormRecord => ({ id: d.id, date: d.date, supplier: d.supplier, ingredient: d.item, qty: d.qty, unit: d.unit, total: d.total })),
    data: purchaseData.map((d) => [d.id, d.date, d.supplier, d.item, `${d.qty} ${d.unit}`, `฿${d.total.toLocaleString()}`]),
  };
}

export function buildSalesTable(salesRecordData: SalesRecordRow[]): TableDataResult {
  return {
    columns: ['รหัสบิล', 'เวลา', 'เมนู', 'จำนวน', 'ช่องทาง', 'ยอดรวม'],
    rawData: salesRecordData.map((d): FormRecord => ({ id: d.id, datetime: d.date, menu: d.menu, qty: d.qty, payment: d.payment, total: d.total })),
    data: salesRecordData.map((d) => [d.id, d.date, d.menu, d.qty, d.payment, <span key="t" className="text-emerald-600 font-bold">+฿{d.total}</span>]),
  };
}

export function buildExpenseTable(expenseData: ExpenseRow[]): TableDataResult {
  return {
    columns: ['รหัส', 'วันที่', 'หมวดหมู่', 'รายการ', 'จำนวนเงิน'],
    rawData: expenseData.map((d): FormRecord => ({ id: d.id, date: d.date, category: d.category, note: d.note, amount: d.amount })),
    data: expenseData.map((d) => [d.id, d.date, d.category, d.note, <span key="a" className="text-red-500 font-bold">-฿{d.amount}</span>]),
  };
}

export function buildConfigTable(configData: ConfigRow[]): TableDataResult {
  return {
    columns: ['หมวดหมู่การตั้งค่า', 'ค่าที่กำหนด'],
    rawData: configData.map((d): FormRecord => ({ category: d.category, value: d.value })),
    data: configData.map((d) => [
      <span key="c" className="font-bold">{d.category}</span>,
      <span key="v" className="text-sm text-stone-500">{d.value}</span>,
    ]),
  };
}