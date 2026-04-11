# Runtime Surfaces Reference

Map of which files own each feature and where to make changes.

## Tab Registry

| Tab Name | Component File | Data File | Key Responsibility |
|----------|---|---|---|
| **Dashboard** | `DashboardTab.tsx` | `chart-data.ts` | Revenue, cost, margin Recharts |
| **Master Sauce (PDI)** | `MasterSauceTab.tsx` | `sauce-recipes.ts` | CP-01 to CP-06, CCPs, 300s timer |
| **AI SOP** | `AISopTab.tsx` | `sop-keywords.ts` | Mock chat, keyword → SOP response |
| **Lab Analysis** | `LabAnalysisTab.tsx` | `lab-formulas.ts` | Yield calc, true cost, GP% |
| **Ingredients** | `IngredientsTab.tsx` | `ingredients.ts` | Ingredient master list, units |
| **Inventory** | `InventoryTab.tsx` | `inventory.ts` | Stock levels, reorder alerts |
| **Purchase** | `PurchaseTab.tsx` | `purchase-orders.ts` | PO entry, vendor management |
| **Menu** | `MenuTab.tsx` | `menu.ts` | Dish definitions, pricing |
| **Recipe** | `RecipeTab.tsx` | `recipes.ts` | Recipe steps, ingredient links |
| **Sales** | `SalesTab.tsx` | `sales.ts` | Order, revenue tracking |
| **Expenses** | `ExpensesTab.tsx` | `expenses.ts` | Cost entry, category rollup |
| **Reports** | `ReportsTab.tsx` | `reports-queries.ts` | P&L, inventory, production KPIs |
| **Config** | `ConfigTab.tsx` | `config.ts` | Settings, user prefs, toggles |

## Component Library

| Component | Path | Purpose |
|-----------|------|---------|
| **Card** | `src/components/Card.tsx` | White rounded container with border |
| **FormModal** | `src/components/FormModal.tsx` | Controlled input modal + submit |
| **TimerRing** | `src/components/TimerRing.tsx` | SVG circular countdown (Master Sauce) |
| **MasterSauceTab** | `src/components/tabs/MasterSauceTab.tsx` | CP-01–CP-06 PDI, CCP table, timer |
| **AISopTab** | `src/components/tabs/AISopTab.tsx` | Chat interface, SOP lookup |
| **Button** | `src/components/Button.tsx` | Primary/secondary action button |

## Design System Files

| File | Token Scope |
|------|-----|
| `src/styles/global.css` | @font-face (Sarabun), base colors, spacing |
| `tailwind.config.ts` | #2D5A27, rounded-[2rem], color overrides |
| `src/components/Button.tsx` | Semantic color classes (primary, danger) |

## State Flow

```
App.tsx (activeTab state)
  ↓
Router → MasterSauceTab.tsx (form, timer local state)
         │ reads: sauce-recipes.ts
         │ writes: setTimerSeconds, setFormData
  ↓
Controlled inputs + side effects (useEffect for timer tick)
```

## Release Projection Integration

When a feature should read from canonical governance:
1. Check `src/data/release-bundles/` for active `.json` file
2. If live version exists, fetch from Supabase + cache locally
3. If offline or preview, fall back to `src/data/[feature]-fallback.ts`
4. Never hard-code governance facts in UI components

Example (Master Sauce):
```tsx
// ✅ Correct: Read from release bundle
const [sauces, setSauces] = useState([]);
useEffect(() => {
  fetchReleaseBundle('sauce-specs-v2024-04').then(setSauces);
}, []);

// ❌ Wrong: Hard-coded facts
const sauces = [{name: 'CP-01', recipe: '...'}]; // governance owned this!
```

## Validation Checklist

Before committing runtime changes:
- [ ] TypeScript compiles: `tsc --noEmit`
- [ ] Tab renders without console errors
- [ ] Form state initializes correctly
- [ ] If timer affected: manual test 300s countdown
- [ ] If AI SOP: test 3+ keyword queries
- [ ] Design tokens used (no inline colors)
- [ ] No hard-coded governance facts
- [ ] Build succeeds: `npm run build`
