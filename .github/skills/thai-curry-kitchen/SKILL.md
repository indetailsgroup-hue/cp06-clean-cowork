---
name: thai-curry-kitchen
description: "Primary ERP and PDI skill for Thai Curry Cloud Kitchen. Use when tasks touch the core product surfaces: Master Sauce, AI SOP, Lab Analysis, guide assets, navigation, CP-01 to CP-06 data, 300-second assembly timer, pricing formulas, or PDI links."
argument-hint: "Describe the ERP surface, CP code, timer, formula, or guide asset involved"
user-invocable: true
---

# Thai Curry Kitchen

## When to Use
- The task touches the core Thai Curry ERP product rather than only one narrow specialist lane.
- You need one place that maps the real runtime surfaces for Master Sauce, AI SOP, Lab Analysis, navigation, guides, and related operator assets.
- The work involves CP-01 to CP-06 runtime data, the 300-second assembly timer, GP or yield formulas, or guide/PDI links.
- You need to understand where to make a product-surface change before handing off to a narrower skill.

## Not The Right Skill When
- The task is purely schema, RLS, or RPC design. Use `schema-orchestration`.
- The task is purely governance or package lifecycle. Use `knowledge-governance`.
- The task is purely food-safety review. Use `food-science-review`.
- The task is specifically about standalone PDI HTML asset construction or deployment pipeline. Use `pdi-asset-builder` or `supabase-deploy`.

## Core Product Map

### Navigation And Audience
- Main tab inventory lives in `src/data/navigation.ts`.
- Audience split between central and branch mode lives in `src/data/workspaceAudience.ts`.
- Branch mode intentionally narrows the visible surfaces, especially around Master Sauce.

### Master Sauce And 300-Second Assembly Flow
- Main runtime surface: `src/components/tabs/MasterSauceTab.tsx`
- Timer ring: `src/components/tabs/master-sauce/MasterSauceTimerRing.tsx`
- Timer phase data: `src/data/master-sauce-science/assemblyData.ts`
- Production manuals and release-backed bundle loading live under `src/data/master-sauce-science/`

The timer ring currently uses:
- radius = `54`
- circumference = `2 * PI * 54`
- offset = `circumference - (elapsed / total) * circumference`

The default assembly phases are currently five steps covering `0-300` seconds, including top-note flash and QC labeling.

### AI SOP Reference Layer
- Main tab: `src/components/tabs/AISopTab.tsx`
- Reference data: `src/components/tabs/ai-sop/aiSopReferenceData.ts`
- Knowledge layer and answer behavior live under `src/components/tabs/ai-sop/`

The current AI SOP reference layer already exposes:
- sous-vide rows
- safety limits
- PDI asset metadata

### Lab Analysis Formula Surface
- Main tab: `src/components/tabs/LabAnalysisTab.tsx`
- Formula helper: `src/utils/labAnalysis.ts`
- Release-backed fallback loader: `src/data/app-config/labAnalysisReleases.ts`

The current formula path derives:
- `cookedWeight = rawWeight * yieldPercent / 100`
- `trueCost = rawCost / (yieldPercent / 100)`
- `suggestedSellPriceAtGpGuardrail = trueCost / (1 - 0.62)`
- operator-facing GP and Food Cost signals from that baseline

### Guide Assets And Operator HTML Surfaces
- Guide asset metadata lives in `src/data/guideAssets.ts`
- Current public HTML assets live in `public/assets/`
- Existing guide assets include kitchen-user and manager-shift guides

## Decision Tree
1. If the task changes a core ERP runtime surface and you need the real file map first, start here.
2. If the task is narrow and already clearly belongs to `runtime-playbook`, `pdi-asset-builder`, or `food-science-review`, route there after using this skill only for orientation.
3. If the task changes both operator-facing runtime and formulas or CP reference data, keep this skill as the primary map and then hand off to `runtime-playbook` for implementation.
4. If the task needs schema or governance work in addition to runtime, this skill defines the product surface while specialist skills own the lower layers.

## Procedure
1. Identify the product surface:
   - navigation or audience
   - Master Sauce or timer
   - AI SOP reference layer
   - Lab Analysis formulas
   - guide assets or public HTML
2. Read the owning runtime files and the nearest data source.
3. Decide whether the task is local UI behavior, data mapping, formula logic, or guide/PDI linkage.
4. If the change depends on canonical safety or governance rules, pull in the relevant specialist skill before editing.
5. Apply the smallest surface-level change that keeps existing product patterns intact.
6. Run the validation commands for the touched surface.
7. If the change expands beyond the core product layer into schema, release gates, or food-safety canon, hand off explicitly instead of improvising.

## Validation Commands
- Master Sauce or timer changes:
  - `npm test -- src/components/tabs/MasterSauceTab.test.tsx src/components/tabs/master-sauce/MasterSauceTimerRing.test.tsx`
- AI SOP changes:
  - `npm test -- src/components/tabs/AISopTab.test.tsx src/components/tabs/ai-sop/aiSopData.test.ts`
- Lab Analysis or costing formula changes:
  - `npm test -- src/components/tabs/LabAnalysisTab.test.tsx src/utils/labAnalysis.test.ts`
- Navigation, layout, or guide entry changes:
  - `npm test -- src/components/layout/AppContent.test.tsx src/components/layout/AppHeader.test.tsx`
- Shared runtime wiring:
  - `npm run build`
- Runtime tab smoke path:
  - `npm run e2e:runtime-smoke`

## Worked Examples

### Example 1: Fix the 300-Second Timer Ring
- Read `src/components/tabs/master-sauce/MasterSauceTimerRing.tsx` and `src/data/master-sauce-science/assemblyData.ts`.
- Check whether the bug is in SVG math, elapsed state, or phase mapping.
- Validate with the timer-ring test plus a build.

### Example 2: Add a New Guide Asset Entry
- Add metadata in `src/data/guideAssets.ts`.
- Confirm the corresponding HTML asset exists under `public/assets/`.
- Validate the app header or guide surface if it renders that asset.

### Example 3: Align CP-06 Safety Reference Across Master Sauce And AI SOP
- Read Master Sauce science data and `src/components/tabs/ai-sop/aiSopReferenceData.ts` together.
- If the change is factual or numeric, hand off to `food-science-review` before editing runtime text.
- Validate the affected tab tests and build.

## Boundary Rules
- Do not invent CP specs, HACCP limits, or release authority from memory.
- Do not change schema or RLS directly from this skill.
- Do not deploy or rewrite standalone PDI HTML assets from this skill when `pdi-asset-builder` is the better owner.
- Do not bypass released-bundle boundaries when a runtime surface is already tied to active `release_projections`.

## Resources
- [Core surface map](./references/core-surface-map.md)
- [Runtime validation](./references/runtime-validation.md)