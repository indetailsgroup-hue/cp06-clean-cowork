import type { FormConfig, FormRecord } from '../../types';
import { getConfigCrudConstraint } from '../../data/configCrudGuards';
import type { DynamicIngredientRow } from './dynamicIngredients';
import { getModalFieldValue } from './fieldValues';

type ValidationArgs = {
  activeTab: string;
  config: FormConfig;
  formData: FormRecord;
  dynIng: DynamicIngredientRow[];
};

export const getFormValidationState = ({ activeTab, config, formData, dynIng }: ValidationArgs) => {
  const getVal = (fieldName: string) => getModalFieldValue(formData, fieldName);

  const invalidDynamicRows = dynIng.filter(
    (row) => (row.ingredient.trim() && !row.qty.trim()) || (!row.ingredient.trim() && row.qty.trim()),
  ).length;

  const emptyRequiredSelects = config.fields.filter((field) => {
    if (field.type !== 'select') return false;
    const value = String(getVal(field.name) || '').trim();
    return value.length === 0;
  }).length;

  const hasNegativeNumberField = config.fields.some((field) => {
    if (field.type !== 'number') return false;
    const value = getVal(field.name);
    return value !== '' && Number(value) < 0;
  });

  const hasInvalidSalesQty = activeTab === 'sales' && (() => {
    const value = getVal('qty');
    return value === '' || Number(value) < 1;
  })();

  const hasInvalidMasterSauceYield = activeTab === 'master_sauce' && (() => {
    const value = getVal('yield');
    return value === '' || Number(value) <= 0;
  })();

  const hasInvalidMenuPrice = activeTab === 'menu' && (() => {
    const value = getVal('price');
    return value === '' || Number(value) < 0;
  })();

  const configCrudConstraint = activeTab === 'config'
    ? getConfigCrudConstraint(getVal('category'))
    : null;

  const isSubmitDisabled =
    invalidDynamicRows > 0
    || emptyRequiredSelects > 0
    || hasNegativeNumberField
    || hasInvalidSalesQty
    || hasInvalidMasterSauceYield
    || hasInvalidMenuPrice
    || configCrudConstraint !== null;

  return {
    invalidDynamicRows,
    emptyRequiredSelects,
    hasNegativeNumberField,
    hasInvalidSalesQty,
    hasInvalidMasterSauceYield,
    hasInvalidMenuPrice,
    configCrudConstraint,
    isSubmitDisabled,
  };
};