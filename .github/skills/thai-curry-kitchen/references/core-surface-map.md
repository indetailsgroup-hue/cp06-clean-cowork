# Core Surface Map

Use this reference to find the real ERP files quickly before editing.

## Navigation And Audience
- `src/data/navigation.ts`: tab inventory and branch-only filtering
- `src/data/workspaceAudience.ts`: central versus branch audience state

## Master Sauce Surface
- `src/components/tabs/MasterSauceTab.tsx`: primary runtime tab
- `src/components/tabs/master-sauce/MasterSauceTimerRing.tsx`: 300-second timer SVG
- `src/components/tabs/master-sauce/MasterSauceProductionManualSection.tsx`: manual rendering layer
- `src/data/master-sauce-science/assemblyData.ts`: default 300-second phases
- `src/data/master-sauce-science/productionManualData.ts`: manual content
- `src/data/master-sauce-science/productionManualReleases.ts`: release-backed source loading

## AI SOP Surface
- `src/components/tabs/AISopTab.tsx`: main tab shell
- `src/components/tabs/ai-sop/aiSopReferenceData.ts`: sous-vide rows, safety limits, PDI assets
- `src/components/tabs/ai-sop/aiSopKnowledgeBase.ts`: knowledge layer
- `src/components/tabs/ai-sop/aiSopMessages.ts`: answer/message shaping

## Lab Analysis Surface
- `src/components/tabs/LabAnalysisTab.tsx`: main runtime tab
- `src/components/tabs/lab-analysis/`: hero, controls, and results cards
- `src/utils/labAnalysis.ts`: yield, true-cost, and GP helper logic
- `src/data/app-config/labAnalysisReleases.ts`: active release-projection fallback logic

## Guide And Public HTML Assets
- `src/data/guideAssets.ts`: guide asset metadata
- `public/assets/kitchen-user-guide-th.html`: kitchen guide asset
- `public/assets/manager-shift-sop-th.html`: manager-shift asset

## Delegation Hints
- Standalone PDI HTML asset work: `pdi-asset-builder`
- Schema or RLS work behind a product surface: `schema-orchestration`
- Scientific or numeric limit review: `food-science-review`
- Governance semantics or release scope: `knowledge-governance`