// src/features/architecture-review/components/MigrationDriftIndicator.tsx
// Displays migration environment drift status comparing local/staging/production.
// Flags environments that are missing migrations applied to higher environments.

import type { MigrationEnvironmentStatus } from '../types';

// ===== Types =====

interface MigrationDriftIndicatorProps {
  migrations: MigrationEnvironmentStatus[];
}

// ===== Helpers =====

function getEnvironmentLabel(env: 'local' | 'staging' | 'production'): string {
  switch (env) {
    case 'local':
      return 'Local';
    case 'staging':
      return 'Staging';
    case 'production':
      return 'Production';
  }
}

function getEnvironmentOrder(env: 'local' | 'staging' | 'production'): number {
  switch (env) {
    case 'production':
      return 0;
    case 'staging':
      return 1;
    case 'local':
      return 2;
  }
}

// ===== Component =====

/**
 * MigrationDriftIndicator — shows environment comparison for migrations.
 * Displays each environment with drift status and lists missing migrations
 * when drift is detected. Environments ordered: production > staging > local.
 */
export function MigrationDriftIndicator({ migrations }: MigrationDriftIndicatorProps) {
  if (migrations.length === 0) {
    return (
      <div className="py-4 text-center text-xs text-gray-400">
        No migration status data available.
      </div>
    );
  }

  // Sort by precedence: production → staging → local
  const sorted = [...migrations].sort(
    (a, b) => getEnvironmentOrder(a.environment) - getEnvironmentOrder(b.environment),
  );

  const hasDrift = sorted.some((m) => m.hasDrift);

  return (
    <div className="space-y-2">
      {/* Summary header */}
      <div className="flex items-center gap-2">
        <span
          className={`inline-block h-2 w-2 rounded-full ${hasDrift ? 'bg-yellow-500' : 'bg-green-500'}`}
          aria-hidden="true"
        />
        <span className="text-xs font-medium text-gray-700">
          {hasDrift ? 'Environment drift detected' : 'All environments in sync'}
        </span>
      </div>

      {/* Environment cards */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {sorted.map((envStatus) => (
          <div
            key={envStatus.environment}
            className={`rounded-md border p-2 ${
              envStatus.hasDrift
                ? 'border-yellow-200 bg-yellow-50'
                : 'border-gray-200 bg-gray-50'
            }`}
            role="status"
            aria-label={`${getEnvironmentLabel(envStatus.environment)} migration status`}
          >
            {/* Environment name + applied count */}
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-gray-700">
                {getEnvironmentLabel(envStatus.environment)}
              </span>
              <span className="text-xs text-gray-500">
                {envStatus.appliedMigrations.length} applied
              </span>
            </div>

            {/* Drift indicator */}
            {envStatus.hasDrift ? (
              <div className="mt-1">
                <p className="text-xs text-yellow-700 font-medium">
                  Missing {envStatus.missingFromHigher.length} migration
                  {envStatus.missingFromHigher.length !== 1 ? 's' : ''}:
                </p>
                <ul className="mt-0.5 space-y-0.5">
                  {envStatus.missingFromHigher.slice(0, 5).map((migrationId) => (
                    <li
                      key={migrationId}
                      className="text-xs font-mono text-yellow-600 truncate"
                      title={migrationId}
                    >
                      {migrationId}
                    </li>
                  ))}
                  {envStatus.missingFromHigher.length > 5 && (
                    <li className="text-xs text-yellow-500 italic">
                      +{envStatus.missingFromHigher.length - 5} more
                    </li>
                  )}
                </ul>
              </div>
            ) : (
              <p className="text-xs text-green-600 mt-1">In sync</p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export default MigrationDriftIndicator;
