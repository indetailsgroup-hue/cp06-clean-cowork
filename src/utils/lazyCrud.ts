const importAppDataCrud = () => import('./appDataCrud');

let cachedModulePromise: Promise<typeof import('./appDataCrud')> | null = null;

export function loadAppDataCrudModule() {
  cachedModulePromise ??= importAppDataCrud();
  return cachedModulePromise;
}

export function preloadAppDataCrud() {
  return loadAppDataCrudModule();
}