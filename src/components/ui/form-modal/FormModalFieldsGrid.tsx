import type { FormField, IngredientOption } from '../../../types';
import {
  createEmptyDynamicIngredientRow,
  type DynamicIngredientRow,
} from '../../../utils/formModal';
import { DynamicIngredientsField } from '../DynamicIngredientsField';
import { FormModalField } from '../FormModalField';

interface FormModalFieldsGridProps {
  activeTab: string;
  fields: FormField[];
  dynIng: DynamicIngredientRow[];
  ingredientOptions: IngredientOption[];
  invalidDynamicRows: number;
  getValue: (fieldName: string) => string;
  onDynamicIngredientsChange: (rows: DynamicIngredientRow[]) => void;
  onFieldChange: (fieldName: string, value: string) => void;
}

export function FormModalFieldsGrid({
  activeTab,
  fields,
  dynIng,
  ingredientOptions,
  invalidDynamicRows,
  getValue,
  onDynamicIngredientsChange,
  onFieldChange,
}: FormModalFieldsGridProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      {fields.map((field) => (
        <div key={field.name} className={`flex flex-col gap-2 ${field.type === 'dynamic-ingredients' ? 'col-span-2' : ''}`}>
          <label className="text-sm font-bold text-stone-700 ml-1">{field.label}</label>
          {field.type === 'dynamic-ingredients' ? (
            <DynamicIngredientsField
              rows={dynIng}
              ingredientOptions={ingredientOptions}
              invalidRowCount={invalidDynamicRows}
              onChange={onDynamicIngredientsChange}
              onResetSingleRow={createEmptyDynamicIngredientRow}
            />
          ) : (
            <FormModalField
              activeTab={activeTab}
              field={field}
              value={getValue(field.name)}
              onChange={(value) => onFieldChange(field.name, value)}
            />
          )}
        </div>
      ))}
    </div>
  );
}