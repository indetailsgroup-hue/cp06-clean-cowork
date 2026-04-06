import type { SupplierSyncAudit, TableDataResult } from '../../types';

export type DataTableFilterState = {
  ingredientStorageFilter: string;
  ingredientMainFilter: string;
  ingredientSubFilter: string;
  ingredientStorageOptions: string[];
  ingredientMainOptions: string[];
  ingredientSubOptions: string[];
};

export type DataTableFilterHandlers = {
  onIngredientStorageFilterChange: (value: string) => void;
  onIngredientMainFilterChange: (value: string) => void;
  onIngredientSubFilterChange: (value: string) => void;
};

export type DataTableToolbarProps = {
  activeTab: string;
  showOnlyUnlinkedMenu: boolean;
  showOnlyUnlinkedRecipe: boolean;
  menuUnlinkedCount: number;
  recipeUnlinkedCount: number;
  onToggleUnlinkedMenu: () => void;
  onToggleUnlinkedRecipe: () => void;
};

export type DataTableIngredientFiltersProps = DataTableFilterState & DataTableFilterHandlers;

export type DataTableOverviewProps = DataTableFilterState & DataTableFilterHandlers & {
  ingredientRowsCount: number;
  filteredIngredientCount: number;
  ingredientMainCount: number;
  supplierSyncAudit: SupplierSyncAudit | null;
  phase2Coverage: number;
  phase3Coverage: number;
  phase4Coverage: number;
};

export type DataTableRecordsProps = DataTableFilterState & {
  showOnlyUnlinkedMenu: boolean;
  showOnlyUnlinkedRecipe: boolean;
  menuUnlinkedCount: number;
  recipeUnlinkedCount: number;
  editRowIdx: number | null;
  deleteConfirmIdx: number | null;
};

export type DataTableRowActionHandlers = {
  onEditRow: (index: number) => void;
  onDeleteRequest: (index: number) => void;
  onDeleteCancel: () => void;
  onDeleteConfirm: () => void;
};

export type DataTableHandlers = DataTableFilterHandlers & DataTableRowActionHandlers & Pick<
  DataTableToolbarProps,
  'onToggleUnlinkedMenu' | 'onToggleUnlinkedRecipe'
>;

export type DataTableRecordsCardProps = {
  activeTab: string;
  tbl: TableDataResult;
} & DataTableRecordsProps & DataTableHandlers;

export type DataTableTabProps = {
  activeTab: string;
  tbl: TableDataResult;
  overview: Omit<DataTableOverviewProps, keyof DataTableFilterHandlers>;
  records: DataTableRecordsProps;
  handlers: DataTableHandlers;
};