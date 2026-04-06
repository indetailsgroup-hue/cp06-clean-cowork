import type { AppDataCollections } from '../../utils/appDataCrud';
import type { IngredientRow } from '../../types';

export const costingIngredientRows: IngredientRow[] = [
  {
    id: 'RM-001',
    name: 'อกไก่',
    category: 'ของสด',
    buyUnit: 'kg',
    useUnit: 'g',
    ratio: 1000,
    costPerUse: 0.1,
    minAlert: 1,
  },
  {
    id: 'RM-002',
    name: 'ไข่ไก่',
    category: 'ของสด',
    buyUnit: 'แผง',
    useUnit: 'ฟอง',
    ratio: 30,
    costPerUse: 4,
    minAlert: 1,
  },
  {
    id: 'RM-003',
    name: 'น้ำปลา',
    category: 'เครื่องปรุง',
    buyUnit: 'ขวด',
    useUnit: 'ml',
    ratio: 300,
    costPerUse: 0.2,
    minAlert: 1,
  },
];

export function createCrudCollections(): AppDataCollections {
  return {
    ingredientRows: [
      {
        id: 'RM-001',
        name: 'อกไก่',
        category: 'ของสด',
        buyUnit: 'kg',
        useUnit: 'g',
        ratio: 1000,
        costPerUse: 0.1,
        minAlert: 1,
      },
      {
        id: 'RM-002',
        name: 'น้ำปลา',
        category: 'เครื่องปรุง',
        buyUnit: 'ขวด',
        useUnit: 'ml',
        ratio: 300,
        costPerUse: 0.2,
        minAlert: 1,
      },
    ],
    inventoryRows: [
      { id: 'RM-INV-001', name: 'อกไก่', qty: 10, unit: 'g', min: 5, status: 'normal' },
    ],
    purchaseRows: [
      { id: 'PO-001', date: '2026-04-01', supplier: 'Makro', item: 'อกไก่', qty: 1, unit: 'kg', total: 100 },
    ],
    menuRows: [
      { id: 'MN-001', name: 'ข้าวไก่', category: 'อาหารหลัก', price: 80, cost: 12, margin: '85%' },
    ],
    recipeRows: [
      { id: 'RC-001', name: 'ข้าวไก่', ingredients: 'อกไก่ 100g, น้ำปลา 10ml', totalCost: 12 },
    ],
    masterSauceRows: [
      { id: 'CP-001', name: 'ซอสไก่', ingredients: 'อกไก่ 100g, น้ำปลา 10ml', yield: '1,000 g', totalCost: 12, costPerUnit: 0.012 },
    ],
    salesRows: [
      { id: 'INV-001', date: '2026-04-01 10:00', menu: 'ข้าวไก่', qty: 1, payment: 'เงินสด', total: 80 },
    ],
    expenseRows: [
      { id: 'EX-001', date: '2026-04-01', category: 'ค่าแรง', note: 'staff', amount: 500 },
    ],
    configRows: [
      { category: 'หมวดหมู่เมนู', value: 'อาหารหลัก' },
    ],
  };
}