// src/features/architecture-review/components/CoverageGapAlerts.tsx
// Displays critical auth coverage gaps prominently as alert cards.

import type { RoleCoverageGap } from '../types';

interface CoverageGapAlertsProps {
  criticalGaps: { tableName: string; migrationFile: string }[];
  uncoveredRoleTableCombinations: RoleCoverageGap[];
}

/**
 * CoverageGapAlerts — shows critical coverage gaps in a prominent alert section.
 * - Critical gaps: tables from new migrations without RLS
 * - Uncovered role-table combinations without explicit policy paths
 */
export function CoverageGapAlerts({
  criticalGaps,
  uncoveredRoleTableCombinations,
}: CoverageGapAlertsProps) {
  const hasCritical = criticalGaps.length > 0;
  const hasUncoveredRoles = uncoveredRoleTableCombinations.length > 0;

  if (!hasCritical && !hasUncoveredRoles) {
    return (
      <div className="rounded-md border border-green-200 bg-green-50 p-4 text-center text-sm text-green-700">
        No critical coverage gaps detected.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Critical gaps from new migrations */}
      {hasCritical && (
        <div
          className="rounded-md border border-red-300 bg-red-50 p-3"
          role="alert"
          aria-label="Critical coverage gaps"
        >
          <h4 className="mb-2 text-sm font-semibold text-red-800">
            Critical: Tables without RLS from new migrations
          </h4>
          <ul className="space-y-1">
            {criticalGaps.map((gap) => (
              <li
                key={`${gap.tableName}-${gap.migrationFile}`}
                className="flex items-center gap-2 text-xs text-red-700"
              >
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-red-500" />
                <span className="font-mono">{gap.tableName}</span>
                <span className="text-red-500">→</span>
                <span className="text-red-600">{gap.migrationFile}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Uncovered role-table combinations */}
      {hasUncoveredRoles && (
        <div
          className="rounded-md border border-amber-300 bg-amber-50 p-3"
          role="alert"
          aria-label="Uncovered role-table combinations"
        >
          <h4 className="mb-2 text-sm font-semibold text-amber-800">
            Warning: Role-table combinations without explicit policy paths
          </h4>
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs" role="table">
              <thead>
                <tr className="border-b border-amber-200">
                  <th className="px-2 py-1 text-left font-medium text-amber-700">
                    Role
                  </th>
                  <th className="px-2 py-1 text-left font-medium text-amber-700">
                    Table
                  </th>
                  <th className="px-2 py-1 text-center font-medium text-amber-700">
                    Has Policy Path
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-100">
                {uncoveredRoleTableCombinations.map((gap) => (
                  <tr key={`${gap.role}-${gap.tableName}`}>
                    <td className="px-2 py-1 text-amber-800">{gap.role}</td>
                    <td className="px-2 py-1 font-mono text-amber-800">
                      {gap.tableName}
                    </td>
                    <td className="px-2 py-1 text-center">
                      <span className="text-red-600">✗</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default CoverageGapAlerts;
