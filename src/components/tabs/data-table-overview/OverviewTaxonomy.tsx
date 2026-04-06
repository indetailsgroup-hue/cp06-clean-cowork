import type { TaxonomyFrameworkRow } from '../../../types';

type OverviewTaxonomyProps = {
  taxonomyFramework: TaxonomyFrameworkRow[];
  integrationRoadmap: string[];
  runtimeSourceLabel: string;
  projectionId: string | null;
};

export function OverviewTaxonomy({
  taxonomyFramework,
  integrationRoadmap,
  runtimeSourceLabel,
  projectionId,
}: OverviewTaxonomyProps) {
  return (
    <>
      <div className="mb-4 rounded-2xl border border-stone-200/70 bg-stone-50/80 p-4">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{runtimeSourceLabel}</p>
        {projectionId ? <p className="mt-1 text-sm text-stone-600">Projection {projectionId}</p> : null}
        <p className="mt-1 text-sm text-stone-500">
          Ingredient taxonomy cards and the integration roadmap read from the shared reference bundle when a release is active.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {taxonomyFramework.map((row) => (
          <div key={`${row.storage}-${row.main}`} className="rounded-2xl border border-stone-100 bg-stone-50/70 p-4">
            <p className="text-[11px] font-black text-stone-400 uppercase tracking-wider">{row.storage}</p>
            <p className="text-sm font-bold text-stone-800 mt-1">{row.main}</p>
            <p className="text-xs text-stone-500 mt-1">หมวดย่อย: {row.subs.join(' / ')}</p>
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