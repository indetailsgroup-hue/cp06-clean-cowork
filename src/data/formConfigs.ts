import type { FormConfigMap } from '../types';
import { createCatalogEditFormConfigs, createCatalogFormConfigs } from './form-configs/catalog';
import { createFinanceEditFormConfigs, createFinanceFormConfigs } from './form-configs/finance';
import { createOperationsEditFormConfigs, createOperationsFormConfigs } from './form-configs/operations';

export function createFormConfigs(ingredientNames: string[], menuNames: string[]) {
  const formConfigs: FormConfigMap = {
    ...createCatalogFormConfigs(menuNames),
    ...createOperationsFormConfigs(ingredientNames),
    ...createFinanceFormConfigs(menuNames),
  };

  const editFormConfigs: FormConfigMap = {
    ...createCatalogEditFormConfigs(ingredientNames, menuNames),
    ...createOperationsEditFormConfigs(ingredientNames),
    ...createFinanceEditFormConfigs(menuNames),
  };

  return { formConfigs, editFormConfigs };
}