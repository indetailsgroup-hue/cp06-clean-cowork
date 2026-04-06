import type { AnalyticsArchiveSnapshot } from './pricingSnapshotAnalyticsTypes';
import {
  buildPresetAnalyticsPrintHero,
  buildPresetAnalyticsPrintSection,
} from './pricingSnapshotAnalyticsPrintTemplateParts';
import { PRESET_ANALYTICS_PRINT_STYLES } from './pricingSnapshotAnalyticsPrintTemplateStyles';

export function buildPresetAnalyticsPrintDocument({
  baselineAnalyticsArchive,
  generatedAtLabel,
  normalizedAnalyticsLabel,
  recentCards,
  riskCards,
  riskCount,
  riskSummaryCards,
  summaryCards,
  totalPresetUses,
  usageOverview,
}: {
  baselineAnalyticsArchive: AnalyticsArchiveSnapshot | null;
  generatedAtLabel: string;
  normalizedAnalyticsLabel: string;
  recentCards: string;
  riskCards: string;
  riskCount: number;
  riskSummaryCards: string;
  summaryCards: string;
  totalPresetUses: number;
  usageOverview: string;
}): string {
  const hero = buildPresetAnalyticsPrintHero({
    baselineLabel: baselineAnalyticsArchive?.analyticsLabel ?? null,
    generatedAtLabel,
    normalizedAnalyticsLabel,
    riskCount,
    totalPresetUses,
  });

  const usageSection = buildPresetAnalyticsPrintSection({
    bodyClassName: 'metrics',
    content: summaryCards,
    eyebrow: 'Usage Overview',
    subcopy: usageOverview,
  });

  const riskSummarySection = buildPresetAnalyticsPrintSection({
    bodyClassName: 'metrics',
    content: riskSummaryCards,
    eyebrow: 'Risk Summary By Group',
  });

  const riskLeaderboardSection = buildPresetAnalyticsPrintSection({
    bodyClassName: 'leaders',
    content: riskCards,
    eyebrow: 'Risk Coverage Leaderboard',
  });

  const recentActivitySection = buildPresetAnalyticsPrintSection({
    bodyClassName: 'leaders',
    content: recentCards,
    eyebrow: 'Recent Preset Activity',
  });

  return `
    <!DOCTYPE html>
    <html lang="th">
      <head>
        <meta charset="UTF-8" />
        <title>Preset Analytics Summary</title>
        <style>${PRESET_ANALYTICS_PRINT_STYLES}</style>
      </head>
      <body>
        <div class="page">
          ${hero}
          ${usageSection}
          ${riskSummarySection}
          ${riskLeaderboardSection}
          ${recentActivitySection}
        </div>
      </body>
    </html>
  `;
}