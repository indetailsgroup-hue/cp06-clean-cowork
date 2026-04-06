export const getGpcBrickCode = (mainCategory: string, subCategory: string) => {
  const text = `${mainCategory} ${subCategory}`.toLowerCase();
  if (text.includes('pork')) return '10005063';
  if (text.includes('poultry') || text.includes('chicken')) return '10005818';
  if (text.includes('beef')) return '10005854';
  if (text.includes('salmon')) return '10006106';
  if (text.includes('seafood') || text.includes('mollusk') || text.includes('กุ้ง') || text.includes('หอย') || text.includes('ปู')) return '10006111';
  if (text.includes('dairy') || text.includes('milk') || text.includes('egg') || text.includes('cheese')) return '10000025';
  if (text.includes('fruit') || text.includes('ผลไม้')) return '10000264';
  if (text.includes('vegetable') || text.includes('ผัก') || text.includes('salad') || text.includes('เห็ด')) return '10000263';
  if (text.includes('bakery') || text.includes('flour') || text.includes('yeast')) return '10000481';
  if (text.includes('spice') || text.includes('seasoning') || text.includes('condiment')) return '10000444';
  if (text.includes('noodle') || text.includes('pasta') || text.includes('sauce')) return '10000558';
  if (text.includes('ready to cook') || text.includes('ready to eat')) return '10000786';
  return '10000263';
};

export const getLedgerCode = (mainCategory: string) => {
  const text = (mainCategory || '').toLowerCase();
  if (text.includes('pork')) return '5110-COGS-PORK';
  if (text.includes('poultry') || text.includes('chicken')) return '5120-COGS-POULTRY';
  if (text.includes('beef')) return '5130-COGS-BEEF';
  if (text.includes('salmon')) return '5140-COGS-SALMON';
  if (text.includes('seafood')) return '5150-COGS-SEAFOOD';
  if (text.includes('dairy') || text.includes('egg') || text.includes('cheese')) return '5160-COGS-DAIRY';
  if (text.includes('fruit') || text.includes('veg') || text.includes('ผัก') || text.includes('ผลไม้')) return '5170-COGS-PRODUCE';
  if (text.includes('bakery')) return '5180-COGS-BAKERY';
  if (text.includes('เครื่องปรุง') || text.includes('spice') || text.includes('season')) return '5190-COGS-SEASONING';
  if (text.includes('ซอส') || text.includes('noodle')) return '5195-COGS-NOODLE-SAUCE';
  if (text.includes('พร้อมปรุง')) return '5200-COGS-RTC';
  return '5999-COGS-OTHER';
};

export const getDefaultYieldPct = (mainCategory: string, subCategory: string) => {
  const text = `${mainCategory} ${subCategory}`.toLowerCase();
  if (text.includes('pork') || text.includes('poultry') || text.includes('chicken') || text.includes('beef')) return 0.85;
  if (text.includes('salmon')) return 0.70;
  if (text.includes('seafood') || text.includes('mollusk') || text.includes('กุ้ง') || text.includes('หอย') || text.includes('ปู')) return 0.60;
  if (text.includes('fruit') || text.includes('ผลไม้')) return 0.75;
  if (text.includes('vegetable') || text.includes('ผัก') || text.includes('salad') || text.includes('เห็ด')) return 0.82;
  if (text.includes('dairy') || text.includes('egg') || text.includes('cheese')) return 0.96;
  if (text.includes('bakery') || text.includes('spice') || text.includes('seasoning') || text.includes('noodle') || text.includes('sauce')) return 1.0;
  return 0.9;
};