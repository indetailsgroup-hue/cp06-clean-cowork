// src/features/ai-assistant-autonomy-ladder/components/AutonomyPolicyEditor.tsx
// Scoped autonomy-policy editor. A react-hook-form + zodResolver(policySchema)
// form sets a tier for an action_type at global / role / site scope (scope_ref is
// shown only for role/site). On submit it calls useSetAutonomyPolicy().setPolicy
// (set_autonomy_policy). BEFORE the RPC it client-side blocks a tier above the
// selected action type's max_allowed_tier — looked up from useActionRegistry()
// data and compared via tierRank — mirroring the server-side ceiling check; the
// server 42501 (permission) / check_violation surfaces as a NON-RETRYABLE inline
// warning. The existing policies for the selected action are listed (with their
// PolicyScopeBadge) and can be retired via useSetAutonomyPolicy().retirePolicy.
// Validates: Requirements 1.1, 2.1, 2.3, 8.5

import { useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useActionRegistry } from '../hooks/useActionRegistry';
import { useAutonomyPolicies } from '../hooks/useAutonomyPolicies';
import { useSetAutonomyPolicy } from '../hooks/useSetAutonomyPolicy';
import { isAutonomyRpcError } from '../hooks/autonomyErrors';
import { policySchema, type PolicyFormInput } from '../schemas/policySchema';
import { tierRank, type AutonomyTier } from '../utils/ladder';
import type { AutonomyPolicy, PolicyScope } from '../types/autonomy';
import { PolicyScopeBadge } from './PolicyScopeBadge';

// ===== Display constants =====

const TIER_LABELS: Record<AutonomyTier, string> = {
  L0_advisory: 'ให้คำแนะนำ (L0 Advisory)',
  L1_propose: 'เสนอร่าง (L1 Propose)',
  L2_auto_within_guardrail: 'อัตโนมัติภายใต้การ์ดเรล (L2 Auto)',
  L3_auto_with_notify: 'อัตโนมัติพร้อมแจ้งเตือน (L3 Auto+Notify)',
};

const TIER_OPTIONS: AutonomyTier[] = [
  'L0_advisory',
  'L1_propose',
  'L2_auto_within_guardrail',
  'L3_auto_with_notify',
];

const SCOPE_OPTIONS: { value: PolicyScope; label: string }[] = [
  { value: 'global', label: 'ทั่วทั้งระบบ (Global)' },
  { value: 'role', label: 'ตามบทบาท (Role)' },
  { value: 'site', label: 'ตามสาขา (Site)' },
];

// ===== Error classification (mirrors the predictive-ordering orderingErrors pattern) =====

type Feedback =
  | { kind: 'blocked'; message: string }
  | { kind: 'retryable'; message: string };

function classifyError(error: unknown): Feedback {
  if (isAutonomyRpcError(error) && error.nonRetryable) {
    const isPermission = error.code === '42501';
    return {
      kind: 'blocked',
      message: isPermission
        ? 'ไม่มีสิทธิ์กำหนดนโยบายสำหรับขอบเขตนี้ — ต้องเป็น governance ทั่วทั้งระบบ หรือ branch_manager ของสาขานั้น'
        : 'ข้อมูลไม่ผ่านการตรวจสอบ — ระดับอัตโนมัติต้องไม่เกินเพดานของประเภทการกระทำ และรหัสสาขาต้องใช้งานอยู่',
    };
  }
  const message =
    error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการบันทึกนโยบาย';
  return { kind: 'retryable', message };
}

function formatDateTime(isoString: string | null): string {
  if (!isoString) return '—';
  try {
    return new Date(isoString).toLocaleString('th-TH', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return isoString;
  }
}

// ===== Sub-component: existing policies for the selected action =====

interface ExistingPoliciesProps {
  actionType: string;
}

function ExistingPolicies({ actionType }: ExistingPoliciesProps) {
  const { retirePolicy } = useSetAutonomyPolicy();
  const { data, isLoading, isError, error } = useAutonomyPolicies(actionType, {
    enabled: actionType !== '',
  });
  const policies = data ?? [];

  function isOpen(policy: AutonomyPolicy): boolean {
    return policy.effective_to === null;
  }

  if (actionType === '') {
    return null;
  }

  return (
    <div className="mt-6 border-t border-stone-100 pt-5">
      <h3 className="mb-3 text-sm font-bold text-stone-800">
        นโยบายปัจจุบันของการกระทำนี้ (Existing Policies)
      </h3>

      {isLoading && (
        <div className="py-4 text-center text-sm text-stone-500" aria-live="polite">
          กำลังโหลดนโยบาย...
        </div>
      )}

      {isError && (
        <div className="py-4 text-center text-sm text-red-600" role="alert">
          เกิดข้อผิดพลาด: {error?.message ?? 'ไม่สามารถโหลดนโยบายได้'}
        </div>
      )}

      {!isLoading && !isError && (
        <>
          {policies.length === 0 ? (
            <div className="py-4 text-center text-sm text-stone-500">
              ยังไม่มีนโยบายสำหรับการกระทำนี้
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {policies.map((policy) => {
                const open = isOpen(policy);
                const retireBusy =
                  retirePolicy.isPending &&
                  retirePolicy.variables?.policy_id === policy.id;
                return (
                  <li
                    key={policy.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-100 bg-stone-50/60 px-4 py-3"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
                      <PolicyScopeBadge scope={policy.scope} scopeRef={policy.scope_ref} />
                      <span className="font-medium text-stone-800">
                        {TIER_LABELS[policy.tier]}
                      </span>
                      <span aria-hidden="true" className="text-stone-300">
                        ·
                      </span>
                      <span>
                        ใช้งาน {formatDateTime(policy.effective_from)} →{' '}
                        {open ? 'ปัจจุบัน' : formatDateTime(policy.effective_to)}
                      </span>
                    </div>
                    {open && (
                      <button
                        type="button"
                        onClick={() => retirePolicy.mutate({ policy_id: policy.id })}
                        disabled={retireBusy}
                        aria-disabled={retireBusy}
                        aria-label={`ยกเลิกนโยบาย ${TIER_LABELS[policy.tier]}`}
                        className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {retireBusy ? 'กำลังยกเลิก...' : 'ยกเลิก (Retire)'}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {retirePolicy.isError && (
            <div role="alert" className="mt-3 text-xs text-red-600">
              {classifyError(retirePolicy.error).message}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ===== Main component =====

export function AutonomyPolicyEditor() {
  const registry = useActionRegistry();
  const { setPolicy } = useSetAutonomyPolicy();
  const registryEntries = useMemo(() => registry.data ?? [], [registry.data]);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<PolicyFormInput>({
    resolver: zodResolver(policySchema),
    defaultValues: {
      action_type: '',
      scope: 'global',
      scope_ref: '',
      tier: 'L0_advisory',
    },
  });

  const selectedActionType = watch('action_type');
  const selectedScope = watch('scope');

  // The registry ceiling for the selected action type (used for the client-side
  // ceiling block; Req 2.3). Undefined until an action type is chosen / loaded.
  const selectedEntry = useMemo(
    () => registryEntries.find((e) => e.action_type === selectedActionType),
    [registryEntries, selectedActionType],
  );

  const onSubmit = handleSubmit(async (values) => {
    clearErrors('root.serverError');

    // Client-side ceiling block (mirrors set_autonomy_policy's server check; Req 2.3):
    // look up the selected action type's max_allowed_tier from the registry and
    // reject a chosen tier that outranks it via tierRank, before calling the RPC.
    const ceilingEntry = registryEntries.find(
      (e) => e.action_type === values.action_type,
    );
    if (
      ceilingEntry &&
      tierRank(values.tier) > tierRank(ceilingEntry.max_allowed_tier)
    ) {
      setError('tier', {
        type: 'ceiling',
        message: `ระดับนี้เกินเพดานของประเภทการกระทำ (สูงสุด ${TIER_LABELS[ceilingEntry.max_allowed_tier]})`,
      });
      return;
    }

    try {
      // A global policy carries no scope_ref; normalise the empty string to null
      // so the schema's global ⇒ no-ref refinement holds.
      await setPolicy.mutateAsync({
        ...values,
        scope_ref: values.scope === 'global' ? null : values.scope_ref,
      });
      reset({
        action_type: values.action_type,
        scope: 'global',
        scope_ref: '',
        tier: 'L0_advisory',
      });
    } catch (error) {
      const feedback = classifyError(error);
      setError('root.serverError', {
        type: feedback.kind,
        message: feedback.message,
      });
    }
  });

  const rootError = errors.root?.serverError;
  const busy = isSubmitting || setPolicy.isPending;
  const showScopeRef = selectedScope === 'role' || selectedScope === 'site';

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <div className="mb-5">
        <h2 className="text-lg font-bold text-stone-800">
          ตัวกำหนดนโยบายอัตโนมัติ (Autonomy Policy Editor)
        </h2>
        <p className="mt-1 text-sm text-stone-500">
          กำหนดระดับอัตโนมัติของประเภทการกระทำตามขอบเขต (ทั่วทั้งระบบ / บทบาท / สาขา)
          โดยระบบจะไม่อนุญาตให้ระดับเกินเพดานที่ลงทะเบียนไว้
        </p>
      </div>

      <form
        onSubmit={onSubmit}
        noValidate
        aria-label="กำหนดนโยบายอัตโนมัติ (Set autonomy policy)"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* action_type (populated from the registry) */}
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label htmlFor="policy-action-type" className="text-xs font-medium text-stone-700">
              ประเภทการกระทำ (Action Type)
            </label>
            <select
              id="policy-action-type"
              aria-invalid={errors.action_type ? 'true' : 'false'}
              aria-describedby={
                errors.action_type ? 'policy-action-type-error' : undefined
              }
              {...register('action_type')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            >
              <option value="">— เลือกประเภทการกระทำ —</option>
              {registryEntries.map((entry) => (
                <option key={entry.id} value={entry.action_type}>
                  {entry.action_type} ({TIER_LABELS[entry.max_allowed_tier]} สูงสุด)
                </option>
              ))}
            </select>
            {errors.action_type && (
              <p id="policy-action-type-error" role="alert" className="text-xs text-red-600">
                {errors.action_type.message}
              </p>
            )}
            {selectedEntry && (
              <p className="text-xs text-stone-500">
                เพดานของการกระทำนี้: {TIER_LABELS[selectedEntry.max_allowed_tier]}
                {selectedEntry.r02_bound && ' · ผูก R-02 (ล็อก L0/L1)'}
              </p>
            )}
          </div>

          {/* scope */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="policy-scope" className="text-xs font-medium text-stone-700">
              ขอบเขต (Scope)
            </label>
            <select
              id="policy-scope"
              aria-invalid={errors.scope ? 'true' : 'false'}
              aria-describedby={errors.scope ? 'policy-scope-error' : undefined}
              {...register('scope')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            >
              {SCOPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {errors.scope && (
              <p id="policy-scope-error" role="alert" className="text-xs text-red-600">
                {errors.scope.message}
              </p>
            )}
          </div>

          {/* scope_ref (only for role / site) */}
          {showScopeRef && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="policy-scope-ref" className="text-xs font-medium text-stone-700">
                {selectedScope === 'site'
                  ? 'รหัสสาขา (Site Code)'
                  : 'ชื่อบทบาท (Role)'}
              </label>
              <input
                id="policy-scope-ref"
                type="text"
                placeholder={selectedScope === 'site' ? 'BKK-SILOM-01' : 'branch_manager'}
                aria-invalid={errors.scope_ref ? 'true' : 'false'}
                aria-describedby={errors.scope_ref ? 'policy-scope-ref-error' : undefined}
                {...register('scope_ref')}
                className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 font-mono text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
              />
              {errors.scope_ref && (
                <p id="policy-scope-ref-error" role="alert" className="text-xs text-red-600">
                  {errors.scope_ref.message}
                </p>
              )}
            </div>
          )}

          {/* tier */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="policy-tier" className="text-xs font-medium text-stone-700">
              ระดับอัตโนมัติ (Tier)
            </label>
            <select
              id="policy-tier"
              aria-invalid={errors.tier ? 'true' : 'false'}
              aria-describedby={errors.tier ? 'policy-tier-error' : undefined}
              {...register('tier')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            >
              {TIER_OPTIONS.map((tier) => (
                <option key={tier} value={tier}>
                  {TIER_LABELS[tier]}
                </option>
              ))}
            </select>
            {errors.tier && (
              <p id="policy-tier-error" role="alert" className="text-xs text-red-600">
                {errors.tier.message}
              </p>
            )}
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="submit"
            disabled={busy}
            aria-disabled={busy}
            className="rounded-xl bg-[#2D5A27] px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#234a1f] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? 'กำลังบันทึก...' : 'บันทึกนโยบาย'}
          </button>
        </div>

        {/* Non-retryable permission / validation warning. */}
        {rootError?.type === 'blocked' && (
          <div
            role="alert"
            aria-live="assertive"
            className="mt-4 flex flex-col gap-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
          >
            <span className="font-semibold">ไม่สามารถบันทึกนโยบายได้</span>
            <span>{rootError.message}</span>
            <span className="text-xs text-amber-600">
              การกระทำนี้ถูกปฏิเสธตามนโยบายและจะไม่ลองใหม่อัตโนมัติ
            </span>
          </div>
        )}

        {rootError?.type === 'retryable' && (
          <div
            role="alert"
            aria-live="assertive"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
          >
            {rootError.message}
          </div>
        )}
      </form>

      {selectedActionType !== '' && <ExistingPolicies actionType={selectedActionType} />}
    </div>
  );
}
