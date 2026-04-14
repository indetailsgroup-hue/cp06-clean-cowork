import { useRef } from 'react';

type LatestRequestHandle = {
  isCurrent: () => boolean;
};

export function useLatestRequestGate() {
  const latestRequestIdRef = useRef(0);

  return {
    beginRequest(): LatestRequestHandle {
      latestRequestIdRef.current += 1;
      const requestId = latestRequestIdRef.current;

      return {
        isCurrent: () => latestRequestIdRef.current === requestId,
      };
    },
    invalidateCurrentRequest(): void {
      latestRequestIdRef.current += 1;
    },
  };
}