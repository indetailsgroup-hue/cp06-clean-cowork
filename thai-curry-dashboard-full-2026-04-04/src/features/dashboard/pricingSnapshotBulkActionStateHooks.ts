import { useEffect, useRef, useState } from 'react';
import type { BulkActionPreview } from './pricingSnapshotInteractionTypes';

export function usePendingBulkActionState(): {
  lastActionButtonRef: React.RefObject<HTMLButtonElement | null>;
  pendingBulkAction: BulkActionPreview | null;
  setPendingBulkAction: React.Dispatch<React.SetStateAction<BulkActionPreview | null>>;
} {
  const [pendingBulkAction, setPendingBulkAction] = useState<BulkActionPreview | null>(null);
  const lastActionButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!pendingBulkAction) {
      return undefined;
    }

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        setPendingBulkAction(null);
        lastActionButtonRef.current?.focus();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pendingBulkAction]);

  return {
    lastActionButtonRef,
    pendingBulkAction,
    setPendingBulkAction,
  };
}