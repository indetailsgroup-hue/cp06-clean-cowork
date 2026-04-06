import { lazy, type LazyExoticComponent } from 'react';
import { scheduleIdleWork } from './scheduleIdleWork';

const importAppRecordModal = () => import('../components/ui/AppRecordModal');
type AppRecordModalComponent = typeof import('../components/ui/AppRecordModal').AppRecordModal;

const preloadedModules = new Map<string, Promise<unknown>>();

function preloadModule(key: string, loader: () => Promise<unknown>) {
  const cached = preloadedModules.get(key);
  if (cached) {
    return cached;
  }

  const pending = loader();
  preloadedModules.set(key, pending);
  return pending;
}

export const LazyAppRecordModal = lazy(async () => {
  const module = await importAppRecordModal();
  return { default: module.AppRecordModal };
}) as LazyExoticComponent<AppRecordModalComponent>;

export function preloadAppRecordModal() {
  return preloadModule('app_record_modal', importAppRecordModal);
}

export function scheduleAppRecordModalPrefetch(delayMs = 350) {
  return scheduleIdleWork(() => {
    void preloadAppRecordModal();
  }, delayMs, 1200);
}