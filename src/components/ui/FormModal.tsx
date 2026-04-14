import type { FormConfig, FormRecord, IngredientOption } from '../../types';
import { FormModalActions } from './FormModalActions';
import { FormModalHeader } from './FormModalHeader';
import { FormModalFieldsGrid } from './form-modal/FormModalFieldsGrid';
import { useFormModalState } from './form-modal/useFormModalState';

interface FormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: FormRecord) => void;
  activeTab: string;
  config?: FormConfig;
  editData: FormRecord | null;
  ingredientOptions: IngredientOption[];
}

export function FormModal({
  isOpen,
  onClose,
  onSubmit,
  activeTab,
  config,
  editData,
  ingredientOptions,
}: FormModalProps) {
  const {
    dynIng,
    configCrudConstraint,
    invalidDynamicRows,
    isEdit,
    isSubmitDisabled,
    getValue,
    handleFieldChange,
    handleSubmit,
    setDynIng,
  } = useFormModalState({
    activeTab,
    config,
    editData,
    ingredientOptions,
    isOpen,
    onSubmit,
  });

  if (!isOpen || !config) return null;

  return (
    <div className="fixed inset-0 bg-stone-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-[2rem] p-8 w-full max-w-3xl shadow-2xl border border-stone-100 max-h-[90vh] overflow-y-auto custom-scrollbar">
        <FormModalHeader isEdit={isEdit} title={config.title} onClose={onClose} />

        <FormModalFieldsGrid
          activeTab={activeTab}
          fields={config.fields}
          dynIng={dynIng}
          ingredientOptions={ingredientOptions}
          invalidDynamicRows={invalidDynamicRows}
          getValue={getValue}
          onDynamicIngredientsChange={setDynIng}
          onFieldChange={handleFieldChange}
        />

        <FormModalActions
          isEdit={isEdit}
          isSubmitDisabled={isSubmitDisabled}
          submitConstraint={configCrudConstraint}
          onClose={onClose}
          onSubmit={handleSubmit}
        />
      </div>
    </div>
  );
}