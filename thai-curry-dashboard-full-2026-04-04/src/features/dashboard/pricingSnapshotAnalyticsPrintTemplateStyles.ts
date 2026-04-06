export const PRESET_ANALYTICS_PRINT_STYLES = `
  body {
    margin: 0;
    font-family: Sarabun, sans-serif;
    color: #1f2937;
    background: #f8f9f5;
  }
  .page {
    padding: 32px;
  }
  .hero {
    border-radius: 24px;
    background: linear-gradient(135deg, #edf5e8, #ffffff);
    border: 1px solid #d8e4d2;
    padding: 24px;
  }
  .eyebrow {
    font-size: 12px;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: #6b7280;
    font-weight: 700;
  }
  h1 {
    margin: 8px 0 4px;
    font-size: 32px;
  }
  .subcopy {
    font-size: 14px;
    color: #475569;
  }
  .section {
    margin-top: 20px;
    border: 1px solid #e2e8f0;
    border-radius: 24px;
    background: #ffffff;
    padding: 20px;
  }
  .metrics,
  .leaders {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
    margin-top: 12px;
  }
  .metric-card,
  .leader-card {
    border-radius: 20px;
    border: 1px solid #e2e8f0;
    background: #f8fafc;
    padding: 16px;
  }
  .leader-card.risk {
    background: #fef2f2;
    border-color: #fecaca;
  }
  .metric-label,
  .leader-kind {
    font-size: 11px;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: #94a3b8;
    font-weight: 700;
  }
  .metric-value,
  .leader-value {
    margin-top: 8px;
    font-size: 30px;
    font-weight: 900;
  }
  .leader-name {
    margin-top: 8px;
    font-size: 16px;
    font-weight: 800;
  }
  .metric-note,
  .leader-note {
    margin-top: 6px;
    font-size: 13px;
    color: #475569;
  }
  .leader-note.subtle {
    color: #64748b;
  }
  .empty-state {
    font-size: 14px;
    color: #64748b;
  }
  @media print {
    body {
      background: white;
    }
    .page {
      padding: 0;
    }
  }
`;