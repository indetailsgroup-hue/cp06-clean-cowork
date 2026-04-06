export const mapStorageLabel = (l1?: string) => {
  const text = (l1 || '').toLowerCase();
  if (text.includes('frozen') || text.includes('แช่แข็ง')) return 'แช่แข็ง (Frozen)';
  if (text.includes('chilled') || text.includes('dairy') || text.includes('แช่เย็น')) return 'แช่เย็น (Chilled)';
  if (text.includes('dry') || text.includes('room') || text.includes('ห้อง')) return 'ห้อง (Room Temp)';
  return 'สด (Fresh)';
};

export const mapLocalStorage = (category: string) => {
  if (category === 'ของสด' || category === 'ผักสด') return 'สด (Fresh)';
  if (category === 'ของแห้ง' || category === 'ของชำ' || category === 'เครื่องปรุง') return 'ห้อง (Room Temp)';
  if (category === 'ของดอง') return 'แช่เย็น (Chilled)';
  return 'สด (Fresh)';
};