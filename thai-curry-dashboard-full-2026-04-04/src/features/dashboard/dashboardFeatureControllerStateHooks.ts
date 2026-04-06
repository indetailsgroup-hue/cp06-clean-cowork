import { useEffect, useState } from 'react';
import {
  loadCurrentPricingActorName,
  loadPricingScenarios,
  saveCurrentPricingActorName,
  savePricingScenarios,
} from '../../lib/pricing';
import type { CurryPaste } from '../../types/curryPaste';
import type { PricingScenarioMap } from '../../types/pricing';
import type { DashboardToastState } from './dashboardFeatureTypes';

export function useDashboardFeatureControllerState(cpItems: CurryPaste[]) {
  const [actorName, setActorName] = useState<string>(() => loadCurrentPricingActorName());
  const [scenarios, setScenarios] = useState<PricingScenarioMap>(() => loadPricingScenarios(cpItems));
  const [statusToast, setStatusToast] = useState<DashboardToastState | null>(null);

  useEffect(() => {
    savePricingScenarios(scenarios);
  }, [scenarios]);

  useEffect(() => {
    saveCurrentPricingActorName(actorName);
  }, [actorName]);

  useEffect(() => {
    if (!statusToast) {
      return undefined;
    }

    const timer = window.setTimeout(() => {
      setStatusToast(null);
    }, 2500);

    return () => window.clearTimeout(timer);
  }, [statusToast]);

  return {
    actorName,
    scenarios,
    setActorName,
    setScenarios,
    setStatusToast,
    statusToast,
  };
}