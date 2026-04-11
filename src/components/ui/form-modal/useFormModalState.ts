import { useEffect, useState } from 'react';
import type { FormConfig, FormRecord, IngredientOption } from '../../../types';
import {
  buildNormalizedIngredients,
  getFormValidationState,
  getModalFieldValue,
  parseDynamicIngredients,
  type DynamicIngredientRow,
} from '../../../utils/formModal';

interface UseFormModalStateParams {
  activeTab: string;
  config?: FormConfig;
  editData: FormRecord | null;
  ingredientOptions: IngredientOption[];
  isOpen: boolean;
  onSubmit: (data: FormRecord) => void;
}

const DEFAULT_VALIDATION_STATE = {
  invalidDynamicRows: 0,
  isSubmitDisabled: false,
  hasInvalidSalesQty: false,
  hasInvalidMasterSauceYield: false,
  configCrudConstraint: null,
};

export function useFormModalState({
  activeTab,
  config,
  editData,
  ingredientOptions,
  isOpen,
  onSubmit,
}: UseFormModalStateParams) {
  const [dynIng, setDynIng] = useState<DynamicIngredientRow[]>(() => parseDynamicIngredients(editData, ingredientOptions));
  const [formData, setFormData] = useState<FormRecord>(editData ?? {});

  useEffect(() => {
    setDynIng(parseDynamicIngredients(editData, ingredientOptions));
    setFormData(editData ?? {});
  }, [editData, ingredientOptions, isOpen]);

  const isEdit = !!editData;
  const getValue = (fieldName: string) => String(getModalFieldValue(formData, fieldName) || '');
  const hasDynamicIngredientsField = config?.fields.some((field) => field.type === 'dynamic-ingredients') ?? false;

  const validationState = config
    ? getFormValidationState({
        activeTab,
        config,
        formData,
        dynIng,
      })
    : DEFAULT_VALIDATION_STATE;

  const handleFieldChange = (fieldName: string, value: string) => {
    setFormData((prev) => ({ ...prev, [fieldName]: value }));
  };

  const handleSubmit = () => {
    if (!config || validationState.isSubmitDisabled) return;

    const payload: FormRecord = {
      ...formData,
    };

    if (hasDynamicIngredientsField) {
      payload.ingredients = buildNormalizedIngredients(dynIng);
    }

    onSubmit(payload);
  };

  return {
    dynIng,
    isEdit,
    getValue,
    handleFieldChange,
    handleSubmit,
    setDynIng,
    ...validationState,
  };
}