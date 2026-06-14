// src/features/ai-assistant-autonomy-ladder/components/ActionRegistryTable.tsx
// RLS-scoped view of the AI-action type registry. Reads useActionRegistry()
// (get_action_registry, SECURITY INVOKER) and renders one row per registered
// action_type showing its risk_class (badge), max_allowed_tier ceiling, r02_bound
// (lock badge when true), and description. Includes an inline register/update form
// (react-hook-form + zodResolver(actionTypeSchema) + useUpsertActionType): the Zod
// refinements client-side block an above-ceiling max_allowed_tier (non-low ⇒ ≤ L1)
// and an r02_bound action that is not high, mirroring the DB check constraints; the
// server 42501 (permission) / check_violation surfaces as a NON-RETRYABLE inline
// warning.
// Validates: Requirements 1.1, 2.1, 8.5

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useActionRegistry } from '../hooks/useActionRegistry';
import { useUpsertActionType } from '../hooks/useUpsertActionType';
import { isAutonomyRpcError } from '../hooks/autonomyErrors';
import {
  actionTypeSchema,
  type ActionTypeFormInput,
} from '../schemas/actionTypeSchema';
import type {
  ActionTypeRegistryEntry,
  AutonomyTier,
  RiskClass,
} from '../types/autonomy';

// ===== Display constants =====

// Thai label (English in parentheses) for each autonomy tier.
const TIER_LABELS: Record<AutonomyTier, string> = {
  L0_advisory: 'ให้คำแนะนำ (L0 Advisory)',
  L1_propose: 'เสนอร่าง (L1 Propose)',
  L2_auto_within_guardrail: 'อัตโนมัติภายใต้การ์ดเรล (L2 Auto)',
  L3_auto_with_notify: 'อัตโนมัติพร้อมแจ้งเตือน (L3 Auto+Notify)',
};

const RISK_LABELS: Record<RiskClass, string> = {
  low: 'ต่ำ (Low)',
  medium: 'ปานกลาง (Medium)',
  high: 'สูง (High)',
};

const RISK_BADGE_STYLES: Record<RiskClass, string> = {
  low: 'bg-green-50 text-green-700 border-green-200',
  medium: 'bg-amber-50 text-amber-700 border-amber-200',
  high: 'bg-red-50 text-red-700 border-red-200',
};

const TIER_OPTIONS: AutonomyTier[] = [
  'L0_advisory',
  'L1_propose',
  'L2_auto_within_guardrail',
  'L3_auto_with_notify',
];

const RISK_OPTIONS: RiskClass[] = ['low', 'medium', 'high'];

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
        ? 'ไม่มีสิทธิ์จัดการทะเบียนการกระทำ — ต้องเป็น admin หรือ operations (governance)'
        : 'ข้อมูลไม่ผ่านการตรวจสอบ — เพดานอัตโนมัติต้องไม่เกินระดับความเสี่ยง และการกระทำที่ผูก R-02 ต้องเป็นความเสี่ยงสูง',
    };
  }
  const message =
    error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการบันทึกทะเบียนการกระทำ';
  return { kind: 'retryable', message };
}

// ===== Sub-component: register / update form =====

function RegisterActionTypeForm() {
  const upsert = useUpsertActionType();

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ActionTypeFormInput>({
    resolver: zodResolver(actionTypeSchema),
    defaultValues: {
      action_type: '',
      risk_class: 'low',
      max_allowed_tier: 'L0_advisory',
      r02_bound: false,
      description: '',
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      await upsert.mutateAsync(values);
      reset();
    } catch (error) {
      const feedback = classifyError(error);
      setError('root.serverError', {
        type: feedback.kind,
        message: feedback.message,
      });
    }
  });

  const rootError = errors.root?.serverError;
  const busy = isSubmitting || upsert.isPending;

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      aria-label="ลงทะเบียน / แก้ไขประเภทการกระทำ (Register or update action type)"
      className="mb-6 rounded-2xl border border-stone-100 bg-stone-50/60 p-4"
    >
      <h3 className="mb-3 text-sm font-bold text-stone-800">
        ลงทะเบียน / แก้ไขประเภทการกระทำ
      </h3>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {/* action_type */}
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label htmlFor="registry-action-type" className="text-xs font-medium text-stone-700">
            ประเภทการกระทำ (Action Type)
          </label>
          <input
            id="registry-action-type"
            type="text"
            placeholder="submit_purchase_order"
            aria-invalid={errors.action_type ? 'true' : 'false'}
            aria-describedby={errors.action_type ? 'registry-action-type-error' : undefined}
            {...register('action_type')}
            className="rounded-xl border border-stone-200 bg-white p-2.5 font-mono text-sm outline-none focus:border-[#2D5A27] focus:ring-2 focus:ring-[#2D5A27]/20"
          />
          {errors.action_type && (
            <p id="registry-action-type-error" role="alert" className="text-xs text-red-600">
              {errors.action_type.message}
            </p>
          )}
        </div>

        {/* risk_class */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="registry-risk-class" className="text-xs font-medium text-stone-700">
            ระดับความเสี่ยง (Risk Class)
          </label>
          <select
            id="registry-risk-class"
            aria-invalid={errors.risk_class ? 'true' : 'false'}
            aria-describedby={errors.risk_class ? 'registry-risk-class-error' : undefined}
            {...register('risk_class')}
            className="rounded-xl border border-stone-200 bg-white p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:ring-2 focus:ring-[#2D5A27]/20"
          >
            {RISK_OPTIONS.map((risk) => (
              <option key={risk} value={risk}>
                {RISK_LABELS[risk]}
              </option>
            ))}
          </select>
          {errors.risk_class && (
            <p id="registry-risk-class-error" role="alert" className="text-xs text-red-600">
              {errors.risk_class.message}
            </p>
          )}
        </div>

        {/* max_allowed_tier */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="registry-max-tier" className="text-xs font-medium text-stone-700">
            เพดานอัตโนมัติ (Max Allowed Tier)
          </label>
          <select
            id="registry-max-tier"
            aria-invalid={errors.max_allowed_tier ? 'true' : 'false'}
            aria-describedby={
              errors.max_allowed_tier ? 'registry-max-tier-error' : undefined
            }
            {...register('max_allowed_tier')}
            className="rounded-xl border border-stone-200 bg-white p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:ring-2 focus:ring-[#2D5A27]/20"
          >
            {TIER_OPTIONS.map((tier) => (
              <option key={tier} value={tier}>
                {TIER_LABELS[tier]}
              </option>
            ))}
          </select>
          {errors.max_allowed_tier && (
            <p id="registry-max-tier-error" role="alert" className="text-xs text-red-600">
              {errors.max_allowed_tier.message}
            </p>
          )}
        </div>

        {/* r02_bound */}
        <div className="flex items-center gap-2 sm:col-span-2">
          <input
            id="registry-r02-bound"
            type="checkbox"
            {...register('r02_bound')}
            className="h-4 w-4 rounded border-stone-300 text-[#2D5A27] focus:ring-2 focus:ring-[#2D5A27]/20"
          />
          <label htmlFor="registry-r02-bound" className="text-xs font-medium text-stone-700">
            ผูกกับเกต R-02 / HACCP (r02_bound — บังคับความเสี่ยงสูง, ล็อกที่ L0/L1)
          </label>
        </div>

        {/* description */}
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label htmlFor="registry-description" className="text-xs font-medium text-stone-700">
            คำอธิบาย (Description)
          </label>
          <input
            id="registry-description"
            type="text"
            placeholder="ส่งใบสั่งซื้ออัตโนมัติเมื่ออยู่ในเกณฑ์ par"
            aria-invalid={errors.description ? 'true' : 'false'}
            aria-describedby={errors.description ? 'registry-description-error' : undefined}
            {...register('description')}
            className="rounded-xl border border-stone-200 bg-white p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:ring-2 focus:ring-[#2D5A27]/20"
          />
          {errors.description && (
            <p id="registry-description-error" role="alert" className="text-xs text-red-600">
              {errors.description.message}
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 flex justify-end">
        <button
          type="submit"
          disabled={busy}
          aria-disabled={busy}
          className="rounded-xl bg-[#2D5A27] px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#234a1f] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? 'กำลังบันทึก...' : 'บันทึกประเภทการกระทำ'}
        </button>
      </div>

      {/* Non-retryable permission / validation warning. */}
      {rootError?.type === 'blocked' && (
        <div
          role="alert"
          aria-live="assertive"
          className="mt-4 flex flex-col gap-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          <span className="font-semibold">ไม่สามารถบันทึกได้</span>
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
  );
}

// ===== Sub-component: a single registry row =====

function RegistryRow({ entry }: { entry: ActionTypeRegistryEntry }) {
  return (
    <tr className="border-b border-stone-100 transition-colors hover:bg-stone-50">
      <td className="py-3 pr-4 font-mono text-xs text-stone-700">{entry.action_type}</td>
      <td className="py-3 pr-4">
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${RISK_BADGE_STYLES[entry.risk_class]}`}
        >
          {RISK_LABELS[entry.risk_class]}
        </span>
      </td>
      <td className="py-3 pr-4 text-xs text-stone-700">{TIER_LABELS[entry.max_allowed_tier]}</td>
      <td className="py-3 pr-4">
        {entry.r02_bound ? (
          <span
            className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700"
            aria-label="ผูกกับเกต R-02 (ล็อกที่ L0/L1)"
          >
            <span aria-hidden="true">🔒</span>
            R-02
          </span>
        ) : (
          <span className="text-xs text-stone-400" aria-label="ไม่ผูกกับ R-02">
            —
          </span>
        )}
      </td>
      <td className="py-3 text-xs text-stone-600">{entry.description}</td>
    </tr>
  );
}

// ===== Main component =====

export function ActionRegistryTable() {
  const { data, isLoading, isError, error } = useActionRegistry();
  const entries = data ?? [];

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <h2 className="mb-4 text-lg font-bold text-stone-800">
        ทะเบียนประเภทการกระทำ (Action Type Registry)
      </h2>

      <RegisterActionTypeForm />

      {isLoading && (
        <div className="py-8 text-center text-stone-500" aria-live="polite">
          กำลังโหลดข้อมูล...
        </div>
      )}

      {isError && (
        <div className="py-8 text-center text-red-600" role="alert">
          เกิดข้อผิดพลาด: {error?.message ?? 'ไม่สามารถโหลดทะเบียนได้'}
        </div>
      )}

      {!isLoading && !isError && (
        <>
          {entries.length === 0 ? (
            <div className="py-8 text-center text-stone-500">
              ยังไม่มีประเภทการกระทำที่ลงทะเบียน
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" aria-label="ตารางทะเบียนประเภทการกระทำ">
                <thead>
                  <tr className="border-b border-stone-200 text-left text-stone-600">
                    <th className="pb-3 pr-4 font-medium">ประเภทการกระทำ</th>
                    <th className="pb-3 pr-4 font-medium">ความเสี่ยง</th>
                    <th className="pb-3 pr-4 font-medium">เพดานอัตโนมัติ</th>
                    <th className="pb-3 pr-4 font-medium">R-02</th>
                    <th className="pb-3 font-medium">คำอธิบาย</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => (
                    <RegistryRow key={entry.id} entry={entry} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
