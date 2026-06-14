// src/features/architecture-review/components/TableCoverageGrid.tsx
// Displays a grid/table showing each database table with RLS enabled/disabled status,
// policy counts per operation type, and unguarded flag.

import type { TableCoverage, RlsOperationType } from '../types';

const OPERATIONS: RlsOperationType[] = ['SELECT', 'INSERT', 'UPDATE', 'DELETE'];

interface TableCoverageGridProps {
  tables: TableCoverage[];
}

/**
 * TableCoverageGrid — renders a responsive table showing RLS coverage per table.
 * Each row displays table name, RLS on/off, policy counts per operation, and unguarded flag.
 */
export function TableCoverageGrid({ tables }: TableCoverageGridProps) {
  if (tables.length === 0) {
    return (
      <div className="rounded-md border border-gray-200 p-4 text-center text-sm text-gray-500">
        No unguarded tables found — all tables have RLS coverage.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-md border border-gray-200">
      <table className="min-w-full divide-y divide-gray-200 text-sm" role="table">
        <thead className="bg-gray-50">
          <tr>
            <th
              scope="col"
              className="px-3 py-2 text-left font-medium text-gray-700"
            >
              Table
            </th>
            <th
              scope="col"
              className="px-3 py-2 text-center font-medium text-gray-700"
            >
              RLS
            </th>
            {OPERATIONS.map((op) => (
              <th
                key={op}
                scope="col"
                className="px-3 py-2 text-center font-medium text-gray-700"
              >
                {op}
              </th>
            ))}
            <th
              scope="col"
              className="px-3 py-2 text-center font-medium text-gray-700"
            >
              Status
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 bg-white">
          {tables.map((table) => (
            <tr
              key={table.tableName}
              className={table.isUnguarded ? 'bg-red-50' : ''}
            >
              <td className="px-3 py-2 font-mono text-xs text-gray-800">
                {table.tableName}
              </td>
              <td className="px-3 py-2 text-center">
                <span
                  className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ${
                    table.rlsEnabled
                      ? 'bg-green-100 text-green-800'
                      : 'bg-red-100 text-red-800'
                  }`}
                >
                  {table.rlsEnabled ? 'ON' : 'OFF'}
                </span>
              </td>
              {OPERATIONS.map((op) => (
                <td key={op} className="px-3 py-2 text-center text-xs text-gray-600">
                  {table.policyCounts[op]}
                </td>
              ))}
              <td className="px-3 py-2 text-center">
                {table.isUnguarded ? (
                  <span className="inline-block rounded bg-red-100 px-1.5 py-0.5 text-xs font-medium text-red-800">
                    Unguarded
                  </span>
                ) : table.isAllowlisted ? (
                  <span className="inline-block rounded bg-yellow-100 px-1.5 py-0.5 text-xs font-medium text-yellow-800">
                    Allowlisted
                  </span>
                ) : (
                  <span className="inline-block rounded bg-green-100 px-1.5 py-0.5 text-xs font-medium text-green-800">
                    Covered
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default TableCoverageGrid;
