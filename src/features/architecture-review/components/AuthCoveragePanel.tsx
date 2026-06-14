// src/features/architecture-review/components/AuthCoveragePanel.tsx
// Container panel for Auth & RLS Coverage Analysis.
// Provides "Run Analysis" button, summary stats, and child components
// for table coverage, RPC guards, and coverage gap alerts.

import { useCallback } from 'react';
import {
  useArchReviewDispatch,
  useArchReviewSelector,
} from './ArchitectureReviewStoreProvider';
import { loadAuthCoverage } from '../architectureReviewStore';
import { TableCoverageGrid } from './TableCoverageGrid';
import { RpcGuardList } from './RpcGuardList';
import { CoverageGapAlerts } from './CoverageGapAlerts';
import type { AuthCoverageReport } from '../types';

/**
 * AuthCoveragePanel — main container for the Auth Coverage module.
 *
 * Displays:
 * - "Run Analysis" button to trigger loadAuthCoverage thunk
 * - Summary stats (total tables, total RPCs, unguarded counts)
 * - TableCoverageGrid for RLS status per table
 * - RpcGuardList for guard status per security definer function
 * - CoverageGapAlerts for critical gaps
 *
 * Handles trigger from dashboard with 30s completion for up to 100 tables.
 */
export function AuthCoveragePanel() {
  const dispatch = useArchReviewDispatch();

  const authCoverage = useArchReviewSelector(
    (s) => s.architectureReview.authCoverage,
  );
  const isLoading = useArchReviewSelector(
    (s) => s.architectureReview.loading['authCoverage'] ?? false,
  );
  const error = useArchReviewSelector(
    (s) => s.architectureReview.errors['authCoverage'] ?? null,
  );
  const lastRefreshedAt = useArchReviewSelector(
    (s) => s.architectureReview.lastRefreshedAt['authCoverage'],
  );

  const handleRunAnalysis = useCallback(() => {
    dispatch(loadAuthCoverage());
  }, [dispatch]);

  return (
    <div
      className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm"
      role="region"
      aria-label="Auth Coverage Analysis"
    >
      {/* Header with title and action */}
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-gray-800">
            Auth &amp; RLS Coverage
          </h3>
          {lastRefreshedAt && (
            <p className="text-xs text-gray-400">
              Last analyzed: {new Date(lastRefreshedAt).toLocaleString()}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={handleRunAnalysis}
          disabled={isLoading}
          className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          aria-label="Run auth coverage analysis"
        >
          {isLoading ? 'Analyzing…' : 'Run Analysis'}
        </button>
      </div>

      {/* Error state */}
      {error && (
        <div
          className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700"
          role="alert"
        >
          {error}
        </div>
      )}

      {/* Loading indicator */}
      {isLoading && !authCoverage && (
        <div className="py-8 text-center text-sm text-gray-400">
          Running analysis — this may take up to 30 seconds for large schemas…
        </div>
      )}

      {/* Results */}
      {authCoverage && <AuthCoverageResults report={authCoverage} />}

      {/* Empty state */}
      {!authCoverage && !isLoading && !error && (
        <div className="py-8 text-center text-sm text-gray-400">
          Click "Run Analysis" to scan auth and RLS coverage.
        </div>
      )}
    </div>
  );
}

// ===== Internal sub-component for results rendering =====

interface AuthCoverageResultsProps {
  report: AuthCoverageReport;
}

function AuthCoverageResults({ report }: AuthCoverageResultsProps) {
  const unguardedTableCount = report.unguardedTables.length;
  const unguardedRpcCount = report.unguardedRpcs.length;

  return (
    <div className="space-y-4">
      {/* Summary stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Total Tables" value={report.totalTableCount} />
        <StatCard label="Total RPCs" value={report.totalRpcCount} />
        <StatCard
          label="Unguarded Tables"
          value={unguardedTableCount}
          variant={unguardedTableCount > 0 ? 'danger' : 'success'}
        />
        <StatCard
          label="Unguarded RPCs"
          value={unguardedRpcCount}
          variant={unguardedRpcCount > 0 ? 'danger' : 'success'}
        />
      </div>

      {/* Critical gap alerts */}
      <section>
        <h4 className="mb-2 text-xs font-medium text-gray-600">Coverage Gaps</h4>
        <CoverageGapAlerts
          criticalGaps={report.criticalGaps}
          uncoveredRoleTableCombinations={report.uncoveredRoleTableCombinations}
        />
      </section>

      {/* Table coverage grid */}
      <section>
        <h4 className="mb-2 text-xs font-medium text-gray-600">
          Unguarded Tables ({unguardedTableCount})
        </h4>
        <TableCoverageGrid tables={report.unguardedTables} />
      </section>

      {/* Allowlisted tables (if any) */}
      {report.allowlistedTables.length > 0 && (
        <section>
          <h4 className="mb-2 text-xs font-medium text-gray-600">
            Allowlisted Tables ({report.allowlistedTables.length})
          </h4>
          <TableCoverageGrid tables={report.allowlistedTables} />
        </section>
      )}

      {/* RPC guard list */}
      <section>
        <h4 className="mb-2 text-xs font-medium text-gray-600">
          Unguarded RPCs ({unguardedRpcCount})
        </h4>
        <RpcGuardList rpcs={report.unguardedRpcs} />
      </section>
    </div>
  );
}

// ===== StatCard helper =====

interface StatCardProps {
  label: string;
  value: number;
  variant?: 'default' | 'danger' | 'success';
}

function StatCard({ label, value, variant = 'default' }: StatCardProps) {
  const valueColorClass =
    variant === 'danger'
      ? 'text-red-700'
      : variant === 'success'
        ? 'text-green-700'
        : 'text-gray-900';

  const bgClass =
    variant === 'danger'
      ? 'bg-red-50 border-red-200'
      : variant === 'success'
        ? 'bg-green-50 border-green-200'
        : 'bg-gray-50 border-gray-200';

  return (
    <div className={`rounded-md border p-2 ${bgClass}`}>
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`text-lg font-semibold ${valueColorClass}`}>{value}</p>
    </div>
  );
}

export default AuthCoveragePanel;
