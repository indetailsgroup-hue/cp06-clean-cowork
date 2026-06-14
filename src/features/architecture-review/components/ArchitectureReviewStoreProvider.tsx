// src/features/architecture-review/components/ArchitectureReviewStoreProvider.tsx
// Custom React context for connecting components to the RTK store without
// react-redux. Provides useArchReviewSelector and useArchReviewDispatch hooks.

import {
  createContext,
  useContext,
  useCallback,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { architectureReviewStore, type RootState, type AppDispatch } from '../store';

// ===== Context =====

interface StoreContextValue {
  getState: () => RootState;
  dispatch: AppDispatch;
  subscribe: (listener: () => void) => () => void;
}

const ArchReviewStoreContext = createContext<StoreContextValue | null>(null);

// ===== Provider =====

interface ProviderProps {
  children: ReactNode;
}

/**
 * Provider ที่ wrap Architecture Review subtree เพื่อให้ sub-components
 * เข้าถึง RTK store ผ่าน React context (ไม่ใช้ react-redux).
 */
export function ArchitectureReviewStoreProvider({ children }: ProviderProps) {
  const value: StoreContextValue = {
    getState: architectureReviewStore.getState,
    dispatch: architectureReviewStore.dispatch,
    subscribe: architectureReviewStore.subscribe,
  };

  return (
    <ArchReviewStoreContext.Provider value={value}>
      {children}
    </ArchReviewStoreContext.Provider>
  );
}

// ===== Hooks =====

function useStoreContext(): StoreContextValue {
  const ctx = useContext(ArchReviewStoreContext);
  if (!ctx) {
    throw new Error(
      'useArchReviewSelector/useArchReviewDispatch must be used inside <ArchitectureReviewStoreProvider>',
    );
  }
  return ctx;
}

/**
 * Selector hook — subscribes to store changes and re-renders on selected slice change.
 * Uses React 18 useSyncExternalStore for tear-free reads.
 */
export function useArchReviewSelector<T>(selector: (state: RootState) => T): T {
  const { subscribe, getState } = useStoreContext();
  const getSnapshot = useCallback(() => selector(getState()), [selector, getState]);
  return useSyncExternalStore(subscribe, getSnapshot);
}

/**
 * Dispatch hook — returns the store's dispatch function.
 */
export function useArchReviewDispatch(): AppDispatch {
  const { dispatch } = useStoreContext();
  return dispatch;
}
