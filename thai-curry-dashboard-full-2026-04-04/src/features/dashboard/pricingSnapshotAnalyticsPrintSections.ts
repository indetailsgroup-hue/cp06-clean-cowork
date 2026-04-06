import { escapeHtml } from './pricingSnapshotFormatUtils';
import type { PresetInsightEntry } from './pricingSnapshotPresetTypes';
import { formatPresetMeta } from './pricingSnapshotPresetUtils';
import type {
  PresetUsageSummary,
  RiskCoverageEntry,
  RiskCoverageSummary,
} from './pricingSnapshotAnalyticsTypes';

export function buildMetricCards(groups: PresetUsageSummary[]): string {
  return groups
    .map((group) => `
      <div class="metric-card">
        <div class="metric-label">${escapeHtml(group.label)}</div>
        <div class="metric-value">${group.totalUses}</div>
        <div class="metric-note">${group.presetCount} preset ในกลุ่มนี้</div>
      </div>
    `)
    .join('');
}

export function buildRiskLeaderboard(entries: RiskCoverageEntry[]): string {
  if (entries.length === 0) {
    return '<div class="empty-state">ยังไม่มี preset ที่ครอบคลุมสูตรเสี่ยงในตอนนี้</div>';
  }

  return entries
    .map((entry) => `
      <div class="leader-card risk">
        <div class="leader-kind">${escapeHtml(entry.kind)}</div>
        <div class="leader-name">${escapeHtml(entry.name)}</div>
        <div class="leader-value">${entry.coveredRiskCount}</div>
        <div class="leader-note">${escapeHtml(entry.detail)}</div>
      </div>
    `)
    .join('');
}

export function buildRecentPresetCards(entries: PresetInsightEntry[]): string {
  if (entries.length === 0) {
    return '<div class="empty-state">ยังไม่มี recent preset activity</div>';
  }

  return entries
    .map((entry) => `
      <div class="leader-card">
        <div class="leader-kind">${escapeHtml(entry.kind)}</div>
        <div class="leader-name">${escapeHtml(entry.name)}</div>
        <div class="leader-note">${escapeHtml(entry.detail)}</div>
        <div class="leader-note subtle">${escapeHtml(formatPresetMeta(entry.meta))}</div>
      </div>
    `)
    .join('');
}

export function buildRiskSummaryCards(groups: RiskCoverageSummary[]): string {
  return groups
    .map((group) => `
      <div class="metric-card risk-summary">
        <div class="metric-label">${escapeHtml(group.label)} Risk</div>
        <div class="metric-value">${group.coveredRiskCount}</div>
        <div class="metric-note">สูตรเสี่ยงที่ group นี้ครอบคลุมได้ดีที่สุด</div>
      </div>
    `)
    .join('');
}