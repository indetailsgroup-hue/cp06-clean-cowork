// src/features/ai-assistant-autonomy-ladder/components/PolicyScopeBadge.tsx
// Presentational scope badge for an autonomy policy: renders the policy scope
// (global / role / site) consistently, appending the scope_ref (the role name or
// site_code) for role/site scopes. A global policy carries no scope_ref and shows
// only the scope label. Mirrors the autonomy_policy.scope / scope_ref shape.
// Validates: Requirements 2.1

import type { PolicyScope } from '../types/autonomy';

interface PolicyScopeBadgeProps {
  /** The policy scope (global | role | site). */
  scope: PolicyScope;
  /** The role name (role) or site_code (site); null/absent for global. */
  scopeRef?: string | null;
  className?: string;
}

// Thai label (English in parentheses) per scope, kept consistent across the editor.
const SCOPE_LABELS: Record<PolicyScope, string> = {
  global: 'ทั่วทั้งระบบ (Global)',
  role: 'ตามบทบาท (Role)',
  site: 'ตามสาขา (Site)',
};

// A muted palette per scope so the three scopes are visually distinguishable.
const SCOPE_STYLES: Record<PolicyScope, string> = {
  global: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  role: 'bg-blue-50 text-blue-700 border-blue-200',
  site: 'bg-[#2D5A27]/10 text-[#2D5A27] border-[#2D5A27]/20',
};

/**
 * Renders a small inline badge describing a policy's scope. For a role/site scope
 * the scope_ref is shown after the label (e.g. "ตามสาขา (Site) · BKK-SILOM-01"); a
 * global scope shows the label alone (Req 2.1).
 */
export function PolicyScopeBadge({
  scope,
  scopeRef,
  className,
}: PolicyScopeBadgeProps) {
  const hasRef = scope !== 'global' && scopeRef != null && scopeRef !== '';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${SCOPE_STYLES[scope]} ${
        className ?? ''
      }`}
    >
      <span>{SCOPE_LABELS[scope]}</span>
      {hasRef && (
        <>
          <span aria-hidden="true" className="opacity-50">
            ·
          </span>
          <span className="font-mono">{scopeRef}</span>
        </>
      )}
    </span>
  );
}
