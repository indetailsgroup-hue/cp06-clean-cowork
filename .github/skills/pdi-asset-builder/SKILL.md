# PDI Asset Builder

Builds and edits PDI (Physical Data Interface) HTML assets—interactive single-page applications used by kitchen operators for SOP cards, quality reports, and HACCP labels.

---
## Frontmatter

```yaml
name: pdi-asset-builder
description: Build and edit interactive PDI HTML assets for Thai Curry Cloud Kitchen
triggers:
  - PDI
  - HTML asset
  - SOP card
  - lab report
  - HACCP label
  - dashboard
  - สร้าง HTML
  - แก้ไข dashboard
  - ตัวอย่าง PDI
category: product-design
commands:
  - /pdi-create
  - /pdi-edit
  - /pdi-example
```

---
## Overview

PDI assets are **standalone HTML files** deployed to a static CDN. Each asset is a React-style single-page app (vanilla JS or lightweight framework) that:

- Accepts **query parameters** (e.g., `?recipe=CP-01`) to load recipe/batch data
- Pulls live data from Supabase via **postMessage** bridge from the ERP frame
- Renders with **Thai Curry design system** (color: #2D5A27, font: Sarabun, rounded corners)
- Exports as **PDF** or **QR-scannable data**

**Existing PDI assets in production:**
- `master-sop-card.html?recipe=CP-XX` — 300-second assembly timer + step sequencing
- `production-sop.html` — Thermal Kinetics Matrix for all 6 curry paste profiles
- `lab-quality-report.html` — 5-tab dashboard (pH, Brix, SHU, yields, sensory scores)
- `haccp-smart-label.html` — Interactive label generator with auto-calculated shelf life

---
## Asset Architecture

### Standalone Structure
Each PDI asset is a **self-contained HTML file** with:
1. **Inline CSS** (Sarabun font, #2D5A27 theme, mobile-responsive)
2. **Vanilla JS** or lightweight libraries (htmx, Alpine.js)
3. **Zero external dependencies** (except Supabase client via CDN)

### Query Parameters
- `?recipe=CP-01` — Load recipe data (curry paste ID)
- `?batch=B2024-001` — Load batch/production run data
- `?mode=view|edit|export` — Render mode (view-only, editable, PDF export)

### Data Flow: ERP → PDI
1. ERP app opens PDI asset in an **iframe** with query params
2. PDI sends `postMessage` request: `{ action: "fetch", resource: "recipes", id: "CP-01" }`
3. ERP's main frame receives message, queries Supabase, responds
4. PDI asset re-renders with fetched data

---
## Design System

**Thai Curry PDI Design Token:**
```css
/* Primary */
--color-primary: #2D5A27;        /* Dark sage green */
--color-accent: #F4A460;         /* Sandy brown (spice) */
--color-success: #4CAF50;        /* Green (pass) */
--color-danger: #E74C3C;         /* Red (alert) */

/* Typography */
--font-family: 'Sarabun', sans-serif;
--font-size-h1: 28px;
--font-size-body: 14px;
--font-line-height: 1.6;

/* Spacing & Layout */
--radius: 12px;                  /* Rounded corners */
--padding-card: 16px;
--gap-col: 8px;

/* Responsive */
@media (max-width: 640px) { --font-size-h1: 24px; }
```

---
## Build Pattern: Create a New PDI Asset

### Step 1: Create HTML file
```bash
touch assets/my-new-asset.html
```

### Step 2: Add Boilerplate
```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>My PDI Asset</title>
  <style>
    body {
      font-family: 'Sarabun', sans-serif;
      background: #f9f7f4;
      color: #2D5A27;
      margin: 0; padding: 16px;
    }
    .card { background: white; padding: 16px; border-radius: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }
  </style>
</head>
<body>
  <div id="root"></div>
  <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js"></script>
  <script src="https://unpkg.com/htmx.org"></script>
  <script>
    // Initialize with query params
    const params = new URLSearchParams(location.search);
    const recipeId = params.get('recipe');
    
    // Listen for postMessage from ERP
    window.addEventListener('message', async (e) => {
      if (e.data.action === 'response') {
        const data = e.data.payload;
        render(data);
      }
    });
    
    // Request data from parent ERP frame
    window.parent.postMessage({ action: 'fetch', resource: 'recipes', id: recipeId }, '*');
    
    function render(data) {
      document.getElementById('root').innerHTML = `<div class="card"><h1>${data.name}</h1></div>`;
    }
  </script>
</body>
</html>
```

### Step 3: Add CSS & Component Markup
Extend `<style>` block with cards, tables, tabs, timer components.

### Step 4: Test in ERP
Wrap in `<iframe src="assets/my-new-asset.html?recipe=CP-01"></iframe>` and verify data loads.

---
## Data Binding: How CP Data Flows

**Example: Lab Quality Report**

```javascript
// PDI sends postMessage
window.parent.postMessage({
  action: 'fetch',
  resource: 'quality_reports',
  id: 'QR-2024-CP-01'
}, '*');

// ERP receives, queries Supabase
const { data, error } = await supabase
  .from('quality_reports')
  .select('*')
  .eq('id', 'QR-2024-CP-01')
  .single();

// ERP replies with data
iframeEl.contentWindow.postMessage({
  action: 'response',
  payload: data  // { pH: 4.2, brix: 12.5, shu: 85000, ... }
}, '*');
```

---
## Worked Examples

### Example 1: Add New Tab to Lab Report
**Goal:** Add a 6th tab "Microbiology" to the lab-quality-report.html

1. Locate tab bar HTML:
   ```html
   <div class="tab-buttons">
     <button class="tab-btn active" data-tab="ph">pH</button>
     <button class="tab-btn" data-tab="brix">Brix</button>
     <!-- Add new tab -->
     <button class="tab-btn" data-tab="micro">Microbiology</button>
   </div>
   ```

2. Add tab panel HTML:
   ```html
   <div class="tab-panel" id="micro" style="display:none;">
     <h3>Microbiology Analysis</h3>
     <p>Total Plate Count: <strong id="tpc"></strong> CFU/g</p>
   </div>
   ```

3. Update postMessage handler:
   ```javascript
   window.addEventListener('message', (e) => {
     if (e.data.action === 'response') {
       document.getElementById('tpc').textContent = e.data.payload.tpc;
     }
   });
   ```

### Example 2: Create SOP Timer Card
**Goal:** Build a new PDI asset `sop-timer.html` for 5-minute station prep countdown

1. Create file with HTML5 template
2. Add input fields: curry paste ID, station name, start button
3. Timer logic:
   ```javascript
   let timeLeft = 5 * 60; // 5 minutes in seconds
   setInterval(() => {
     timeLeft--;
     document.getElementById('timer').textContent = `${Math.floor(timeLeft/60)}:${String(timeLeft%60).padStart(2,'0')}`;
     if (timeLeft === 0) alert('Station prep complete!');
   }, 1000);
   ```
4. Save to `assets/sop-timer.html`
5. Embed in ERP: `<iframe src="assets/sop-timer.html?recipe=CP-01&station=1"></iframe>`

---
## Next Steps
- See **references/pdi-templates.md** for HTML boilerplate library
- Use `/pdi-create` to generate new assets
- Use `/pdi-edit` to modify existing PDI files
