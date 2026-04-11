import { useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { ConfigRow, IngredientRow, RecipeRow, SupplierSyncAudit } from '../types';
import {
  ensureIngredientTaxonomyRuntimeSource,
} from '../data/app-config/ingredientTaxonomyRuntime';
import { fetchSupplierSyncPayload } from './supplier-sync/fetchSupplierSyncPayload';
import { mergeSupplierItems } from './supplier-sync/mergeSupplierItems';

type SupplierSyncTaxonomySource = Pick<Awaited<ReturnType<typeof ensureIngredientTaxonomyRuntimeSource>>, 'status' | 'projectionId'>;

type SupplierSyncStatus = {
  type: 'idle' | 'success' | 'error';
  message: string;
  taxonomySource?: SupplierSyncTaxonomySource;
};

type UseSupplierSyncArgs = {
  configRows: ConfigRow[];
  recipeRows: RecipeRow[];
  setIngredientRows: Dispatch<SetStateAction<IngredientRow[]>>;
  onTaxonomySourceResolved?: (source: Awaited<ReturnType<typeof ensureIngredientTaxonomyRuntimeSource>>) => void;
};

export function useSupplierSync({
  configRows,
  recipeRows,
  setIngredientRows,
  onTaxonomySourceResolved,
}: UseSupplierSyncArgs) {
  const [isSupplierSyncing, setIsSupplierSyncing] = useState(false);
  const [supplierSyncStatus, setSupplierSyncStatus] = useState<SupplierSyncStatus>({ type: 'idle', message: '' });
  const [supplierSyncAudit, setSupplierSyncAudit] = useState<SupplierSyncAudit | null>(null);
  const statusResetTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearStatusResetTimeout = () => {
    if (statusResetTimeoutRef.current !== null) {
      clearTimeout(statusResetTimeoutRef.current);
      statusResetTimeoutRef.current = null;
    }
  };

  useEffect(() => () => {
    clearStatusResetTimeout();
  }, []);

  const handleSupplierSync = async () => {
    if (isSupplierSyncing) return;

    clearStatusResetTimeout();
    setIsSupplierSyncing(true);
    setSupplierSyncStatus({ type: 'idle', message: '' });
    let pinnedTaxonomySource: SupplierSyncTaxonomySource | undefined;

    try {
      const taxonomySource = await ensureIngredientTaxonomyRuntimeSource();
      pinnedTaxonomySource = {
        status: taxonomySource.status,
        projectionId: taxonomySource.projectionId,
      };

      const { supplierItems, audit } = await fetchSupplierSyncPayload({ configRows });

      setSupplierSyncAudit(audit);

      let added = 0;
      let updated = 0;

      setIngredientRows((previousRows) => {
        const mergeResult = mergeSupplierItems({
          previousRows,
          supplierItems,
          recipeRows,
          taxonomyDefinitions: taxonomySource.bundle.taxonomyDefinitions,
        });
        added = mergeResult.added;
        updated = mergeResult.updated;
        return mergeResult.nextRows;
      });

      onTaxonomySourceResolved?.(taxonomySource);

      setSupplierSyncStatus({
        type: 'success',
        message: `Sync สำเร็จ: เพิ่ม ${added} รายการ · อัปเดต ${updated} รายการ`,
        taxonomySource: pinnedTaxonomySource,
      });
      statusResetTimeoutRef.current = setTimeout(() => {
        statusResetTimeoutRef.current = null;
        setSupplierSyncStatus({ type: 'idle', message: '' });
      }, 5000);
    } catch (error: any) {
      setSupplierSyncStatus({
        type: 'error',
        message: error?.message || 'Sync ล้มเหลว',
        taxonomySource: pinnedTaxonomySource,
      });
    } finally {
      setIsSupplierSyncing(false);
    }
  };

  return {
    isSupplierSyncing,
    supplierSyncStatus,
    supplierSyncAudit,
    handleSupplierSync,
  };
}