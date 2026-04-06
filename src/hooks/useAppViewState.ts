import { useEffect, useState } from 'react';
import { loadWorkspaceAudience, persistWorkspaceAudience, type WorkspaceAudience } from '../data/workspaceAudience';

type UseAppViewStateArgs = {
  onTabChange?: () => void;
};

export function useAppViewState({ onTabChange }: UseAppViewStateArgs = {}) {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [calcWeight, setCalcWeight] = useState<number>(10);
  const [calcItem, setCalcItem] = useState<string>('Y-01');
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
    workspaceAudience,
    showOnlyUnlinkedMenu,
    showOnlyUnlinkedRecipe,
    setCalcWeight,
    setCalcItem,
    setWorkspaceAudience,
    setActiveTab,
    handleSelectTab,
    toggleUnlinkedMenu: () => setShowOnlyUnlinkedMenu((value) => !value),
    toggleUnlinkedRecipe: () => setShowOnlyUnlinkedRecipe((value) => !value),
  };
}