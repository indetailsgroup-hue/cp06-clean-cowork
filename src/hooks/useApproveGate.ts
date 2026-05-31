import { useState, useCallback } from 'react';
import { approveGate, ApproveGateInput, ApproveGateResult } from '../data/gateApprovalBackend';

export function useApproveGate() {
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<ApproveGateResult | null>(null);

  const execute = useCallback(async (input: ApproveGateInput) => {
    setIsLoading(true);
    setResult(null);
    
    const res = await approveGate(input);
    
    setResult(res);
    setIsLoading(false);
    return res;
  }, []);

  return { execute, isLoading, result };
}
