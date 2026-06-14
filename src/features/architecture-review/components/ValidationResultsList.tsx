// src/features/architecture-review/components/ValidationResultsList.tsx
// Displays consistency validation results grouped by rule with pass/fail/inconclusive status.
// Each result shows severity, affected entities, and mismatch description.

import { useMemo, useState, useCallback } from 'react';
import type { ConsistencyRuleResult, RuleResult, RuleSeverity } from '../types';

// ===== Style Maps =====

const RESULT_STYLES: Record<RuleResult, { badge: string; label: string; icon: string }> = {
  pass: {
    badge: 'bg-green-100 text-green-800 border-green-200',
    label: 'Pass',
    icon: '✓',
  },
  fail: {
    badge: 'bg-red-100 text-red-800 border-red-200',
    label: 'Fail',
    icon: '✗',
  },
  inconclusive: {
    badge: 'bg-gray-100 text-gray-600 border-gray-200',
    label: 'Inconclusive',
    icon: '?',
  },
};

const SEVERITY_STYLES: Record<RuleSeverity, { badge: string; label: string }> = {
  error: {
    badge: 'bg-red-50 text-red-700 border-red-200',
    label: 'Error',
  },
  warning: {
    badge: 'bg-yellow-50 text-yellow-700 border-yellow-200',
    label: 'Warning',
  },
  info: {
    badge: 'bg-blue-50 text-blue-700 border-blue-200',
    label: 'Info',
  },
};

type ResultFilter = RuleResult | 'all';

const FILTER_OPTIONS: { value: ResultFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'pass', label: 'Pass' },
  { value: 'fail', label: 'Fail' },
  { value: 'inconclusive', label: 'Inconclusive' },
];

// ===== ValidationResultsList =====

export interface ValidationResultsListProps {
  results: ConsistencyRuleResult[];
}

/**
 * Displays validation results grouped by rule with pass/fail/inconclusive indicators.
 * Provides filtering by result status.
 */
export function ValidationResultsList({ results }: ValidationResultsListProps) {
  const [activeFilter, setActiveFilter] = useState<ResultFilter>('all');
  const [expandedRuleId, setExpandedRuleId] = useState<string | null>(null);

  const filteredResults = useMemo(() => {
    if (activeFilter === 'all') return results;
    return results.filter((r) => r.result === activeFilter);
  }, [results, activeFilter]);

  const handleFilterChange = useCallback((filter: ResultFilter) => {
    setActiveFilter(filter);
  }, []);

  const handleToggleExpand = useCallback((ruleId: string) => {
    setExpandedRuleId((prev) => (prev === ruleId ? null : ruleId));
  }, []);

  // Summary counts
  const counts = useMemo(() => {
    return {
      pass: results.filter((r) => r.result === 'pass').length,
      fail: results.filter((r) => r.result === 'fail').length,
      inconclusive: results.filter((r) => r.result === 'inconclusive').length,
    };
  }, [results]);

  if (results.length === 0) {
    return (
      <div className="text-center py-8">
        <p className="text-sm text-gray-500">
          No validation results available. Run a consistency check to see results.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Summary bar */}
      <div className="flex gap-3 text-xs text-gray-500">
        <span>
          <strong className="text-green-700">{counts.pass}</strong> passed
        </span>
        <span>
          <strong className="text-red-700">{counts.fail}</strong> failed
        </span>
        <span>
          <strong className="text-gray-600">{counts.inconclusive}</strong> inconclusive
        </span>
      </div>

      {/* Filter buttons */}
      <div className="flex gap-2" role="group" aria-label="Filter results by status">
        {FILTER_OPTIONS.map((option) => (
          <button
            key={option.value}
            onClick={() => handleFilterChange(option.value)}
            className={`px-3 py-1 text-xs font-medium rounded-full border transition-colors ${
              activeFilter === option.value
                ? 'bg-gray-800 text-white border-gray-800'
                : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'
            }`}
            aria-pressed={activeFilter === option.value}
            aria-label={`Filter by ${option.label}`}
          >
            {option.label}
            {option.value !== 'all' && (
              <span className="ml-1 opacity-75">
                ({counts[option.value as RuleResult]})
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Results list */}
      <ul className="divide-y divide-gray-100" role="list" aria-label="Validation results">
        {filteredResults.map((result) => {
          const resultStyle = RESULT_STYLES[result.result];
          const severityStyle = SEVERITY_STYLES[result.severity];
          const isExpanded = expandedRuleId === result.ruleId;

          return (
            <li key={result.ruleId} className="py-2">
              <button
                onClick={() => handleToggleExpand(result.ruleId)}
                className="w-full text-left px-3 py-2 hover:bg-gray-50 transition-colors rounded"
                aria-expanded={isExpanded}
                aria-label={`Rule ${result.ruleId}: ${resultStyle.label}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {/* Result icon */}
                    <span
                      className={`shrink-0 w-5 h-5 flex items-center justify-center text-xs font-bold rounded ${resultStyle.badge}`}
                    >
                      {resultStyle.icon}
                    </span>
                    {/* Rule ID */}
                    <span className="text-sm font-medium text-gray-800 truncate">
                      {result.ruleId}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {/* Severity badge */}
                    <span
                      className={`px-2 py-0.5 text-xs font-medium rounded border ${severityStyle.badge}`}
                    >
                      {severityStyle.label}
                    </span>
                    {/* Result badge */}
                    <span
                      className={`px-2 py-0.5 text-xs font-medium rounded border ${resultStyle.badge}`}
                    >
                      {resultStyle.label}
                    </span>
                    {/* Expand chevron */}
                    <svg
                      className={`w-4 h-4 text-gray-400 transition-transform ${
                        isExpanded ? 'rotate-180' : ''
                      }`}
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </div>
                </div>
              </button>

              {/* Expanded detail */}
              {isExpanded && (
                <div className="ml-10 mt-2 space-y-2 pb-2">
                  {/* Mismatch description */}
                  {result.mismatchDescription && (
                    <div>
                      <span className="text-xs font-medium text-gray-500 uppercase">
                        Mismatch
                      </span>
                      <p className="text-sm text-gray-700 mt-0.5">
                        {result.mismatchDescription}
                      </p>
                    </div>
                  )}

                  {/* Error detail (for inconclusive results) */}
                  {result.errorDetail && (
                    <div>
                      <span className="text-xs font-medium text-gray-500 uppercase">
                        Error Detail
                      </span>
                      <p className="text-sm text-red-600 font-mono mt-0.5">
                        {result.errorDetail}
                      </p>
                    </div>
                  )}

                  {/* Affected entities */}
                  {result.affectedEntities.length > 0 && (
                    <div>
                      <span className="text-xs font-medium text-gray-500 uppercase">
                        Affected Entities ({result.affectedEntities.length})
                      </span>
                      <ul className="mt-1 space-y-0.5">
                        {result.affectedEntities.map((entity) => (
                          <li
                            key={entity}
                            className="text-xs text-gray-600 font-mono pl-2 border-l-2 border-gray-200"
                          >
                            {entity}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Pass state — no issues */}
                  {result.result === 'pass' &&
                    !result.mismatchDescription &&
                    !result.errorDetail &&
                    result.affectedEntities.length === 0 && (
                      <p className="text-xs text-green-600">
                        Rule passed with no issues detected.
                      </p>
                    )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {filteredResults.length === 0 && (
        <p className="text-center text-sm text-gray-400 py-4">
          No results match the selected filter.
        </p>
      )}
    </div>
  );
}

export default ValidationResultsList;
