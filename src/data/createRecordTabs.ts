const CREATE_RECORD_TABS = new Set([
  'ingredients',
  'inventory',
  'purchase',
  'menu',
  'recipe',
  'master_sauce',
  'sales',
  'expenses',
  'config',
]);

export function canTabCreateRecord(tabId: string) {
  return CREATE_RECORD_TABS.has(tabId);
}