import { useEffect, useRef, useState } from 'react';
import {
  clearPersistedAppCollections,
  createSeedAppCollections,
  loadAppCollectionsState,
  normalizeAppCollectionsConfigRows,
  syncAppCollectionsState,
  type AppCollectionsStorageState,
} from '../../data/appCollectionsStore';
import type { AppDataCollections, AppDataPatch } from '../../utils/appDataCrud';
import type { IngredientRow } from '../../types';

export function useAppCollectionsState() {
  const seedCollectionsRef = useRef(createSeedAppCollections());
  const initialLoadRef = useRef(loadAppCollectionsState(seedCollectionsRef.current));
  const hasMountedRef = useRef(false);

  const [persistenceState, setPersistenceState] = useState<AppCollectionsStorageState>({
    source: initialLoadRef.current.source,
    savedAt: initialLoadRef.current.savedAt,
  });
  const [ingredientRows, setIngredientRows] = useState<IngredientRow[]>(initialLoadRef.current.collections.ingredientRows);
  const [inventoryRows, setInventoryRows] = useState(initialLoadRef.current.collections.inventoryRows);
  const [purchaseRows, setPurchaseRows] = useState(initialLoadRef.current.collections.purchaseRows);
  const [menuRows, setMenuRows] = useState(initialLoadRef.current.collections.menuRows);
  const [recipeRows, setRecipeRows] = useState(initialLoadRef.current.collections.recipeRows);
  const [masterSauceRows, setMasterSauceRows] = useState(initialLoadRef.current.collections.masterSauceRows);
  const [salesRows, setSalesRows] = useState(initialLoadRef.current.collections.salesRows);
  const [expenseRows, setExpenseRows] = useState(initialLoadRef.current.collections.expenseRows);
  const [configRows, setConfigRows] = useState(initialLoadRef.current.collections.configRows);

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
    if (patch.configRows) setConfigRows(normalizeAppCollectionsConfigRows(patch.configRows));
  };

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }

    const nextPersistenceState = syncAppCollectionsState(collections, seedCollectionsRef.current);
    setPersistenceState((currentState) => (
      currentState.source === nextPersistenceState.source && currentState.savedAt === nextPersistenceState.savedAt
        ? currentState
        : nextPersistenceState
    ));
  }, [
    ingredientRows,
    inventoryRows,
    purchaseRows,
    menuRows,
    recipeRows,
    masterSauceRows,
    salesRows,
    expenseRows,
    configRows,
  ]);

  const restoreSeedCollections = (nextSeedCollections: AppDataCollections = createSeedAppCollections()) => {
    const seedCollections = nextSeedCollections;
    seedCollectionsRef.current = seedCollections;
    clearPersistedAppCollections();
    setIngredientRows(seedCollections.ingredientRows);
    setInventoryRows(seedCollections.inventoryRows);
    setPurchaseRows(seedCollections.purchaseRows);
    setMenuRows(seedCollections.menuRows);
    setRecipeRows(seedCollections.recipeRows);
    setMasterSauceRows(seedCollections.masterSauceRows);
    setSalesRows(seedCollections.salesRows);
    setExpenseRows(seedCollections.expenseRows);
    setConfigRows(normalizeAppCollectionsConfigRows(seedCollections.configRows));
    setPersistenceState({ source: 'seed', savedAt: null });
  };

  const adoptSeedIngredientRows = (nextIngredientRows: IngredientRow[]) => {
    seedCollectionsRef.current = {
      ...seedCollectionsRef.current,
      ingredientRows: nextIngredientRows,
    };
    clearPersistedAppCollections();
    setIngredientRows(nextIngredientRows);
    setPersistenceState({ source: 'seed', savedAt: null });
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
    persistenceState,
    restoreSeedCollections,
    adoptSeedIngredientRows,
    applyPatch,
  };
}