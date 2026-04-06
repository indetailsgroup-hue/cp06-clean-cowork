import type {
  FormRecord,
  MasterSauceRow,
  MenuLinkedRow,
  RecipeLinkedRow,
  TableDataResult,
} from '../../types';

function countIngredients(ingredientsText: string) {
  return ingredientsText
    .split(/,|\n|;/)
    .map((item) => item.trim())
    .filter(Boolean).length;
}

export function buildMenuTable(
  mainMenuRows: MenuLinkedRow[],
  showOnlyUnlinkedMenu: boolean,
): TableDataResult {
  const rows = showOnlyUnlinkedMenu
    ? mainMenuRows.filter((d) => d.linkedRecipeName === '-')
    : mainMenuRows;

  return {
    columns: ['รหัส', 'ชื่อเมนู', 'หมวดหมู่', 'ราคาขาย', 'ต้นทุนเมนู', 'ต้นทุนสูตร', 'ส่วนต่าง', 'สูตรที่เชื่อม', 'Margin'],
    rawData: rows.map((d): FormRecord => ({
      id: d.id,
      name: d.name,
      category: d.category,
      price: d.price,
      cost: d.cost,
      margin: d.margin,
      linkedRecipe: d.linkedRecipeName,
      recipeCost: d.recipeCost ?? 0,
      costDelta: d.costDelta ?? 0,
    })),
    data: rows.map((d) => [
      d.id,
      d.name,
      d.category,
      `฿${d.price}`,
      `฿${Number(d.cost || 0).toFixed(2)}`,
      d.recipeCost === null ? '-' : `฿${d.recipeCost.toFixed(2)}`,
      d.costDelta === null ? '-' : `฿${d.costDelta.toFixed(2)}`,
      d.linkedRecipeName,
      <span key="m" className="text-emerald-600 font-bold">{d.margin}</span>,
    ]),
  };
}

export function buildRecipeTable(
  recipeLinkedData: RecipeLinkedRow[],
  showOnlyUnlinkedRecipe: boolean,
): TableDataResult {
  const rows = showOnlyUnlinkedRecipe
    ? recipeLinkedData.filter((d) => d.linkedMenuName === '-')
    : recipeLinkedData;

  return {
    columns: ['รหัส', 'สูตรอาหาร', 'เมนูที่เชื่อม', 'จำนวนวัตถุดิบ', 'ส่วนผสมหลัก', 'ต้นทุนรวม'],
    rawData: rows.map((d): FormRecord => ({
      id: d.id,
      menu: d.name,
      totalCost: d.totalCost,
      ingredients: d.ingredients,
      linkedMenu: d.linkedMenuName,
      ingredientCount: d.ingredientCount,
    })),
    data: rows.map((d) => [
      d.id,
      <span key="n" className="font-bold text-[#2D5A27]">{d.name}</span>,
      d.linkedMenuName,
      d.ingredientCount,
      <span key="i" className="text-xs text-stone-500">{d.ingredients}</span>,
      <span key="c" className="font-bold">฿{d.totalCost}</span>,
    ]),
  };
}

export function buildMasterSauceTable(masterSauceData: MasterSauceRow[]): TableDataResult {
  return {
    columns: ['รหัส', 'ชื่อเครื่องแกง/ซอส', 'จำนวนวัตถุดิบ', 'ส่วนผสมหลัก', 'Yield', 'ต้นทุนรวม', 'ต้นทุน/g'],
    rawData: masterSauceData.map((d): FormRecord => ({
      id: d.id,
      name: d.name,
      totalCost: d.totalCost,
      yield: d.yield,
      ingredientCount: countIngredients(d.ingredients),
      targetCost: d.costPerUnit,
      ingredients: d.ingredients,
    })),
    data: masterSauceData.map((d) => [
      d.id,
      <span key="n" className="font-bold text-amber-700">{d.name}</span>,
      countIngredients(d.ingredients),
      <span key="i" className="text-xs text-stone-500">{d.ingredients}</span>,
      <span key="y" className="font-bold text-stone-700">{d.yield}</span>,
      <span key="t" className="font-bold">฿{d.totalCost}</span>,
      <span key="u" className="text-emerald-600 font-bold">฿{d.costPerUnit}</span>,
    ]),
  };
}