import type { TaxonomyFrameworkRow } from '../../../types';

export type TaxonomyRefreshFeedback = {
  tone: 'success' | 'info' | 'error';
  message: string;
} | null;

type OverviewTaxonomyProps = {
  taxonomyFramework: TaxonomyFrameworkRow[];
  integrationRoadmap: string[];
  runtimeSourceLabel: string;
  projectionId: string | null;
  isRefreshingTaxonomyRuntime: boolean;
  taxonomyRefreshFeedback: TaxonomyRefreshFeedback;
  onRefreshIngredientTaxonomyRuntime: () => void;
};

export function OverviewTaxonomy({
  taxonomyFramework,
  integrationRoadmap,
  runtimeSourceLabel,
  projectionId,
  isRefreshingTaxonomyRuntime,
  taxonomyRefreshFeedback,
  onRefreshIngredientTaxonomyRuntime,
}: OverviewTaxonomyProps) {
  return (
    <>
      <div className="mb-4 rounded-2xl border border-stone-200/70 bg-stone-50/80 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{runtimeSourceLabel}</p>
            {projectionId ? <p className="mt-1 text-sm text-stone-600">Projection {projectionId}</p> : null}
            <p className="mt-1 text-sm text-stone-500">
              Ingredient taxonomy cards and the integration roadmap read from the shared reference bundle when a release is active.
            </p>
          </div>
          <button
            type="button"
            onClick={onRefreshIngredientTaxonomyRuntime}
            disabled={isRefreshingTaxonomyRuntime}
            className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-bold text-stone-700 transition hover:border-stone-300 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isRefreshingTaxonomyRuntime ? 'Refreshing…' : 'Refresh taxonomy runtime'}
          </button>
        </div>
        {taxonomyRefreshFeedback ? (
          <p className={`mt-3 text-xs font-semibold ${taxonomyRefreshFeedback.tone === 'success'
            ? 'text-emerald-700'
            : taxonomyRefreshFeedback.tone === 'error'
              ? 'text-red-600'
              : 'text-stone-600'}`}>
            {taxonomyRefreshFeedback.message}
          </p>
        ) : null}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {taxonomyFramework.map((row) => (
          <div key={`${row.storage}-${row.main}`} className="rounded-2xl border border-stone-100 bg-stone-50/70 p-4">
            <p className="text-[11px] font-black text-stone-400 uppercase tracking-wider">{row.storage}</p>
            {row.lifecycleLabel ? <p className="text-[11px] text-stone-500 mt-1">{row.lifecycleLabel}</p> : null}
            <p className="text-sm font-bold text-stone-800 mt-1">{row.main}</p>
            <p className="text-xs text-stone-500 mt-1">หมวดย่อย: {row.subs.join(' / ')}</p>
            {row.specifics?.length ? <p className="text-xs text-stone-500 mt-1">ประเภทเฉพาะ: {row.specifics.join(' / ')}</p> : null}
            <p className="text-xs text-stone-500 mt-1">ตัวอย่าง: {row.examples.join(', ')}</p>
          </div>
        ))}
      </div>
      <div className="mt-5 rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4">
        <p className="text-sm font-black text-emerald-700 mb-2">กลยุทธ์การบูรณาการข้อมูล (Integration Roadmap)</p>
        <div className="space-y-1.5">
          {integrationRoadmap.map((item) => (
            <p key={item} className="text-xs text-emerald-800 font-medium">{item}</p>
          ))}
        </div>
      </div>
    </>
  );
}