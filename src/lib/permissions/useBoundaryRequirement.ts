export const useBoundaryRequirement = (
  hasRuntimeEvidence: boolean,
  hasExplicitLanes: boolean
) => {
  return {
    canRuntimeVerify: hasRuntimeEvidence,
    canPromote: false,
    canCloseFinancial: hasExplicitLanes,
    canSourceAuthority: hasExplicitLanes
  };
};
