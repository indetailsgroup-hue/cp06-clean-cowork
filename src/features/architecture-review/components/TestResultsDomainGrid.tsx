// src/features/architecture-review/components/TestResultsDomainGrid.tsx
// Displays Playwright E2E test results grouped by feature domain.
// Shows pass, fail, and skip counts per domain in a grid layout.

// ===== Types =====

interface E2EResult {
  domain: string;
  passCount: number;
  failCount: number;
  skipCount: number;
}

interface TestResultsDomainGridProps {
  results: E2EResult[];
}

// ===== Component =====

/**
 * TestResultsDomainGrid — renders E2E test results grouped by feature domain.
 * Each domain shows pass/fail/skip counts with color-coded indicators.
 */
export function TestResultsDomainGrid({ results }: TestResultsDomainGridProps) {
  if (results.length === 0) {
    return (
      <div className="py-4 text-center text-xs text-gray-400">
        No E2E test results available.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs" role="table" aria-label="E2E test results by domain">
        <thead>
          <tr className="border-b border-gray-100">
            <th className="pb-2 text-left font-medium text-gray-600" scope="col">
              Domain
            </th>
            <th className="pb-2 text-right font-medium text-green-700" scope="col">
              Pass
            </th>
            <th className="pb-2 text-right font-medium text-red-700" scope="col">
              Fail
            </th>
            <th className="pb-2 text-right font-medium text-gray-500" scope="col">
              Skip
            </th>
            <th className="pb-2 text-right font-medium text-gray-600" scope="col">
              Total
            </th>
            <th className="pb-2 text-right font-medium text-gray-600" scope="col">
              Rate
            </th>
          </tr>
        </thead>
        <tbody>
          {results.map((result) => {
            const total = result.passCount + result.failCount + result.skipCount;
            const passRate = total > 0 ? (result.passCount / total) * 100 : 0;
            const hasFailures = result.failCount > 0;

            return (
              <tr
                key={result.domain}
                className={`border-b border-gray-50 ${hasFailures ? 'bg-red-50/50' : ''}`}
              >
                <td className="py-2 font-mono text-gray-800">
                  {result.domain}
                </td>
                <td className="py-2 text-right text-green-700 font-medium">
                  {result.passCount}
                </td>
                <td className="py-2 text-right text-red-700 font-medium">
                  {result.failCount > 0 ? result.failCount : '—'}
                </td>
                <td className="py-2 text-right text-gray-400">
                  {result.skipCount > 0 ? result.skipCount : '—'}
                </td>
                <td className="py-2 text-right text-gray-600">
                  {total}
                </td>
                <td className="py-2 text-right">
                  <span
                    className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ${
                      passRate >= 95
                        ? 'bg-green-100 text-green-800'
                        : passRate >= 70
                          ? 'bg-yellow-100 text-yellow-800'
                          : 'bg-red-100 text-red-800'
                    }`}
                  >
                    {passRate.toFixed(0)}%
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default TestResultsDomainGrid;
