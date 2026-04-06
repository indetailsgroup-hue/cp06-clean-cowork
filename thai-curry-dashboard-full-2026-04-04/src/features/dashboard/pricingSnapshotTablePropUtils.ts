import type { PricingSnapshotTableProps } from './PricingSnapshotTable';
import type { PricingSnapshotTablePropInput } from './pricingSnapshotRenderPropTypes';

export function createPricingSnapshotTableProps({
  displayRows,
  getSortIndicator,
  onOpenCp,
  onToggleCpSelection,
  onToggleSort,
  selectedCpIds,
}: PricingSnapshotTablePropInput): PricingSnapshotTableProps {
  return {
    displayRows,
    selectedCpIds,
    getSortIndicator,
    onOpenCp,
    onToggleCpSelection,
    onToggleSort,
  };
}