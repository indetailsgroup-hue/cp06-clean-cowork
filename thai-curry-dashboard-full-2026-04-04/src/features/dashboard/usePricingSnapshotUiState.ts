import { useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { SnapshotFilter, SnapshotSortState } from './pricingSnapshotPresetTypes';

interface UsePricingSnapshotUiStateResult {
  filter: SnapshotFilter;
  query: string;
  selectedCpIds: string[];
  setFilter: Dispatch<SetStateAction<SnapshotFilter>>;
  setQuery: Dispatch<SetStateAction<string>>;
  setSelectedCpIds: Dispatch<SetStateAction<string[]>>;
  setSortState: Dispatch<SetStateAction<SnapshotSortState>>;
  sortState: SnapshotSortState;
}

export function usePricingSnapshotUiState(): UsePricingSnapshotUiStateResult {
  const [filter, setFilter] = useState<SnapshotFilter>('all');
  const [selectedCpIds, setSelectedCpIds] = useState<string[]>([]);
  const [query, setQuery] = useState<string>('');
  const [sortState, setSortState] = useState<SnapshotSortState>({ key: 'cpId', direction: 'asc' });

  return {
    filter,
    query,
    selectedCpIds,
    setFilter,
    setQuery,
    setSelectedCpIds,
    setSortState,
    sortState,
  };
}