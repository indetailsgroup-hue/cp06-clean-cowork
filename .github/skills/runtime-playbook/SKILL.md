---
name: runtime-playbook
description: "Modify React tabs, operator UX, Master Sauce PDI flow, AI SOP responses, timer UI, card patterns, form validation, and bundle wiring for Thai Curry Cloud Kitchen ERP. ใช้เมื่อเปลี่ยน runtime behavior หรือ operator-facing surfaces"
argument-hint: "ระบุ tab, component, หรือ runtime surface ที่ต้องเปลี่ยน"
user-invocable: true
triggers:
  - "change React tab"
  - "fix operator UI"
  - "modify AI SOP response"
  - "adjust Master Sauce timer"
  - "wire component pattern"
  - "validate form input"
  - "update design system"
  - "adjust bundle config"
---

# Runtime Playbook: Thai Curry Cloud Kitchen ERP

## When to Use
- Changing operator-facing React tabs or component behavior
- Wiring Master Sauce PDI data (CP-01 to CP-06) or CCPs
- Modifying AI SOP keyword handlers or chat responses
- Adjusting form validation, input patterns, or state flows
- Updating card layouts, modals, or timer displays
- Aligning runtime copy to canonical governance sources
- Testing bundle compilation or TypeScript type safety

## Quick Surface Map

| Tab | Files | Key Pattern |
|-----|-------|-------------|
| Dashboard | `src/components/tabs/DashboardTab.tsx` | Recharts summary cards |
| Master Sauce (PDI Hub) | `src/components/tabs/MasterSauceTab.tsx` + `src/data/sauce-recipes.ts` | CP-01 to CP-06, TimerRing, CCP table |
| AI SOP | `src/components/tabs/AISopTab.tsx` + `src/data/sop-keywords.ts` | Mock chat handler, keyword lookup |
| Lab Analysis | `src/components/tabs/LabAnalysisTab.tsx` | Yield calc, GP formula inputs |
| Inventory | `src/components/tabs/InventoryTab.tsx` | Stock level card list |
| All Tabs | `src/App.tsx` | Tab router, state lift |
| Design System | `src/styles/global.css`, `tailwind.config.ts` | #2D5A27, rounded-[2rem], Sarabun |

## Component Patterns

### Card (Reusable Container)
```tsx
<Card className="p-4 bg-white rounded-[2rem] border border-gray-200">
  <div className="flex items-center justify-between">
    <h3 className="text-sm font-semibold text-green-900">{title}</h3>
    <ChevronRight className="w-4 h-4 text-gray-400" />
  </div>
  <p className="text-xs text-gray-600 mt-2">{subtitle}</p>
</Card>
```

### FormModal (Controlled Input + Action)
```tsx
const [formData, setFormData] = useState({ name: "", value: 0 });
const handleChange = (field, val) => setFormData(p => ({...p, [field]: val}));
const onSubmit = () => { 
  // validate, dispatch, close 
  setOpen(false);
};
```

### TimerRing (SVG Circular Progress)
```tsx
// Props: max (seconds), elapsed (seconds), label (string)
// Renders: SVG circle + center text "MM:SS" + label below
// Updates: On interval tick, reads elapsed from parent state
```

## State Management Patterns

**Tab State (lifted in App.tsx):**
```tsx
const [activeTab, setActiveTab] = useState('dashboard');
```

**Form Data (local to component):**
```tsx
const [recipe, setRecipe] = useState({ name: '', cp: 'CP-01', time: 300 });
const handleSave = () => { /* POST to API */ };
```

**Timer (global or component scope):**
```tsx
const [timerSeconds, setTimerSeconds] = useState(300);
useEffect(() => {
  const int = setInterval(() => setTimerSeconds(s => Math.max(0, s-1)), 1000);
  return () => clearInterval(int);
}, []);
```

**Release Projection Sync:**
```tsx
// Prefer live release_projections from Supabase when available
const [sauceData, setSauceData] = useState(null);
useEffect(() => {
  fetchReleaseBundle('master-sauce-v1').then(setSauceData);
}, []);
```

## Design System Tokens

| Token | Value | Usage |
|-------|-------|-------|
| Primary Green | `#2D5A27` | Headers, active states, CTA buttons |
| Neutral BG | `#FFFFFF` | Sidebar, cards, modals |
| Text Primary | `#1F2937` | Body text, labels |
| Text Secondary | `#6B7280` | Hints, timestamps |
| Danger | `#DC2626` | Alerts, delete actions |
| Font Stack | `Sarabun, sans-serif` | All text (load from Google Fonts) |
| Border Radius | `rounded-[2rem]` | Cards, buttons, inputs |
| Spacing | `p-4`, `gap-3` | Consistent 0.25rem grid |

## Validation Commands

```bash
# Type check entire project
npm run type-check
# or tsc --noEmit

# Lint affected files
npm run lint -- src/components/tabs/MasterSauceTab.tsx

# Build and test bundle
npm run build

# Run unit tests for one tab
npm run test -- AISopTab.test.tsx

# Check for unused imports
npm run lint -- --fix
```

## Worked Examples

### Example 1: Add New CCP Field to Master Sauce Tab
**Scenario:** Lab requests a "Acid pH" column for CP-01 through CP-06.

1. **Read governance:** Check `references/sauce-specs.md` for pH target ranges  
2. **Update data:** Add `ph_target: number` to sauce recipe interface in `src/data/sauce-recipes.ts`  
3. **Update UI:** Add column header + cell to CCP table in `MasterSauceTab.tsx`  
4. **Test:** `npm run test -- MasterSauceTab.test.tsx`  
5. **Build:** `npm run build` → deploy  

### Example 2: Modify AI SOP Keyword Handler
**Scenario:** Operators ask "what is CP-03?" but keyword lookup returns wrong sauce.

1. **Check current handler:** `src/data/sop-keywords.ts` → "CP-03" maps to wrong recipe  
2. **Align to governance:** Verify sauce name in canonical SOP reference  
3. **Update keyword map:** Correct `sop-keywords.ts` entry  
4. **Test in chat:** Run app locally, type "what is CP-03?" in AI SOP tab  
5. **Commit + build**  

### Example 3: Adjust Timer Appearance (300s Assembly Timer)
**Scenario:** Timer text is too small for kitchen display; increase font size.

1. **Locate component:** `src/components/TimerRing.tsx`  
2. **Adjust SVG/CSS:** Change font-size in text element from `2rem` to `3rem`  
3. **Test:** Start Master Sauce tab, verify readability at 2m distance  
4. **No breaking changes expected** — Timer is visual only, logic untouched  

## Boundary Rules

**Runtime Playbook OWNS:**
- Tab component structure and operator UX
- Local form state and input validation
- Design system CSS classes and Tailwind config
- Component composition patterns (Card, Modal, TimerRing)
- Mock chat handlers and keyword-to-data mapping
- Deployment bundle wiring (Vite config, imports)

**Governance/Schema OWNS:**
- Canonical SOP content and change authority
- Master Sauce recipe specs and CCP thresholds
- Access control rules and role definitions
- Release projection bundles and versioning
- Data migrations and schema updates

**DO NOT in Runtime Playbook:**
- Hard-code governance facts that should come from `release_projections`
- Rewrite SOP copy or recipe specs from memory
- Bypass access control validation
- Modify database schema or Supabase migrations
- Change configuration that belongs in `.env` or `governance/` folder

## Resources
- [Runtime surfaces detail](./references/runtime-surfaces.md)
- Tailwind CSS v4 docs: https://tailwindcss.com/docs
- Framer Motion: https://www.framer.com/motion/
- React 19 hooks: https://react.dev/reference/react
