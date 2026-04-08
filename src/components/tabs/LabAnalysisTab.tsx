import { useEffect, useState } from 'react';
import { yieldStandards as defaultYieldStandards } from '../../data/appConfig';
import {
  buildFallbackLabAnalysisBundle,
  loadLabAnalysisReleaseSource,
  type LabAnalysisReleaseSource,
} from '../../data/app-config/labAnalysisReleases';
import type { YieldStandard } from '../../types';
import { deriveLabAnalysisMetrics } from '../../utils/labAnalysis';
import { LabAnalysisControlsCard } from './lab-analysis/LabAnalysisControlsCard';
import { LabAnalysisHeroCard } from './lab-analysis/LabAnalysisHeroCard';
import { LabAnalysisResultsCard } from './lab-analysis/LabAnalysisResultsCard';

type LabAnalysisTabProps = {
  calcItem: string;
  calcWeight: number;
  calcSellPrice: number;
  setCalcItem: (value: string) => void;
  setCalcWeight: (value: number) => void;
  setCalcSellPrice: (value: number) => void;
  yieldStandards?: YieldStandard[];
};

export function LabAnalysisTab({
  calcItem,
  calcWeight,
  calcSellPrice,
  setCalcItem,
  setCalcWeight,
  setCalcSellPrice,
  yieldStandards = defaultYieldStandards,
}: LabAnalysisTabProps) {
  const [releaseSource, setReleaseSource] = useState<LabAnalysisReleaseSource>(() => ({
    status: 'local-fallback',
    bundle: buildFallbackLabAnalysisBundle(yieldStandards),
    projectionId: null,
    releasedAt: null,
    detail: 'local-bootstrap',
  }));

  useEffect(() => {
    let ignore = false;

    void loadLabAnalysisReleaseSource(yieldStandards).then((nextSource) => {
      if (!ignore) {
        setReleaseSource(nextSource);
      }
    });

    return () => {
      ignore = true;
    };
  }, [yieldStandards]);

  const activeYieldStandards = releaseSource.bundle.yieldStandards;
  const {
    selectedYield,
    cookedWeight,
    shrinkageWeight,
    trueCost,
    effectiveSellPrice,
    suggestedSellPriceAtGpGuardrail,
    foodCostPct,
    grossProfitPct,
    grossProfitPerKg,
    usesGuardrailSellPrice,
    meetsGpGuardrail,
    pieData,
  } = deriveLabAnalysisMetrics(calcItem, calcWeight, activeYieldStandards, calcSellPrice);

  const runtimeSourceLabel = releaseSource.status === 'release-projection'
    ? 'Runtime source · active release projection'
    : releaseSource.status === 'supabase-error'
      ? 'Runtime source · local fallback bundle (Supabase unavailable)'
      : 'Runtime source · local fallback bundle';

  return (
    <div className="grid grid-cols-12 gap-6">
      <div className="col-span-12 rounded-3xl border border-stone-200/70 bg-stone-50/80 px-5 py-4">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{runtimeSourceLabel}</p>
        {releaseSource.status === 'release-projection' && releaseSource.projectionId ? (
          <p className="mt-1 text-sm text-stone-600">Projection {releaseSource.projectionId}</p>
        ) : null}
      </div>
      <LabAnalysisHeroCard />

      <LabAnalysisControlsCard
        calcItem={calcItem}
        calcWeight={calcWeight}
        calcSellPrice={calcSellPrice}
        selectedYield={selectedYield}
        yieldStandards={activeYieldStandards}
        suggestedSellPriceAtGpGuardrail={suggestedSellPriceAtGpGuardrail}
        usesGuardrailSellPrice={usesGuardrailSellPrice}
        setCalcItem={setCalcItem}
        setCalcWeight={setCalcWeight}
        setCalcSellPrice={setCalcSellPrice}
      />

      <LabAnalysisResultsCard
        cookedWeight={cookedWeight}
        shrinkageWeight={shrinkageWeight}
        trueCost={trueCost}
        effectiveSellPrice={effectiveSellPrice}
        suggestedSellPriceAtGpGuardrail={suggestedSellPriceAtGpGuardrail}
        foodCostPct={foodCostPct}
        grossProfitPct={grossProfitPct}
        grossProfitPerKg={grossProfitPerKg}
        usesGuardrailSellPrice={usesGuardrailSellPrice}
        meetsGpGuardrail={meetsGpGuardrail}
        rawCost={selectedYield.rawCost}
        pieData={pieData}
      />
    </div>
  );
}