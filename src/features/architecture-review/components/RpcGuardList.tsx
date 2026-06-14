// src/features/architecture-review/components/RpcGuardList.tsx
// Displays a list of security definer RPC functions with guard status and referenced claims.

import type { RpcCoverage } from '../types';

interface RpcGuardListProps {
  rpcs: RpcCoverage[];
}

/**
 * RpcGuardList — renders each security definer function showing:
 * - Guard status (guarded/unguarded)
 * - Referenced JWT claim paths
 */
export function RpcGuardList({ rpcs }: RpcGuardListProps) {
  if (rpcs.length === 0) {
    return (
      <div className="rounded-md border border-gray-200 p-4 text-center text-sm text-gray-500">
        No unguarded RPC functions found — all security definer functions have role guards.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {rpcs.map((rpc) => (
        <div
          key={rpc.functionName}
          className={`rounded-md border px-3 py-2 ${
            rpc.hasRoleGuard
              ? 'border-green-200 bg-green-50'
              : 'border-red-200 bg-red-50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs text-gray-800">
              {rpc.functionName}
            </span>
            <span
              className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ${
                rpc.hasRoleGuard
                  ? 'bg-green-100 text-green-800'
                  : 'bg-red-100 text-red-800'
              }`}
            >
              {rpc.hasRoleGuard ? 'Guarded' : 'Unguarded'}
            </span>
          </div>

          {rpc.referencedClaims.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {rpc.referencedClaims.map((claim) => (
                <span
                  key={claim}
                  className="inline-block rounded bg-blue-100 px-1.5 py-0.5 text-xs text-blue-700"
                >
                  {claim}
                </span>
              ))}
            </div>
          )}

          {!rpc.hasRoleGuard && rpc.referencedClaims.length === 0 && (
            <p className="mt-1 text-xs text-red-600">
              No canonical claim path references detected in function body.
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

export default RpcGuardList;
