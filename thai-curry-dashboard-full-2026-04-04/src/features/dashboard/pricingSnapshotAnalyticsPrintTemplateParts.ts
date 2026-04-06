import { escapeHtml } from './pricingSnapshotFormatUtils';

export function buildPresetAnalyticsPrintHero({
  baselineLabel,
  generatedAtLabel,
  normalizedAnalyticsLabel,
  riskCount,
  totalPresetUses,
}: {
  baselineLabel: string | null;
  generatedAtLabel: string;
  normalizedAnalyticsLabel: string;
  riskCount: number;
  totalPresetUses: number;
}): string {
  return `
    <div class="hero">
      <div class="eyebrow">Preset Analytics Summary</div>
      <h1>${escapeHtml(normalizedAnalyticsLabel)}</h1>
      <div class="subcopy">พิมพ์เมื่อ ${escapeHtml(generatedAtLabel)} | สูตรเสี่ยงต่ำกว่า 62% ปัจจุบัน ${riskCount} สูตร | การใช้งาน preset รวม ${totalPresetUses} ครั้ง${baselineLabel ? ` | baseline: ${escapeHtml(baselineLabel)}` : ''}</div>
    </div>
  `;
}

export function buildPresetAnalyticsPrintSection({
  bodyClassName,
  content,
  eyebrow,
  subcopy,
}: {
  bodyClassName: 'leaders' | 'metrics';
  content: string;
  eyebrow: string;
  subcopy?: string;
}): string {
  return `
    <div class="section">
      <div class="eyebrow">${escapeHtml(eyebrow)}</div>
      ${subcopy ? `<div class="subcopy">${escapeHtml(subcopy)}</div>` : ''}
      <div class="${bodyClassName}">${content}</div>
    </div>
  `;
}