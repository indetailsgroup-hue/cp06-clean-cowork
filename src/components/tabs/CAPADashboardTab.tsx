import { useEffect, useMemo, useState } from 'react';
import { canManageCapa } from '../../data/accessControl';
import { useLatestRequestGate } from '../../hooks/useLatestRequestGate';
import {
  CAPA_TRANSITION_RESELECT_MESSAGE,
  capaCaseStatuses,
  capaEvidenceTypeSuggestions,
  getCapaCaseStatusLabel,
  getCapaEvidenceTypeLabel,
  getCapaTriggerTypeLabel,
  getNextCapaCaseStatuses,
  isTerminalCapaCaseStatus,
  isCapaCaseStatus,
  resolveCapaTransitionState,
  type CapaCaseStatus,
} from '../../data/capa';
import {
  appendCapaEvidence,
  getCapaTransitionConstraint,
  normalizeCapaBackendError,
  openCapaCase,
  transitionCapaCase,
  updateCapaCaseAssignment,
  type CapaCaseSummary,
  type CapaEvidenceSummary,
} from '../../data/capaBackend';
import {
  buildDispatchCapaOpenFormState,
  formatDateTimeLocalInputValue,
  buildOperationalOverrideCapaOpenFormState,
  getCapaAttentionLabel,
  getCapaAttentionLevel,
  summarizeCapaAttention,
  type CapaOpenFormState,
} from '../../data/capaOrchestration';
import {
  createEmptyCapaDashboardLiveSnapshot,
  createLocalOnlyCapaDashboardBackendSnapshot,
  loadCapaDashboardBackendSnapshot,
  loadCapaDashboardLiveSnapshot,
  signInCapaDashboardSession,
  signOutCapaDashboardSession,
  subscribeToCapaDashboardSessionChanges,
  type CapaDashboardBackendSnapshot,
  type CapaDashboardLiveSnapshot,
  type CapaDispatchTriggerSummary,
  type CapaEnvironmentalTriggerSummary,
  type CapaOperationalOverrideTriggerSummary,
} from '../../data/capaDashboardBackend';

type MessageTone = 'success' | 'danger' | 'neutral' | 'warning' | 'info';

type InlineMessage = {
  tone: MessageTone;
  text: string;
};

type GuidanceCard = {
  title: string;
  emphasis: string;
  detail: string;
  tone: 'neutral' | 'warning' | 'success';
};

type CapaCaseActionDraft = {
  ownerEmployeeCode: string;
  dueAt: string;
  nextStatus: CapaCaseStatus;
  rootCause: string;
  correctiveAction: string;
  preventiveAction: string;
  verificationNotes: string;
  evidenceType: string;
  evidenceUri: string;
  evidenceNote: string;
};

const guidanceCards: readonly GuidanceCard[] = [
  {
    title: 'Shared CAPA queue',
    emphasis: 'environmental checks, dispatch handovers, override requests',
    detail: 'surface นี้รวม CAPA ที่ถูกเปิดแล้วจาก trigger หลายประเภทไว้ใน queue เดียว เพื่อให้ QA/governance ไล่ owner, evidence, และ verification ได้จากหน้าเดียว',
    tone: 'success',
  },
  {
    title: 'Cross-site but RLS-scoped',
    emphasis: 'governance เห็น cross-site, branch manager เห็นเฉพาะ site ที่ claim อนุญาต',
    detail: 'dashboard นี้ไม่ bypass RLS และไม่ข้าม capability เดิมของ `capa.manage`; ถ้า session ไม่มีสิทธิ์จะเห็น queue ตาม scope ที่อ่านได้จริงเท่านั้น',
    tone: 'warning',
  },
  {
    title: 'Manual orchestration first',
    emphasis: 'ยังไม่เปิด owner roster automation หรือ SLA routing',
    detail: 'รอบนี้ปิด gap เรื่อง queue visibility และ shared follow-up workspace ก่อน ส่วน assignment automation, aging analytics, และ alert policy ยังอยู่ใน defer boundary',
    tone: 'neutral',
  },
];

const governanceChecklist: readonly string[] = [
  'ตรวจว่า trigger reference ตรงกับ source row จริง และ site_code ของ case ไม่ drift จาก source row',
  'ถ้าเคสโยง dispatch handover หรือ override request ให้แนบ evidence chain ที่ย้อนกลับไปหา packet ต้นทางได้',
  'verification notes ควรระบุ release/projection, shift, หรือ branch handoff ที่พิสูจน์ได้จริง ไม่ใช้ถ้อยคำกว้างเกินไป',
  'close case เฉพาะเมื่อ containment, corrective, preventive, และ evidence เพียงพอต่อการ audit ย้อนกลับ',
];

const fieldClassName = 'mt-1 w-full rounded-2xl border border-stone-200 bg-white px-3 py-2 text-sm text-stone-700 outline-none transition focus:border-stone-400';
const textAreaClassName = `${fieldClassName} min-h-24 resize-y`;

function createDefaultCapaCaseActionDraft(capaCase: CapaCaseSummary): CapaCaseActionDraft {
  return {
    ownerEmployeeCode: capaCase.ownerEmployeeCode,
    dueAt: formatDateTimeLocalInputValue(capaCase.dueAt),
    nextStatus: isCapaCaseStatus(capaCase.status)
      ? getNextCapaCaseStatuses(capaCase.status)[0] ?? capaCase.status
      : 'open',
    rootCause: capaCase.rootCause ?? '',
    correctiveAction: capaCase.correctiveAction ?? '',
    preventiveAction: capaCase.preventiveAction ?? '',
    verificationNotes: capaCase.verificationNotes ?? '',
    evidenceType: capaEvidenceTypeSuggestions[0],
    evidenceUri: '',
    evidenceNote: '',
  };
}

function formatTimestamp(value: string | null): string {
  if (!value) {
    return 'ยังไม่มีข้อมูล';
  }

  const parsedDate = new Date(value);
  if (Number.isNaN(parsedDate.getTime())) {
    return value;
  }

  return parsedDate.toLocaleString('th-TH', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function formatEnumLabel(value: string | null | undefined): string {
  if (!value) {
    return 'unknown';
  }

  return value.replace(/_/g, ' ');
}

function formatNumericValue(value: number | null, unit: string | null = null): string {
  if (typeof value !== 'number') {
    return 'ไม่มีค่า numeric';
  }

  return unit ? `${value} ${unit}` : String(value);
}

function toIsoStringOrNull(value: string): string | null {
  if (value.trim().length === 0) {
    return null;
  }

  const parsedDate = new Date(value);
  if (Number.isNaN(parsedDate.getTime())) {
    return null;
  }

  return parsedDate.toISOString();
}

function getModeTone(snapshot: CapaDashboardBackendSnapshot): MessageTone {
  if (snapshot.mode === 'supabase-ready') {
    return 'success';
  }

  if (snapshot.mode === 'supabase-auth-required') {
    return 'warning';
  }

  if (snapshot.mode === 'supabase-error') {
    return 'danger';
  }

  return 'neutral';
}

function getGuidanceCardClasses(card: GuidanceCard): string {
  if (card.tone === 'success') {
    return 'border-emerald-200 bg-emerald-50/70';
  }

  if (card.tone === 'warning') {
    return 'border-amber-200 bg-amber-50/80';
  }

  return 'border-stone-200 bg-white';
}

function getCaseStatusTone(status: string): MessageTone {
  if (status === 'closed') {
    return 'success';
  }

  if (status === 'awaiting_verification') {
    return 'info';
  }

  if (status === 'in_progress') {
    return 'warning';
  }

  if (status === 'void') {
    return 'neutral';
  }

  return 'danger';
}

function getEnvironmentalStatusTone(status: string): MessageTone {
  if (status === 'pass') {
    return 'success';
  }

  if (status === 'warning') {
    return 'warning';
  }

  if (status === 'fail') {
    return 'danger';
  }

  return 'neutral';
}

function getDispatchStatusTone(status: string): MessageTone {
  if (status === 'handover_complete' || status === 'completed' || status === 'released') {
    return 'success';
  }

  if (status.includes('delay') || status.includes('warning')) {
    return 'warning';
  }

  if (status.includes('reject') || status.includes('fail') || status.includes('exception')) {
    return 'danger';
  }

  return 'neutral';
}

function getOverrideStatusTone(status: string): MessageTone {
  if (status === 'approved' || status === 'active') {
    return 'success';
  }

  if (status === 'submitted' || status === 'pending_review') {
    return 'warning';
  }

  if (status === 'rejected' || status === 'reverted' || status === 'expired') {
    return 'danger';
  }

  return 'neutral';
}

function getAttentionTone(level: ReturnType<typeof getCapaAttentionLevel>): MessageTone {
  if (level === 'overdue') {
    return 'danger';
  }

  if (level === 'due_soon' || level === 'no_due') {
    return 'warning';
  }

  if (level === 'scheduled') {
    return 'info';
  }

  return 'neutral';
}

function getContextString(context: Record<string, unknown>, key: string): string | null {
  const value = context[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function getTriggerSearchText(
  capaCase: CapaCaseSummary,
  environmentalCheck: CapaEnvironmentalTriggerSummary | undefined,
  dispatchHandover: CapaDispatchTriggerSummary | undefined,
  operationalOverride: CapaOperationalOverrideTriggerSummary | undefined,
): string {
  return [
    capaCase.capaCode,
    capaCase.siteCode,
    capaCase.title,
    capaCase.problemStatement,
    capaCase.ownerEmployeeCode,
    String(capaCase.status),
    getCapaTriggerTypeLabel(capaCase.triggerType),
    getContextString(capaCase.context, 'check_code'),
    getContextString(capaCase.context, 'order_reference'),
    getContextString(capaCase.context, 'override_code'),
    environmentalCheck?.checkCode,
    environmentalCheck?.zoneCode,
    environmentalCheck?.stationCode,
    environmentalCheck?.batchCode,
    dispatchHandover?.orderReference,
    dispatchHandover?.menuKey,
    dispatchHandover?.runtimeKey,
    dispatchHandover?.batchCode,
    operationalOverride?.overrideCode,
    operationalOverride?.targetScope,
    operationalOverride?.targetKey,
    operationalOverride?.title,
  ]
    .filter((value): value is string => Boolean(value))
    .join(' ')
    .toLowerCase();
}

function countResolvedTriggers(snapshot: CapaDashboardLiveSnapshot): number {
  const environmentalIds = new Set(snapshot.environmentalChecks.map((check) => check.id));
  const dispatchIds = new Set(snapshot.dispatchHandovers.map((handover) => handover.id));
  const overrideIds = new Set(snapshot.operationalOverrides.map((overrideRequest) => overrideRequest.id));

  return snapshot.cases.filter((capaCase) => {
    if (!capaCase.triggerReferenceId) {
      return false;
    }

    if (capaCase.triggerType === 'environmental_check') {
      return environmentalIds.has(capaCase.triggerReferenceId);
    }

    if (capaCase.triggerType === 'dispatch_handover_event') {
      return dispatchIds.has(capaCase.triggerReferenceId);
    }

    if (capaCase.triggerType === 'operational_override_request') {
      return overrideIds.has(capaCase.triggerReferenceId);
    }

    return false;
  }).length;
}

function countUnlinkedDispatchTriggers(snapshot: CapaDashboardLiveSnapshot): number {
  const linkedDispatchIds = new Set(
    snapshot.cases
      .filter((capaCase) => capaCase.triggerType === 'dispatch_handover_event' && capaCase.triggerReferenceId)
      .map((capaCase) => capaCase.triggerReferenceId as string),
  );

  return snapshot.recentDispatchHandovers.filter((handover) => !linkedDispatchIds.has(handover.id)).length;
}

function countUnlinkedOverrideTriggers(snapshot: CapaDashboardLiveSnapshot): number {
  const linkedOverrideIds = new Set(
    snapshot.cases
      .filter((capaCase) => capaCase.triggerType === 'operational_override_request' && capaCase.triggerReferenceId)
      .map((capaCase) => capaCase.triggerReferenceId as string),
  );

  return snapshot.recentOperationalOverrides.filter((overrideRequest) => !linkedOverrideIds.has(overrideRequest.id)).length;
}

function ToneBadge({ label, tone }: { label: string; tone: MessageTone }) {
  const toneClassName = {
    success: 'bg-emerald-100 text-emerald-700',
    danger: 'bg-rose-100 text-rose-700',
    warning: 'bg-amber-100 text-amber-700',
    neutral: 'bg-stone-100 text-stone-500',
    info: 'bg-sky-100 text-sky-700',
  }[tone];

  return (
    <span className={[
      'inline-flex rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em]',
      toneClassName,
    ].join(' ')}>
      {label}
    </span>
  );
}

function MessageBanner({ message }: { message: InlineMessage }) {
  const toneClassName = {
    success: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    danger: 'border-rose-200 bg-rose-50 text-rose-700',
    warning: 'border-amber-200 bg-amber-50 text-amber-700',
    neutral: 'border-stone-200 bg-stone-50 text-stone-600',
    info: 'border-sky-200 bg-sky-50 text-sky-700',
  }[message.tone];

  return <div className={['rounded-[1.25rem] border px-4 py-3 text-sm', toneClassName].join(' ')}>{message.text}</div>;
}

function SectionHeading({ eyebrow, title, detail }: { eyebrow: string; title: string; detail: string }) {
  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">{eyebrow}</p>
      <h2 className="mt-2 text-2xl font-black text-stone-800">{title}</h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-stone-600">{detail}</p>
    </div>
  );
}

function MetricCard({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="rounded-[1.75rem] border border-stone-200 bg-white p-5 shadow-sm shadow-stone-200/60">
      <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">{label}</p>
      <p className="mt-3 text-3xl font-black text-stone-800">{value}</p>
      <p className="mt-2 text-sm text-stone-600">{detail}</p>
    </div>
  );
}

function TriggerContextSummary(
  {
    capaCase,
    environmentalCheck,
    dispatchHandover,
    operationalOverride,
  }: {
    capaCase: CapaCaseSummary;
    environmentalCheck?: CapaEnvironmentalTriggerSummary;
    dispatchHandover?: CapaDispatchTriggerSummary;
    operationalOverride?: CapaOperationalOverrideTriggerSummary;
  },
) {
  if (capaCase.triggerType === 'environmental_check' && environmentalCheck) {
    return (
      <div className="rounded-[1.5rem] border border-emerald-200 bg-emerald-50/70 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <ToneBadge label={formatEnumLabel(environmentalCheck.resultStatus)} tone={getEnvironmentalStatusTone(environmentalCheck.resultStatus)} />
          <span className="text-sm font-semibold text-stone-800">{environmentalCheck.checkCode}</span>
          <span className="text-sm text-stone-500">{environmentalCheck.siteCode}</span>
        </div>
        <div className="mt-3 grid gap-2 text-sm text-stone-700 md:grid-cols-2">
          <p><span className="font-semibold text-stone-800">Zone:</span> {formatEnumLabel(environmentalCheck.zoneCode)} / {formatEnumLabel(environmentalCheck.stationCode)}</p>
          <p><span className="font-semibold text-stone-800">Measurement:</span> {formatNumericValue(environmentalCheck.measuredValue, environmentalCheck.measurementUnit)}</p>
          <p><span className="font-semibold text-stone-800">Observed:</span> {formatTimestamp(environmentalCheck.observedAt)}</p>
          <p><span className="font-semibold text-stone-800">Batch:</span> {environmentalCheck.batchCode ?? environmentalCheck.batchId ?? 'ไม่ระบุ'}</p>
          <p><span className="font-semibold text-stone-800">Projection:</span> {environmentalCheck.releaseProjectionId ?? 'ไม่ระบุ'}</p>
          <p><span className="font-semibold text-stone-800">Follow-up:</span> {environmentalCheck.followUpRequired ? 'required' : 'not flagged'}</p>
        </div>
        {environmentalCheck.notes ? <p className="mt-3 text-sm text-stone-700">{environmentalCheck.notes}</p> : null}
        {environmentalCheck.evidenceUri ? (
          <a className="mt-3 inline-flex text-sm font-semibold text-emerald-700 underline" href={environmentalCheck.evidenceUri} target="_blank" rel="noreferrer">Open environmental evidence</a>
        ) : null}
      </div>
    );
  }

  if (capaCase.triggerType === 'dispatch_handover_event' && dispatchHandover) {
    return (
      <div className="rounded-[1.5rem] border border-sky-200 bg-sky-50/80 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <ToneBadge label={formatEnumLabel(dispatchHandover.handoverStatus)} tone={getDispatchStatusTone(dispatchHandover.handoverStatus)} />
          <span className="text-sm font-semibold text-stone-800">{dispatchHandover.orderReference}</span>
          <span className="text-sm text-stone-500">{dispatchHandover.menuKey}</span>
        </div>
        <div className="mt-3 grid gap-2 text-sm text-stone-700 md:grid-cols-2">
          <p><span className="font-semibold text-stone-800">Seal check:</span> {formatEnumLabel(dispatchHandover.sealCheck)}</p>
          <p><span className="font-semibold text-stone-800">Final temp:</span> {formatNumericValue(dispatchHandover.finalTempC, 'C')}</p>
          <p><span className="font-semibold text-stone-800">Delay:</span> {typeof dispatchHandover.delayMinutes === 'number' ? `${dispatchHandover.delayMinutes} min` : 'ไม่มี delay'}</p>
          <p><span className="font-semibold text-stone-800">Dispatch window:</span> {typeof dispatchHandover.dispatchWindowMin === 'number' ? `${dispatchHandover.dispatchWindowMin} min` : 'ไม่ระบุ'}</p>
          <p><span className="font-semibold text-stone-800">Rider:</span> {dispatchHandover.riderReference ?? 'ไม่ระบุ'}</p>
          <p><span className="font-semibold text-stone-800">Batch:</span> {dispatchHandover.batchCode ?? dispatchHandover.batchId}</p>
          <p><span className="font-semibold text-stone-800">Runtime:</span> {dispatchHandover.runtimeKey}</p>
          <p><span className="font-semibold text-stone-800">Recorded:</span> {formatTimestamp(dispatchHandover.recordedAt)}</p>
        </div>
        {dispatchHandover.delayReason ? <p className="mt-3 text-sm text-stone-700">Delay reason: {dispatchHandover.delayReason}</p> : null}
        {dispatchHandover.notes ? <p className="mt-2 text-sm text-stone-700">{dispatchHandover.notes}</p> : null}
        {dispatchHandover.handoverEvidenceUri ? (
          <a className="mt-3 inline-flex text-sm font-semibold text-sky-700 underline" href={dispatchHandover.handoverEvidenceUri} target="_blank" rel="noreferrer">Open handover evidence</a>
        ) : null}
      </div>
    );
  }

  if (capaCase.triggerType === 'operational_override_request' && operationalOverride) {
    return (
      <div className="rounded-[1.5rem] border border-amber-200 bg-amber-50/80 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <ToneBadge label={formatEnumLabel(operationalOverride.requestStatus)} tone={getOverrideStatusTone(operationalOverride.requestStatus)} />
          <span className="text-sm font-semibold text-stone-800">{operationalOverride.overrideCode}</span>
          <span className="text-sm text-stone-500">{operationalOverride.title}</span>
        </div>
        <div className="mt-3 grid gap-2 text-sm text-stone-700 md:grid-cols-2">
          <p><span className="font-semibold text-stone-800">Target:</span> {formatEnumLabel(operationalOverride.targetScope)} / {operationalOverride.targetKey ?? 'ไม่ระบุ'}</p>
          <p><span className="font-semibold text-stone-800">Request:</span> {formatEnumLabel(operationalOverride.requestType)} / risk {formatEnumLabel(operationalOverride.riskLevel)}</p>
          <p><span className="font-semibold text-stone-800">Requested by:</span> {operationalOverride.requestedBy}</p>
          <p><span className="font-semibold text-stone-800">Approved by:</span> {operationalOverride.approvedBy ?? 'ยังไม่อนุมัติ'}</p>
          <p><span className="font-semibold text-stone-800">Effective from:</span> {formatTimestamp(operationalOverride.effectiveFrom)}</p>
          <p><span className="font-semibold text-stone-800">Effective until:</span> {formatTimestamp(operationalOverride.effectiveUntil)}</p>
        </div>
        <p className="mt-3 text-sm text-stone-700">{operationalOverride.justification}</p>
        {Object.keys(operationalOverride.requestedAdjustment).length > 0 ? (
          <pre className="mt-3 overflow-x-auto rounded-2xl bg-white/80 p-3 text-xs text-stone-700">{JSON.stringify(operationalOverride.requestedAdjustment, null, 2)}</pre>
        ) : null}
        {operationalOverride.reviewNotes ? <p className="mt-3 text-sm text-stone-700">Review notes: {operationalOverride.reviewNotes}</p> : null}
        {operationalOverride.evidenceUri ? (
          <a className="mt-3 inline-flex text-sm font-semibold text-amber-800 underline" href={operationalOverride.evidenceUri} target="_blank" rel="noreferrer">Open override evidence</a>
        ) : null}
      </div>
    );
  }

  return (
    <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4 text-sm text-stone-600">
      <p className="font-semibold text-stone-800">Trigger reference not resolved</p>
      <p className="mt-2">reference_id: {capaCase.triggerReferenceId ?? 'missing'} · trigger_type: {getCapaTriggerTypeLabel(capaCase.triggerType)}</p>
      {Object.keys(capaCase.context).length > 0 ? (
        <pre className="mt-3 overflow-x-auto rounded-2xl bg-white p-3 text-xs text-stone-700">{JSON.stringify(capaCase.context, null, 2)}</pre>
      ) : null}
    </div>
  );
}

function EvidenceList({ evidenceRows }: { evidenceRows: CapaEvidenceSummary[] }) {
  if (evidenceRows.length === 0) {
    return <p className="text-sm text-stone-500">ยังไม่มี evidence chain สำหรับเคสนี้</p>;
  }

  return (
    <div className="grid gap-3">
      {evidenceRows.slice(0, 4).map((evidence) => (
        <article key={evidence.id} className="rounded-[1.25rem] border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700">
          <div className="flex flex-wrap items-center gap-2">
            <ToneBadge label={getCapaEvidenceTypeLabel(evidence.evidenceType)} tone="neutral" />
            <span className="font-semibold text-stone-800">{formatTimestamp(evidence.recordedAt)}</span>
            <span className="text-stone-500">{evidence.recordedBy}</span>
          </div>
          {evidence.note ? <p className="mt-2">{evidence.note}</p> : null}
          {evidence.evidenceUri ? (
            <a className="mt-2 inline-flex text-sm font-semibold text-stone-700 underline" href={evidence.evidenceUri} target="_blank" rel="noreferrer">Open evidence</a>
          ) : null}
        </article>
      ))}
    </div>
  );
}

function OpenCapaFromTriggerForm(
  {
    draft,
    canManage,
    isBusy,
    submitLabel,
    helperText,
    onChange,
    onSubmit,
  }: {
    draft: CapaOpenFormState;
    canManage: boolean;
    isBusy: boolean;
    submitLabel: string;
    helperText: string;
    onChange: (patch: Partial<CapaOpenFormState>) => void;
    onSubmit: () => void;
  },
) {
  if (!canManage) {
    return (
      <div className="rounded-[1.25rem] border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        Session นี้อ่าน source trigger ได้ แต่ยังไม่มี capability `capa.manage` สำหรับ site นี้ จึงเปิด CAPA จาก source row ไม่ได้
      </div>
    );
  }

  return (
    <div className="rounded-[1.5rem] border border-stone-200 bg-white p-4">
      <p className="text-sm font-semibold text-stone-800">Open CAPA case</p>
      <p className="mt-2 text-sm leading-6 text-stone-600">{helperText}</p>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <label className="text-sm font-semibold text-stone-700">
          CAPA code
          <input
            className={fieldClassName}
            type="text"
            value={draft.capaCode}
            onChange={(event) => onChange({ capaCode: event.target.value })}
            disabled={isBusy}
            placeholder="CAPA-..."
          />
        </label>

        <label className="text-sm font-semibold text-stone-700">
          Owner employee code
          <input
            className={fieldClassName}
            type="text"
            value={draft.ownerEmployeeCode}
            onChange={(event) => onChange({ ownerEmployeeCode: event.target.value })}
            disabled={isBusy}
            placeholder="EMP-###"
          />
        </label>

        <label className="text-sm font-semibold text-stone-700 md:col-span-2">
          Title
          <input
            className={fieldClassName}
            type="text"
            value={draft.title}
            onChange={(event) => onChange({ title: event.target.value })}
            disabled={isBusy}
          />
        </label>

        <label className="text-sm font-semibold text-stone-700 md:col-span-2">
          Due at
          <input
            className={fieldClassName}
            type="datetime-local"
            value={draft.dueAt}
            onChange={(event) => onChange({ dueAt: event.target.value })}
            disabled={isBusy}
          />
        </label>

        <label className="text-sm font-semibold text-stone-700 md:col-span-2">
          Problem statement
          <textarea
            className={textAreaClassName}
            value={draft.problemStatement}
            onChange={(event) => onChange({ problemStatement: event.target.value })}
            disabled={isBusy}
          />
        </label>

        <label className="text-sm font-semibold text-stone-700 md:col-span-2">
          Containment action
          <textarea
            className={textAreaClassName}
            value={draft.containmentAction}
            onChange={(event) => onChange({ containmentAction: event.target.value })}
            disabled={isBusy}
          />
        </label>
      </div>

      <button
        type="button"
        onClick={onSubmit}
        className="mt-4 inline-flex rounded-full bg-stone-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:bg-stone-300"
        disabled={isBusy}
      >
        {isBusy ? 'Opening...' : submitLabel}
      </button>
    </div>
  );
}

export function CAPADashboardTab() {
  const [backendSnapshot, setBackendSnapshot] = useState<CapaDashboardBackendSnapshot>(() => createLocalOnlyCapaDashboardBackendSnapshot());
  const [liveSnapshot, setLiveSnapshot] = useState<CapaDashboardLiveSnapshot>(() => createEmptyCapaDashboardLiveSnapshot());
  const [searchQuery, setSearchQuery] = useState('');
  const [liveEmail, setLiveEmail] = useState('');
  const [livePassword, setLivePassword] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [actionMessage, setActionMessage] = useState<InlineMessage | null>(null);
  const [authMessage, setAuthMessage] = useState<InlineMessage | null>(null);
  const [caseDrafts, setCaseDrafts] = useState<Record<string, CapaCaseActionDraft>>({});
  const [dispatchOpenDrafts, setDispatchOpenDrafts] = useState<Record<string, CapaOpenFormState>>({});
  const [overrideOpenDrafts, setOverrideOpenDrafts] = useState<Record<string, CapaOpenFormState>>({});
  const [busyCaseIds, setBusyCaseIds] = useState<Record<string, boolean>>({});
  const [openingTriggerIds, setOpeningTriggerIds] = useState<Record<string, boolean>>({});
  const { beginRequest: beginRefreshRequest } = useLatestRequestGate();

  const environmentalCheckById = useMemo(
    () => new Map(liveSnapshot.environmentalChecks.map((check) => [check.id, check])),
    [liveSnapshot.environmentalChecks],
  );
  const dispatchHandoverById = useMemo(
    () => new Map(liveSnapshot.dispatchHandovers.map((handover) => [handover.id, handover])),
    [liveSnapshot.dispatchHandovers],
  );
  const operationalOverrideById = useMemo(
    () => new Map(liveSnapshot.operationalOverrides.map((overrideRequest) => [overrideRequest.id, overrideRequest])),
    [liveSnapshot.operationalOverrides],
  );
  const evidenceByCaseId = useMemo(() => {
    const grouped = new Map<string, CapaEvidenceSummary[]>();
    liveSnapshot.evidence.forEach((evidence) => {
      const existing = grouped.get(evidence.caseId) ?? [];
      existing.push(evidence);
      grouped.set(evidence.caseId, existing);
    });

    return grouped;
  }, [liveSnapshot.evidence]);
  const linkedDispatchTriggerIds = useMemo(() => new Set(
    liveSnapshot.cases
      .filter((capaCase) => capaCase.triggerType === 'dispatch_handover_event' && capaCase.triggerReferenceId)
      .map((capaCase) => capaCase.triggerReferenceId as string),
  ), [liveSnapshot.cases]);
  const linkedOverrideTriggerIds = useMemo(() => new Set(
    liveSnapshot.cases
      .filter((capaCase) => capaCase.triggerType === 'operational_override_request' && capaCase.triggerReferenceId)
      .map((capaCase) => capaCase.triggerReferenceId as string),
  ), [liveSnapshot.cases]);
  const dispatchTriggerInbox = useMemo(
    () => liveSnapshot.recentDispatchHandovers.filter((handover) => !linkedDispatchTriggerIds.has(handover.id)),
    [linkedDispatchTriggerIds, liveSnapshot.recentDispatchHandovers],
  );
  const overrideTriggerInbox = useMemo(
    () => liveSnapshot.recentOperationalOverrides.filter((overrideRequest) => !linkedOverrideTriggerIds.has(overrideRequest.id)),
    [linkedOverrideTriggerIds, liveSnapshot.recentOperationalOverrides],
  );

  const statusCounts = useMemo(() => capaCaseStatuses.map((status) => ({
    status,
    count: liveSnapshot.cases.filter((capaCase) => capaCase.status === status).length,
  })), [liveSnapshot.cases]);

  const resolvedTriggerCount = useMemo(() => countResolvedTriggers(liveSnapshot), [liveSnapshot]);
  const attentionSummary = useMemo(() => summarizeCapaAttention(liveSnapshot.cases), [liveSnapshot.cases]);
  const attentionCases = useMemo(() => {
    const priority: Record<ReturnType<typeof getCapaAttentionLevel>, number> = {
      overdue: 0,
      due_soon: 1,
      no_due: 2,
      scheduled: 3,
      completed: 4,
    };

    return [...liveSnapshot.cases]
      .filter((capaCase) => getCapaAttentionLevel(capaCase) !== 'completed')
      .sort((leftCase, rightCase) => {
        const leftLevel = getCapaAttentionLevel(leftCase);
        const rightLevel = getCapaAttentionLevel(rightCase);
        if (priority[leftLevel] !== priority[rightLevel]) {
          return priority[leftLevel] - priority[rightLevel];
        }

        const leftDueAt = leftCase.dueAt ? new Date(leftCase.dueAt).getTime() : Number.POSITIVE_INFINITY;
        const rightDueAt = rightCase.dueAt ? new Date(rightCase.dueAt).getTime() : Number.POSITIVE_INFINITY;
        return leftDueAt - rightDueAt;
      })
      .slice(0, 6);
  }, [liveSnapshot.cases]);

  const visibleCases = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    if (normalizedQuery.length === 0) {
      return liveSnapshot.cases;
    }

    return liveSnapshot.cases.filter((capaCase) => {
      const environmentalCheck = capaCase.triggerReferenceId ? environmentalCheckById.get(capaCase.triggerReferenceId) : undefined;
      const dispatchHandover = capaCase.triggerReferenceId ? dispatchHandoverById.get(capaCase.triggerReferenceId) : undefined;
      const operationalOverride = capaCase.triggerReferenceId ? operationalOverrideById.get(capaCase.triggerReferenceId) : undefined;

      return getTriggerSearchText(capaCase, environmentalCheck, dispatchHandover, operationalOverride).includes(normalizedQuery);
    });
  }, [dispatchHandoverById, environmentalCheckById, liveSnapshot.cases, operationalOverrideById, searchQuery]);

  useEffect(() => {
    setCaseDrafts((current) => {
      const nextDrafts: Record<string, CapaCaseActionDraft> = {};

      liveSnapshot.cases.forEach((capaCase) => {
        nextDrafts[capaCase.id] = current[capaCase.id] ?? createDefaultCapaCaseActionDraft(capaCase);
      });

      return nextDrafts;
    });
  }, [liveSnapshot.cases]);

  useEffect(() => {
    setDispatchOpenDrafts((current) => {
      const nextDrafts: Record<string, CapaOpenFormState> = {};

      dispatchTriggerInbox.forEach((handover) => {
        nextDrafts[handover.id] = current[handover.id] ?? buildDispatchCapaOpenFormState(handover, backendSnapshot.liveClaims);
      });

      return nextDrafts;
    });
  }, [backendSnapshot.liveClaims, dispatchTriggerInbox]);

  useEffect(() => {
    setOverrideOpenDrafts((current) => {
      const nextDrafts: Record<string, CapaOpenFormState> = {};

      overrideTriggerInbox.forEach((overrideRequest) => {
        nextDrafts[overrideRequest.id] = current[overrideRequest.id] ?? buildOperationalOverrideCapaOpenFormState(overrideRequest, backendSnapshot.liveClaims);
      });

      return nextDrafts;
    });
  }, [backendSnapshot.liveClaims, overrideTriggerInbox]);

  async function refreshLiveState(announceSuccess: boolean = false, isActive: (() => boolean) | null = null) {
    const refreshRequest = beginRefreshRequest();
    const shouldApply = () => (isActive ? isActive() : true) && refreshRequest.isCurrent();
    if (shouldApply()) {
      setIsRefreshing(true);
    }

    try {
      const nextBackendSnapshot = await loadCapaDashboardBackendSnapshot();
      if (!shouldApply()) {
        return;
      }

      setBackendSnapshot(nextBackendSnapshot);

      if (nextBackendSnapshot.mode !== 'supabase-ready') {
        setLiveSnapshot(createEmptyCapaDashboardLiveSnapshot());
        if (announceSuccess) {
          setActionMessage({ tone: getModeTone(nextBackendSnapshot), text: nextBackendSnapshot.detail });
        }
        return;
      }

      const nextLiveSnapshot = await loadCapaDashboardLiveSnapshot();
      if (!shouldApply()) {
        return;
      }

      setLiveSnapshot(nextLiveSnapshot);

      if (nextLiveSnapshot.error) {
        setActionMessage({ tone: 'danger', text: `Live CAPA queue failed: ${nextLiveSnapshot.error}` });
      } else if (announceSuccess) {
        const nextResolvedTriggerCount = countResolvedTriggers(nextLiveSnapshot);
        const nextDispatchInboxCount = countUnlinkedDispatchTriggers(nextLiveSnapshot);
        const nextOverrideInboxCount = countUnlinkedOverrideTriggers(nextLiveSnapshot);
        setActionMessage({
          tone: 'success',
          text: `Refreshed ${nextLiveSnapshot.cases.length} visible CAPA cases, ${nextDispatchInboxCount} unlinked dispatch handovers, ${nextOverrideInboxCount} unlinked override requests, and ${nextResolvedTriggerCount} resolved trigger references`,
        });
      }
    } catch (error) {
      if (!shouldApply()) {
        return;
      }

      const errorMessage = normalizeCapaBackendError(error instanceof Error ? error : String(error));
      setBackendSnapshot((currentSnapshot) => ({
        mode: 'supabase-error',
        sourceLabel: 'Supabase error',
        detail: errorMessage,
        actor: null,
        liveClaims: currentSnapshot.liveClaims,
        liveCaseCount: null,
        configured: true,
      }));
      setLiveSnapshot(createEmptyCapaDashboardLiveSnapshot());
      setActionMessage({ tone: 'danger', text: `Refresh failed: ${errorMessage}` });
    } finally {
      if (shouldApply()) {
        setIsRefreshing(false);
      }
    }
  }

  useEffect(() => {
    let isMounted = true;

    void refreshLiveState(false, () => isMounted);

    const unsubscribe = subscribeToCapaDashboardSessionChanges({
      onChange: () => {
        void refreshLiveState(true, () => isMounted);
      },
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  async function handleSignIn() {
    setIsSigningIn(true);
    try {
      const result = await signInCapaDashboardSession({ email: liveEmail, password: livePassword });
      setAuthMessage({ tone: result.ok ? 'success' : 'danger', text: result.message });
      if (result.ok) {
        setLivePassword('');
        await refreshLiveState(true);
      }
    } finally {
      setIsSigningIn(false);
    }
  }

  async function handleSignOut() {
    setIsSigningOut(true);
    try {
      const result = await signOutCapaDashboardSession();
      setAuthMessage({ tone: result.ok ? 'success' : 'danger', text: result.message });
      if (result.ok) {
        await refreshLiveState(true);
      }
    } finally {
      setIsSigningOut(false);
    }
  }

  async function handleTransitionSubmit(capaCase: CapaCaseSummary) {
    const draft = caseDrafts[capaCase.id] ?? createDefaultCapaCaseActionDraft(capaCase);
    const transitionState = resolveCapaTransitionState(capaCase.status, draft.nextStatus);

    if (transitionState.isTerminalCase) {
      setActionMessage({ tone: 'danger', text: 'Closed และ void CAPA cases เป็น terminal state จึงเปลี่ยน status เพิ่มไม่ได้' });
      return;
    }

    if (!transitionState.nextStatusIsValid) {
      setActionMessage({ tone: 'danger', text: CAPA_TRANSITION_RESELECT_MESSAGE });
      return;
    }

    const input = {
      caseId: capaCase.id,
      currentStatus: capaCase.status,
      nextStatus: transitionState.selectedNextStatus as CapaCaseStatus,
      rootCause: draft.rootCause,
      correctiveAction: draft.correctiveAction,
      preventiveAction: draft.preventiveAction,
      verificationNotes: draft.verificationNotes,
      expectedUpdatedAt: capaCase.updatedAt,
    };
    const transitionConstraint = getCapaTransitionConstraint(input);

    if (transitionConstraint) {
      setActionMessage({ tone: 'danger', text: transitionConstraint });
      return;
    }

    setBusyCaseIds((current) => ({ ...current, [capaCase.id]: true }));
    try {
      const result = await transitionCapaCase({
        input,
      });

      setActionMessage({ tone: result.ok ? 'success' : 'danger', text: result.message });
      if (result.ok) {
        await refreshLiveState(false);
      }
    } finally {
      setBusyCaseIds((current) => ({ ...current, [capaCase.id]: false }));
    }
  }

  async function handleAssignmentSubmit(capaCase: CapaCaseSummary) {
    const draft = caseDrafts[capaCase.id] ?? createDefaultCapaCaseActionDraft(capaCase);
    if (isTerminalCapaCaseStatus(capaCase.status)) {
      setActionMessage({ tone: 'danger', text: 'Closed และ void CAPA cases เป็น terminal state จึงอัปเดต assignment หรือ due date เพิ่มไม่ได้' });
      return;
    }

    const dueAt = toIsoStringOrNull(draft.dueAt);
    if (draft.dueAt.trim().length > 0 && dueAt === null) {
      setActionMessage({ tone: 'danger', text: 'Due at ต้องเป็นวันเวลาที่ถูกต้องก่อนอัปเดต assignment' });
      return;
    }

    setBusyCaseIds((current) => ({ ...current, [capaCase.id]: true }));
    try {
      const result = await updateCapaCaseAssignment({
        input: {
          caseId: capaCase.id,
          ownerEmployeeCode: draft.ownerEmployeeCode,
          dueAt,
          clearDueAt: draft.dueAt.trim().length === 0,
          currentStatus: capaCase.status,
          expectedUpdatedAt: capaCase.updatedAt,
        },
      });

      setActionMessage({ tone: result.ok ? 'success' : 'danger', text: result.message });
      if (result.ok) {
        await refreshLiveState(false);
      }
    } finally {
      setBusyCaseIds((current) => ({ ...current, [capaCase.id]: false }));
    }
  }

  async function handleAppendEvidenceSubmit(capaCase: CapaCaseSummary) {
    const draft = caseDrafts[capaCase.id] ?? createDefaultCapaCaseActionDraft(capaCase);

    if (draft.evidenceUri.trim().length === 0 && draft.evidenceNote.trim().length === 0) {
      setActionMessage({ tone: 'danger', text: 'ต้องกรอก evidence URI หรือ note อย่างน้อยหนึ่งอย่างก่อน append evidence' });
      return;
    }

    setBusyCaseIds((current) => ({ ...current, [capaCase.id]: true }));
    try {
      const result = await appendCapaEvidence({
        input: {
          caseId: capaCase.id,
          evidenceType: draft.evidenceType,
          evidenceUri: draft.evidenceUri,
          note: draft.evidenceNote,
        },
      });

      setActionMessage({ tone: result.ok ? 'success' : 'danger', text: result.message });
      if (result.ok) {
        setCaseDrafts((current) => ({
          ...current,
          [capaCase.id]: {
            ...current[capaCase.id],
            evidenceUri: '',
            evidenceNote: '',
          },
        }));
        await refreshLiveState(false);
      }
    } finally {
      setBusyCaseIds((current) => ({ ...current, [capaCase.id]: false }));
    }
  }

  async function handleOpenDispatchCapaSubmit(handover: CapaDispatchTriggerSummary) {
    const draft = dispatchOpenDrafts[handover.id] ?? buildDispatchCapaOpenFormState(handover, backendSnapshot.liveClaims);
    const dueAt = toIsoStringOrNull(draft.dueAt);
    if (draft.dueAt.trim().length > 0 && dueAt === null) {
      setActionMessage({ tone: 'danger', text: `Invalid due-at value for ${handover.orderReference}` });
      return;
    }

    setOpeningTriggerIds((current) => ({ ...current, [handover.id]: true }));
    try {
      const result = await openCapaCase({
        input: {
          capaCode: draft.capaCode,
          siteCode: handover.siteCode,
          triggerType: 'dispatch_handover_event',
          triggerReferenceId: handover.id,
          title: draft.title,
          problemStatement: draft.problemStatement,
          containmentAction: draft.containmentAction,
          ownerEmployeeCode: draft.ownerEmployeeCode,
          dueAt,
          context: {
            order_reference: handover.orderReference,
            menu_key: handover.menuKey,
            runtime_key: handover.runtimeKey,
            batch_id: handover.batchId,
            batch_code: handover.batchCode,
            release_projection_id: handover.releaseProjectionId,
            handover_status: handover.handoverStatus,
            rider_reference: handover.riderReference,
            packaging_type: handover.packagingType,
            seal_check: handover.sealCheck,
            final_temp_c: handover.finalTempC,
            dispatch_window_min: handover.dispatchWindowMin,
            delay_minutes: handover.delayMinutes,
            delay_reason: handover.delayReason,
            handover_evidence_uri: handover.handoverEvidenceUri,
            recorded_by: handover.recordedBy,
            recorded_at: handover.recordedAt,
            notes: handover.notes,
          },
        },
      });

      setActionMessage({ tone: result.ok ? 'success' : 'danger', text: result.message });
      if (result.ok) {
        await refreshLiveState(false);
      }
    } finally {
      setOpeningTriggerIds((current) => ({ ...current, [handover.id]: false }));
    }
  }

  async function handleOpenOverrideCapaSubmit(overrideRequest: CapaOperationalOverrideTriggerSummary) {
    const draft = overrideOpenDrafts[overrideRequest.id] ?? buildOperationalOverrideCapaOpenFormState(overrideRequest, backendSnapshot.liveClaims);
    const dueAt = toIsoStringOrNull(draft.dueAt);
    if (draft.dueAt.trim().length > 0 && dueAt === null) {
      setActionMessage({ tone: 'danger', text: `Invalid due-at value for ${overrideRequest.overrideCode}` });
      return;
    }

    setOpeningTriggerIds((current) => ({ ...current, [overrideRequest.id]: true }));
    try {
      const result = await openCapaCase({
        input: {
          capaCode: draft.capaCode,
          siteCode: overrideRequest.siteCode,
          triggerType: 'operational_override_request',
          triggerReferenceId: overrideRequest.id,
          title: draft.title,
          problemStatement: draft.problemStatement,
          containmentAction: draft.containmentAction,
          ownerEmployeeCode: draft.ownerEmployeeCode,
          dueAt,
          context: {
            override_code: overrideRequest.overrideCode,
            runtime_key: overrideRequest.runtimeKey,
            release_projection_id: overrideRequest.releaseProjectionId,
            package_id: overrideRequest.packageId,
            target_scope: overrideRequest.targetScope,
            target_key: overrideRequest.targetKey,
            request_type: overrideRequest.requestType,
            risk_level: overrideRequest.riskLevel,
            requested_adjustment: overrideRequest.requestedAdjustment,
            justification: overrideRequest.justification,
            requested_by: overrideRequest.requestedBy,
            request_status: overrideRequest.requestStatus,
            review_notes: overrideRequest.reviewNotes,
            approved_by: overrideRequest.approvedBy,
            approved_at: overrideRequest.approvedAt,
            effective_from: overrideRequest.effectiveFrom,
            effective_until: overrideRequest.effectiveUntil,
            activated_at: overrideRequest.activatedAt,
            expired_at: overrideRequest.expiredAt,
            reverted_at: overrideRequest.revertedAt,
            evidence_uri: overrideRequest.evidenceUri,
          },
        },
      });

      setActionMessage({ tone: result.ok ? 'success' : 'danger', text: result.message });
      if (result.ok) {
        await refreshLiveState(false);
      }
    } finally {
      setOpeningTriggerIds((current) => ({ ...current, [overrideRequest.id]: false }));
    }
  }

  return (
    <div className="space-y-8">
      <section className="rounded-[2rem] border border-stone-200 bg-gradient-to-br from-amber-50 via-white to-sky-50 p-6 shadow-sm shadow-stone-200/70 md:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <SectionHeading
            eyebrow="Release QA Workspace"
            title="Cross-trigger CAPA queue"
            detail="รวม CAPA cases ที่เปิดจาก environmental checks, dispatch handover events, และ operational override requests ไว้ใน shared queue เดียว พร้อม evidence chain และ manual status transitions ภายใต้ current RLS scope"
          />
          <div className="rounded-[1.75rem] border border-stone-200 bg-white/80 p-5 shadow-sm shadow-stone-200/60 lg:w-[22rem]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Live backend</p>
                <p className="mt-2 text-xl font-black text-stone-800">{backendSnapshot.sourceLabel}</p>
              </div>
              <ToneBadge label={backendSnapshot.mode.replace(/-/g, ' ')} tone={getModeTone(backendSnapshot)} />
            </div>
            <p className="mt-3 text-sm leading-6 text-stone-600">{backendSnapshot.detail}</p>
            <div className="mt-4 grid gap-2 text-sm text-stone-700">
              <p><span className="font-semibold text-stone-800">Actor:</span> {backendSnapshot.actor ?? 'anonymous'}</p>
              <p><span className="font-semibold text-stone-800">Roles:</span> {backendSnapshot.liveClaims.roles.join(', ') || 'none'}</p>
              <p><span className="font-semibold text-stone-800">Sites:</span> {backendSnapshot.liveClaims.siteCodes.join(', ') || 'none'}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                void refreshLiveState(true);
              }}
              className="mt-5 inline-flex rounded-full bg-stone-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:bg-stone-300"
              disabled={isRefreshing}
            >
              {isRefreshing ? 'Refreshing...' : 'Refresh queue'}
            </button>
          </div>
        </div>

        <div className="mt-6 grid gap-4 xl:grid-cols-3">
          {guidanceCards.map((card) => (
            <article key={card.title} className={['rounded-[1.75rem] border p-5 shadow-sm shadow-stone-200/60', getGuidanceCardClasses(card)].join(' ')}>
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">{card.title}</p>
              <p className="mt-3 text-lg font-black text-stone-800">{card.emphasis}</p>
              <p className="mt-2 text-sm leading-6 text-stone-600">{card.detail}</p>
            </article>
          ))}
        </div>
      </section>

      {authMessage ? <MessageBanner message={authMessage} /> : null}
      {actionMessage ? <MessageBanner message={actionMessage} /> : null}

      <section className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm shadow-stone-200/60">
          <SectionHeading
            eyebrow="Auth gate"
            title={backendSnapshot.mode === 'supabase-ready' ? 'Live session is active' : 'Sign in to live CAPA queue'}
            detail={backendSnapshot.mode === 'local-only'
              ? 'runtime นี้ยังไม่มี Supabase config จึงเปิดได้เฉพาะ guidance และ local queue placeholder'
              : 'queue นี้อาศัย authenticated session เพื่ออ่าน CAPA cases และ trigger references ภายใต้ RLS; sign in ด้วย actor ที่มี governance หรือ branch CAPA scope เท่านั้น'}
          />

          {backendSnapshot.mode === 'supabase-ready' ? (
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <ToneBadge label="session ready" tone="success" />
              <span className="text-sm text-stone-600">{backendSnapshot.actor ?? 'authenticated user'}</span>
              <button
                type="button"
                onClick={() => {
                  void handleSignOut();
                }}
                className="inline-flex rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 transition hover:border-stone-500 hover:text-stone-900 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={isSigningOut}
              >
                {isSigningOut ? 'Signing out...' : 'Sign out'}
              </button>
            </div>
          ) : backendSnapshot.mode === 'local-only' ? null : (
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <label className="text-sm font-semibold text-stone-700">
                Email
                <input className={fieldClassName} type="email" value={liveEmail} onChange={(event) => setLiveEmail(event.target.value)} placeholder="qa.release@company.com" />
              </label>
              <label className="text-sm font-semibold text-stone-700">
                Password
                <input className={fieldClassName} type="password" value={livePassword} onChange={(event) => setLivePassword(event.target.value)} placeholder="Supabase password" />
              </label>
              <div className="md:col-span-2">
                <button
                  type="button"
                  onClick={() => {
                    void handleSignIn();
                  }}
                  className="inline-flex rounded-full bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:bg-stone-300"
                  disabled={isSigningIn}
                >
                  {isSigningIn ? 'Signing in...' : 'Sign in'}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm shadow-stone-200/60">
          <SectionHeading
            eyebrow="Governance checklist"
            title="Before closing a CAPA"
            detail="ใช้ guardrails เดียวกันระหว่าง environmental, dispatch, และ override follow-up เพื่อไม่ให้ close case โดยที่ source evidence ยังตรวจย้อนกลับไม่ได้"
          />
          <ul className="mt-5 space-y-3 text-sm leading-6 text-stone-700">
            {governanceChecklist.map((item) => <li key={item} className="rounded-[1.25rem] bg-stone-50 px-4 py-3">{item}</li>)}
          </ul>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-4">
        <MetricCard
          label="Visible cases"
          value={String(liveSnapshot.cases.length)}
          detail={backendSnapshot.liveCaseCount === null ? 'ยังไม่มี live count จาก backend' : `head count ภายใต้ RLS ตอนนี้ ${backendSnapshot.liveCaseCount}`}
        />
        <MetricCard
          label="Resolved triggers"
          value={String(resolvedTriggerCount)}
          detail={`${liveSnapshot.environmentalChecks.length} environmental · ${liveSnapshot.dispatchHandovers.length} dispatch · ${liveSnapshot.operationalOverrides.length} override`}
        />
        <MetricCard
          label="Overdue"
          value={String(attentionSummary.overdueCount)}
          detail="เคสที่มี due_at เลย deadline แล้วและยังไม่ปิด"
        />
        <MetricCard
          label="Due soon"
          value={String(attentionSummary.dueSoonCount)}
          detail="เคสที่ต้องตามใน 24 ชั่วโมงข้างหน้า"
        />
      </section>

      <section className="rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm shadow-stone-200/60">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <SectionHeading
            eyebrow="SLA attention"
            title="Due-date triage"
            detail="ใช้ due_at ที่มีอยู่แล้วใน CAPA case เพื่อดึง overdue, due soon, และ missing due-date rows ขึ้นมาดูก่อน โดยยังไม่อ้างว่าเป็น full escalation engine"
          />
          <div className="grid gap-3 sm:grid-cols-3">
            <ToneBadge label={`overdue ${attentionSummary.overdueCount}`} tone="danger" />
            <ToneBadge label={`due soon ${attentionSummary.dueSoonCount}`} tone="warning" />
            <ToneBadge label={`no due ${attentionSummary.noDueCount}`} tone="neutral" />
          </div>
        </div>

        <div className="mt-5 grid gap-4 xl:grid-cols-3">
          {attentionCases.length === 0 ? (
            <div className="rounded-[1.5rem] border border-dashed border-stone-300 bg-stone-50 px-4 py-6 text-sm text-stone-500 xl:col-span-3">
              ไม่มี CAPA case ที่ต้อง triage จาก due-date ใน snapshot ล่าสุด
            </div>
          ) : attentionCases.map((capaCase) => {
            const attentionLevel = getCapaAttentionLevel(capaCase);

            return (
              <article key={capaCase.id} className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <ToneBadge label={getCapaAttentionLabel(attentionLevel)} tone={getAttentionTone(attentionLevel)} />
                  <ToneBadge label={getCapaCaseStatusLabel(capaCase.status)} tone={getCaseStatusTone(capaCase.status)} />
                </div>
                <p className="mt-3 text-lg font-black text-stone-800">{capaCase.capaCode}</p>
                <p className="mt-1 text-sm text-stone-600">{capaCase.siteCode} · Owner {capaCase.ownerEmployeeCode}</p>
                <p className="mt-2 text-sm text-stone-700">Due {formatTimestamp(capaCase.dueAt)}</p>
                <p className="mt-2 text-sm leading-6 text-stone-600">{capaCase.title}</p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <article className="rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm shadow-stone-200/60">
          <SectionHeading
            eyebrow="Trigger inbox"
            title={`Dispatch handovers · ${dispatchTriggerInbox.length}`}
            detail="dispatch handover rows ที่ยังไม่ถูก link เป็น CAPA case ใน queue นี้ เพื่อให้ QA/governance เปิด follow-up ได้จาก source row เดิมโดยตรง แม้จะไม่ใช่แถวล่าสุดแล้วก็ตาม"
          />

          <div className="mt-5 grid gap-4">
            {dispatchTriggerInbox.length === 0 ? (
              <div className="rounded-[1.5rem] border border-dashed border-stone-300 bg-stone-50 px-4 py-6 text-sm text-stone-500">
                ไม่มี dispatch handover source rows ที่ยังไม่ถูก link เป็น CAPA case ใน snapshot ล่าสุด
              </div>
            ) : dispatchTriggerInbox.map((handover) => {
              const draft = dispatchOpenDrafts[handover.id] ?? buildDispatchCapaOpenFormState(handover, backendSnapshot.liveClaims);
              const canManageThisTrigger = canManageCapa(backendSnapshot.liveClaims, handover.siteCode);
              const isBusy = openingTriggerIds[handover.id] === true;

              return (
                <article key={handover.id} className="rounded-[1.75rem] border border-sky-200 bg-sky-50/60 p-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <ToneBadge label={formatEnumLabel(handover.handoverStatus)} tone={getDispatchStatusTone(handover.handoverStatus)} />
                        <span className="text-sm font-semibold text-stone-800">{handover.orderReference}</span>
                        <span className="text-sm text-stone-500">{handover.siteCode}</span>
                      </div>
                      <h3 className="mt-3 text-lg font-black text-stone-800">{handover.menuKey}</h3>
                      <div className="mt-3 grid gap-2 text-sm text-stone-700 md:grid-cols-2">
                        <p><span className="font-semibold text-stone-800">Seal:</span> {formatEnumLabel(handover.sealCheck)}</p>
                        <p><span className="font-semibold text-stone-800">Final temp:</span> {formatNumericValue(handover.finalTempC, 'C')}</p>
                        <p><span className="font-semibold text-stone-800">Delay:</span> {typeof handover.delayMinutes === 'number' ? `${handover.delayMinutes} min` : 'ไม่มี delay'}</p>
                        <p><span className="font-semibold text-stone-800">Dispatch window:</span> {typeof handover.dispatchWindowMin === 'number' ? `${handover.dispatchWindowMin} min` : 'ไม่ระบุ'}</p>
                        <p><span className="font-semibold text-stone-800">Batch:</span> {handover.batchCode ?? handover.batchId}</p>
                        <p><span className="font-semibold text-stone-800">Recorded:</span> {formatTimestamp(handover.recordedAt)}</p>
                      </div>
                      {handover.delayReason ? <p className="mt-3 text-sm text-stone-700">Delay reason: {handover.delayReason}</p> : null}
                      {handover.notes ? <p className="mt-2 text-sm text-stone-700">{handover.notes}</p> : null}
                      {handover.handoverEvidenceUri ? (
                        <a className="mt-3 inline-flex text-sm font-semibold text-sky-700 underline" href={handover.handoverEvidenceUri} target="_blank" rel="noreferrer">Open handover evidence</a>
                      ) : null}
                    </div>

                    <div className="rounded-[1.5rem] border border-sky-200 bg-white/80 px-4 py-3 text-sm text-stone-700 lg:w-[18rem]">
                      <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Trigger control</p>
                      <p className="mt-3"><span className="font-semibold text-stone-800">Runtime:</span> {handover.runtimeKey}</p>
                      <p className="mt-2"><span className="font-semibold text-stone-800">Projection:</span> {handover.releaseProjectionId ?? 'ไม่ระบุ'}</p>
                      <p className="mt-2"><span className="font-semibold text-stone-800">Rider:</span> {handover.riderReference ?? 'ไม่ระบุ'}</p>
                      <p className="mt-2"><span className="font-semibold text-stone-800">Manage permission:</span> {canManageThisTrigger ? 'granted' : 'read only'}</p>
                    </div>
                  </div>

                  <div className="mt-5">
                    <OpenCapaFromTriggerForm
                      draft={draft}
                      canManage={canManageThisTrigger}
                      isBusy={isBusy}
                      submitLabel="Open dispatch CAPA"
                      helperText="เปิด CAPA จาก source handover row นี้โดยตรง โดย owner และ due-at ถูก prefill จาก live employee claim กับ handover severity heuristic แล้ว แต่ยังปรับได้ก่อน submit"
                      onChange={(patch) => setDispatchOpenDrafts((current) => ({
                        ...current,
                        [handover.id]: {
                          ...(current[handover.id] ?? buildDispatchCapaOpenFormState(handover, backendSnapshot.liveClaims)),
                          ...patch,
                        },
                      }))}
                      onSubmit={() => {
                        void handleOpenDispatchCapaSubmit(handover);
                      }}
                    />
                  </div>
                </article>
              );
            })}
          </div>
        </article>

        <article className="rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm shadow-stone-200/60">
          <SectionHeading
            eyebrow="Trigger inbox"
            title={`Operational overrides · ${overrideTriggerInbox.length}`}
            detail="operational override requests ที่ยังไม่ถูก link เป็น CAPA case ช่วยให้ governance เปิด follow-up จาก approval context เดิมโดยไม่ต้องจำกัดแค่แถวล่าสุด"
          />

          <div className="mt-5 grid gap-4">
            {overrideTriggerInbox.length === 0 ? (
              <div className="rounded-[1.5rem] border border-dashed border-stone-300 bg-stone-50 px-4 py-6 text-sm text-stone-500">
                ไม่มี operational override source rows ที่ยังไม่ถูก link เป็น CAPA case ใน snapshot ล่าสุด
              </div>
            ) : overrideTriggerInbox.map((overrideRequest) => {
              const draft = overrideOpenDrafts[overrideRequest.id] ?? buildOperationalOverrideCapaOpenFormState(overrideRequest, backendSnapshot.liveClaims);
              const canManageThisTrigger = canManageCapa(backendSnapshot.liveClaims, overrideRequest.siteCode);
              const isBusy = openingTriggerIds[overrideRequest.id] === true;

              return (
                <article key={overrideRequest.id} className="rounded-[1.75rem] border border-amber-200 bg-amber-50/60 p-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <ToneBadge label={formatEnumLabel(overrideRequest.requestStatus)} tone={getOverrideStatusTone(overrideRequest.requestStatus)} />
                        <span className="text-sm font-semibold text-stone-800">{overrideRequest.overrideCode}</span>
                        <span className="text-sm text-stone-500">{overrideRequest.siteCode}</span>
                      </div>
                      <h3 className="mt-3 text-lg font-black text-stone-800">{overrideRequest.title}</h3>
                      <div className="mt-3 grid gap-2 text-sm text-stone-700 md:grid-cols-2">
                        <p><span className="font-semibold text-stone-800">Target:</span> {formatEnumLabel(overrideRequest.targetScope)} / {overrideRequest.targetKey ?? 'ไม่ระบุ'}</p>
                        <p><span className="font-semibold text-stone-800">Request type:</span> {formatEnumLabel(overrideRequest.requestType)}</p>
                        <p><span className="font-semibold text-stone-800">Risk:</span> {formatEnumLabel(overrideRequest.riskLevel)}</p>
                        <p><span className="font-semibold text-stone-800">Requested by:</span> {overrideRequest.requestedBy}</p>
                        <p><span className="font-semibold text-stone-800">Effective from:</span> {formatTimestamp(overrideRequest.effectiveFrom)}</p>
                        <p><span className="font-semibold text-stone-800">Effective until:</span> {formatTimestamp(overrideRequest.effectiveUntil)}</p>
                      </div>
                      <p className="mt-3 text-sm text-stone-700">{overrideRequest.justification}</p>
                      {overrideRequest.reviewNotes ? <p className="mt-2 text-sm text-stone-700">Review notes: {overrideRequest.reviewNotes}</p> : null}
                      {overrideRequest.evidenceUri ? (
                        <a className="mt-3 inline-flex text-sm font-semibold text-amber-800 underline" href={overrideRequest.evidenceUri} target="_blank" rel="noreferrer">Open override evidence</a>
                      ) : null}
                    </div>

                    <div className="rounded-[1.5rem] border border-amber-200 bg-white/80 px-4 py-3 text-sm text-stone-700 lg:w-[18rem]">
                      <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Trigger control</p>
                      <p className="mt-3"><span className="font-semibold text-stone-800">Runtime:</span> {overrideRequest.runtimeKey ?? 'ไม่ระบุ'}</p>
                      <p className="mt-2"><span className="font-semibold text-stone-800">Projection:</span> {overrideRequest.releaseProjectionId ?? 'ไม่ระบุ'}</p>
                      <p className="mt-2"><span className="font-semibold text-stone-800">Approved by:</span> {overrideRequest.approvedBy ?? 'ยังไม่อนุมัติ'}</p>
                      <p className="mt-2"><span className="font-semibold text-stone-800">Manage permission:</span> {canManageThisTrigger ? 'granted' : 'read only'}</p>
                    </div>
                  </div>

                  <div className="mt-5">
                    <OpenCapaFromTriggerForm
                      draft={draft}
                      canManage={canManageThisTrigger}
                      isBusy={isBusy}
                      submitLabel="Open override CAPA"
                      helperText="เปิด CAPA จาก override request เดิมโดย owner และ due-at ถูก prefill จาก live employee claim, risk level, และ effective window แล้ว แต่ยังปรับได้ก่อน submit"
                      onChange={(patch) => setOverrideOpenDrafts((current) => ({
                        ...current,
                        [overrideRequest.id]: {
                          ...(current[overrideRequest.id] ?? buildOperationalOverrideCapaOpenFormState(overrideRequest, backendSnapshot.liveClaims)),
                          ...patch,
                        },
                      }))}
                      onSubmit={() => {
                        void handleOpenOverrideCapaSubmit(overrideRequest);
                      }}
                    />
                  </div>
                </article>
              );
            })}
          </div>
        </article>
      </section>

      <section className="rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm shadow-stone-200/60">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeading
            eyebrow="Queue filters"
            title="Visible queue"
            detail="ค้นหาด้วย CAPA code, trigger reference, site, owner, หรือ source identifiers เพื่อไล่ข้าม trigger ได้จากหน้ากลาง"
          />
          <label className="block text-sm font-semibold text-stone-700 lg:w-[22rem]">
            Search cases
            <input
              className={fieldClassName}
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="CAPA code, ENV-001, ORD-001, OVR-001, site, owner..."
            />
          </label>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {statusCounts.map(({ status, count }) => (
            <ToneBadge key={status} label={`${getCapaCaseStatusLabel(status)} ${count}`} tone={getCaseStatusTone(status)} />
          ))}
        </div>

        {liveSnapshot.error ? <div className="mt-5"><MessageBanner message={{ tone: 'danger', text: liveSnapshot.error }} /></div> : null}

        <div className="mt-6 grid gap-5">
          {visibleCases.length === 0 ? (
            <div className="rounded-[1.75rem] border border-dashed border-stone-300 bg-stone-50 px-5 py-8 text-center text-sm text-stone-500">
              ไม่พบ CAPA cases ใน current queue{searchQuery.trim().length > 0 ? ' ตามเงื่อนไขค้นหานี้' : ''}
            </div>
          ) : visibleCases.map((capaCase) => {
            const environmentalCheck = capaCase.triggerReferenceId ? environmentalCheckById.get(capaCase.triggerReferenceId) : undefined;
            const dispatchHandover = capaCase.triggerReferenceId ? dispatchHandoverById.get(capaCase.triggerReferenceId) : undefined;
            const operationalOverride = capaCase.triggerReferenceId ? operationalOverrideById.get(capaCase.triggerReferenceId) : undefined;
            const evidenceRows = evidenceByCaseId.get(capaCase.id) ?? [];
            const draft = caseDrafts[capaCase.id] ?? createDefaultCapaCaseActionDraft(capaCase);
            const canManageThisCase = canManageCapa(backendSnapshot.liveClaims, capaCase.siteCode);
            const isBusy = busyCaseIds[capaCase.id] === true;
            const attentionLevel = getCapaAttentionLevel(capaCase);
            const transitionState = resolveCapaTransitionState(capaCase.status, draft.nextStatus);
            const isTerminalCase = transitionState.isTerminalCase;
            const hasEvidencePayload = draft.evidenceUri.trim().length > 0 || draft.evidenceNote.trim().length > 0;
            const transitionConstraint = transitionState.nextStatusIsValid
              ? getCapaTransitionConstraint({
                caseId: capaCase.id,
                nextStatus: transitionState.selectedNextStatus as CapaCaseStatus,
                rootCause: draft.rootCause,
                correctiveAction: draft.correctiveAction,
                preventiveAction: draft.preventiveAction,
                verificationNotes: draft.verificationNotes,
              })
              : null;

            return (
              <article key={capaCase.id} className="rounded-[2rem] border border-stone-200 bg-stone-50/70 p-5 shadow-sm shadow-stone-200/60">
                <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <ToneBadge label={getCapaCaseStatusLabel(capaCase.status)} tone={getCaseStatusTone(capaCase.status)} />
                      <ToneBadge label={getCapaTriggerTypeLabel(capaCase.triggerType)} tone="neutral" />
                      <ToneBadge label={getCapaAttentionLabel(attentionLevel)} tone={getAttentionTone(attentionLevel)} />
                      <span className="text-sm font-semibold text-stone-800">{capaCase.capaCode}</span>
                      <span className="text-sm text-stone-500">{capaCase.siteCode}</span>
                    </div>
                    <h3 className="mt-3 text-xl font-black text-stone-800">{capaCase.title}</h3>
                    <p className="mt-2 max-w-3xl text-sm leading-6 text-stone-600">{capaCase.problemStatement}</p>
                    <div className="mt-4 grid gap-2 text-sm text-stone-700 md:grid-cols-2">
                      <p><span className="font-semibold text-stone-800">Owner:</span> {capaCase.ownerEmployeeCode}</p>
                      <p><span className="font-semibold text-stone-800">Due:</span> {formatTimestamp(capaCase.dueAt)}</p>
                      <p><span className="font-semibold text-stone-800">Updated:</span> {formatTimestamp(capaCase.updatedAt)}</p>
                      <p><span className="font-semibold text-stone-800">Verified by:</span> {capaCase.verifiedBy ?? 'ยังไม่ verify'}</p>
                    </div>
                    {capaCase.containmentAction ? <p className="mt-3 text-sm text-stone-700"><span className="font-semibold text-stone-800">Containment:</span> {capaCase.containmentAction}</p> : null}
                  </div>

                  <div className="rounded-[1.5rem] border border-stone-200 bg-white px-4 py-3 text-sm text-stone-700 xl:w-[19rem]">
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Case control</p>
                    <p className="mt-3"><span className="font-semibold text-stone-800">Manage permission:</span> {canManageThisCase ? 'granted' : 'read only'}</p>
                    <p className="mt-2"><span className="font-semibold text-stone-800">Evidence rows:</span> {evidenceRows.length}</p>
                    <p className="mt-2"><span className="font-semibold text-stone-800">Created:</span> {formatTimestamp(capaCase.createdAt)}</p>
                    <p className="mt-2"><span className="font-semibold text-stone-800">Closed:</span> {formatTimestamp(capaCase.closedAt)}</p>
                  </div>
                </div>

                <div className="mt-5">
                  <TriggerContextSummary
                    capaCase={capaCase}
                    environmentalCheck={environmentalCheck}
                    dispatchHandover={dispatchHandover}
                    operationalOverride={operationalOverride}
                  />
                </div>

                <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
                  <section className="rounded-[1.75rem] border border-stone-200 bg-white p-5">
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Evidence chain</p>
                    <div className="mt-4">
                      <EvidenceList evidenceRows={evidenceRows} />
                    </div>
                  </section>

                  <section className="rounded-[1.75rem] border border-stone-200 bg-white p-5">
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Case actions</p>
                    {!canManageThisCase ? (
                      <div className="mt-4 rounded-[1.25rem] border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                        Session นี้อ่านเคสได้ แต่ยังไม่มี capability `capa.manage` สำหรับ site นี้ จึงแก้ status/evidence ไม่ได้
                      </div>
                    ) : null}

                    <div className="mt-4 grid gap-4">
                      <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4">
                        <p className="text-sm font-semibold text-stone-800">Assignment + due</p>
                        <div className="mt-4 grid gap-4 md:grid-cols-2">
                          <label className="text-sm font-semibold text-stone-700">
                            Owner employee code
                            <input
                              className={fieldClassName}
                              type="text"
                              value={draft.ownerEmployeeCode}
                              onChange={(event) => setCaseDrafts((current) => ({ ...current, [capaCase.id]: { ...draft, ownerEmployeeCode: event.target.value } }))}
                              disabled={!canManageThisCase || isBusy || isTerminalCase}
                              placeholder="EMP-###"
                            />
                          </label>

                          <label className="text-sm font-semibold text-stone-700">
                            Due at
                            <input
                              className={fieldClassName}
                              type="datetime-local"
                              value={draft.dueAt}
                              onChange={(event) => setCaseDrafts((current) => ({ ...current, [capaCase.id]: { ...draft, dueAt: event.target.value } }))}
                              disabled={!canManageThisCase || isBusy || isTerminalCase}
                            />
                          </label>
                        </div>

                        <div className="mt-4 flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              void handleAssignmentSubmit(capaCase);
                            }}
                            className="inline-flex rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 transition hover:border-stone-500 hover:text-stone-900 disabled:cursor-not-allowed disabled:opacity-60"
                            disabled={!canManageThisCase || isBusy || isTerminalCase}
                          >
                            {isBusy ? 'Saving...' : isTerminalCase ? 'Terminal case locked' : 'Update assignment'}
                          </button>
                          <p className="text-sm text-stone-600">{isTerminalCase ? 'Closed และ void cases ล็อก owner/due history ไว้แล้ว; หากต้องทำงานต่อให้ใช้ transition ที่อนุญาตก่อนปิดเคส' : 'ปล่อย Due at ว่างแล้วกด update เพื่อ clear due date ได้โดยไม่แตะ status transition'}</p>
                        </div>
                      </div>

                      <label className="text-sm font-semibold text-stone-700">
                        Next status
                        <select
                          className={fieldClassName}
                          value={transitionState.selectedNextStatus}
                          onChange={(event) => {
                            const nextStatus = event.target.value;
                            if (!isCapaCaseStatus(nextStatus)) {
                              return;
                            }

                            setCaseDrafts((current) => ({
                              ...current,
                              [capaCase.id]: {
                                ...draft,
                                nextStatus,
                              },
                            }));
                          }}
                          disabled={!canManageThisCase || isBusy || isTerminalCase}
                        >
                          {transitionState.nextStatusNeedsReview ? <option value="">Select a current transition</option> : null}
                          {transitionState.transitionOptions.length === 0 ? (
                            <option value="">No further transition</option>
                          ) : transitionState.transitionOptions.map((statusOption) => (
                            <option key={statusOption} value={statusOption}>{getCapaCaseStatusLabel(statusOption)}</option>
                          ))}
                        </select>
                      </label>

                      <label className="text-sm font-semibold text-stone-700">
                        Root cause
                        <textarea
                          className={textAreaClassName}
                          value={draft.rootCause}
                          onChange={(event) => setCaseDrafts((current) => ({ ...current, [capaCase.id]: { ...draft, rootCause: event.target.value } }))}
                          disabled={!canManageThisCase || isBusy || isTerminalCase}
                        />
                      </label>

                      <label className="text-sm font-semibold text-stone-700">
                        Corrective action
                        <textarea
                          className={textAreaClassName}
                          value={draft.correctiveAction}
                          onChange={(event) => setCaseDrafts((current) => ({ ...current, [capaCase.id]: { ...draft, correctiveAction: event.target.value } }))}
                          disabled={!canManageThisCase || isBusy || isTerminalCase}
                        />
                      </label>

                      <label className="text-sm font-semibold text-stone-700">
                        Preventive action
                        <textarea
                          className={textAreaClassName}
                          value={draft.preventiveAction}
                          onChange={(event) => setCaseDrafts((current) => ({ ...current, [capaCase.id]: { ...draft, preventiveAction: event.target.value } }))}
                          disabled={!canManageThisCase || isBusy || isTerminalCase}
                        />
                      </label>

                      <label className="text-sm font-semibold text-stone-700">
                        Verification notes
                        <textarea
                          className={textAreaClassName}
                          value={draft.verificationNotes}
                          onChange={(event) => setCaseDrafts((current) => ({ ...current, [capaCase.id]: { ...draft, verificationNotes: event.target.value } }))}
                          disabled={!canManageThisCase || isBusy || isTerminalCase}
                        />
                      </label>

                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            void handleTransitionSubmit(capaCase);
                          }}
                          className="inline-flex rounded-full bg-stone-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:bg-stone-300"
                          disabled={!canManageThisCase || isBusy || isTerminalCase || !transitionState.nextStatusIsValid || Boolean(transitionConstraint)}
                        >
                          {isBusy ? 'Saving...' : isTerminalCase ? 'Terminal case locked' : transitionState.nextStatusNeedsReview ? 'Review current transition' : 'Update CAPA case'}
                        </button>
                        {transitionState.nextStatusNeedsReview ? <p className="text-sm text-amber-700">{CAPA_TRANSITION_RESELECT_MESSAGE}</p> : null}
                        {transitionConstraint ? <p className="text-sm text-rose-700">{transitionConstraint}</p> : null}
                      </div>

                      <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4">
                        <p className="text-sm font-semibold text-stone-800">Append evidence</p>
                        <label className="mt-4 block text-sm font-semibold text-stone-700">
                          Evidence type
                          <select
                            className={fieldClassName}
                            value={draft.evidenceType}
                            onChange={(event) => setCaseDrafts((current) => ({ ...current, [capaCase.id]: { ...draft, evidenceType: event.target.value } }))}
                            disabled={!canManageThisCase || isBusy}
                          >
                            {capaEvidenceTypeSuggestions.map((evidenceType) => (
                              <option key={evidenceType} value={evidenceType}>{getCapaEvidenceTypeLabel(evidenceType)}</option>
                            ))}
                          </select>
                        </label>
                        <label className="mt-4 block text-sm font-semibold text-stone-700">
                          Evidence URI
                          <input
                            className={fieldClassName}
                            type="url"
                            value={draft.evidenceUri}
                            onChange={(event) => setCaseDrafts((current) => ({ ...current, [capaCase.id]: { ...draft, evidenceUri: event.target.value } }))}
                            disabled={!canManageThisCase || isBusy}
                            placeholder="https://..."
                          />
                        </label>
                        <label className="mt-4 block text-sm font-semibold text-stone-700">
                          Evidence note
                          <textarea
                            className={textAreaClassName}
                            value={draft.evidenceNote}
                            onChange={(event) => setCaseDrafts((current) => ({ ...current, [capaCase.id]: { ...draft, evidenceNote: event.target.value } }))}
                            disabled={!canManageThisCase || isBusy}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            void handleAppendEvidenceSubmit(capaCase);
                          }}
                          className="mt-4 inline-flex rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 transition hover:border-stone-500 hover:text-stone-900 disabled:cursor-not-allowed disabled:opacity-60"
                          disabled={!canManageThisCase || isBusy || !hasEvidencePayload}
                        >
                          {isBusy ? 'Saving...' : !hasEvidencePayload ? 'Add URI or note first' : 'Append evidence'}
                        </button>
                      </div>

                      <p className="text-xs uppercase tracking-[0.18em] text-stone-400">Transitions write root cause, corrective action, preventive action, and verification notes through the CAPA RPC layer.</p>
                    </div>
                  </section>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}