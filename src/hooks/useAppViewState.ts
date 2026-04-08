import { useEffect, useState } from 'react';
import { loadWorkspaceAudience, persistWorkspaceAudience, type WorkspaceAudience } from '../data/workspaceAudience';

type UseAppViewStateArgs = {
  onTabChange?: () => void;
};

export function useAppViewState({ onTabChange }: UseAppViewStateArgs = {}) {
  const [activeTab, setActiveTab] = useState('dashboard');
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