# PDI HTML Templates & Boilerplate Library

Reusable HTML templates for building PDI assets quickly.

---
## Base Template

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>PDI Asset</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700&display=swap" rel="stylesheet">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: 'Sarabun', sans-serif;
      background: linear-gradient(135deg, #f9f7f4 0%, #ede7df 100%);
      color: #2D5A27;
      line-height: 1.6;
      padding: 16px;
    }
    .container { max-width: 800px; margin: 0 auto; }
    .card {
      background: white;
      padding: 24px;
      border-radius: 12px;
      box-shadow: 0 4px 12px rgba(45, 90, 39, 0.1);
      margin-bottom: 16px;
    }
    h1, h2, h3 { margin-bottom: 12px; font-weight: 700; }
    h1 { font-size: 28px; color: #2D5A27; }
    h2 { font-size: 22px; color: #2D5A27; }
    h3 { font-size: 16px; color: #2D5A27; }
    .btn {
      display: inline-block;
      padding: 10px 20px;
      border-radius: 8px;
      border: none;
      font-family: 'Sarabun', sans-serif;
      font-size: 14px;
      cursor: pointer;
      transition: all 0.3s ease;
    }
    .btn-primary { background: #2D5A27; color: white; }
    .btn-primary:hover { background: #1f3d1a; box-shadow: 0 4px 12px rgba(45, 90, 39, 0.3); }
    .btn-secondary { background: #E8E0D8; color: #2D5A27; }
    .btn-success { background: #4CAF50; color: white; }
    .btn-danger { background: #E74C3C; color: white; }
  </style>
</head>
<body>
  <div class="container">
    <div class="card">
      <h1>PDI Asset</h1>
      <p>Load content here...</p>
    </div>
  </div>
  <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
  <script>
    const params = new URLSearchParams(location.search);
    console.log('Query params:', Object.fromEntries(params));
    
    window.addEventListener('message', (e) => {
      console.log('Message received:', e.data);
    });
  </script>
</body>
</html>
```

---
## Tab Panel Component

```html
<div class="tabs">
  <div class="tab-buttons">
    <button class="tab-btn active" data-tab="tab1">Tab 1</button>
    <button class="tab-btn" data-tab="tab2">Tab 2</button>
    <button class="tab-btn" data-tab="tab3">Tab 3</button>
  </div>
  <div class="tab-panel active" id="tab1">Content 1</div>
  <div class="tab-panel" id="tab2">Content 2</div>
  <div class="tab-panel" id="tab3">Content 3</div>
</div>

<style>
  .tab-buttons {
    display: flex;
    gap: 8px;
    margin-bottom: 16px;
    border-bottom: 2px solid #E8E0D8;
  }
  .tab-btn {
    padding: 10px 16px;
    background: none;
    border: none;
    border-bottom: 3px solid transparent;
    color: #666;
    font-family: 'Sarabun', sans-serif;
    cursor: pointer;
    font-weight: 600;
    transition: all 0.3s ease;
  }
  .tab-btn.active {
    color: #2D5A27;
    border-bottom-color: #2D5A27;
  }
  .tab-btn:hover { color: #2D5A27; }
  .tab-panel { display: none; }
  .tab-panel.active { display: block; }
</style>

<script>
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tabId = btn.dataset.tab;
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.getElementById(tabId).classList.add('active');
      btn.classList.add('active');
    });
  });
</script>
```

---
## Data Table Component

```html
<table class="data-table">
  <thead>
    <tr>
      <th>Parameter</th>
      <th>Value</th>
      <th>Unit</th>
      <th>Status</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>pH Level</td>
      <td id="ph-value">-</td>
      <td>pH</td>
      <td><span class="badge badge-success">✓ Pass</span></td>
    </tr>
  </tbody>
</table>

<style>
  .data-table {
    width: 100%;
    border-collapse: collapse;
    background: white;
  }
  .data-table th {
    background: #2D5A27;
    color: white;
    padding: 12px;
    text-align: left;
    font-weight: 600;
  }
  .data-table td {
    padding: 12px;
    border-bottom: 1px solid #E8E0D8;
  }
  .data-table tr:hover { background: #f9f7f4; }
  .badge {
    display: inline-block;
    padding: 4px 12px;
    border-radius: 16px;
    font-size: 12px;
    font-weight: 600;
  }
  .badge-success { background: #4CAF50; color: white; }
  .badge-danger { background: #E74C3C; color: white; }
  .badge-warning { background: #F4A460; color: white; }
</style>
```

---
## Timer Component (300 seconds / 5 minutes)

```html
<div class="timer-card">
  <h2>Station Timer</h2>
  <div class="timer-display" id="timer">05:00</div>
  <div class="timer-buttons">
    <button class="btn btn-primary" onclick="startTimer()">Start</button>
    <button class="btn btn-secondary" onclick="resetTimer()">Reset</button>
  </div>
</div>

<style>
  .timer-card {
    background: linear-gradient(135deg, #2D5A27 0%, #1f3d1a 100%);
    color: white;
    padding: 32px;
    border-radius: 12px;
    text-align: center;
    margin-bottom: 24px;
  }
  .timer-card h2 { color: white; margin-bottom: 24px; }
  .timer-display {
    font-size: 64px;
    font-weight: 700;
    font-family: 'Courier New', monospace;
    margin-bottom: 24px;
    text-shadow: 0 4px 8px rgba(0, 0, 0, 0.3);
  }
  .timer-buttons {
    display: flex;
    gap: 12px;
    justify-content: center;
  }
</style>

<script>
  let timeLeft = 300; // 5 minutes in seconds
  let timerInterval = null;
  
  function startTimer() {
    if (timerInterval) return;
    timerInterval = setInterval(() => {
      timeLeft--;
      updateDisplay();
      if (timeLeft === 0) {
        clearInterval(timerInterval);
        alert('Time is up!');
      }
    }, 1000);
  }
  
  function resetTimer() {
    clearInterval(timerInterval);
    timerInterval = null;
    timeLeft = 300;
    updateDisplay();
  }
  
  function updateDisplay() {
    const mins = Math.floor(timeLeft / 60).toString().padStart(2, '0');
    const secs = (timeLeft % 60).toString().padStart(2, '0');
    document.getElementById('timer').textContent = `${mins}:${secs}`;
  }
</script>
```

---
## Form Component (Data Entry)

```html
<div class="form-card">
  <h2>Batch Data Entry</h2>
  <form id="batchForm">
    <div class="form-group">
      <label for="batchId">Batch ID:</label>
      <input type="text" id="batchId" name="batchId" placeholder="B2024-001" required>
    </div>
    <div class="form-group">
      <label for="recipeSelect">Recipe:</label>
      <select id="recipeSelect" name="recipe" required>
        <option value="">-- Select Recipe --</option>
        <option value="CP-01">CP-01: Green Curry</option>
        <option value="CP-02">CP-02: Red Curry</option>
      </select>
    </div>
    <div class="form-group">
      <label for="temperature">Temperature (°C):</label>
      <input type="number" id="temperature" name="temperature" step="0.1" placeholder="65.5">
    </div>
    <button type="submit" class="btn btn-primary">Submit</button>
  </form>
</div>

<style>
  .form-card { background: white; padding: 24px; border-radius: 12px; }
  .form-group {
    margin-bottom: 16px;
    display: flex;
    flex-direction: column;
  }
  .form-group label {
    font-weight: 600;
    margin-bottom: 6px;
    color: #2D5A27;
  }
  .form-group input,
  .form-group select {
    padding: 10px 12px;
    border: 1px solid #E8E0D8;
    border-radius: 8px;
    font-family: 'Sarabun', sans-serif;
    font-size: 14px;
  }
  .form-group input:focus,
  .form-group select:focus {
    outline: none;
    border-color: #2D5A27;
    box-shadow: 0 0 0 3px rgba(45, 90, 39, 0.1);
  }
</style>
```

---
## postMessage Bridge Utility

```javascript
// Utility for PDI ↔ ERP communication
const PDIBridge = {
  // Send request to parent ERP frame
  fetchData(resource, id) {
    return new Promise((resolve) => {
      const handler = (e) => {
        if (e.data.action === 'response' && e.data.requestId === requestId) {
          window.removeEventListener('message', handler);
          resolve(e.data.payload);
        }
      };
      const requestId = Math.random().toString(36).substr(2, 9);
      window.addEventListener('message', handler);
      window.parent.postMessage({ action: 'fetch', resource, id, requestId }, '*');
    });
  },
  
  // Send data back to parent
  sendData(action, payload) {
    window.parent.postMessage({ action, payload }, '*');
  }
};

// Usage:
async function loadRecipe() {
  const recipeId = new URLSearchParams(location.search).get('recipe');
  const data = await PDIBridge.fetchData('recipes', recipeId);
  console.log('Recipe data:', data);
}
```
