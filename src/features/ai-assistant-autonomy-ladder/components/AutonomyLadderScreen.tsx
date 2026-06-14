// src/features/ai-assistant-autonomy-ladder/components/AutonomyLadderScreen.tsx
// Top-level composition for the AI Assistant Autonomy Ladder + Guardrail module.
// Wires the sections in operator-review order: the KPI panel (incl. the zero-r02_bound
// safety invariant), the action type registry, the scoped policy editor, the
// append-only autonomous action log, and the escalation queue. Each section is an
// already-built, RLS-scoped component reading the SECURITY INVOKER read RPCs / writing
// through the SECURITY DEFINER mutation RPCs; this screen only arranges them.
// Validates: Requirements 5.4, 9.1, 10.1, 10.2, 11.2

import { ActionRegistryTable } from './ActionRegistryTable';
import { AutonomyPolicyEditor } from './AutonomyPolicyEditor';
import { AutonomousActionList } from './AutonomousActionList';
import { AutonomyKpiPanel } from './AutonomyKpiPanel';
import { EscalationQueue } from './EscalationQueue';

interface AutonomyLadderScreenProps {
  /**
   * Optional site_code to scope every section to a single site. When omitted the
   * sections show everything the caller may see under RLS.
   */
  siteCode?: string;
}

export function AutonomyLadderScreen({ siteCode }: AutonomyLadderScreenProps) {
  // Build per-section filters from the optional site scope. The hooks treat an unset
  // dimension as unconstrained, so an absent siteCode shows all permitted rows.
  const siteFilter = siteCode ? { site_code: siteCode } : undefined;

  return (
    <div className="min-h-screen bg-stone-50">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
        {/* Header */}
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold text-stone-900">
            ระดับอัตโนมัติ AI + Guardrail (AI Autonomy Ladder)
          </h1>
          <p className="text-sm text-stone-500">
            กำหนดและกำกับระดับอัตโนมัติของการกระทำ AI ตามระดับความเสี่ยง — การกระทำเสี่ยงสูงและ
            ผูก R-02 จะถูกล็อกที่ระดับ L0/L1 และมีมนุษย์กำกับเสมอ ทุกการดำเนินการถูกบันทึกแบบ
            ผนวกอย่างเดียว (append-only)
          </p>
        </header>

        {/* 1. KPIs (incl. the zero-r02_bound safety invariant) */}
        <AutonomyKpiPanel filters={siteFilter} />

        {/* 2. Action type registry (risk_class, ceiling, r02_bound) */}
        <ActionRegistryTable />

        {/* 3. Scoped autonomy policy editor */}
        <AutonomyPolicyEditor />

        {/* 4. Append-only autonomous action log */}
        <AutonomousActionList filters={siteFilter} />

        {/* 5. Escalation queue (open by default) */}
        <EscalationQueue filters={siteFilter} />
      </div>
    </div>
  );
}
