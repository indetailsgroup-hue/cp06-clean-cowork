import { useEffect, useMemo, useState } from 'react';
import { canManageCapa, canRecordEnvironmentalCheck } from '../../data/accessControl';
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
  defaultEnvironmentalPilotSiteCode,
  environmentalCheckTypeSuggestions,
  environmentalStationSuggestions,
  environmentalZoneSuggestions,
  getEnvironmentalCheckTypeLabel,
  getEnvironmentalStationLabel,
  getEnvironmentalZoneLabel,
  getMeasurePassFailLabel,
  measurePassFailStatuses,
  requiresEnvironmentalFollowUp,
  type MeasurePassFailStatus,
} from '../../data/environmentalChecks';
import {
  appendCapaEvidence,
  createEmptyCapaLiveSnapshot,
  getCapaTransitionConstraint,
  loadCapaLiveSnapshot,
  openCapaCase,
  transitionCapaCase,
  updateCapaCaseAssignment,
  type CapaCaseSummary,
  type CapaEvidenceSummary,
} from '../../data/capaBackend';
import {
  buildEnvironmentalCapaOpenFormState,
  formatDateTimeLocalInputValue,
  getCapaAttentionLabel,
  getCapaAttentionLevel,
  summarizeCapaAttention,
  type CapaOpenFormState,
} from '../../data/capaOrchestration';
import {
  createEmptyEnvironmentalChecksLiveSnapshot,
  createLocalOnlyEnvironmentalChecksBackendSnapshot,
  loadEnvironmentalChecksBackendSnapshot,
  loadEnvironmentalChecksLiveSnapshot,
  normalizeEnvironmentalChecksBackendError,
  recordEnvironmentalCheck,
  signInEnvironmentalChecksSession,
  signOutEnvironmentalChecksSession,
  subscribeToEnvironmentalChecksSessionChanges,
  type EnvironmentalCheckSummary,
  type EnvironmentalChecksBackendSnapshot,
} from '../../data/environmentalChecksBackend';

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

type EnvironmentalCheckFormState = {
  checkCode: string;
  siteCode: string;
  zoneCode: string;
  stationCode: string;
  batchId: string;
  releaseProjectionId: string;
  checkType: string;
  measuredValue: string;
  measurementUnit: string;
  resultStatus: MeasurePassFailStatus;
  evidenceUri: string;
  followUpRequired: boolean;
  notes: string;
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
    title: 'Hygiene evidence lane',
    emphasis: 'ATP swab, sanitation verification, environmental observations',
    detail: 'surface นี้บันทึก hygiene evidence ลง environmental_checks โดยตรงผ่าน RPC เดิม ไม่อาศัย external spreadsheet เป็น primary truth แล้ว',
    tone: 'success',
  },
  {
    title: 'Site-scoped truth',
    emphasis: 'RLS ผูก site_code หรือ governance role เสมอ',
    detail: 'branch operator / branch manager บันทึกได้เฉพาะ site ที่ claim อนุญาต ส่วน governance roles ใช้ lane เดียวกันเพื่อตรวจ cross-site evidence ได้',
    tone: 'warning',
  },
  {
    title: 'Pilot boundary',
    emphasis: 'branch menu ยังไม่ถูกขยาย แต่ live session path ใช้งานจริงได้แล้ว',
    detail: 'current main เปิด environmental lane ผ่าน special tab กลางก่อน เพื่อปิด contract gap โดยไม่รื้อ branch navigation ทั้งก้อนในรอบเดียว',
    tone: 'neutral',
  },
];

const governanceChecklist: readonly string[] = [
  'site_code ต้องตรงกับ site access ของ actor หรือ governance override ตาม policy',
  'ถ้าผูก batch_id ระบบจะบังคับให้ batch site ตรงกับ environmental check site',
  'follow_up_required ควรถูกเปิดทุกครั้งเมื่อ result_status เป็น fail หรือ warning ที่ต้อง escalate',
  'evidence_uri และ notes ควรพอให้ QA ตามกลับไปยังภาพ/ATP sheet/issue log ได้จริง',
];

const fieldClassName = 'mt-1 w-full rounded-2xl border border-stone-200 bg-white px-3 py-2 text-sm text-stone-700 outline-none transition focus:border-stone-400';
const textAreaClassName = `${fieldClassName} min-h-24 resize-y`;

function createDefaultEnvironmentalCheckFormState(siteCode: string = defaultEnvironmentalPilotSiteCode): EnvironmentalCheckFormState {
  return {
    checkCode: '',
    siteCode,
    zoneCode: '',
    stationCode: '',
    batchId: '',
    releaseProjectionId: '',
    checkType: '',
    measuredValue: '',
    measurementUnit: '',
    resultStatus: 'na',
    evidenceUri: '',
    followUpRequired: false,
    notes: '',
  };
}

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

function toIsoStringOrNull(value: string): string | null {
  const normalizedValue = value.trim();
  if (normalizedValue.length === 0) {
    return null;
  }

  const parsedDate = new Date(normalizedValue);
  if (Number.isNaN(parsedDate.getTime())) {
    return null;
  }

  return parsedDate.toISOString();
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

function formatMeasurement(check: EnvironmentalCheckSummary): string {
  if (typeof check.measuredValue !== 'number') {
    return 'no numeric measurement';
  }

  return check.measurementUnit ? `${check.measuredValue} ${check.measurementUnit}` : String(check.measuredValue);
}

function getStatusTone(status: string): MessageTone {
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

function getCapaStatusTone(status: string): MessageTone {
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

function getCapaAttentionTone(level: ReturnType<typeof getCapaAttentionLevel>): MessageTone {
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

function shouldSuggestCapaEscalation(check: EnvironmentalCheckSummary): boolean {
  return check.followUpRequired || check.resultStatus === 'fail';
}

function getContextString(context: Record<string, unknown>, key: string): string | null {
  const value = context[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function getCapaCaseSearchText(capaCase: CapaCaseSummary): string {
  return [
    capaCase.capaCode,
    capaCase.siteCode,
    capaCase.title,
    capaCase.problemStatement,
    capaCase.ownerEmployeeCode,
    String(capaCase.status),
    getContextString(capaCase.context, 'check_code'),
    getContextString(capaCase.context, 'zone_code'),
    getContextString(capaCase.context, 'batch_code'),
  ]
    .filter((value): value is string => Boolean(value))
    .join(' ')
    .toLowerCase();
}

function getModeTone(snapshot: EnvironmentalChecksBackendSnapshot): MessageTone {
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
      <p className="mt-2 text-sm leading-relaxed text-stone-600">{detail}</p>
    </div>
  );
}

export function EnvironmentalChecksTab() {
  const [backendSnapshot, setBackendSnapshot] = useState(() => createLocalOnlyEnvironmentalChecksBackendSnapshot());
  const [liveSnapshot, setLiveSnapshot] = useState(() => createEmptyEnvironmentalChecksLiveSnapshot());
  const [capaSnapshot, setCapaSnapshot] = useState(() => createEmptyCapaLiveSnapshot());
  const [authMessage, setAuthMessage] = useState<InlineMessage | null>(null);
  const [actionMessage, setActionMessage] = useState<InlineMessage | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [openingCapaCheckId, setOpeningCapaCheckId] = useState<string | null>(null);
  const [updatingAssignmentCaseId, setUpdatingAssignmentCaseId] = useState<string | null>(null);
  const [transitioningCapaCaseId, setTransitioningCapaCaseId] = useState<string | null>(null);
  const [appendingEvidenceCaseId, setAppendingEvidenceCaseId] = useState<string | null>(null);
  const [liveEmail, setLiveEmail] = useState('');
  const [livePassword, setLivePassword] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [capaSearchQuery, setCapaSearchQuery] = useState('');
  const [checkForm, setCheckForm] = useState<EnvironmentalCheckFormState>(() => createDefaultEnvironmentalCheckFormState());
  const [capaOpenDrafts, setCapaOpenDrafts] = useState<Record<string, CapaOpenFormState>>({});
  const [capaCaseDrafts, setCapaCaseDrafts] = useState<Record<string, CapaCaseActionDraft>>({});
  const { beginRequest: beginRefreshRequest } = useLatestRequestGate();

  const selectedBatch = useMemo(() => (
    liveSnapshot.recentBatches.find((batch) => batch.id === checkForm.batchId) ?? null
  ), [checkForm.batchId, liveSnapshot.recentBatches]);
  const lockedSiteCode = selectedBatch?.siteCode ?? null;
  const lockedReleaseProjectionId = selectedBatch?.releaseProjectionId ?? null;
  const effectiveCheckSiteCode = lockedSiteCode ?? checkForm.siteCode;
  const canRecordCurrentSite = canRecordEnvironmentalCheck(backendSnapshot.liveClaims, effectiveCheckSiteCode);
  const linkedCheckById = useMemo(() => new Map(liveSnapshot.checks.map((check) => [check.id, check])), [liveSnapshot.checks]);
  const linkedCapaCasesByCheckId = useMemo(() => {
    const nextMap = new Map<string, CapaCaseSummary[]>();

    capaSnapshot.cases.forEach((capaCase) => {
      if (capaCase.triggerType !== 'environmental_check' || !capaCase.triggerReferenceId) {
        return;
      }

      const linkedCases = nextMap.get(capaCase.triggerReferenceId) ?? [];
      linkedCases.push(capaCase);
      nextMap.set(capaCase.triggerReferenceId, linkedCases);
    });

    return nextMap;
  }, [capaSnapshot.cases]);
  const evidenceByCaseId = useMemo(() => {
    const nextMap = new Map<string, CapaEvidenceSummary[]>();

    capaSnapshot.evidence.forEach((evidence) => {
      const linkedEvidence = nextMap.get(evidence.caseId) ?? [];
      linkedEvidence.push(evidence);
      nextMap.set(evidence.caseId, linkedEvidence);
    });

    return nextMap;
  }, [capaSnapshot.evidence]);
  const visibleChecks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (query.length === 0) {
      return liveSnapshot.checks;
    }

    return liveSnapshot.checks.filter((check) => (
      check.checkCode.toLowerCase().includes(query)
      || check.siteCode.toLowerCase().includes(query)
      || check.zoneCode.toLowerCase().includes(query)
      || check.checkType.toLowerCase().includes(query)
      || String(check.resultStatus).toLowerCase().includes(query)
      || (check.batchCode ?? '').toLowerCase().includes(query)
    ));
  }, [liveSnapshot.checks, searchQuery]);
  const visibleCapaCases = useMemo(() => {
    const query = capaSearchQuery.trim().toLowerCase();
    if (query.length === 0) {
      return capaSnapshot.cases;
    }

    return capaSnapshot.cases.filter((capaCase) => getCapaCaseSearchText(capaCase).includes(query));
  }, [capaSearchQuery, capaSnapshot.cases]);
  const capaStatusCounts = useMemo(() => capaCaseStatuses.map((status) => ({
    status,
    count: capaSnapshot.cases.filter((capaCase) => capaCase.status === status).length,
  })), [capaSnapshot.cases]);
  const capaAttentionSummary = useMemo(() => summarizeCapaAttention(capaSnapshot.cases), [capaSnapshot.cases]);

  const siteOptions = useMemo(() => {
    const entries = new Set<string>([
      backendSnapshot.defaultSiteCode,
      ...backendSnapshot.liveClaims.siteCodes,
      ...liveSnapshot.recentBatches.map((batch) => batch.siteCode),
      defaultEnvironmentalPilotSiteCode,
    ]);

    return [...entries].filter((siteCode) => siteCode.trim().length > 0);
  }, [backendSnapshot.defaultSiteCode, backendSnapshot.liveClaims.siteCodes, liveSnapshot.recentBatches]);

  const filteredBatches = useMemo(() => (
    checkForm.siteCode.trim().length === 0
      ? liveSnapshot.recentBatches
      : liveSnapshot.recentBatches.filter((batch) => batch.siteCode === checkForm.siteCode)
  ), [checkForm.siteCode, liveSnapshot.recentBatches]);

  async function refreshLiveState(announceSuccess: boolean = false, isActive: (() => boolean) | null = null) {
    const refreshRequest = beginRefreshRequest();
    const shouldApply = () => (isActive ? isActive() : true) && refreshRequest.isCurrent();
    if (shouldApply()) {
      setIsRefreshing(true);
    }

    try {
      const nextBackendSnapshot = await loadEnvironmentalChecksBackendSnapshot();
      if (!shouldApply()) {
        return;
      }

      setBackendSnapshot(nextBackendSnapshot);

      if (nextBackendSnapshot.mode !== 'supabase-ready') {
        setLiveSnapshot(createEmptyEnvironmentalChecksLiveSnapshot());
        setCapaSnapshot(createEmptyCapaLiveSnapshot());
        if (announceSuccess) {
          setActionMessage({ tone: getModeTone(nextBackendSnapshot), text: nextBackendSnapshot.detail });
        }
        return;
      }

      const nextLiveSnapshot = await loadEnvironmentalChecksLiveSnapshot();
      if (!shouldApply()) {
        return;
      }

      const nextCapaSnapshot = await loadCapaLiveSnapshot({
        linkedTriggerReferences: nextLiveSnapshot.error
          ? []
          : [{
            triggerType: 'environmental_check',
            triggerReferenceIds: nextLiveSnapshot.checks.map((check) => check.id),
          }],
      });
      if (!shouldApply()) {
        return;
      }

      setLiveSnapshot(nextLiveSnapshot);
      setCapaSnapshot(nextCapaSnapshot);

      if (nextLiveSnapshot.error || nextCapaSnapshot.error) {
        const errorLabel = nextLiveSnapshot.error ? 'environmental snapshot' : 'CAPA snapshot';
        const errorMessage = nextLiveSnapshot.error ?? nextCapaSnapshot.error ?? 'unknown live error';
        setActionMessage({ tone: 'danger', text: `Live ${errorLabel} failed: ${errorMessage}` });
      } else if (announceSuccess) {
        setActionMessage({
          tone: 'success',
          text: `Refreshed ${nextLiveSnapshot.checks.length} visible checks, ${nextLiveSnapshot.recentBatches.length} recent batches, and ${nextCapaSnapshot.cases.length} CAPA cases`,
        });
      }
    } catch (error) {
      if (!shouldApply()) {
        return;
      }

      setBackendSnapshot((currentSnapshot) => ({
        mode: 'supabase-error',
        sourceLabel: 'Supabase error',
        detail: normalizeEnvironmentalChecksBackendError(error instanceof Error ? error : String(error)),
        actor: null,
        liveClaims: currentSnapshot.liveClaims,
        liveCheckCount: null,
        defaultSiteCode: currentSnapshot.defaultSiteCode,
        configured: true,
      }));
      setLiveSnapshot(createEmptyEnvironmentalChecksLiveSnapshot());
      setCapaSnapshot(createEmptyCapaLiveSnapshot());
      setActionMessage({
        tone: 'danger',
        text: `Refresh failed: ${normalizeEnvironmentalChecksBackendError(error instanceof Error ? error : String(error))}`,
      });
    } finally {
      if (shouldApply()) {
        setIsRefreshing(false);
      }
    }
  }

  useEffect(() => {
    let isMounted = true;

    void refreshLiveState(false, () => isMounted);

    const unsubscribe = subscribeToEnvironmentalChecksSessionChanges({
      onChange: () => {
        void refreshLiveState(true, () => isMounted);
      },
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    setCheckForm((current) => (
      current.siteCode.trim().length > 0
        ? current
        : { ...current, siteCode: backendSnapshot.defaultSiteCode }
    ));
  }, [backendSnapshot.defaultSiteCode]);

  async function handleSignIn() {
    setIsSigningIn(true);
    try {
      const result = await signInEnvironmentalChecksSession({ email: liveEmail, password: livePassword });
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
      const result = await signOutEnvironmentalChecksSession();
      setAuthMessage({ tone: result.ok ? 'success' : 'danger', text: result.message });
      if (result.ok) {
        await refreshLiveState(true);
      }
    } finally {
      setIsSigningOut(false);
    }
  }

  async function handleRecordEnvironmentalCheckSubmit() {
    const measuredValueText = checkForm.measuredValue.trim();
    const measuredValue = measuredValueText.length > 0 ? Number(measuredValueText) : null;
    const normalizedSiteCode = checkForm.siteCode.trim();
    const effectiveSiteCode = lockedSiteCode ?? normalizedSiteCode;
    const normalizedReleaseProjectionId = checkForm.releaseProjectionId.trim();
    const effectiveReleaseProjectionId = lockedReleaseProjectionId ?? normalizedReleaseProjectionId;

    if (measuredValueText.length > 0 && Number.isNaN(measuredValue)) {
      setActionMessage({ tone: 'danger', text: 'Measured value ต้องเป็นตัวเลขหรือปล่อยว่าง' });
      return;
    }

    if (lockedSiteCode !== null && normalizedSiteCode.length > 0 && normalizedSiteCode !== lockedSiteCode) {
      setActionMessage({
        tone: 'danger',
        text: `Linked batch ${selectedBatch?.batchCode ?? selectedBatch?.id ?? checkForm.batchId} ล็อก site code ไว้ที่ ${lockedSiteCode}`,
      });
      return;
    }

    if (lockedReleaseProjectionId !== null && normalizedReleaseProjectionId.length > 0 && normalizedReleaseProjectionId !== lockedReleaseProjectionId) {
      setActionMessage({
        tone: 'danger',
        text: `Linked batch ${selectedBatch?.batchCode ?? selectedBatch?.id ?? checkForm.batchId} ล็อก release projection ไว้ที่ ${lockedReleaseProjectionId}`,
      });
      return;
    }

    if (requiresEnvironmentalFollowUp(checkForm.resultStatus) && !checkForm.followUpRequired) {
      setActionMessage({ tone: 'danger', text: 'Warning และ fail environmental checks ต้องตั้ง follow-up required = true ก่อนบันทึก' });
      return;
    }

    setIsRecording(true);
    try {
      const result = await recordEnvironmentalCheck({
        input: {
          checkCode: checkForm.checkCode,
          siteCode: effectiveSiteCode,
          zoneCode: checkForm.zoneCode,
          stationCode: checkForm.stationCode,
          batchId: checkForm.batchId,
          releaseProjectionId: effectiveReleaseProjectionId,
          checkType: checkForm.checkType,
          measuredValue,
          measurementUnit: checkForm.measurementUnit,
          resultStatus: checkForm.resultStatus,
          evidenceUri: checkForm.evidenceUri,
          followUpRequired: checkForm.followUpRequired,
          notes: checkForm.notes,
        },
      });

      setActionMessage({ tone: result.ok ? 'success' : 'danger', text: result.message });
      if (result.ok) {
        const retainedSiteCode = effectiveSiteCode.trim() || backendSnapshot.defaultSiteCode;
        setCheckForm(createDefaultEnvironmentalCheckFormState(retainedSiteCode));
        await refreshLiveState(false);
      }
    } finally {
      setIsRecording(false);
    }
  }

  async function handleOpenCapaCaseSubmit(check: EnvironmentalCheckSummary) {
    const draft = capaOpenDrafts[check.id] ?? buildEnvironmentalCapaOpenFormState(check, backendSnapshot.liveClaims);
    const dueAt = toIsoStringOrNull(draft.dueAt);

    if (draft.dueAt.trim().length > 0 && dueAt === null) {
      setActionMessage({ tone: 'danger', text: 'Due at ต้องเป็นวันเวลาที่ถูกต้องก่อนเปิด CAPA case' });
      return;
    }

    setOpeningCapaCheckId(check.id);
    try {
      const result = await openCapaCase({
        input: {
          capaCode: draft.capaCode,
          siteCode: check.siteCode,
          triggerType: 'environmental_check',
          title: draft.title,
          problemStatement: draft.problemStatement,
          ownerEmployeeCode: draft.ownerEmployeeCode,
          triggerReferenceId: check.id,
          dueAt,
          containmentAction: draft.containmentAction,
          context: {
            check_code: check.checkCode,
            zone_code: check.zoneCode,
            station_code: check.stationCode,
            check_type: check.checkType,
            result_status: check.resultStatus,
            batch_id: check.batchId,
            batch_code: check.batchCode,
            release_projection_id: check.releaseProjectionId,
            measured_value: check.measuredValue,
            measurement_unit: check.measurementUnit,
            observed_at: check.observedAt,
            observed_by: check.observedBy,
            evidence_uri: check.evidenceUri,
            follow_up_required: check.followUpRequired,
            notes: check.notes,
          },
        },
      });

      setActionMessage({ tone: result.ok ? 'success' : 'danger', text: result.message });
      if (result.ok) {
        setCapaOpenDrafts((current) => {
          const nextDrafts = { ...current };
          delete nextDrafts[check.id];
          return nextDrafts;
        });
        await refreshLiveState(false);
      }
    } finally {
      setOpeningCapaCheckId(null);
    }
  }

  async function handleAppendCapaEvidenceSubmit(capaCase: CapaCaseSummary) {
    const draft = capaCaseDrafts[capaCase.id] ?? createDefaultCapaCaseActionDraft(capaCase);
    if (draft.evidenceUri.trim().length === 0 && draft.evidenceNote.trim().length === 0) {
      setActionMessage({ tone: 'danger', text: 'ต้องกรอก evidence URI หรือ note อย่างน้อยหนึ่งอย่างก่อน append evidence' });
      return;
    }

    setAppendingEvidenceCaseId(capaCase.id);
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
        setCapaCaseDrafts((current) => ({
          ...current,
          [capaCase.id]: {
            ...draft,
            evidenceUri: '',
            evidenceNote: '',
          },
        }));
        await refreshLiveState(false);
      }
    } finally {
      setAppendingEvidenceCaseId(null);
    }
  }

  async function handleTransitionCapaCaseSubmit(capaCase: CapaCaseSummary) {
    const draft = capaCaseDrafts[capaCase.id] ?? createDefaultCapaCaseActionDraft(capaCase);
    const transitionState = resolveCapaTransitionState(capaCase.status, draft.nextStatus);

    if (transitionState.isTerminalCase) {
      setActionMessage({ tone: 'danger', text: 'Closed และ void CAPA cases เป็น terminal state จึงเปลี่ยน status เพิ่มไม่ได้' });
      return;
    }

    if (!transitionState.nextStatusIsValid) {
      setActionMessage({ tone: 'danger', text: CAPA_TRANSITION_RESELECT_MESSAGE });
      return;
    }

    const transitionConstraint = getCapaTransitionConstraint({
      caseId: capaCase.id,
      nextStatus: transitionState.selectedNextStatus as CapaCaseStatus,
      rootCause: draft.rootCause,
      correctiveAction: draft.correctiveAction,
      preventiveAction: draft.preventiveAction,
      verificationNotes: draft.verificationNotes,
    });

    if (transitionConstraint) {
      setActionMessage({ tone: 'danger', text: transitionConstraint });
      return;
    }

    setTransitioningCapaCaseId(capaCase.id);
    try {
      const result = await transitionCapaCase({
        input: {
          caseId: capaCase.id,
          currentStatus: capaCase.status,
          nextStatus: transitionState.selectedNextStatus as CapaCaseStatus,
          rootCause: draft.rootCause,
          correctiveAction: draft.correctiveAction,
          preventiveAction: draft.preventiveAction,
          verificationNotes: draft.verificationNotes,
          expectedUpdatedAt: capaCase.updatedAt,
        },
      });

      setActionMessage({ tone: result.ok ? 'success' : 'danger', text: result.message });
      if (result.ok) {
        setCapaCaseDrafts((current) => {
          const nextDrafts = { ...current };
          delete nextDrafts[capaCase.id];
          return nextDrafts;
        });
        await refreshLiveState(false);
      }
    } finally {
      setTransitioningCapaCaseId(null);
    }
  }

  async function handleAssignmentSubmit(capaCase: CapaCaseSummary) {
    const draft = capaCaseDrafts[capaCase.id] ?? createDefaultCapaCaseActionDraft(capaCase);
    if (isTerminalCapaCaseStatus(capaCase.status)) {
      setActionMessage({ tone: 'danger', text: 'Closed และ void CAPA cases เป็น terminal state จึงอัปเดต assignment หรือ due date เพิ่มไม่ได้' });
      return;
    }
    const dueAt = toIsoStringOrNull(draft.dueAt);

    if (draft.dueAt.trim().length > 0 && dueAt === null) {
      setActionMessage({ tone: 'danger', text: 'Due at ต้องเป็นวันเวลาที่ถูกต้องก่อนอัปเดต assignment' });
      return;
    }

    setUpdatingAssignmentCaseId(capaCase.id);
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
      setUpdatingAssignmentCaseId(null);
    }
  }

  return (
    <div className="grid grid-cols-12 gap-6">
      <section className="col-span-12 xl:col-span-5">
        <div className="rounded-[1.75rem] border border-stone-200 bg-stone-50/70 px-5 py-5 shadow-sm sm:px-6">
          <SectionHeading
            eyebrow="Environmental checks"
            title="Environmental checks + hygiene evidence"
            detail="lane นี้ปิด gap ระหว่าง manual hygiene checklist กับ phase-2B observed execution truth โดยผูกเข้ากับ site-scoped RLS และ record_environmental_check(...)"
          />

          <div className="mt-5 grid gap-4">
            {guidanceCards.map((card) => (
              <article key={card.title} className={['rounded-[1.4rem] border px-4 py-4 shadow-sm', getGuidanceCardClasses(card)].join(' ')}>
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">{card.title}</p>
                <p className="mt-2 text-lg font-black text-stone-800">{card.emphasis}</p>
                <p className="mt-2 text-sm leading-relaxed text-stone-600">{card.detail}</p>
              </article>
            ))}
          </div>

          <div className="mt-6 rounded-[1.4rem] border border-stone-200 bg-white px-4 py-4 shadow-sm">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Release checklist</p>
            <ul className="mt-4 space-y-2 text-sm leading-relaxed text-stone-600">
              {governanceChecklist.map((item) => (
                <li key={item} className="rounded-2xl border border-stone-100 bg-stone-50 px-3 py-3">{item}</li>
              ))}
            </ul>
          </div>

          <div className="mt-6 rounded-[1.4rem] border border-stone-200 bg-white px-4 py-4 shadow-sm">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Common site hints</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {siteOptions.map((siteCode) => (
                <button
                  key={siteCode}
                  type="button"
                  onClick={() => {
                    setCheckForm((current) => ({ ...current, siteCode }));
                  }}
                  className="rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-semibold text-stone-600 transition hover:border-stone-400"
                >
                  {siteCode}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="col-span-12 xl:col-span-7 space-y-6">
        <div className="rounded-[1.75rem] border border-stone-200 bg-white px-5 py-5 shadow-sm sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <SectionHeading
              eyebrow="Live lane"
              title="Supabase environmental checks"
              detail="อ่าน environmental_checks และ recent production_batches ตาม RLS ปัจจุบัน แล้วเขียนผ่าน record_environmental_check(...) เท่านั้น"
            />
            <button
              type="button"
              onClick={() => {
                void refreshLiveState(true);
              }}
              disabled={isRefreshing}
              className="rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 transition hover:border-stone-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isRefreshing ? 'Refreshing…' : 'Refresh live state'}
            </button>
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-3">
            <div className="rounded-[1.25rem] border border-stone-200 bg-stone-50 px-4 py-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Backend mode</p>
              <div className="mt-3"><ToneBadge label={backendSnapshot.mode} tone={getModeTone(backendSnapshot)} /></div>
              <p className="mt-3 text-sm leading-relaxed text-stone-600">{backendSnapshot.detail}</p>
            </div>

            <div className="rounded-[1.25rem] border border-stone-200 bg-stone-50 px-4 py-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Session actor</p>
              <p className="mt-3 text-lg font-black text-stone-800">{backendSnapshot.actor ?? 'ยังไม่มี session'}</p>
              <p className="mt-2 text-sm text-stone-600">Roles: {backendSnapshot.liveClaims.roles.join(', ') || 'none'}</p>
              <p className="mt-1 text-sm text-stone-600">Sites: {backendSnapshot.liveClaims.siteCodes.join(', ') || 'none'}</p>
            </div>

            <div className="rounded-[1.25rem] border border-stone-200 bg-stone-50 px-4 py-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Live coverage</p>
              <p className="mt-3 text-lg font-black text-stone-800">Checks {backendSnapshot.liveCheckCount ?? '—'} · Batches {liveSnapshot.recentBatches.length}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <ToneBadge label={canRecordCurrentSite ? 'record_allowed' : 'record_denied'} tone={canRecordCurrentSite ? 'success' : 'warning'} />
              </div>
              <p className="mt-2 text-sm text-stone-600">Default site: {backendSnapshot.defaultSiteCode}</p>
            </div>
          </div>

          <div className="mt-5 space-y-3">
            {authMessage ? <MessageBanner message={authMessage} /> : null}
            {actionMessage ? <MessageBanner message={actionMessage} /> : null}
          </div>

          {backendSnapshot.mode === 'supabase-ready' ? (
            <div className="mt-5 rounded-[1.25rem] border border-stone-200 bg-stone-50 px-4 py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Authenticated live session</p>
                  <p className="mt-2 text-sm leading-relaxed text-stone-600">ใช้ current JWT claims เพื่ออ่าน/บันทึก hygiene evidence ตาม site policy จริง</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void handleSignOut();
                  }}
                  disabled={isSigningOut}
                  className="rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 transition hover:border-stone-500 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSigningOut ? 'Signing out…' : 'Sign out'}
                </button>
              </div>
            </div>
          ) : backendSnapshot.configured ? (
            <div className="mt-5 rounded-[1.25rem] border border-stone-200 bg-stone-50 px-4 py-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Sign in to live environmental lane</p>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <label className="block text-sm font-medium text-stone-700">
                  Email
                  <input
                    value={liveEmail}
                    onChange={(event) => setLiveEmail(event.target.value)}
                    className={fieldClassName}
                    placeholder="branch.operator@thai-curry.local"
                  />
                </label>
                <label className="block text-sm font-medium text-stone-700">
                  Password
                  <input
                    type="password"
                    value={livePassword}
                    onChange={(event) => setLivePassword(event.target.value)}
                    className={fieldClassName}
                    placeholder="Supabase auth password"
                  />
                </label>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-stone-600">ใช้ branch หรือ governance persona ที่มี site/capability ถูกต้องเพื่อ prove environmental.record path จริง</p>
                <button
                  type="button"
                  onClick={() => {
                    void handleSignIn();
                  }}
                  disabled={isSigningIn}
                  className="rounded-full bg-stone-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSigningIn ? 'Signing in…' : 'Sign in'}
                </button>
              </div>
            </div>
          ) : null}

          {backendSnapshot.mode === 'supabase-ready' ? (
            <div className="mt-5 rounded-[1.25rem] border border-stone-200 bg-stone-50 px-4 py-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Record environmental check</p>
                  <h3 className="mt-2 text-xl font-black text-stone-800">Append hygiene evidence</h3>
                  <p className="mt-2 text-sm leading-relaxed text-stone-600">เชื่อม batch ได้เมื่อมี batch_id ที่มองเห็นภายใต้ session ปัจจุบัน และระบบจะรักษา site consistency ให้เอง</p>
                </div>
                <div className="rounded-2xl border border-stone-200 bg-white px-3 py-3 text-sm text-stone-600">
                  Last live fetch {formatTimestamp(liveSnapshot.fetchedAt)}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2 text-xs text-stone-500">
                {environmentalCheckTypeSuggestions.map((checkType) => (
                  <button
                    key={checkType}
                    type="button"
                    onClick={() => setCheckForm((current) => ({ ...current, checkType }))}
                    className="rounded-full border border-stone-200 bg-white px-3 py-1 font-semibold text-stone-600 transition hover:border-stone-400"
                  >
                    {getEnvironmentalCheckTypeLabel(checkType)}
                  </button>
                ))}
              </div>

              <div className="mt-5 grid gap-4 md:grid-cols-2">
                <label className="block text-sm font-medium text-stone-700">
                  Check code
                  <input
                    value={checkForm.checkCode}
                    onChange={(event) => setCheckForm((current) => ({ ...current, checkCode: event.target.value }))}
                    className={fieldClassName}
                    placeholder="ENV-SILOM-0001"
                  />
                </label>

                <label className="block text-sm font-medium text-stone-700">
                  Site code
                  <input
                    value={lockedSiteCode ?? checkForm.siteCode}
                    onChange={(event) => setCheckForm((current) => ({ ...current, siteCode: event.target.value }))}
                    className={fieldClassName}
                    placeholder={lockedSiteCode !== null ? 'locked to linked batch site' : backendSnapshot.defaultSiteCode}
                    disabled={lockedSiteCode !== null}
                  />
                  {lockedSiteCode !== null ? (
                    <p className="mt-1 text-xs text-stone-500">
                      Linked batch {selectedBatch?.batchCode ?? selectedBatch?.id ?? checkForm.batchId} ล็อก site code ไว้ที่ {lockedSiteCode}
                    </p>
                  ) : null}
                </label>

                <label className="block text-sm font-medium text-stone-700">
                  Zone code
                  <input
                    value={checkForm.zoneCode}
                    onChange={(event) => setCheckForm((current) => ({ ...current, zoneCode: event.target.value }))}
                    className={fieldClassName}
                    placeholder="prep_cold"
                  />
                </label>

                <label className="block text-sm font-medium text-stone-700">
                  Station code
                  <input
                    value={checkForm.stationCode}
                    onChange={(event) => setCheckForm((current) => ({ ...current, stationCode: event.target.value }))}
                    className={fieldClassName}
                    placeholder="prep_table"
                  />
                </label>

                <label className="block text-sm font-medium text-stone-700">
                  Check type
                  <input
                    value={checkForm.checkType}
                    onChange={(event) => setCheckForm((current) => ({ ...current, checkType: event.target.value }))}
                    className={fieldClassName}
                    placeholder="atp_swab"
                  />
                </label>

                <label className="block text-sm font-medium text-stone-700">
                  Result status
                  <select
                    value={checkForm.resultStatus}
                    onChange={(event) => {
                      const nextStatus = event.target.value as MeasurePassFailStatus;
                      setCheckForm((current) => ({
                        ...current,
                        resultStatus: nextStatus,
                        followUpRequired: requiresEnvironmentalFollowUp(nextStatus)
                          ? true
                          : current.followUpRequired,
                      }));
                    }}
                    className={fieldClassName}
                  >
                    {measurePassFailStatuses.map((status) => (
                      <option key={status} value={status}>{getMeasurePassFailLabel(status)}</option>
                    ))}
                  </select>
                </label>

                <label className="block text-sm font-medium text-stone-700">
                  Linked batch
                  <select
                    value={checkForm.batchId}
                    onChange={(event) => {
                      const nextBatchId = event.target.value;
                      const linkedBatch = liveSnapshot.recentBatches.find((batch) => batch.id === nextBatchId) ?? null;
                      setCheckForm((current) => ({
                        ...current,
                        batchId: nextBatchId,
                        siteCode: linkedBatch?.siteCode ?? current.siteCode,
                        releaseProjectionId: linkedBatch?.releaseProjectionId ?? '',
                      }));
                    }}
                    className={fieldClassName}
                  >
                    <option value="">No linked batch</option>
                    {filteredBatches.map((batch) => (
                      <option key={batch.id} value={batch.id}>{batch.batchCode} · {batch.siteCode} · {batch.processState}</option>
                    ))}
                  </select>
                </label>

                <label className="block text-sm font-medium text-stone-700">
                  Release projection id
                  <input
                    value={lockedReleaseProjectionId ?? checkForm.releaseProjectionId}
                    onChange={(event) => setCheckForm((current) => ({ ...current, releaseProjectionId: event.target.value }))}
                    className={fieldClassName}
                    placeholder={lockedReleaseProjectionId !== null ? 'locked to linked batch projection' : 'optional projection id'}
                    disabled={lockedReleaseProjectionId !== null}
                  />
                  {lockedReleaseProjectionId !== null ? (
                    <p className="mt-1 text-xs text-stone-500">
                      Linked batch {selectedBatch?.batchCode ?? selectedBatch?.id ?? checkForm.batchId} ล็อก release projection ไว้ที่ {lockedReleaseProjectionId}
                    </p>
                  ) : null}
                </label>

                <label className="block text-sm font-medium text-stone-700">
                  Measured value
                  <input
                    type="number"
                    value={checkForm.measuredValue}
                    onChange={(event) => setCheckForm((current) => ({ ...current, measuredValue: event.target.value }))}
                    className={fieldClassName}
                    placeholder="numeric optional"
                  />
                </label>

                <label className="block text-sm font-medium text-stone-700">
                  Measurement unit
                  <input
                    value={checkForm.measurementUnit}
                    onChange={(event) => setCheckForm((current) => ({ ...current, measurementUnit: event.target.value }))}
                    className={fieldClassName}
                    placeholder="RLU, CFU, score"
                  />
                </label>

                <label className="block text-sm font-medium text-stone-700 md:col-span-2">
                  Evidence URI
                  <input
                    value={checkForm.evidenceUri}
                    onChange={(event) => setCheckForm((current) => ({ ...current, evidenceUri: event.target.value }))}
                    className={fieldClassName}
                    placeholder="https://..."
                  />
                </label>

                <label className="block text-sm font-medium text-stone-700 md:col-span-2">
                  Notes
                  <textarea
                    value={checkForm.notes}
                    onChange={(event) => setCheckForm((current) => ({ ...current, notes: event.target.value }))}
                    className={textAreaClassName}
                    placeholder="cleaning shift, ATP context, sanitizer batch, or escalation note"
                  />
                </label>
              </div>

              <div className="mt-4 flex flex-wrap gap-2 text-xs text-stone-500">
                {environmentalZoneSuggestions.map((zoneCode) => (
                  <button
                    key={zoneCode}
                    type="button"
                    onClick={() => setCheckForm((current) => ({ ...current, zoneCode }))}
                    className="rounded-full border border-stone-200 bg-white px-3 py-1 font-semibold text-stone-600 transition hover:border-stone-400"
                  >
                    {getEnvironmentalZoneLabel(zoneCode)}
                  </button>
                ))}
                {environmentalStationSuggestions.map((stationCode) => (
                  <button
                    key={stationCode}
                    type="button"
                    onClick={() => setCheckForm((current) => ({ ...current, stationCode }))}
                    className="rounded-full border border-stone-200 bg-white px-3 py-1 font-semibold text-stone-600 transition hover:border-stone-400"
                  >
                    {getEnvironmentalStationLabel(stationCode)}
                  </button>
                ))}
              </div>

              <label className="mt-4 flex items-center gap-3 rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-700">
                <input
                  type="checkbox"
                  checked={requiresEnvironmentalFollowUp(checkForm.resultStatus) || checkForm.followUpRequired}
                  disabled={requiresEnvironmentalFollowUp(checkForm.resultStatus)}
                  onChange={(event) => setCheckForm((current) => ({ ...current, followUpRequired: event.target.checked }))}
                />
                {requiresEnvironmentalFollowUp(checkForm.resultStatus)
                  ? 'Follow-up required for warning/fail results'
                  : 'Follow-up required'}
              </label>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-stone-600">record path จะถูก disable ถ้า current claims ไม่มี capability `environmental.record` สำหรับ site ที่เลือก</p>
                <button
                  type="button"
                  onClick={() => {
                    void handleRecordEnvironmentalCheckSubmit();
                  }}
                  disabled={!canRecordCurrentSite || isRecording}
                  className="rounded-full bg-stone-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isRecording ? 'Recording…' : canRecordCurrentSite ? 'Record environmental check' : 'Current claims cannot record this site'}
                </button>
              </div>
            </div>
          ) : null}
        </div>

        <div className="rounded-[1.75rem] border border-stone-200 bg-white px-5 py-5 shadow-sm sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <SectionHeading
              eyebrow="Recent checks"
              title={`Visible checks · ${visibleChecks.length}`}
              detail="search ข้าม code, site, zone, type, result status, และ linked batch code ภายใต้ current RLS scope"
            />
            <label className="block min-w-[240px] text-sm font-medium text-stone-700">
              Search live checks
              <input
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                className={fieldClassName}
                placeholder="ENV-SILOM, prep_cold, atp_swab, fail"
              />
            </label>
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-3">
            {liveSnapshot.recentBatches.slice(0, 3).map((batch) => (
              <article key={batch.id} className="rounded-[1.25rem] border border-stone-200 bg-stone-50 px-4 py-4">
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Recent batch</p>
                <p className="mt-2 text-lg font-black text-stone-800">{batch.batchCode}</p>
                <p className="mt-2 text-sm text-stone-600">{batch.siteCode} · {batch.stageType} · {batch.processState}</p>
                <p className="mt-1 text-sm text-stone-600">Started {formatTimestamp(batch.startedAt)}</p>
              </article>
            ))}
          </div>

          <div className="mt-5 space-y-4">
            {visibleChecks.length === 0 ? (
              <div className="rounded-[1.4rem] border border-dashed border-stone-300 bg-stone-50 px-4 py-6 text-sm text-stone-600">
                ยังไม่มี environmental check row ที่มองเห็นได้ภายใต้ session ปัจจุบัน
              </div>
            ) : visibleChecks.map((check) => {
              const linkedCases = linkedCapaCasesByCheckId.get(check.id) ?? [];
              const openDraft = capaOpenDrafts[check.id] ?? buildEnvironmentalCapaOpenFormState(check, backendSnapshot.liveClaims);
              const canManageLinkedCapa = canManageCapa(backendSnapshot.liveClaims, check.siteCode);
              const canSuggestCapa = shouldSuggestCapaEscalation(check);

              return (
                <article key={check.id} className="rounded-[1.4rem] border border-stone-200 bg-stone-50 px-4 py-4 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-white px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">{check.checkCode}</span>
                        <ToneBadge label={getMeasurePassFailLabel(check.resultStatus)} tone={getStatusTone(check.resultStatus)} />
                        {check.followUpRequired ? <ToneBadge label="follow_up_required" tone="warning" /> : null}
                        {linkedCases.length > 0 ? <ToneBadge label={`linked_capa_${linkedCases.length}`} tone="info" /> : null}
                      </div>
                      <h3 className="mt-3 text-lg font-black text-stone-800">{getEnvironmentalCheckTypeLabel(check.checkType)}</h3>
                      <p className="mt-1 text-sm text-stone-600">{check.siteCode} · {getEnvironmentalZoneLabel(check.zoneCode)} · {getEnvironmentalStationLabel(check.stationCode)}</p>
                    </div>
                    {check.evidenceUri ? (
                      <a
                        href={check.evidenceUri}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-full border border-stone-300 px-3 py-1 text-xs font-semibold text-stone-700 transition hover:border-stone-500"
                      >
                        Open evidence
                      </a>
                    ) : null}
                  </div>

                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                    <div className="rounded-2xl border border-stone-200 bg-white px-3 py-3 text-sm text-stone-600">
                      <p className="font-semibold text-stone-800">Measurement</p>
                      <p className="mt-2">{formatMeasurement(check)}</p>
                    </div>
                    <div className="rounded-2xl border border-stone-200 bg-white px-3 py-3 text-sm text-stone-600">
                      <p className="font-semibold text-stone-800">Observed by</p>
                      <p className="mt-2">{check.observedBy}</p>
                      <p className="mt-1">{formatTimestamp(check.observedAt)}</p>
                    </div>
                  </div>

                  <p className="mt-3 text-sm text-stone-600">Linked batch: {check.batchCode ?? check.batchId ?? 'none'} · Release projection: {check.releaseProjectionId ?? 'none'}</p>
                  <p className="mt-1 text-sm leading-relaxed text-stone-600">{check.notes ?? 'ยังไม่มี operator note'}</p>

                  {linkedCases.length > 0 ? (
                    <div className="mt-4 rounded-[1.25rem] border border-sky-200 bg-sky-50/70 px-4 py-4">
                      <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-sky-700">Linked CAPA cases</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {linkedCases.map((capaCase) => (
                          <div key={capaCase.id} className="rounded-full border border-sky-200 bg-white px-3 py-2 text-xs font-semibold text-sky-700">
                            {capaCase.capaCode} · {getCapaCaseStatusLabel(capaCase.status)} · {getCapaAttentionLabel(getCapaAttentionLevel(capaCase))}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {canSuggestCapa ? (
                    <div className="mt-4 rounded-[1.25rem] border border-amber-200 bg-amber-50/70 px-4 py-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-amber-700">Environmental CAPA linkage</p>
                          <p className="mt-2 text-sm leading-relaxed text-amber-900">follow-up check นี้สามารถเปิด CAPA case ได้ทันทีผ่าน `open_capa_case(...)` โดยผูก trigger กลับมาที่ environmental check row เดิม</p>
                        </div>
                        <ToneBadge label={canManageLinkedCapa ? 'capa_manage_allowed' : 'capa_manage_denied'} tone={canManageLinkedCapa ? 'success' : 'warning'} />
                      </div>

                      {linkedCases.length === 0 ? (
                        canManageLinkedCapa ? (
                          <>
                            <div className="mt-4 grid gap-4 md:grid-cols-2">
                              <label className="block text-sm font-medium text-stone-700">
                                CAPA code
                                <input
                                  value={openDraft.capaCode}
                                  onChange={(event) => setCapaOpenDrafts((current) => ({
                                    ...current,
                                    [check.id]: {
                                      ...(current[check.id] ?? buildEnvironmentalCapaOpenFormState(check, backendSnapshot.liveClaims)),
                                      capaCode: event.target.value,
                                    },
                                  }))}
                                  className={fieldClassName}
                                  placeholder={`CAPA-${check.checkCode}`}
                                />
                              </label>

                              <label className="block text-sm font-medium text-stone-700">
                                Owner employee code
                                <input
                                  value={openDraft.ownerEmployeeCode}
                                  onChange={(event) => setCapaOpenDrafts((current) => ({
                                    ...current,
                                    [check.id]: {
                                      ...(current[check.id] ?? buildEnvironmentalCapaOpenFormState(check, backendSnapshot.liveClaims)),
                                      ownerEmployeeCode: event.target.value,
                                    },
                                  }))}
                                  className={fieldClassName}
                                  placeholder="EMP-1042"
                                />
                              </label>

                              <label className="block text-sm font-medium text-stone-700 md:col-span-2">
                                CAPA title
                                <input
                                  value={openDraft.title}
                                  onChange={(event) => setCapaOpenDrafts((current) => ({
                                    ...current,
                                    [check.id]: {
                                      ...(current[check.id] ?? buildEnvironmentalCapaOpenFormState(check, backendSnapshot.liveClaims)),
                                      title: event.target.value,
                                    },
                                  }))}
                                  className={fieldClassName}
                                  placeholder="Environmental follow-up"
                                />
                              </label>

                              <label className="block text-sm font-medium text-stone-700">
                                Due at
                                <input
                                  type="datetime-local"
                                  value={openDraft.dueAt}
                                  onChange={(event) => setCapaOpenDrafts((current) => ({
                                    ...current,
                                    [check.id]: {
                                      ...(current[check.id] ?? buildEnvironmentalCapaOpenFormState(check, backendSnapshot.liveClaims)),
                                      dueAt: event.target.value,
                                    },
                                  }))}
                                  className={fieldClassName}
                                />
                              </label>

                              <label className="block text-sm font-medium text-stone-700 md:col-span-2">
                                Problem statement
                                <textarea
                                  value={openDraft.problemStatement}
                                  onChange={(event) => setCapaOpenDrafts((current) => ({
                                    ...current,
                                    [check.id]: {
                                      ...(current[check.id] ?? buildEnvironmentalCapaOpenFormState(check, backendSnapshot.liveClaims)),
                                      problemStatement: event.target.value,
                                    },
                                  }))}
                                  className={textAreaClassName}
                                  placeholder="Describe the hygiene failure and impact"
                                />
                              </label>

                              <label className="block text-sm font-medium text-stone-700 md:col-span-2">
                                Containment action
                                <textarea
                                  value={openDraft.containmentAction}
                                  onChange={(event) => setCapaOpenDrafts((current) => ({
                                    ...current,
                                    [check.id]: {
                                      ...(current[check.id] ?? buildEnvironmentalCapaOpenFormState(check, backendSnapshot.liveClaims)),
                                      containmentAction: event.target.value,
                                    },
                                  }))}
                                  className={textAreaClassName}
                                  placeholder="Containment action before root cause work starts"
                                />
                              </label>
                            </div>

                            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                              <p className="text-sm text-stone-600">owner และ due-at ถูก prefill จาก live employee claim กับ hygiene severity heuristic แล้ว แต่ยัง override ได้ก่อนเปิด case</p>
                              <button
                                type="button"
                                onClick={() => {
                                  void handleOpenCapaCaseSubmit(check);
                                }}
                                disabled={openingCapaCheckId === check.id}
                                className="rounded-full bg-stone-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                {openingCapaCheckId === check.id ? 'Opening CAPA case…' : 'Open CAPA case'}
                              </button>
                            </div>
                          </>
                        ) : (
                          <p className="mt-4 text-sm leading-relaxed text-stone-600">current claims เห็น row นี้ได้ แต่ยังไม่มี capability `capa.manage` สำหรับ site นี้ จึงยังเปิด linked CAPA case จากหน้านี้ไม่ได้</p>
                        )
                      ) : (
                        <p className="mt-4 text-sm leading-relaxed text-stone-600">row นี้มี linked CAPA case อยู่แล้วด้านบน จึงไม่เปิด duplicate case จาก environmental trigger เดิมเพิ่มในรอบนี้</p>
                      )}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        </div>

        <div className="rounded-[1.75rem] border border-stone-200 bg-white px-5 py-5 shadow-sm sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <SectionHeading
              eyebrow="CAPA follow-up"
              title={`Linked CAPA cases · ${visibleCapaCases.length}`}
              detail="อ่าน `capa_cases` + `capa_evidence` ภายใต้ RLS เดิม แล้ว transition/append ผ่าน RPC เดียวกับ schema phase-2B โดยเน้น environmental-trigger path ก่อน"
            />
            <label className="block min-w-[240px] text-sm font-medium text-stone-700">
              Search CAPA cases
              <input
                value={capaSearchQuery}
                onChange={(event) => setCapaSearchQuery(event.target.value)}
                className={fieldClassName}
                placeholder="CAPA-ENV, BKK-SILOM, ENV-001, awaiting"
              />
            </label>
          </div>

          {backendSnapshot.mode === 'supabase-ready' ? (
            <>
              <div className="mt-5 grid gap-4 md:grid-cols-5">
                {capaStatusCounts.map((entry) => (
                  <div key={entry.status} className="rounded-[1.25rem] border border-stone-200 bg-stone-50 px-4 py-4">
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">{getCapaCaseStatusLabel(entry.status)}</p>
                    <p className="mt-3 text-2xl font-black text-stone-800">{entry.count}</p>
                  </div>
                ))}
              </div>

              <div className="mt-4 grid gap-4 md:grid-cols-4">
                <div className="rounded-[1.25rem] border border-rose-200 bg-rose-50 px-4 py-4">
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-rose-700">Overdue</p>
                  <p className="mt-3 text-2xl font-black text-rose-800">{capaAttentionSummary.overdueCount}</p>
                </div>
                <div className="rounded-[1.25rem] border border-amber-200 bg-amber-50 px-4 py-4">
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-amber-700">Due soon</p>
                  <p className="mt-3 text-2xl font-black text-amber-800">{capaAttentionSummary.dueSoonCount}</p>
                </div>
                <div className="rounded-[1.25rem] border border-sky-200 bg-sky-50 px-4 py-4">
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-sky-700">Scheduled</p>
                  <p className="mt-3 text-2xl font-black text-sky-800">{capaAttentionSummary.scheduledCount}</p>
                </div>
                <div className="rounded-[1.25rem] border border-stone-200 bg-stone-50 px-4 py-4">
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">No due date</p>
                  <p className="mt-3 text-2xl font-black text-stone-800">{capaAttentionSummary.noDueCount}</p>
                </div>
              </div>

              {capaSnapshot.error ? (
                <div className="mt-5 rounded-[1.25rem] border border-rose-200 bg-rose-50 px-4 py-4 text-sm text-rose-700">
                  Live CAPA snapshot failed: {capaSnapshot.error}
                </div>
              ) : null}

              <div className="mt-5 space-y-4">
                {visibleCapaCases.length === 0 ? (
                  <div className="rounded-[1.4rem] border border-dashed border-stone-300 bg-stone-50 px-4 py-6 text-sm text-stone-600">
                    ยังไม่มี CAPA case ที่มองเห็นได้ภายใต้ session ปัจจุบัน หรือ query นี้ยังไม่ match case ใด
                  </div>
                ) : visibleCapaCases.map((capaCase) => {
                  const linkedCheck = capaCase.triggerReferenceId ? linkedCheckById.get(capaCase.triggerReferenceId) ?? null : null;
                  const caseDraft = capaCaseDrafts[capaCase.id] ?? createDefaultCapaCaseActionDraft(capaCase);
                  const evidenceRows = evidenceByCaseId.get(capaCase.id) ?? [];
                  const transitionState = resolveCapaTransitionState(capaCase.status, caseDraft.nextStatus);
                  const transitionOptions = transitionState.transitionOptions;
                  const canManageSiteCase = canManageCapa(backendSnapshot.liveClaims, capaCase.siteCode);
                  const linkedCheckCode = linkedCheck?.checkCode ?? getContextString(capaCase.context, 'check_code') ?? capaCase.triggerReferenceId ?? 'none';
                  const linkedZone = linkedCheck?.zoneCode ?? getContextString(capaCase.context, 'zone_code');
                  const linkedResult = linkedCheck?.resultStatus ?? getContextString(capaCase.context, 'result_status');
                  const attentionLevel = getCapaAttentionLevel(capaCase);
                  const isTerminalCase = transitionState.isTerminalCase;
                  const isUpdatingAssignment = updatingAssignmentCaseId === capaCase.id;
                  const isTransitioning = transitioningCapaCaseId === capaCase.id;
                  const isAppendingEvidence = appendingEvidenceCaseId === capaCase.id;
                  const isCaseActionBusy = isUpdatingAssignment || isTransitioning || isAppendingEvidence;
                  const hasEvidencePayload = caseDraft.evidenceUri.trim().length > 0 || caseDraft.evidenceNote.trim().length > 0;
                  const transitionConstraint = transitionState.nextStatusIsValid
                    ? getCapaTransitionConstraint({
                      caseId: capaCase.id,
                      nextStatus: transitionState.selectedNextStatus as CapaCaseStatus,
                      rootCause: caseDraft.rootCause,
                      correctiveAction: caseDraft.correctiveAction,
                      preventiveAction: caseDraft.preventiveAction,
                      verificationNotes: caseDraft.verificationNotes,
                    })
                    : null;

                  return (
                    <article key={capaCase.id} className="rounded-[1.4rem] border border-stone-200 bg-stone-50 px-4 py-4 shadow-sm">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full bg-white px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">{capaCase.capaCode}</span>
                            <ToneBadge label={getCapaCaseStatusLabel(capaCase.status)} tone={getCapaStatusTone(capaCase.status)} />
                            <ToneBadge label={getCapaTriggerTypeLabel(capaCase.triggerType)} tone="info" />
                            <ToneBadge label={getCapaAttentionLabel(attentionLevel)} tone={getCapaAttentionTone(attentionLevel)} />
                          </div>
                          <h3 className="mt-3 text-lg font-black text-stone-800">{capaCase.title}</h3>
                          <p className="mt-1 text-sm text-stone-600">{capaCase.siteCode} · Owner {capaCase.ownerEmployeeCode} · Due {formatTimestamp(capaCase.dueAt)}</p>
                        </div>
                        <ToneBadge label={canManageSiteCase ? 'capa_manage_allowed' : 'read_only'} tone={canManageSiteCase ? 'success' : 'warning'} />
                      </div>

                      <div className="mt-4 grid gap-3 xl:grid-cols-2">
                        <div className="rounded-[1.25rem] border border-stone-200 bg-white px-4 py-4 text-sm text-stone-600">
                          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Trigger context</p>
                          <p className="mt-3 font-semibold text-stone-800">{linkedCheckCode}</p>
                          <p className="mt-1">{linkedZone ? `${getEnvironmentalZoneLabel(linkedZone)} · ` : ''}{linkedResult ? getMeasurePassFailLabel(linkedResult) : getCapaTriggerTypeLabel(capaCase.triggerType)}</p>
                          <p className="mt-1">Observed {formatTimestamp(linkedCheck?.observedAt ?? getContextString(capaCase.context, 'observed_at'))}</p>
                        </div>

                        <div className="rounded-[1.25rem] border border-stone-200 bg-white px-4 py-4 text-sm text-stone-600">
                          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Problem statement</p>
                          <p className="mt-3 leading-relaxed text-stone-700">{capaCase.problemStatement}</p>
                          <p className="mt-3 text-xs text-stone-500">Created {formatTimestamp(capaCase.createdAt)} · Updated {formatTimestamp(capaCase.updatedAt)}</p>
                        </div>

                        <div className="rounded-[1.25rem] border border-stone-200 bg-white px-4 py-4 text-sm text-stone-600">
                          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Containment + actions</p>
                          <p className="mt-3"><span className="font-semibold text-stone-800">Containment:</span> {capaCase.containmentAction ?? 'ยังไม่ระบุ'}</p>
                          <p className="mt-2"><span className="font-semibold text-stone-800">Root cause:</span> {capaCase.rootCause ?? 'ยังไม่ระบุ'}</p>
                          <p className="mt-2"><span className="font-semibold text-stone-800">Corrective:</span> {capaCase.correctiveAction ?? 'ยังไม่ระบุ'}</p>
                          <p className="mt-2"><span className="font-semibold text-stone-800">Preventive:</span> {capaCase.preventiveAction ?? 'ยังไม่ระบุ'}</p>
                        </div>

                        <div className="rounded-[1.25rem] border border-stone-200 bg-white px-4 py-4 text-sm text-stone-600">
                          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Verification</p>
                          <p className="mt-3 leading-relaxed text-stone-700">{capaCase.verificationNotes ?? 'ยังไม่มี verification note'}</p>
                          <p className="mt-3 text-xs text-stone-500">Verified by {capaCase.verifiedBy ?? '—'} · {formatTimestamp(capaCase.verifiedAt)}</p>
                          <p className="mt-1 text-xs text-stone-500">Closed at {formatTimestamp(capaCase.closedAt)}</p>
                        </div>
                      </div>

                      <div className="mt-4 rounded-[1.25rem] border border-stone-200 bg-white px-4 py-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Evidence chain</p>
                            <p className="mt-2 text-sm text-stone-600">append-only evidence rows จาก `capa_evidence` ภายใต้ current RLS scope</p>
                          </div>
                          <ToneBadge label={`evidence_${evidenceRows.length}`} tone={evidenceRows.length > 0 ? 'info' : 'neutral'} />
                        </div>

                        <div className="mt-4 space-y-3">
                          {evidenceRows.length === 0 ? (
                            <p className="text-sm text-stone-600">ยังไม่มี evidence row สำหรับ case นี้</p>
                          ) : evidenceRows.slice(0, 4).map((evidence) => (
                            <div key={evidence.id} className="rounded-2xl border border-stone-200 bg-stone-50 px-3 py-3 text-sm text-stone-600">
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <p className="font-semibold text-stone-800">{getCapaEvidenceTypeLabel(evidence.evidenceType)}</p>
                                <p className="text-xs text-stone-500">{evidence.recordedBy} · {formatTimestamp(evidence.recordedAt)}</p>
                              </div>
                              <p className="mt-2 leading-relaxed">{evidence.note ?? 'ไม่มี note'}</p>
                              {evidence.evidenceUri ? (
                                <a
                                  href={evidence.evidenceUri}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="mt-3 inline-flex rounded-full border border-stone-300 px-3 py-1 text-xs font-semibold text-stone-700 transition hover:border-stone-500"
                                >
                                  Open evidence
                                </a>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="mt-4 rounded-[1.25rem] border border-stone-200 bg-stone-50 px-4 py-4">
                        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Assignment + due</p>
                        <div className="mt-4 grid gap-4 md:grid-cols-2">
                          <label className="block text-sm font-medium text-stone-700">
                            Owner employee code
                            <input
                              value={caseDraft.ownerEmployeeCode}
                              onChange={(event) => setCapaCaseDrafts((current) => ({
                                ...current,
                                [capaCase.id]: {
                                  ...(current[capaCase.id] ?? createDefaultCapaCaseActionDraft(capaCase)),
                                  ownerEmployeeCode: event.target.value,
                                },
                              }))}
                              className={fieldClassName}
                              disabled={!canManageSiteCase || isCaseActionBusy || isTerminalCase}
                              placeholder="EMP-1042"
                            />
                          </label>

                          <label className="block text-sm font-medium text-stone-700">
                            Due at
                            <input
                              type="datetime-local"
                              value={caseDraft.dueAt}
                              onChange={(event) => setCapaCaseDrafts((current) => ({
                                ...current,
                                [capaCase.id]: {
                                  ...(current[capaCase.id] ?? createDefaultCapaCaseActionDraft(capaCase)),
                                  dueAt: event.target.value,
                                },
                              }))}
                              className={fieldClassName}
                              disabled={!canManageSiteCase || isCaseActionBusy || isTerminalCase}
                            />
                          </label>
                        </div>

                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                          <p className="text-sm text-stone-600">{isTerminalCase ? 'Closed และ void cases ล็อก owner/due history ไว้แล้ว; หากต้องทำงานต่อให้ใช้ transition ที่อนุญาตก่อนปิดเคส' : 'ปล่อย Due at ว่างแล้วกด update เพื่อ clear due date ได้โดยไม่แตะ status transition'}</p>
                          <button
                            type="button"
                            onClick={() => {
                              void handleAssignmentSubmit(capaCase);
                            }}
                            disabled={!canManageSiteCase || isCaseActionBusy || isTerminalCase}
                            className="rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 transition hover:border-stone-500 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {isUpdatingAssignment ? 'Saving assignment…' : isTerminalCase ? 'Terminal case locked' : canManageSiteCase ? 'Update assignment' : 'Current claims cannot update assignment'}
                          </button>
                        </div>
                      </div>

                      <div className="mt-4 grid gap-4 xl:grid-cols-2">
                        <div className="rounded-[1.25rem] border border-stone-200 bg-stone-50 px-4 py-4">
                          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Transition case</p>
                          <div className="mt-4 grid gap-4">
                            <label className="block text-sm font-medium text-stone-700">
                              Next status
                              <select
                                value={transitionState.selectedNextStatus}
                                onChange={(event) => setCapaCaseDrafts((current) => ({
                                  ...current,
                                  [capaCase.id]: {
                                    ...(current[capaCase.id] ?? createDefaultCapaCaseActionDraft(capaCase)),
                                    nextStatus: event.target.value as CapaCaseStatus,
                                  },
                                }))}
                                className={fieldClassName}
                                disabled={!canManageSiteCase || isCaseActionBusy || isTerminalCase}
                              >
                                {transitionState.nextStatusNeedsReview ? <option value="">Select a current transition</option> : null}
                                {transitionOptions.length === 0 ? (
                                  <option value="">No further transition</option>
                                ) : transitionOptions.map((status) => (
                                  <option key={status} value={status}>{getCapaCaseStatusLabel(status)}</option>
                                ))}
                              </select>
                            </label>

                            <label className="block text-sm font-medium text-stone-700">
                              Root cause
                              <textarea
                                value={caseDraft.rootCause}
                                onChange={(event) => setCapaCaseDrafts((current) => ({
                                  ...current,
                                  [capaCase.id]: {
                                    ...(current[capaCase.id] ?? createDefaultCapaCaseActionDraft(capaCase)),
                                    rootCause: event.target.value,
                                  },
                                }))}
                                className={textAreaClassName}
                                disabled={!canManageSiteCase || isCaseActionBusy || isTerminalCase}
                                placeholder="Root cause hypothesis or verified cause"
                              />
                            </label>

                            <label className="block text-sm font-medium text-stone-700">
                              Corrective action
                              <textarea
                                value={caseDraft.correctiveAction}
                                onChange={(event) => setCapaCaseDrafts((current) => ({
                                  ...current,
                                  [capaCase.id]: {
                                    ...(current[capaCase.id] ?? createDefaultCapaCaseActionDraft(capaCase)),
                                    correctiveAction: event.target.value,
                                  },
                                }))}
                                className={textAreaClassName}
                                disabled={!canManageSiteCase || isCaseActionBusy || isTerminalCase}
                                placeholder="What changed to correct the current deviation"
                              />
                            </label>

                            <label className="block text-sm font-medium text-stone-700">
                              Preventive action
                              <textarea
                                value={caseDraft.preventiveAction}
                                onChange={(event) => setCapaCaseDrafts((current) => ({
                                  ...current,
                                  [capaCase.id]: {
                                    ...(current[capaCase.id] ?? createDefaultCapaCaseActionDraft(capaCase)),
                                    preventiveAction: event.target.value,
                                  },
                                }))}
                                className={textAreaClassName}
                                disabled={!canManageSiteCase || isCaseActionBusy || isTerminalCase}
                                placeholder="What should prevent recurrence"
                              />
                            </label>

                            <label className="block text-sm font-medium text-stone-700">
                              Verification notes
                              <textarea
                                value={caseDraft.verificationNotes}
                                onChange={(event) => setCapaCaseDrafts((current) => ({
                                  ...current,
                                  [capaCase.id]: {
                                    ...(current[capaCase.id] ?? createDefaultCapaCaseActionDraft(capaCase)),
                                    verificationNotes: event.target.value,
                                  },
                                }))}
                                className={textAreaClassName}
                                disabled={!canManageSiteCase || isCaseActionBusy || isTerminalCase}
                                placeholder="Verification outcome or closure note"
                              />
                            </label>
                          </div>

                          {transitionState.nextStatusNeedsReview ? (
                            <p className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-800">
                              {CAPA_TRANSITION_RESELECT_MESSAGE}
                            </p>
                          ) : null}

                          {transitionConstraint ? (
                            <p className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-800">
                              {transitionConstraint}
                            </p>
                          ) : null}

                          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                            <p className="text-sm text-stone-600">ปุ่มนี้จะเรียก `transition_capa_case(...)` โดย local guard จะ block invalid close payload ก่อน แล้ว backend ค่อยบังคับ allowed transitions ซ้ำอีกชั้น</p>
                            <button
                              type="button"
                              onClick={() => {
                                void handleTransitionCapaCaseSubmit(capaCase);
                              }}
                              disabled={!canManageSiteCase || transitionOptions.length === 0 || isCaseActionBusy || isTerminalCase || !transitionState.nextStatusIsValid || transitionConstraint !== null}
                              className="rounded-full bg-stone-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {isTransitioning ? 'Transitioning…' : isTerminalCase ? 'Terminal case locked' : transitionState.nextStatusNeedsReview ? 'Review current transition' : canManageSiteCase ? 'Update CAPA status' : 'Current claims cannot transition this case'}
                            </button>
                          </div>
                        </div>

                        <div className="rounded-[1.25rem] border border-stone-200 bg-stone-50 px-4 py-4">
                          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Append evidence</p>
                          <div className="mt-4 grid gap-4">
                            <label className="block text-sm font-medium text-stone-700">
                              Evidence type
                              <select
                                value={caseDraft.evidenceType}
                                onChange={(event) => setCapaCaseDrafts((current) => ({
                                  ...current,
                                  [capaCase.id]: {
                                    ...(current[capaCase.id] ?? createDefaultCapaCaseActionDraft(capaCase)),
                                    evidenceType: event.target.value,
                                  },
                                }))}
                                className={fieldClassName}
                                disabled={!canManageSiteCase || isCaseActionBusy}
                              >
                                {capaEvidenceTypeSuggestions.map((evidenceType) => (
                                  <option key={evidenceType} value={evidenceType}>{getCapaEvidenceTypeLabel(evidenceType)}</option>
                                ))}
                              </select>
                            </label>

                            <label className="block text-sm font-medium text-stone-700">
                              Evidence URI
                              <input
                                value={caseDraft.evidenceUri}
                                onChange={(event) => setCapaCaseDrafts((current) => ({
                                  ...current,
                                  [capaCase.id]: {
                                    ...(current[capaCase.id] ?? createDefaultCapaCaseActionDraft(capaCase)),
                                    evidenceUri: event.target.value,
                                  },
                                }))}
                                className={fieldClassName}
                                disabled={!canManageSiteCase || isCaseActionBusy}
                                placeholder="https://..."
                              />
                            </label>

                            <label className="block text-sm font-medium text-stone-700">
                              Evidence note
                              <textarea
                                value={caseDraft.evidenceNote}
                                onChange={(event) => setCapaCaseDrafts((current) => ({
                                  ...current,
                                  [capaCase.id]: {
                                    ...(current[capaCase.id] ?? createDefaultCapaCaseActionDraft(capaCase)),
                                    evidenceNote: event.target.value,
                                  },
                                }))}
                                className={textAreaClassName}
                                disabled={!canManageSiteCase || isCaseActionBusy}
                                placeholder="What this evidence proves or documents"
                              />
                            </label>
                          </div>

                          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                            <p className="text-sm text-stone-600">ใช้ lane นี้บันทึก photo, reclean proof, ATP reswab, หรือ verification record เพิ่มเข้า evidence chain</p>
                            <button
                              type="button"
                              onClick={() => {
                                void handleAppendCapaEvidenceSubmit(capaCase);
                              }}
                              disabled={!canManageSiteCase || isCaseActionBusy || !hasEvidencePayload}
                              className="rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 transition hover:border-stone-500 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {isAppendingEvidence ? 'Appending evidence…' : !hasEvidencePayload ? 'Add URI or note first' : canManageSiteCase ? 'Append CAPA evidence' : 'Current claims cannot append evidence'}
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="mt-5 rounded-[1.4rem] border border-dashed border-stone-300 bg-stone-50 px-4 py-6 text-sm text-stone-600">
              sign in to a live Supabase session before reading linked CAPA cases or mutating CAPA state from this environmental lane
            </div>
          )}
        </div>
      </section>
    </div>
  );
}