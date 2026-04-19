import { useEffect, useState } from 'react';
import { loadWorkspaceAudience, persistWorkspaceAudience, type WorkspaceAudience } from '../data/workspaceAudience';
import { EXPERIMENTAL_SENSORY_PANEL_CP06_ID, menuItems } from '../data/navigation';
import { FEATURE_FLAGS } from '../lib/featureFlags';

type UseAppViewStateArgs = {
  onTabChange?: () => void;
};

const DEFAULT_ACTIVE_TAB = 'dashboard';

export function resolveInitialActiveTab(
  search: string,
  cp06OverlayEnabled: boolean = FEATURE_FLAGS.CP06_CITRATE_OVERLAY,
): string {
  const requestedTab = new URLSearchParams(search).get('tab')?.trim();

  if (!requestedTab) {
    return DEFAULT_ACTIVE_TAB;
  }

  if (requestedTab === EXPERIMENTAL_SENSORY_PANEL_CP06_ID && !cp06OverlayEnabled) {
    return DEFAULT_ACTIVE_TAB;
  }

  const knownTabIds = new Set(menuItems.map((item) => item.id));

  return knownTabIds.has(requestedTab) ? requestedTab : DEFAULT_ACTIVE_TAB;
}

export function useAppViewState({ onTabChange }: UseAppViewStateArgs = {}) {
  const [activeTab, setActiveTab] = useState(() =>
    resolveInitialActiveTab(typeof window === 'undefined' ? '' : window.location.search),
  );
  const [calcWeight, setCalcWeight] = useState<number>(10);
  const [calcItem, setCalcItem] = useState<string>('Y-01');
  const [calcSellPrice, setCalcSellPrice] = useState<number>(0);
  const [showOnlyUnlinkedMenu, setShowOnlyUnlinkedMenu] = useState(false);
  const [showOnlyUnlinkedRecipe, setShowOnlyUnlinkedRecipe] = useState(false);
  const [workspaceAudience, setWorkspaceAudience] = useState<WorkspaceAudience>(() => loadWorkspaceAudience());

  useEffect(() => {
    persistWorkspaceAudience(workspaceAudience);
  }, [workspaceAudience]);

  const handleSelectTab = (tabId: string) => {
    setActiveTab(tabId);
    onTabChange?.();
  };

  return {
    activeTab,
    calcWeight,
    calcItem,
    calcSellPrice,
    workspaceAudience,
    showOnlyUnlinkedMenu,
    showOnlyUnlinkedRecipe,
    setCalcWeight,
    setCalcItem,
    setCalcSellPrice,
    setWorkspaceAudience,
    setActiveTab,
    handleSelectTab,
    toggleUnlinkedMenu: () => setShowOnlyUnlinkedMenu((value) => !value),
    toggleUnlinkedRecipe: () => setShowOnlyUnlinkedRecipe((value) => !value),
  };
}