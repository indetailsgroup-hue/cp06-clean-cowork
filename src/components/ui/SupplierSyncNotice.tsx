import {
  getIngredientTaxonomyRuntimeSource,
  getIngredientTaxonomyRuntimeSourceLabel,
} from '../../data/app-config/ingredientTaxonomyRuntime';

type SupplierSyncNoticeProps = {
  activeTab: string;
  status: {
    type: 'idle' | 'success' | 'error';
    message: string;
    taxonomySource?: {
      status: 'local-fallback' | 'release-projection' | 'supabase-error';
      projectionId: string | null;
    };
  };
};

function getRuntimeSourceLabel(
  taxonomySourceOverride?: SupplierSyncNoticeProps['status']['taxonomySource'],
) {
  const taxonomySource = taxonomySourceOverride ?? getIngredientTaxonomyRuntimeSource();

  return {
    label: getIngredientTaxonomyRuntimeSourceLabel(taxonomySource),
    projectionId: taxonomySource.projectionId,
  };
}

export function SupplierSyncNotice({ activeTab, status }: SupplierSyncNoticeProps) {
  if (activeTab !== 'ingredients' || status.type === 'idle') return null;

  const runtimeSource = getRuntimeSourceLabel(status.taxonomySource);

  return (
    <div className={`mb-5 rounded-xl border px-4 py-3 text-sm font-bold ${
      status.type === 'success'
        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
        : 'bg-red-50 border-red-200 text-red-600'
    }`}>
      <p>{status.message}</p>
      <p className={`mt-1 text-xs font-semibold ${status.type === 'success' ? 'text-emerald-600' : 'text-red-500'}`}>
        Taxonomy authority: {runtimeSource.label}
        {runtimeSource.projectionId ? ` · Projection ${runtimeSource.projectionId}` : ''}
      </p>
    </div>
  );
}