import type { FormRecord, IngredientRow, MenuRow } from '../../types';

export type AppRecordModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: FormRecord) => void;
  activeTab: string;
  ingredientRows: IngredientRow[];
  menuRows: MenuRow[];
  editData: FormRecord | null;
};