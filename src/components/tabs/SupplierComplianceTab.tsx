import { useEffect, useRef, useState } from 'react';
import { canManageVendorApproval, canVerifySupplierCoa } from '../../data/accessControl';
import { useLatestRequestGate } from '../../hooks/useLatestRequestGate';
import {
  createEmptySupplierComplianceLiveSnapshot,
  createLocalOnlySupplierComplianceBackendSnapshot,
  getSupplierComplianceReleaseProjectionConstraint,
  loadSupplierComplianceBackendSnapshot,
  loadSupplierComplianceLiveSnapshot,
  normalizeSupplierComplianceBackendError,
  recordSupplierComplianceCoa,
  setSupplierVendorApprovalStatus,
  signInSupplierComplianceSession,
  signOutSupplierComplianceSession,
  subscribeToSupplierComplianceSessionChanges,
  verifySupplierComplianceCoa,
  type SupplierComplianceBackendSnapshot,
  type SupplierComplianceCoaSummary,
  type SupplierComplianceEntityActionResult,
  type SupplierComplianceSourceLotSummary,
  type SupplierComplianceVendorSummary,
} from '../../data/supplierComplianceBackend';
import {
  coaVerificationStatuses,
  getAllowedVendorApprovalStatuses,
  getCoaVerificationStatusLabel,
  getRiskLevelLabel,
  getVendorApprovalStatusLabel,
  requiresCoaDeviationSummary,
  vendorApprovalStatuses,
  type CoaVerificationStatus,
  type VendorApprovalStatus,
} from '../../data/supplierCompliance';
import {
  buildFallbackSupplierComplianceBundle,
  loadSupplierComplianceReleaseSource,
  type SupplierComplianceReferenceCard,
  type SupplierComplianceReleaseSource,
} from './supplier-compliance/supplierComplianceData';

type MessageTone = 'success' | 'danger' | 'neutral' | 'warning' | 'info';

type InlineMessage = {
  tone: MessageTone;
  text: string;
};

type VendorActionDraft = {
  nextStatus: VendorApprovalStatus;
  notes: string;
  suspensionReason: string;
};

type CoaVerificationDraft = {
  nextStatus: Exclude<CoaVerificationStatus, 'pending' | 'superseded'>;
  deviationSummary: string;
};

type CoaRecordFormState = {
  coaCode: string;
  vendorId: string;
  sourceLotId: string;
  releaseProjectionId: string;
  certificateReference: string;
  sampledAt: string;
  expiresAt: string;
  labName: string;
  methodSummary: string;
  markerResultsJson: string;
  documentUri: string;
  deviationSummary: string;
};

const coaDecisionStatuses: readonly Exclude<CoaVerificationStatus, 'pending' | 'superseded'>[] = [
  'accepted',
  'accepted_with_deviation',
  'rejected',
];

const fieldClassName = 'mt-1 w-full rounded-2xl border border-stone-200 bg-white px-3 py-2 text-sm text-stone-700 outline-none transition focus:border-stone-400';
const textAreaClassName = `${fieldClassName} min-h-24 resize-y`;

function createDefaultCoaRecordFormState(): CoaRecordFormState {
  return {
    coaCode: '',
    vendorId: '',
    sourceLotId: '',
    releaseProjectionId: '',
    certificateReference: '',
    sampledAt: '',
    expiresAt: '',
    labName: '',
    methodSummary: '',
    markerResultsJson: '{}',
    documentUri: '',
    deviationSummary: '',
  };
}

function createVendorActionDraft(currentStatus: VendorApprovalStatus | string): VendorActionDraft {
  const nextStatus = vendorApprovalStatuses.includes(currentStatus as VendorApprovalStatus)
    ? currentStatus as VendorApprovalStatus
    : 'pending_review';

  return {
    nextStatus,
    notes: '',
    suspensionReason: '',
  };
}

function createCoaVerificationDraft(currentStatus: CoaVerificationStatus | string): CoaVerificationDraft {
  const nextStatus = coaDecisionStatuses.includes(currentStatus as Exclude<CoaVerificationStatus, 'pending' | 'superseded'>)
    ? currentStatus as Exclude<CoaVerificationStatus, 'pending' | 'superseded'>
    : 'accepted';

  return {
    nextStatus,
    deviationSummary: '',
  };
}

function getVendorActionConstraint(
  vendor: SupplierComplianceVendorSummary,
  draft: VendorActionDraft,
): string | null {
  const allowedStatuses = getAllowedVendorApprovalStatuses(vendor.approvalStatus);

  if (vendor.approvalStatus === 'revoked') {
    return 'Revoked vendor เป็น terminal state บน current contract จึงเปลี่ยนสถานะต่อไม่ได้';
  }

  if (!allowedStatuses.includes(draft.nextStatus)) {
    return `สถานะ ${getVendorApprovalStatusLabel(draft.nextStatus)} ไม่ใช่ transition ที่ runtime นี้รองรับจาก ${getVendorApprovalStatusLabel(vendor.approvalStatus)}`;
  }

  if (draft.nextStatus === 'suspended' && draft.suspensionReason.trim().length === 0) {
    return 'ต้องระบุ suspension reason ก่อนเปลี่ยน vendor เป็น suspended';
  }

  return null;
}

function getCoaVerificationConstraint(
  coa: SupplierComplianceCoaSummary,
  draft: CoaVerificationDraft,
): string | null {
  if (coa.verificationStatus === 'superseded') {
    return 'COA นี้เป็น historical-only บน current runtime และยังเปิด verify path ต่อไม่ได้';
  }

  if (requiresCoaDeviationSummary(draft.nextStatus) && draft.deviationSummary.trim().length === 0) {
    return `ต้องระบุ deviation summary ก่อนเปลี่ยน COA เป็น ${getCoaVerificationStatusLabel(draft.nextStatus)}`;
  }

  return null;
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

function parseJsonObjectInput(value: string):
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; error: string } {
  const normalizedValue = value.trim();
  if (normalizedValue.length === 0) {
    return { ok: true, data: {} };
  }

  try {
    const parsedValue = JSON.parse(normalizedValue);
    if (!parsedValue || typeof parsedValue !== 'object' || Array.isArray(parsedValue)) {
      return {
        ok: false,
        error: 'Marker results ต้องเป็น JSON object เช่น {"moisture_pct": 9.4}',
      };
    }

    return {
      ok: true,
      data: parsedValue as Record<string, unknown>,
    };
  } catch {
    return {
      ok: false,
      error: 'Marker results JSON parse ไม่สำเร็จ',
    };
  }
}

function formatMarkerResults(markerResults: Record<string, unknown>): string {
  const entries = Object.entries(markerResults);
  if (entries.length === 0) {
    return 'ยังไม่มี marker result';
  }

  return entries
    .slice(0, 4)
    .map(([key, value]) => `${key}: ${String(value)}`)
    .join(' · ');
}

function getRuntimeSourceLabel(source: SupplierComplianceReleaseSource): string {
  if (source.status === 'release-projection') {
    return 'Runtime source · active release projection';
  }

  if (source.status === 'invalid-release-projection') {
    return 'Runtime source · invalid active release projection';
  }

  if (source.status === 'supabase-error') {
    return 'Runtime source · local fallback bundle (Supabase unavailable)';
  }

  return 'Runtime source · local fallback bundle';
}

function getReferenceCardClasses(card: SupplierComplianceReferenceCard): string {
  if (card.tone === 'success') {
    return 'border-emerald-200 bg-emerald-50/70';
  }

  if (card.tone === 'warning') {
    return 'border-amber-200 bg-amber-50/80';
  }

  return 'border-stone-200 bg-white';
}

function getReleaseSourceAlert(source: SupplierComplianceReleaseSource): InlineMessage | null {
  if (source.status !== 'invalid-release-projection') {
    return null;
  }

  return {
    tone: 'danger',
    text: `Active release projection ${source.projectionId ?? 'unknown'} มี bundle snapshot ที่ parse ไม่ผ่าน จึงแสดง local fallback guidance ชั่วคราวจนกว่าจะซ่อม release นี้`,
  };
}

function getStatusTone(status: string): MessageTone {
  if (status === 'approved' || status === 'accepted') {
    return 'success';
  }

  if (status === 'conditionally_approved' || status === 'accepted_with_deviation') {
    return 'warning';
  }

  if (status === 'suspended' || status === 'rejected' || status === 'revoked') {
    return 'danger';
  }

  if (status === 'superseded') {
    return 'info';
  }

  return 'neutral';
}

function getModeTone(snapshot: SupplierComplianceBackendSnapshot): MessageTone {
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

function getIncomingQcStatusTone(status: string): MessageTone {
  if (status === 'accepted' || status === 'released' || status === 'pass') {
    return 'success';
  }

  if (status === 'warning' || status === 'pending' || status === 'pending_review') {
    return 'warning';
  }

  if (status === 'rejected' || status === 'failed' || status === 'blocked') {
    return 'danger';
  }

  return 'neutral';
}

function getCoaAttentionTone(status: CoaVerificationStatus | string | null): MessageTone {
  if (status === null) {
    return 'warning';
  }

  if (status === 'accepted') {
    return 'success';
  }

  if (status === 'accepted_with_deviation' || status === 'pending') {
    return 'warning';
  }

  if (status === 'rejected') {
    return 'danger';
  }

  if (status === 'superseded') {
    return 'warning';
  }

  return 'neutral';
}

function getSourceLotCoaPriority(status: CoaVerificationStatus | string | null): number {
  if (status === null) {
    return 0;
  }

  if (status === 'superseded') {
    return 0;
  }

  if (status === 'pending') {
    return 1;
  }

  if (status === 'rejected') {
    return 2;
  }

  if (status === 'accepted_with_deviation') {
    return 3;
  }

  if (status === 'accepted') {
    return 4;
  }
  return 6;
}

function formatLatestSourceLotCoaSummary(coa: SupplierComplianceCoaSummary | null): string {
  if (coa === null) {
    return 'ยังไม่มี COA row ที่มองเห็นได้';
  }

  const baseLabel = `${coa.coaCode} · ${getCoaVerificationStatusLabel(coa.verificationStatus)}`;
  if (coa.verificationStatus === 'superseded') {
    return `${baseLabel} (replacement link required)`;
  }

  return baseLabel;
}

function getCoaEvidenceRecencyTimestamp(coa: SupplierComplianceCoaSummary): number {
  if (coa.sampledAt) {
    const sampledTimestamp = new Date(coa.sampledAt).getTime();
    if (!Number.isNaN(sampledTimestamp)) {
      return sampledTimestamp;
    }
  }

  const createdTimestamp = new Date(coa.createdAt).getTime();
  if (!Number.isNaN(createdTimestamp)) {
    return createdTimestamp;
  }

  return Number.NEGATIVE_INFINITY;
}

function getCoaEvidenceRecencyDisplayValue(coa: SupplierComplianceCoaSummary): string | null {
  if (coa.sampledAt) {
    const sampledTimestamp = new Date(coa.sampledAt).getTime();
    if (!Number.isNaN(sampledTimestamp)) {
      return coa.sampledAt;
    }
  }

  const createdTimestamp = new Date(coa.createdAt).getTime();
  if (!Number.isNaN(createdTimestamp)) {
    return coa.createdAt;
  }

  return null;
}

function buildCoaRecordFormPatchFromSourceLot(
  sourceLot: SupplierComplianceSourceLotSummary,
  currentForm: CoaRecordFormState,
): Partial<CoaRecordFormState> {
  return {
    sourceLotId: sourceLot.id,
    vendorId: sourceLot.approvedVendorId ?? currentForm.vendorId,
    certificateReference: currentForm.certificateReference.trim().length > 0
      ? currentForm.certificateReference
      : (sourceLot.coaReference ?? currentForm.certificateReference),
  };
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

  return (
    <div className={[
      'rounded-[1.25rem] border px-4 py-3 text-sm',
      toneClassName,
    ].join(' ')}>
      {message.text}
    </div>
  );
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

export function SupplierComplianceTab() {
  const fallbackBundleRef = useRef(buildFallbackSupplierComplianceBundle());
  const { beginRequest: beginRefreshRequest } = useLatestRequestGate();
  const [releaseSource, setReleaseSource] = useState<SupplierComplianceReleaseSource>(() => ({
    status: 'local-fallback',
    bundle: fallbackBundleRef.current,
    projectionId: null,
    releasedAt: null,
    detail: 'initial-fallback',
  }));
  const [backendSnapshot, setBackendSnapshot] = useState(() => createLocalOnlySupplierComplianceBackendSnapshot());
  const [liveSnapshot, setLiveSnapshot] = useState(() => createEmptySupplierComplianceLiveSnapshot());
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [authMessage, setAuthMessage] = useState<InlineMessage | null>(null);
  const [actionMessage, setActionMessage] = useState<InlineMessage | null>(null);
  const [liveEmail, setLiveEmail] = useState('');
  const [livePassword, setLivePassword] = useState('');
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [vendorDrafts, setVendorDrafts] = useState<Record<string, VendorActionDraft>>({});
  const [vendorMutationId, setVendorMutationId] = useState<string | null>(null);
  const [coaDrafts, setCoaDrafts] = useState<Record<string, CoaVerificationDraft>>({});
  const [coaMutationId, setCoaMutationId] = useState<string | null>(null);
  const [coaRecordForm, setCoaRecordForm] = useState<CoaRecordFormState>(() => createDefaultCoaRecordFormState());
  const [isRecordingCoa, setIsRecordingCoa] = useState(false);

  const canManageVendors = canManageVendorApproval(backendSnapshot.liveClaims);
  const canVerifyCoas = canVerifySupplierCoa(backendSnapshot.liveClaims);
  const eligibleVendors = liveSnapshot.vendors.filter((vendor) => (
    vendor.approvalStatus === 'approved' || vendor.approvalStatus === 'conditionally_approved'
  ));
  const latestCoaBySourceLotId = liveSnapshot.coas.reduce((nextMap, coa) => {
    const currentCoa = nextMap.get(coa.sourceLotId);
    const currentTimestamp = currentCoa ? getCoaEvidenceRecencyTimestamp(currentCoa) : Number.NEGATIVE_INFINITY;
    const nextTimestamp = getCoaEvidenceRecencyTimestamp(coa);

    if (!currentCoa || nextTimestamp >= currentTimestamp) {
      nextMap.set(coa.sourceLotId, coa);
    }

    return nextMap;
  }, new Map<string, SupplierComplianceCoaSummary>());
  const latestDocumentCoaBySourceLotId = liveSnapshot.coas.reduce((nextMap, coa) => {
    if (!coa.documentUri) {
      return nextMap;
    }

    const currentCoa = nextMap.get(coa.sourceLotId);
    const currentTimestamp = currentCoa ? getCoaEvidenceRecencyTimestamp(currentCoa) : Number.NEGATIVE_INFINITY;
    const nextTimestamp = getCoaEvidenceRecencyTimestamp(coa);

    if (!currentCoa || nextTimestamp >= currentTimestamp) {
      nextMap.set(coa.sourceLotId, coa);
    }

    return nextMap;
  }, new Map<string, SupplierComplianceCoaSummary>());
  const sourceLotAttentionSummary = liveSnapshot.sourceLots.reduce((summary, sourceLot) => {
    const latestCoa = latestCoaBySourceLotId.get(sourceLot.id) ?? null;

    if (latestCoa === null || latestCoa.verificationStatus === 'superseded') {
      summary.noVisibleCoaCount += 1;
    } else if (latestCoa.verificationStatus === 'pending') {
      summary.pendingVerificationCount += 1;
    } else {
      summary.decidedCoaCount += 1;
    }

    return summary;
  }, {
    noVisibleCoaCount: 0,
    pendingVerificationCount: 0,
    decidedCoaCount: 0,
  });
  const prioritizedSourceLots = [...liveSnapshot.sourceLots].sort((leftLot, rightLot) => {
    const leftPriority = getSourceLotCoaPriority(latestCoaBySourceLotId.get(leftLot.id)?.verificationStatus ?? null);
    const rightPriority = getSourceLotCoaPriority(latestCoaBySourceLotId.get(rightLot.id)?.verificationStatus ?? null);

    if (leftPriority !== rightPriority) {
      return leftPriority - rightPriority;
    }

    return new Date(rightLot.receivedAt).getTime() - new Date(leftLot.receivedAt).getTime();
  });
  const selectedSourceLot = liveSnapshot.sourceLots.find((sourceLot) => sourceLot.id === coaRecordForm.sourceLotId) ?? null;
  const selectedSourceLotVendorMismatch = selectedSourceLot !== null
    && selectedSourceLot.approvedVendorId !== null
    && coaRecordForm.vendorId.trim().length > 0
    && selectedSourceLot.approvedVendorId !== coaRecordForm.vendorId.trim();
  const coaRecordConstraint = getSupplierComplianceReleaseProjectionConstraint(coaRecordForm.releaseProjectionId);
  const releaseSourceAlert = getReleaseSourceAlert(releaseSource);

  async function refreshLiveState(
    announceSuccess: boolean = false,
    isActive: (() => boolean) | null = null,
  ) {
    const refreshRequest = beginRefreshRequest();
    const shouldApply = () => (isActive ? isActive() : true) && refreshRequest.isCurrent();

    if (shouldApply()) {
      setIsRefreshing(true);
    }

    try {
      const [nextReleaseSource, nextBackendSnapshot] = await Promise.all([
        loadSupplierComplianceReleaseSource(),
        loadSupplierComplianceBackendSnapshot(),
      ]);
      if (!shouldApply()) {
        return;
      }

      setReleaseSource(nextReleaseSource);
      setBackendSnapshot(nextBackendSnapshot);

      if (nextBackendSnapshot.mode !== 'supabase-ready') {
        setLiveSnapshot(createEmptySupplierComplianceLiveSnapshot());
        if (announceSuccess) {
          setActionMessage({
            tone: getModeTone(nextBackendSnapshot),
            text: nextBackendSnapshot.detail,
          });
        }
        return;
      }

      const nextLiveSnapshot = await loadSupplierComplianceLiveSnapshot();
      if (!shouldApply()) {
        return;
      }

      setLiveSnapshot(nextLiveSnapshot);
      if (nextLiveSnapshot.error) {
        setActionMessage({
          tone: 'danger',
          text: `Live supplier compliance snapshot failed: ${nextLiveSnapshot.error}`,
        });
      } else if (announceSuccess) {
        setActionMessage({
          tone: 'success',
          text: `Refreshed ${nextLiveSnapshot.vendors.length} vendors, ${nextLiveSnapshot.coas.length} COAs, and ${nextLiveSnapshot.sourceLots.length} recent source lots`,
        });
      }
    } catch (error) {
      if (!shouldApply()) {
        return;
      }

      setBackendSnapshot((currentSnapshot) => ({
        mode: 'supabase-error',
        sourceLabel: 'Supabase error',
        detail: normalizeSupplierComplianceBackendError(error instanceof Error ? error : String(error)),
        actor: null,
        liveClaims: currentSnapshot.liveClaims,
        liveVendorCount: null,
        liveCoaCount: null,
        configured: true,
      }));
      setLiveSnapshot(createEmptySupplierComplianceLiveSnapshot());
      setActionMessage({
        tone: 'danger',
        text: `Refresh failed: ${normalizeSupplierComplianceBackendError(error instanceof Error ? error : String(error))}`,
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

    const unsubscribe = subscribeToSupplierComplianceSessionChanges({
      onChange: () => {
        void refreshLiveState(true, () => isMounted);
      },
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  function upsertVendorDraft(vendor: SupplierComplianceVendorSummary, patch: Partial<VendorActionDraft>) {
    setVendorDrafts((currentDrafts) => ({
      ...currentDrafts,
      [vendor.id]: {
        ...(currentDrafts[vendor.id] ?? createVendorActionDraft(vendor.approvalStatus)),
        ...patch,
      },
    }));
  }

  function upsertCoaDraft(coa: SupplierComplianceCoaSummary, patch: Partial<CoaVerificationDraft>) {
    setCoaDrafts((currentDrafts) => ({
      ...currentDrafts,
      [coa.id]: {
        ...(currentDrafts[coa.id] ?? createCoaVerificationDraft(coa.verificationStatus)),
        ...patch,
      },
    }));
  }

  async function handleAuthAction(action: Promise<ReturnType<typeof signInSupplierComplianceSession> extends Promise<infer TResult> ? TResult : never>) {
    const result = await action;
    setAuthMessage({
      tone: result.ok ? 'success' : 'danger',
      text: result.message,
    });
    if (result.ok) {
      setLivePassword('');
      await refreshLiveState(true);
    }
  }

  async function handleSignIn() {
    setIsSigningIn(true);
    try {
      await handleAuthAction(signInSupplierComplianceSession({
        email: liveEmail,
        password: livePassword,
      }));
    } finally {
      setIsSigningIn(false);
    }
  }

  async function handleSignOut() {
    setIsSigningOut(true);
    try {
      await handleAuthAction(signOutSupplierComplianceSession());
    } finally {
      setIsSigningOut(false);
    }
  }

  async function finalizeMutation(result: SupplierComplianceEntityActionResult, successReset?: () => void) {
    setActionMessage({
      tone: result.ok ? 'success' : 'danger',
      text: result.message,
    });

    if (result.ok) {
      successReset?.();
      await refreshLiveState(false);
    }
  }

  async function handleVendorStatusSubmit(vendor: SupplierComplianceVendorSummary) {
    const draft = vendorDrafts[vendor.id] ?? createVendorActionDraft(vendor.approvalStatus);
    const constraint = getVendorActionConstraint(vendor, draft);

    if (constraint) {
      setActionMessage({ tone: 'danger', text: constraint });
      return;
    }

    setVendorMutationId(vendor.id);
    try {
      await finalizeMutation(
        await setSupplierVendorApprovalStatus({
          input: {
            vendorId: vendor.id,
            currentStatus: vendor.approvalStatus,
            nextStatus: draft.nextStatus,
            notes: draft.notes,
            suspensionReason: draft.suspensionReason,
            expectedUpdatedAt: vendor.updatedAt,
          },
        }),
        () => {
          setVendorDrafts((currentDrafts) => ({
            ...currentDrafts,
            [vendor.id]: createVendorActionDraft(draft.nextStatus),
          }));
        },
      );
    } finally {
      setVendorMutationId(null);
    }
  }

  async function handleRecordCoaSubmit() {
    if (coaRecordConstraint) {
      setActionMessage({ tone: 'danger', text: coaRecordConstraint });
      return;
    }

    const selectedLot = liveSnapshot.sourceLots.find((sourceLot) => sourceLot.id === coaRecordForm.sourceLotId) ?? null;
    if (
      selectedLot !== null
      && selectedLot.approvedVendorId !== null
      && selectedLot.approvedVendorId !== coaRecordForm.vendorId.trim()
    ) {
      setActionMessage({
        tone: 'danger',
        text: `Source lot ${selectedLot.internalLotCode} ถูกผูกกับ approved vendor ${selectedLot.approvedVendorName ?? selectedLot.approvedVendorId} อยู่แล้ว จึงต้องเลือก vendor ให้ตรงก่อนบันทึก COA`,
      });
      return;
    }

    const parsedMarkerResults = parseJsonObjectInput(coaRecordForm.markerResultsJson);
    if (parsedMarkerResults.ok === false) {
      setActionMessage({ tone: 'danger', text: parsedMarkerResults.error });
      return;
    }

    const sampledAt = toIsoStringOrNull(coaRecordForm.sampledAt);
    const expiresAt = toIsoStringOrNull(coaRecordForm.expiresAt);
    if (coaRecordForm.sampledAt.trim().length > 0 && sampledAt === null) {
      setActionMessage({ tone: 'danger', text: 'Sampled at ไม่ใช่วันที่ที่ parse ได้' });
      return;
    }

    if (coaRecordForm.expiresAt.trim().length > 0 && expiresAt === null) {
      setActionMessage({ tone: 'danger', text: 'Expires at ไม่ใช่วันที่ที่ parse ได้' });
      return;
    }

    if (sampledAt && expiresAt && expiresAt < sampledAt) {
      setActionMessage({ tone: 'danger', text: 'Sampling window ไม่ถูกต้อง: expires_at ต้องไม่น้อยกว่า sampled_at' });
      return;
    }

    setIsRecordingCoa(true);
    try {
      await finalizeMutation(
        await recordSupplierComplianceCoa({
          input: {
            coaCode: coaRecordForm.coaCode,
            vendorId: coaRecordForm.vendorId,
            sourceLotId: coaRecordForm.sourceLotId,
            releaseProjectionId: coaRecordForm.releaseProjectionId,
            certificateReference: coaRecordForm.certificateReference,
            sampledAt,
            expiresAt,
            labName: coaRecordForm.labName,
            methodSummary: coaRecordForm.methodSummary,
            markerResultsJson: parsedMarkerResults.data,
            documentUri: coaRecordForm.documentUri,
            deviationSummary: coaRecordForm.deviationSummary,
          },
        }),
        () => {
          setCoaRecordForm(createDefaultCoaRecordFormState());
        },
      );
    } finally {
      setIsRecordingCoa(false);
    }
  }

  async function handleCoaVerificationSubmit(coa: SupplierComplianceCoaSummary) {
    const draft = coaDrafts[coa.id] ?? createCoaVerificationDraft(coa.verificationStatus);
    const constraint = getCoaVerificationConstraint(coa, draft);

    if (constraint) {
      setActionMessage({ tone: 'danger', text: constraint });
      return;
    }

    setCoaMutationId(coa.id);
    try {
      await finalizeMutation(
        await verifySupplierComplianceCoa({
          input: {
            coaId: coa.id,
            currentStatus: coa.verificationStatus,
            verificationStatus: draft.nextStatus,
            deviationSummary: draft.deviationSummary,
            expectedUpdatedAt: coa.updatedAt,
          },
        }),
        () => {
          setCoaDrafts((currentDrafts) => ({
            ...currentDrafts,
            [coa.id]: createCoaVerificationDraft(draft.nextStatus),
          }));
        },
      );
    } finally {
      setCoaMutationId(null);
    }
  }

  return (
    <div className="grid grid-cols-12 gap-6">
      <div className="col-span-12 rounded-[1.75rem] border border-stone-200 bg-white px-5 py-5 shadow-sm sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">{getRuntimeSourceLabel(releaseSource)}</p>
            <h1 className="mt-2 text-3xl font-black text-stone-800">{releaseSource.bundle.headline}</h1>
            <p className="mt-2 max-w-4xl text-sm leading-relaxed text-stone-600">{releaseSource.bundle.summary}</p>
          </div>
          <div className="flex flex-col items-end gap-2">
            {releaseSource.projectionId ? (
              <div className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                Projection {releaseSource.projectionId}
              </div>
            ) : null}
            <div className="text-right text-xs text-stone-500">Released at: {formatTimestamp(releaseSource.releasedAt)}</div>
          </div>
        </div>
      </div>

      {releaseSourceAlert ? (
        <div className="col-span-12">
          <MessageBanner message={releaseSourceAlert} />
        </div>
      ) : null}

      <section className="col-span-12 xl:col-span-5">
        <div className="rounded-[1.75rem] border border-stone-200 bg-stone-50/70 px-5 py-5 shadow-sm sm:px-6">
          <SectionHeading
            eyebrow="Release-backed summary"
            title="Current governance guardrails"
            detail="แถบนี้อ่านจาก active release projection เมื่อมี และ fallback เป็น local bundle เฉพาะตอนยังไม่มี release หรือเมื่อ active release ที่เสียถูกยกระดับเตือนอย่างชัดเจนด้านบน"
          />

          <div className="mt-5 grid gap-4">
            {releaseSource.bundle.referenceCards.map((card) => (
              <article key={card.title} className={[
                'rounded-[1.4rem] border px-4 py-4 shadow-sm',
                getReferenceCardClasses(card),
              ].join(' ')}>
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">{card.title}</p>
                <p className="mt-2 text-lg font-black text-stone-800">{card.emphasis}</p>
                <p className="mt-2 text-sm leading-relaxed text-stone-600">{card.detail}</p>
              </article>
            ))}
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-1">
            <div className="rounded-[1.4rem] border border-stone-200 bg-white px-4 py-4 shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Vendor lifecycle</p>
              <div className="mt-4 space-y-3">
                {releaseSource.bundle.vendorApprovalStages.map((stage) => (
                  <div key={stage.status} className="rounded-2xl border border-stone-100 bg-stone-50 px-3 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-stone-800">{stage.label}</p>
                      <ToneBadge label={getVendorApprovalStatusLabel(stage.status)} tone={getStatusTone(stage.status)} />
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-stone-600">{stage.description}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-[1.4rem] border border-stone-200 bg-white px-4 py-4 shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">COA lifecycle</p>
              <div className="mt-4 space-y-3">
                {releaseSource.bundle.coaVerificationStages.map((stage) => (
                  <div key={stage.status} className="rounded-2xl border border-stone-100 bg-stone-50 px-3 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-stone-800">{stage.label}</p>
                      <ToneBadge label={getCoaVerificationStatusLabel(stage.status)} tone={getStatusTone(stage.status)} />
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-stone-600">{stage.description}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-6 rounded-[1.4rem] border border-stone-200 bg-white px-4 py-4 shadow-sm">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Governance checklist</p>
            <ul className="mt-4 space-y-2 text-sm leading-relaxed text-stone-600">
              {releaseSource.bundle.governanceChecklist.map((item) => (
                <li key={item} className="rounded-2xl border border-stone-100 bg-stone-50 px-3 py-3">{item}</li>
              ))}
            </ul>
          </div>

          <div className="mt-6 rounded-[1.4rem] border border-stone-200 bg-white px-4 py-4 shadow-sm">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Current boundaries</p>
            <ul className="mt-4 space-y-2 text-sm leading-relaxed text-stone-600">
              {releaseSource.bundle.operatorNotes.map((item) => (
                <li key={item} className="rounded-2xl border border-stone-100 bg-stone-50 px-3 py-3">{item}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="col-span-12 xl:col-span-7 space-y-6">
        <div className="rounded-[1.75rem] border border-stone-200 bg-white px-5 py-5 shadow-sm sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <SectionHeading
              eyebrow="Live governance lane"
              title="Supabase session + phase-2B RPCs"
              detail="แถบนี้อ่าน approved_vendors, supplier_coa_records, และ source_lots ภายใต้ current session และเขียนผ่าน RPC เท่านั้น"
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
              <div className="mt-3">
                <ToneBadge label={backendSnapshot.mode} tone={getModeTone(backendSnapshot)} />
              </div>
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
              <p className="mt-3 text-lg font-black text-stone-800">
                Vendors {backendSnapshot.liveVendorCount ?? '—'} · COAs {backendSnapshot.liveCoaCount ?? '—'}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <ToneBadge label={canManageVendors ? 'vendor_manage_yes' : 'vendor_manage_no'} tone={canManageVendors ? 'success' : 'neutral'} />
                <ToneBadge label={canVerifyCoas ? 'coa_verify_yes' : 'coa_verify_no'} tone={canVerifyCoas ? 'success' : 'neutral'} />
              </div>
              <p className="mt-2 text-sm text-stone-600">Last live fetch: {formatTimestamp(liveSnapshot.fetchedAt)}</p>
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
                  <p className="mt-2 text-sm leading-relaxed text-stone-600">
                    ใช้ session ปัจจุบันสำหรับ read path และเขียน RPC ตามสิทธิ์จริงของ JWT claims
                  </p>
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
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Sign in to live governance lane</p>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <label className="block text-sm font-medium text-stone-700">
                  Email
                  <input
                    value={liveEmail}
                    onChange={(event) => setLiveEmail(event.target.value)}
                    className={fieldClassName}
                    placeholder="qa.release@thai-curry.local"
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
                <p className="text-sm text-stone-600">
                  ใช้ sign in นี้สำหรับอ่าน/เขียน vendor และ COA ภายใต้ RLS จริงของ environment ปัจจุบัน
                </p>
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
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Record supplier COA</p>
                  <h3 className="mt-2 text-xl font-black text-stone-800">Append new COA evidence</h3>
                  <p className="mt-2 text-sm leading-relaxed text-stone-600">
                    ฟอร์มนี้เขียนผ่าน record_supplier_coa(...) เท่านั้น และจะถูก disable เมื่อ session ปัจจุบันไม่มีสิทธิ์ verify supplier COA
                  </p>
                </div>
                <div className="rounded-2xl border border-stone-200 bg-white px-3 py-3 text-sm text-stone-600">
                  Eligible vendors {eligibleVendors.length} · Recent source lots {liveSnapshot.sourceLots.length}
                </div>
              </div>

              <div className="mt-5 grid gap-4 md:grid-cols-2">
                <label className="block text-sm font-medium text-stone-700">
                  COA code
                  <input
                    value={coaRecordForm.coaCode}
                    onChange={(event) => setCoaRecordForm((current) => ({ ...current, coaCode: event.target.value }))}
                    className={fieldClassName}
                    placeholder="COA-TH-2026-0001"
                  />
                </label>

                <label className="block text-sm font-medium text-stone-700">
                  Certificate reference
                  <input
                    value={coaRecordForm.certificateReference}
                    onChange={(event) => setCoaRecordForm((current) => ({ ...current, certificateReference: event.target.value }))}
                    className={fieldClassName}
                    placeholder="CERT-REF-001"
                  />
                </label>

                <label className="block text-sm font-medium text-stone-700">
                  Approved vendor
                  <select
                    value={coaRecordForm.vendorId}
                    onChange={(event) => setCoaRecordForm((current) => ({ ...current, vendorId: event.target.value }))}
                    className={fieldClassName}
                  >
                    <option value="">Select vendor</option>
                    {eligibleVendors.map((vendor) => (
                      <option key={vendor.id} value={vendor.id}>
                        {vendor.vendorCode} · {vendor.vendorName}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-sm font-medium text-stone-700">
                  Source lot
                  <select
                    value={coaRecordForm.sourceLotId}
                    onChange={(event) => {
                      const nextSourceLot = liveSnapshot.sourceLots.find((sourceLot) => sourceLot.id === event.target.value) ?? null;
                      setCoaRecordForm((current) => (
                        nextSourceLot
                          ? { ...current, ...buildCoaRecordFormPatchFromSourceLot(nextSourceLot, current) }
                          : { ...current, sourceLotId: event.target.value }
                      ));
                    }}
                    className={fieldClassName}
                  >
                    <option value="">Select source lot</option>
                    {liveSnapshot.sourceLots.map((sourceLot) => (
                      <option key={sourceLot.id} value={sourceLot.id}>
                        {sourceLot.internalLotCode} · {sourceLot.ingredientKey} · {sourceLot.supplierCode}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-sm font-medium text-stone-700">
                  Sampled at
                  <input
                    type="datetime-local"
                    value={coaRecordForm.sampledAt}
                    onChange={(event) => setCoaRecordForm((current) => ({ ...current, sampledAt: event.target.value }))}
                    className={fieldClassName}
                  />
                </label>

                <label className="block text-sm font-medium text-stone-700">
                  Expires at
                  <input
                    type="datetime-local"
                    value={coaRecordForm.expiresAt}
                    onChange={(event) => setCoaRecordForm((current) => ({ ...current, expiresAt: event.target.value }))}
                    className={fieldClassName}
                  />
                </label>

                <label className="block text-sm font-medium text-stone-700">
                  Lab name
                  <input
                    value={coaRecordForm.labName}
                    onChange={(event) => setCoaRecordForm((current) => ({ ...current, labName: event.target.value }))}
                    className={fieldClassName}
                    placeholder="Thai Curry QA Lab"
                  />
                </label>

                <label className="block text-sm font-medium text-stone-700">
                  Release projection id
                  <input
                    value={coaRecordForm.releaseProjectionId}
                    onChange={(event) => setCoaRecordForm((current) => ({ ...current, releaseProjectionId: event.target.value }))}
                    className={fieldClassName}
                    placeholder="optional release projection id"
                  />
                  {coaRecordConstraint ? <p className="mt-2 text-sm text-rose-700">{coaRecordConstraint}</p> : null}
                </label>

                <label className="block text-sm font-medium text-stone-700 md:col-span-2">
                  Method summary
                  <textarea
                    value={coaRecordForm.methodSummary}
                    onChange={(event) => setCoaRecordForm((current) => ({ ...current, methodSummary: event.target.value }))}
                    className={textAreaClassName}
                    placeholder="HPLC marker panel, heavy metal screen, moisture verification"
                  />
                </label>

                <label className="block text-sm font-medium text-stone-700 md:col-span-2">
                  Marker results JSON
                  <textarea
                    value={coaRecordForm.markerResultsJson}
                    onChange={(event) => setCoaRecordForm((current) => ({ ...current, markerResultsJson: event.target.value }))}
                    className={textAreaClassName}
                    placeholder='{"moisture_pct": 8.7, "curcumin_pct": 5.1}'
                  />
                </label>

                <label className="block text-sm font-medium text-stone-700">
                  Document URI
                  <input
                    value={coaRecordForm.documentUri}
                    onChange={(event) => setCoaRecordForm((current) => ({ ...current, documentUri: event.target.value }))}
                    className={fieldClassName}
                    placeholder="https://..."
                  />
                </label>

                <label className="block text-sm font-medium text-stone-700">
                  Deviation summary
                  <input
                    value={coaRecordForm.deviationSummary}
                    onChange={(event) => setCoaRecordForm((current) => ({ ...current, deviationSummary: event.target.value }))}
                    className={fieldClassName}
                    placeholder="optional at record time"
                  />
                </label>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-stone-600">
                  Source lot listโหลดเฉพาะรายการล่าสุดเพื่อให้ form เบา หากต้องใช้ lot เก่ากว่านี้ให้เพิ่ม read contract หรือ filter path ต่อ
                </p>
                <button
                  type="button"
                  onClick={() => {
                    void handleRecordCoaSubmit();
                  }}
                  disabled={!canVerifyCoas || isRecordingCoa || Boolean(coaRecordConstraint)}
                  className="rounded-full bg-stone-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isRecordingCoa ? 'Recording…' : canVerifyCoas ? 'Record COA' : 'Current claims cannot record COA'}
                </button>
              </div>

              {selectedSourceLot ? (
                <div className="mt-4 space-y-3">
                  <div className={[
                    'rounded-[1.25rem] border px-4 py-4 text-sm',
                    selectedSourceLotVendorMismatch
                      ? 'border-rose-200 bg-rose-50 text-rose-700'
                      : selectedSourceLot.approvedVendorId
                        ? 'border-sky-200 bg-sky-50 text-sky-700'
                        : 'border-amber-200 bg-amber-50 text-amber-800',
                  ].join(' ')}>
                    {selectedSourceLotVendorMismatch
                      ? `Selected lot ${selectedSourceLot.internalLotCode} is already linked to ${selectedSourceLot.approvedVendorName ?? selectedSourceLot.approvedVendorId}; switch vendor or choose another lot before recording COA.`
                      : selectedSourceLot.approvedVendorId
                        ? `Selected lot ${selectedSourceLot.internalLotCode} prefilled linked vendor ${selectedSourceLot.approvedVendorName ?? selectedSourceLot.approvedVendorId} and keeps the intake aligned with the existing lot governance link.`
                        : `Selected lot ${selectedSourceLot.internalLotCode} has no approved vendor link yet; choose an approved vendor manually before recording COA.`}
                  </div>
                </div>
              ) : null}

              <div className="mt-5 rounded-[1.25rem] border border-stone-200 bg-white px-4 py-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Recent source lot intake</p>
                    <p className="mt-2 text-sm leading-relaxed text-stone-600">ใช้ context จาก lot ล่าสุดที่โหลดมาเพื่อ prefill vendor link และ certificate reference ก่อนบันทึก COA โดยยังไม่อ้างว่า current main auto-link `source_lots.approved_vendor_id` ให้เอง</p>
                  </div>
                  <div className="rounded-2xl border border-stone-200 bg-stone-50 px-3 py-3 text-sm text-stone-600">
                    Showing {Math.min(liveSnapshot.sourceLots.length, 6)} of {liveSnapshot.sourceLots.length} recent lots
                  </div>
                </div>

                <div className="mt-4 grid gap-3 md:grid-cols-3">
                  <div className="rounded-[1.25rem] border border-amber-200 bg-amber-50 px-4 py-4">
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-amber-700">No visible COA</p>
                    <p className="mt-3 text-2xl font-black text-amber-900">{sourceLotAttentionSummary.noVisibleCoaCount}</p>
                  </div>
                  <div className="rounded-[1.25rem] border border-sky-200 bg-sky-50 px-4 py-4">
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-sky-700">Pending verification</p>
                    <p className="mt-3 text-2xl font-black text-sky-900">{sourceLotAttentionSummary.pendingVerificationCount}</p>
                  </div>
                  <div className="rounded-[1.25rem] border border-emerald-200 bg-emerald-50 px-4 py-4">
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-700">Decided COA</p>
                    <p className="mt-3 text-2xl font-black text-emerald-900">{sourceLotAttentionSummary.decidedCoaCount}</p>
                  </div>
                </div>

                <div className="mt-4 space-y-3">
                  {liveSnapshot.sourceLots.length === 0 ? (
                    <div className="rounded-[1.25rem] border border-dashed border-stone-300 bg-stone-50 px-4 py-5 text-sm text-stone-600">
                      ยังไม่มี recent source lot ใน snapshot นี้สำหรับ prefill COA form
                    </div>
                  ) : prioritizedSourceLots.slice(0, 6).map((sourceLot) => {
                    const isSelected = coaRecordForm.sourceLotId === sourceLot.id;
                    const latestCoa = latestCoaBySourceLotId.get(sourceLot.id) ?? null;
                    const latestDocumentCoa = latestDocumentCoaBySourceLotId.get(sourceLot.id) ?? null;

                    return (
                      <article
                        key={sourceLot.id}
                        className={[
                          'rounded-[1.25rem] border px-4 py-4 shadow-sm',
                          isSelected ? 'border-stone-400 bg-stone-50' : 'border-stone-200 bg-stone-50/60',
                        ].join(' ')}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-full bg-white px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">
                                {sourceLot.internalLotCode}
                              </span>
                              <ToneBadge label={sourceLot.incomingQcStatus} tone={getIncomingQcStatusTone(sourceLot.incomingQcStatus)} />
                              <ToneBadge label={sourceLot.approvedVendorId ? 'vendor_linked' : 'vendor_unlinked'} tone={sourceLot.approvedVendorId ? 'success' : 'warning'} />
                              <ToneBadge
                                label={latestCoa ? `coa_${latestCoa.verificationStatus}` : 'no_visible_coa'}
                                tone={getCoaAttentionTone(latestCoa?.verificationStatus ?? null)}
                              />
                            </div>
                            <h4 className="mt-3 text-base font-black text-stone-800">{sourceLot.ingredientKey}</h4>
                            <p className="mt-1 text-sm text-stone-600">Supplier {sourceLot.supplierCode} · Supplier lot {sourceLot.supplierLotCode}</p>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setCoaRecordForm((current) => ({
                                ...current,
                                ...buildCoaRecordFormPatchFromSourceLot(sourceLot, current),
                              }));
                            }}
                            className="rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 transition hover:border-stone-500 disabled:cursor-not-allowed disabled:opacity-60"
                            disabled={!canVerifyCoas}
                          >
                            {isSelected ? 'Selected in form' : canVerifyCoas ? 'Use in COA form' : 'Current claims cannot record COA'}
                          </button>
                        </div>

                        <div className="mt-3 grid gap-3 md:grid-cols-2 text-sm text-stone-600">
                          <p><span className="font-semibold text-stone-800">Approved vendor:</span> {sourceLot.approvedVendorName ?? 'ยังไม่มี approved vendor link'}</p>
                          <p><span className="font-semibold text-stone-800">COA reference:</span> {sourceLot.coaReference ?? 'ยังไม่มี reference'}</p>
                          <p><span className="font-semibold text-stone-800">Received:</span> {formatTimestamp(sourceLot.receivedAt)}</p>
                          <p><span className="font-semibold text-stone-800">Expiry:</span> {formatTimestamp(sourceLot.expiryAt)}</p>
                          <p><span className="font-semibold text-stone-800">Latest visible COA:</span> {formatLatestSourceLotCoaSummary(latestCoa)}</p>
                          <p><span className="font-semibold text-stone-800">Latest visible evidence:</span> {latestCoa ? formatTimestamp(getCoaEvidenceRecencyDisplayValue(latestCoa)) : 'ยังไม่มีข้อมูล'}</p>
                        </div>

                        {latestCoa?.verificationStatus === 'superseded' ? (
                          <p className="mt-3 text-sm text-amber-700">
                            Latest visible COA ถูก mark เป็น superseded แต่ current runtime ยังไม่มี replacement-link contract จึงยังต้องตาม active replacement COA ต่อ
                          </p>
                        ) : null}

                        {latestDocumentCoa?.documentUri ? (
                          <a
                            href={latestDocumentCoa.documentUri}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-3 inline-flex rounded-full border border-stone-300 px-3 py-1 text-xs font-semibold text-stone-700 transition hover:border-stone-500"
                          >
                            Open latest COA document
                          </a>
                        ) : null}
                      </article>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}
        </div>

        <div className="grid grid-cols-12 gap-6">
          <section className="col-span-12 xl:col-span-5">
            <div className="rounded-[1.75rem] border border-stone-200 bg-white px-5 py-5 shadow-sm sm:px-6">
              <SectionHeading
                eyebrow="Approved vendors"
                title={`Visible vendors · ${liveSnapshot.vendors.length}`}
                detail="HQ-readable vendor qualification state พร้อม inline status transition ผ่าน set_vendor_approval_status(...)"
              />

              <div className="mt-5 space-y-4">
                {liveSnapshot.vendors.length === 0 ? (
                  <div className="rounded-[1.4rem] border border-dashed border-stone-300 bg-stone-50 px-4 py-6 text-sm text-stone-600">
                    ยังไม่มี vendor row ที่มองเห็นได้ภายใต้ session ปัจจุบัน
                  </div>
                ) : liveSnapshot.vendors.map((vendor) => {
                  const draft = vendorDrafts[vendor.id] ?? createVendorActionDraft(vendor.approvalStatus);
                  const allowedStatuses = getAllowedVendorApprovalStatuses(vendor.approvalStatus);
                  const vendorActionConstraint = getVendorActionConstraint(vendor, draft);
                  const isVendorActionNoop = draft.nextStatus === vendor.approvalStatus;

                  return (
                    <article key={vendor.id} className="rounded-[1.4rem] border border-stone-200 bg-stone-50 px-4 py-4 shadow-sm">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full bg-white px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">
                              {vendor.vendorCode}
                            </span>
                            <ToneBadge label={getVendorApprovalStatusLabel(vendor.approvalStatus)} tone={getStatusTone(vendor.approvalStatus)} />
                          </div>
                          <h3 className="mt-3 text-lg font-black text-stone-800">{vendor.vendorName}</h3>
                          <p className="mt-1 text-sm text-stone-600">
                            {vendor.legalEntityName ?? 'ไม่มี legal entity label'} · {vendor.countryCode ?? 'country n/a'}
                          </p>
                        </div>
                        <ToneBadge label={getRiskLevelLabel(vendor.riskLevel)} tone={vendor.riskLevel === 'red_zone' ? 'danger' : vendor.riskLevel === 'high' ? 'warning' : 'neutral'} />
                      </div>

                      <div className="mt-3 flex flex-wrap gap-2">
                        {(vendor.ingredientScope.length > 0 ? vendor.ingredientScope : ['unscoped']).map((scope) => (
                          <span key={scope} className="rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-semibold text-stone-600">
                            {scope}
                          </span>
                        ))}
                      </div>

                      <p className="mt-3 text-sm leading-relaxed text-stone-600">{vendor.notes ?? 'ยังไม่มี vendor note'}</p>
                      <p className="mt-2 text-xs text-stone-500">
                        Approved: {formatTimestamp(vendor.approvedAt)} · Suspended: {formatTimestamp(vendor.suspendedAt)}
                      </p>
                      {vendor.suspensionReason ? (
                        <p className="mt-1 text-xs text-rose-700">Suspension reason: {vendor.suspensionReason}</p>
                      ) : null}

                      {canManageVendors ? (
                        <div className="mt-4 grid gap-3">
                          <label className="block text-sm font-medium text-stone-700">
                            Next status
                            <select
                              value={draft.nextStatus}
                              onChange={(event) => upsertVendorDraft(vendor, { nextStatus: event.target.value as VendorApprovalStatus })}
                              className={fieldClassName}
                            >
                              {allowedStatuses.map((status) => (
                                <option key={status} value={status}>{getVendorApprovalStatusLabel(status)}</option>
                              ))}
                            </select>
                          </label>

                          <label className="block text-sm font-medium text-stone-700">
                            Notes
                            <textarea
                              value={draft.notes}
                              onChange={(event) => upsertVendorDraft(vendor, { notes: event.target.value })}
                              className={textAreaClassName}
                              placeholder="optional vendor note"
                            />
                          </label>

                          {draft.nextStatus === 'suspended' ? (
                            <label className="block text-sm font-medium text-stone-700">
                              Suspension reason
                              <input
                                value={draft.suspensionReason}
                                onChange={(event) => upsertVendorDraft(vendor, { suspensionReason: event.target.value })}
                                className={fieldClassName}
                                placeholder="required when suspending"
                              />
                            </label>
                          ) : null}

                          {vendorActionConstraint ? (
                            <p className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-800">
                              {vendorActionConstraint}
                            </p>
                          ) : null}

                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() => {
                                void handleVendorStatusSubmit(vendor);
                              }}
                              disabled={vendorMutationId === vendor.id || vendorActionConstraint !== null || isVendorActionNoop}
                              className="rounded-full bg-stone-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {vendorMutationId === vendor.id ? 'Updating…' : 'Update vendor status'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="mt-4 rounded-2xl border border-stone-200 bg-white px-3 py-3 text-sm text-stone-600">
                          Session ปัจจุบันอ่าน vendor state ได้ แต่ไม่มีสิทธิ์ mutate approval status
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="col-span-12 xl:col-span-7">
            <div className="rounded-[1.75rem] border border-stone-200 bg-white px-5 py-5 shadow-sm sm:px-6">
              <SectionHeading
                eyebrow="Supplier COA ledger"
                title={`Visible COAs · ${liveSnapshot.coas.length}`}
                detail="COA rows พร้อม source lot context และ inline verification ผ่าน verify_supplier_coa(...)"
              />

              <div className="mt-5 space-y-4">
                {liveSnapshot.coas.length === 0 ? (
                  <div className="rounded-[1.4rem] border border-dashed border-stone-300 bg-stone-50 px-4 py-6 text-sm text-stone-600">
                    ยังไม่มี COA row ที่มองเห็นได้ภายใต้ session ปัจจุบัน
                  </div>
                ) : liveSnapshot.coas.map((coa) => {
                  const draft = coaDrafts[coa.id] ?? createCoaVerificationDraft(coa.verificationStatus);
                  const coaVerificationConstraint = getCoaVerificationConstraint(coa, draft);
                  const isHistoricalOnlyCoa = coa.verificationStatus === 'superseded';
                  const isCoaVerificationNoop = draft.nextStatus === coa.verificationStatus;

                  return (
                    <article key={coa.id} className="rounded-[1.4rem] border border-stone-200 bg-stone-50 px-4 py-4 shadow-sm">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full bg-white px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">
                              {coa.coaCode}
                            </span>
                            <ToneBadge label={getCoaVerificationStatusLabel(coa.verificationStatus)} tone={getStatusTone(coa.verificationStatus)} />
                          </div>
                          <h3 className="mt-3 text-lg font-black text-stone-800">{coa.vendorName ?? coa.vendorId}</h3>
                          <p className="mt-1 text-sm text-stone-600">
                            Source lot {coa.sourceLotCode ?? coa.sourceLotId} · Ingredient {coa.ingredientKey ?? 'n/a'}
                          </p>
                        </div>
                        {coa.documentUri ? (
                          <a
                            href={coa.documentUri}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-full border border-stone-300 px-3 py-1 text-xs font-semibold text-stone-700 transition hover:border-stone-500"
                          >
                            Open document
                          </a>
                        ) : null}
                      </div>

                      <div className="mt-3 grid gap-3 md:grid-cols-2">
                        <div className="rounded-2xl border border-stone-200 bg-white px-3 py-3 text-sm text-stone-600">
                          <p className="font-semibold text-stone-800">Method summary</p>
                          <p className="mt-2 leading-relaxed">{coa.methodSummary ?? 'ยังไม่มี method summary'}</p>
                        </div>
                        <div className="rounded-2xl border border-stone-200 bg-white px-3 py-3 text-sm text-stone-600">
                          <p className="font-semibold text-stone-800">Marker results</p>
                          <p className="mt-2 leading-relaxed">{formatMarkerResults(coa.markerResults)}</p>
                        </div>
                      </div>

                      <p className="mt-3 text-sm text-stone-600">
                        Sampled: {formatTimestamp(coa.sampledAt)} · Expires: {formatTimestamp(coa.expiresAt)} · Verified: {formatTimestamp(coa.verifiedAt)}
                      </p>
                      <p className="mt-1 text-sm text-stone-600">
                        Certificate reference: {coa.certificateReference ?? 'n/a'} · Lab: {coa.labName ?? 'n/a'}
                      </p>
                      {coa.deviationSummary ? (
                        <p className="mt-1 text-sm text-amber-700">Deviation summary: {coa.deviationSummary}</p>
                      ) : null}

                      {canVerifyCoas && !isHistoricalOnlyCoa ? (
                        <div className="mt-4 grid gap-3 md:grid-cols-[minmax(0,220px)_minmax(0,1fr)]">
                          <label className="block text-sm font-medium text-stone-700">
                            Verification status
                            <select
                              value={draft.nextStatus}
                              onChange={(event) => upsertCoaDraft(coa, { nextStatus: event.target.value as Exclude<CoaVerificationStatus, 'pending' | 'superseded'> })}
                              className={fieldClassName}
                            >
                              {coaDecisionStatuses.map((status) => (
                                <option key={status} value={status}>{getCoaVerificationStatusLabel(status)}</option>
                              ))}
                            </select>
                          </label>

                          <label className="block text-sm font-medium text-stone-700">
                            Deviation summary
                            <textarea
                              value={draft.deviationSummary}
                              onChange={(event) => upsertCoaDraft(coa, { deviationSummary: event.target.value })}
                              className={textAreaClassName}
                              placeholder="required for accepted_with_deviation and rejected"
                            />
                          </label>
                        </div>
                      ) : canVerifyCoas ? (
                        <p className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-800">
                          COA superseded row เป็น historical-only บน current runtime และยังต้องตาม replacement link ต่อจาก channel อื่น
                        </p>
                      ) : (
                        <p className="mt-4 rounded-2xl border border-stone-200 bg-white px-3 py-3 text-sm text-stone-600">
                          Session ปัจจุบันอ่าน COA ได้ แต่ไม่มีสิทธิ์ verify supplier COA
                        </p>
                      )}

                      {canVerifyCoas && !isHistoricalOnlyCoa ? (
                        <>
                          {coaVerificationConstraint ? (
                            <p className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-800">
                              {coaVerificationConstraint}
                            </p>
                          ) : null}

                          <div className="mt-4 flex justify-end">
                            <button
                              type="button"
                              onClick={() => {
                                void handleCoaVerificationSubmit(coa);
                              }}
                              disabled={coaMutationId === coa.id || coaVerificationConstraint !== null || isCoaVerificationNoop}
                              className="rounded-full bg-stone-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {coaMutationId === coa.id ? 'Updating…' : 'Update COA status'}
                            </button>
                          </div>
                        </>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      </section>
    </div>
  );
}