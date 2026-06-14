// src/features/architecture-review/store.ts
// Root Redux store for the Architecture Review Dashboard.
// Scoped store — does NOT affect the main app; mounted only inside the
// ArchitectureReviewTab subtree via React context.

import { configureStore } from '@reduxjs/toolkit';
import architectureReviewReducer from './architectureReviewStore';

export const architectureReviewStore = configureStore({
  reducer: {
    architectureReview: architectureReviewReducer,
  },
});

export type RootState = ReturnType<typeof architectureReviewStore.getState>;
export type AppDispatch = typeof architectureReviewStore.dispatch;
