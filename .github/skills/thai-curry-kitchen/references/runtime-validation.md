# Runtime Validation

Use the narrowest validation that proves the edited ERP surface still works.

## By Surface
- Master Sauce or timer:
  - `npm test -- src/components/tabs/MasterSauceTab.test.tsx src/components/tabs/master-sauce/MasterSauceTimerRing.test.tsx`
- AI SOP:
  - `npm test -- src/components/tabs/AISopTab.test.tsx src/components/tabs/ai-sop/aiSopData.test.ts`
- Lab Analysis:
  - `npm test -- src/components/tabs/LabAnalysisTab.test.tsx src/utils/labAnalysis.test.ts`
- Navigation or app shell:
  - `npm test -- src/components/layout/AppContent.test.tsx src/components/layout/AppHeader.test.tsx`

## Shared Checks
- `npm run build` when imports, tab wiring, release-backed loaders, or shared components changed
- `npm run e2e:runtime-smoke` when navigation or runtime tab availability changed

## Escalate When
- The runtime change depends on a missing schema or governance decision.
- A factual safety limit changed but no food-science review was run.
- An active release-projection path and a local fallback path now disagree and the intended owner is unclear.