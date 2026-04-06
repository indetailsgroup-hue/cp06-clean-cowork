export const SOUS_VIDE_ROWS = [
  { protein: 'อกไก่', temp: '74', hours: '1.5–2', mechanism: 'Salmonella 7D' },
  { protein: 'หมูสันคอ', temp: '71', hours: '1.5–2', mechanism: 'Collagen softening' },
  { protein: 'เนื้อวัวน่อง', temp: '63', hours: '12–24', mechanism: 'Proteolysis' },
  { protein: 'ปลากะพง', temp: '63', hours: '0.75', mechanism: 'Albumin coag.' },
  { protein: 'กุ้ง', temp: '63', hours: '0.5', mechanism: 'Residue Heat only' },
];

export const SAFETY_LIMITS = [
  { label: 'Aflatoxin B1', value: '≤ 20 ppb' },
  { label: 'Histamine', value: '≤ 40 mg/100g' },
  { label: 'Water Activity (Aw)', value: '< 0.60 (dried)' },
  { label: 'Danger Zone', value: '5–60°C' },
  { label: 'Ice Bath', value: 'Core ≤ 5°C / 60 min' },
  { label: 'Chlorophyllase', value: '≤ 20°C (CP-06)' },
  { label: 'Maillard Start', value: '140°C' },
  { label: 'Caramel Limit', value: '≤ 165°C (น้ำตาล)' },
];

export const PDI_ASSETS = [
  { label: 'Master SOP Card', file: 'master-sop-card.html', desc: 'SOP + 300s Timer + CCP' },
  { label: 'Production SOP', file: 'production-sop.html', desc: 'Thermal Kinetics Matrix' },
  { label: 'Lab Quality Report', file: 'lab-quality-report.html', desc: '5-Tab Phytochemical Dashboard' },
  { label: 'HACCP Smart Label', file: 'haccp-smart-label.html', desc: 'Interactive Label Generator' },
];