import { useState } from 'react';
import {
  configData as initialConfigData,
  expenseData as initialExpenseData,
  inventoryData as initialInventoryData,
  masterSauceData as initialMasterSauceData,
  purchaseData as initialPurchaseData,
  salesRecordData as initialSalesRecordData,
} from '../../data/appConfig';
import {
  ingredientsData as initialIngredientsData,
  menuData as initialMenuData,
  recipeData as initialRecipeData,
} from '../../data/catalogData';
import type { AppDataPatch } from '../../utils/appDataCrud';
import { normalizeLocalIngredient } from '../../utils/ingredientCatalog';
import type { IngredientRow } from '../../types';

const createInitialIngredientRows = () =>
  initialIngredientsData.map((row) => normalizeLocalIngredient(row, initialRecipeData));

export function useAppCollectionsState() {
  const [ingredientRows, setIngredientRows] = useState<IngredientRow[]>(createInitialIngredientRows);
  const [inventoryRows, setInventoryRows] = useState(initialInventoryData);
  const [purchaseRows, setPurchaseRows] = useState(initialPurchaseData);
  const [menuRows, setMenuRows] = useState(initialMenuData);
  const [recipeRows, setRecipeRows] = useState(initialRecipeData);
  const [masterSauceRows, setMasterSauceRows] = useState(initialMasterSauceData);
  const [salesRows, setSalesRows] = useState(initialSalesRecordData);
  const [expenseRows, setExpenseRows] = useState(initialExpenseData);
  const [configRows, setConfigRows] = useState(initialConfigData);

  const collections = {
    ingredientRows,
    inventoryRows,
    purchaseRows,
    menuRows,
    recipeRows,
    masterSauceRows,
    salesRows,
    expenseRows,
    configRows,
  };

  const applyPatch = (patch: AppDataPatch) => {
    if (patch.ingredientRows) setIngredientRows(patch.ingredientRows);
    if (patch.inventoryRows) setInventoryRows(patch.inventoryRows);
    if (patch.purchaseRows) setPurchaseRows(patch.purchaseRows);
    if (patch.menuRows) setMenuRows(patch.menuRows);
    if (patch.recipeRows) setRecipeRows(patch.recipeRows);
    if (patch.masterSauceRows) setMasterSauceRows(patch.masterSauceRows);
    if (patch.salesRows) setSalesRows(patch.salesRows);
    if (patch.expenseRows) setExpenseRows(patch.expenseRows);
    if (patch.configRows) setConfigRows(patch.configRows);
  };

  return {
    collections,
    ingredientRows,
    setIngredientRows,
    inventoryRows,
    purchaseRows,
    menuRows,
    recipeRows,
    masterSauceRows,
    salesRows,
    expenseRows,
    configRows,
    applyPatch,
  };
}