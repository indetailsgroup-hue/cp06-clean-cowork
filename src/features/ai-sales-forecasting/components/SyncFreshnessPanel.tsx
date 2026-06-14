// src/features/ai-sales-forecasting/components/SyncFreshnessPanel.tsx
// Sync freshness panel: shows the latest successful sync per Sync_Source for a
// branch, with stale / failed indicators. Reads the latest successful synced_at
// per source via the RLS-scoped get_sync_freshness RPC.
// Requirements: 3.5

import { useSyncFreshness } from '../hooks/useSyncFreshness';
import type { SyncFreshness, SyncSource } from '../types/forecasting';

// ===== Props =====

export interface SyncFreshnessPanelProps {
  /** Branch site_code (A1 `{CITY}-{AREA}-{SEQ}` format). */
  siteCode: string;
  /**
   * Age (in hours) beyond which a source's latest successful sync is considered
   * stale. Daily sync is expected, so the default is 24 hours.
   */
  staleAfterHours?: number;
}

// All sync sources we expect to report freshness for, so a never-synced source
// still surfaces as a failed/missing indicator rather than being hidden.
const ALL_SOURCES: SyncSource[] = ['pos', 'line', 'aggregator'];

const SOURCE_LABELS: Record<SyncSource, string> = {
  pos: 'POS',
  line: 'LINE OA',
  aggregator: 'Aggregator',
};

// ===== Freshness classification =====

type FreshnessStatus = 'fresh' | 'stale' | 'failed';

function classify(
  lastSuccessAt: string | null,
  staleAfterHours: number,
): FreshnessStatus {
  if (!lastSuccessAt) {
    return 'failed';
  }
  const last = new Date(lastSuccessAt).getTime();
  if (Number.isNaN(last)) {
    return 'failed';
  }
  const ageHours = (Date.now() - last) / (1000 * 60 * 60);
  return ageHours > staleAfterHours ? 'stale' : 'fresh';
}

const STATUS_STYLES: Record<
  FreshnessStatus,
  { badge: string; label: string }
> = {
  fresh: { badge: 'bg-green-100 text-green-800', label: 'Fresh' },
  stale: { badge: 'bg-amber-100 text-amber-800', label: 'Stale' },
  failed: { badge: 'bg-red-100 text-red-800', label: 'No successful sync' },
};

// ===== Main component =====

/**
 * SyncFreshnessPanel — latest successful sync per source with stale/failed
 * indicators for a branch (Req 3.5).
 */
export function SyncFreshnessPanel({
  siteCode,
  staleAfterHours = 24,
}: SyncFreshnessPanelProps) {
  const { data, isLoading, error } = useSyncFreshness(siteCode);

  if (isLoading) {
    return (
      <p className="text-sm text-gray-500" role="status">
        Loading sync freshness…
      </p>
    );
  }

  if (error) {
    return (
      <p className="text-sm text-red-600" role="alert">
        Error loading sync freshness: {error.message}
      </p>
    );
  }

  // Index the returned rows by source, then render all expected sources so a
  // missing source still shows up as a failed/never-synced indicator.
  const bySource = new Map<SyncSource, SyncFreshness>();
  for (const row of data ?? []) {
    bySource.set(row.source, row);
  }

  return (
    <section
      className="rounded border border-gray-200 bg-white p-4 space-y-2"
      aria-label={`Sync freshness for ${siteCode}`}
    >
      <h3 className="text-sm font-semibold text-gray-900">Sync Freshness</h3>
      <ul className="divide-y divide-gray-100">
        {ALL_SOURCES.map((source) => {
          const row = bySource.get(source);
          const lastSuccessAt = row?.last_success_at ?? null;
          const status = classify(lastSuccessAt, staleAfterHours);
          const style = STATUS_STYLES[status];

          return (
            <li
              key={source}
              className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
            >
              <span className="font-medium text-gray-900">
                {SOURCE_LABELS[source]}
              </span>
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-500">
                  {lastSuccessAt
                    ? `Last success: ${new Date(lastSuccessAt).toLocaleString()}`
                    : 'Never synced'}
                </span>
                <span
                  className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${style.badge}`}
                  role={status === 'fresh' ? undefined : 'alert'}
                >
                  {style.label}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default SyncFreshnessPanel;
