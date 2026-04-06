import { useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { IngredientRow, RecipeRow, SupplierSyncAudit } from '../types';
import { fetchSupplierSyncPayload } from './supplier-sync/fetchSupplierSyncPayload';
import { mergeSupplierItems } from './supplier-sync/mergeSupplierItems';

type UseSupplierSyncArgs = {
  recipeRows: RecipeRow[];
  setIngredientRows: Dispatch<SetStateAction<IngredientRow[]>>;
};

export function useSupplierSync({ recipeRows, setIngredientRows }: UseSupplierSyncArgs) {
  const [isSupplierSyncing, setIsSupplierSyncing] = useState(false);
  const [supplierSyncStatus, setSupplierSyncStatus] = useState<{ type: 'idle' | 'success' | 'error'; message: string }>({ type: 'idle', message: '' });
  const [supplierSyncAudit, setSupplierSyncAudit] = useState<SupplierSyncAudit | null>(null);

  const handleSupplierSync = async () => {
    if (isSupplierSyncing) return;

    setIsSupplierSyncing(true);
    setSupplierSyncStatus({ type: 'idle', message: '' });

    try {
      const { supplierItems, audit } = await fetchSupplierSyncPayload();

      setSupplierSyncAudit(audit);

      let added = 0;
      let updated = 0;

      setIngredientRows((previousRows) => {
        const mergeResult = mergeSupplierItems({ previousRows, supplierItems, recipeRows });
        added = mergeResult.added;
        updated = mergeResult.updated;
        return mergeResult.nextRows;
      });

      setSupplierSyncStatus({ type: 'success', message: `Sync สำเร็จ: เพิ่ม ${added} รายการ · อัปเดต ${updated} รายการ` });
      setTimeout(() => setSupplierSyncStatus({ type: 'idle', message: '' }), 5000);
    } catch (error: any) {
      setSupplierSyncStatus({ type: 'error', message: error?.message || 'Sync ล้มเหลว' });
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