// Updated with Two-Step protocol (BATCH-34: Hasani et al. 2022, Foods)
// Two-step: 50°C/60min (Desmin degradation) → target/60-90min (Pasteurisation) = เนื้อนุ่มกว่า one-step
export const SOUS_VIDE_ROWS = [
  { protein: 'อกไก่', temp: '50→74', hours: '1+1 (2h total)', mechanism: 'Two-step: Desmin 50°C → Salmonella 7D 74°C (BATCH-34)' },
  { protein: 'หมูสันคอ', temp: '50→71', hours: '1+1.5 (2.5h)', mechanism: 'Two-step: Desmin 50°C → Collagen+Lethality 71°C (BATCH-34)' },
  { protein: 'เนื้อวัวน่อง', temp: '63', hours: '12–24', mechanism: 'Single-step low & slow — Proteolysis + Collagen→Gelatin' },
  { protein: 'ปลากะพง', temp: '63', hours: '0.75', mechanism: 'Single-step — Albumin coag. (เปราะบาง ห้าม two-step)' },
  { protein: 'กุ้ง', temp: '63', hours: '0.5', mechanism: 'Single-step — Residue Heat only (เปราะบาง ห้าม two-step)' },
];

export const SAFETY_LIMITS = [
  { label: 'Aflatoxin B1', value: '≤ 20 ppb (CODEX)' },
  { label: 'Histamine', value: '≤ 40 mg/100g' },
  { label: 'Water Activity (Aw)', value: '< 0.92 (paste)' },
  { label: 'Danger Zone', value: '4–60°C (≤ 4h hold)' },
  { label: 'SV Rapid Chill', value: 'Core ≤ 5°C / 60 min (ice bath)' },
  { label: 'Chlorophyllase (CP-06)', value: '≤ 20°C ตลอดการบด' },
  { label: 'Maillard Start', value: '≥ 140°C' },
  { label: 'น้ำตาลโตนด CCP', value: '≤ 165°C (Pyrolysis > 170°C)' },
  { label: 'SV Two-step Step 1', value: '50°C / 60 min (Desmin, BATCH-34)' },
];

export const PDI_ASSETS = [
  { label: 'Master SOP Card', file: 'master-sop-card.html', desc: 'SOP + 300s Timer + CCP' },
  { label: 'Production SOP', file: 'production-sop.html', desc: 'Thermal Kinetics Matrix' },
  { label: 'Lab Quality Report', file: 'lab-quality-report.html', desc: '5-Tab Phytochemical Dashboard' },
  { label: 'HACCP Smart Label', file: 'haccp-smart-label.html', desc: 'Interactive Label Generator' },
];