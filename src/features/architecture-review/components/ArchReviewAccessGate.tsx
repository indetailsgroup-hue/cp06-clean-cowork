// src/features/architecture-review/components/ArchReviewAccessGate.tsx
// Role-based access gate for the Architecture Review Dashboard.
// Checks user JWT claims and renders appropriate view based on access level.
// Handles session expiry with 30s re-evaluation polling.

import { useEffect, useState, useCallback, type ReactNode } from 'react';
import {
  determineAccessLevel,
  getVisibleModules,
  isSessionExpired,
  type AccessLevel,
  type DashboardModule,
} from '../computations/accessControl';
import { HEALTH_POLLING_INTERVAL_MS } from '../constants';

// ===== Types =====

export interface ArchReviewAccessGateProps {
  /**
   * User roles from JWT app_metadata.roles.
   * In production, sourced from the auth session.
   */
  roles: string[];
  /**
   * Token expiration timestamp (ISO 8601 string or Unix timestamp string).
   * Used for session expiry detection with 30s re-evaluation buffer.
   * If not provided, session expiry checks are skipped.
   */
  tokenExpiresAt?: string | null;
  /**
   * Callback invoked when session expires or access is denied
   * and navigation to auth page is needed.
   */
  onSessionExpired?: () => void;
  /**
   * Render prop for full access — receives all visible modules.
   */
  children: (context: ArchReviewAccessContext) => ReactNode;
}

export interface ArchReviewAccessContext {
  accessLevel: AccessLevel;
  visibleModules: DashboardModule[];
}

// ===== Session Expiry Check Interval (30s) =====

const SESSION_CHECK_INTERVAL_MS = HEALTH_POLLING_INTERVAL_MS; // 30_000ms

// ===== Component =====

/**
 * ArchReviewAccessGate — wraps the dashboard content with role-based access control.
 *
 * Behavior per Requirements 11.1–11.5:
 * - 'full' access → renders children with all dashboard modules
 * - 'limited' access → renders children with only franchiseCompliance + layerHealth
 * - 'denied' → renders access denied message
 *
 * Session expiry:
 * - Checks every 30s if token has expired (with 30s buffer)
 * - On expiry: calls onSessionExpired callback for redirect to auth
 */
export function ArchReviewAccessGate({
  roles,
  tokenExpiresAt,
  onSessionExpired,
  children,
}: ArchReviewAccessGateProps) {
  const [sessionExpired, setSessionExpired] = useState(false);

  // Compute access level from roles
  const accessLevel = determineAccessLevel(roles);
  const visibleModules = getVisibleModules(accessLevel);

  // Session expiry polling — every 30s per Requirement 11.4
  const checkSessionExpiry = useCallback(() => {
    if (!tokenExpiresAt) return false;
    return isSessionExpired(tokenExpiresAt);
  }, [tokenExpiresAt]);

  useEffect(() => {
    // Initial check
    if (checkSessionExpiry()) {
      setSessionExpired(true);
      onSessionExpired?.();
      return;
    }

    // Set up interval for periodic session checks
    const timer = setInterval(() => {
      if (checkSessionExpiry()) {
        setSessionExpired(true);
        onSessionExpired?.();
      }
    }, SESSION_CHECK_INTERVAL_MS);

    return () => {
      clearInterval(timer);
    };
  }, [checkSessionExpiry, onSessionExpired]);

  // Session expired — redirect to auth
  if (sessionExpired) {
    return (
      <div
        className="flex items-center justify-center h-64"
        role="alert"
        aria-live="assertive"
      >
        <div className="text-center space-y-2">
          <p className="text-gray-600 font-medium">Session expired</p>
          <p className="text-sm text-gray-400">
            Redirecting to authentication…
          </p>
        </div>
      </div>
    );
  }

  // Access denied — Requirement 11.1, 11.5
  if (accessLevel === 'denied') {
    return (
      <div
        className="flex items-center justify-center h-64"
        role="alert"
        aria-live="polite"
      >
        <div className="text-center space-y-2">
          <p className="text-gray-600 font-medium">Access Denied</p>
          <p className="text-sm text-gray-400">
            You do not have the required role to view the Architecture Review Dashboard.
          </p>
        </div>
      </div>
    );
  }

  // Render children with access context
  return <>{children({ accessLevel, visibleModules })}</>;
}

export default ArchReviewAccessGate;
