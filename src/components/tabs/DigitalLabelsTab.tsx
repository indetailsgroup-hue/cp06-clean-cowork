import { useEffect, useMemo, useState } from 'react';
import {
  canManageDigitalLabels,
  canTransitionDigitalLabelStatus,
} from '../../data/accessControl';
import { useLatestRequestGate } from '../../hooks/useLatestRequestGate';
import { digitalLabelStatuses, getDigitalLabelStatusLabel, type DigitalLabelStatus } from '../../data/digitalLabels';
import {
  createEmptyDigitalLabelsLiveSnapshot,
  createLocalOnlyDigitalLabelsBackendSnapshot,
  loadDigitalLabelsBackendSnapshot,
  loadDigitalLabelsLiveSnapshot,
  normalizeDigitalLabelsBackendError,
  setDigitalLabelStatus,
  signInDigitalLabelsSession,
  signOutDigitalLabelsSession,
  subscribeToDigitalLabelsSessionChanges,
  type DigitalLabelSummary,
  type DigitalLabelsBackendSnapshot,
} from '../../data/digitalLabelsBackend';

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

type LabelActionDraft = {
  nextStatus: DigitalLabelStatus;
  supersededByLabelId: string;
};

type ResolvedLabelActionState = {
  transitionOptions: DigitalLabelStatus[];
  supersedingCandidates: DigitalLabelSummary[];
  selectedNextStatus: DigitalLabelStatus | '';
  nextStatusIsValid: boolean;
  selectedSupersededByLabelId: string;
  supersedingLabelIsValid: boolean;
};

const guidanceCards: readonly GuidanceCard[] = [
  {
    title: 'Released runtime truth',
    emphasis: 'digital_labels rows, not draft notes',
    detail: 'runtime read path สำหรับ labels มาจาก released rows ที่ผูก active release projection แล้วเท่านั้น',
    tone: 'success',
  },
  {
    title: 'Allergen + QR discipline',
    emphasis: 'payload_json should carry customer-facing statements',
    detail: 'payload ของ digital label ควรครอบ allergen statement, QR reference, และ claims ที่ปล่อยจริง โดยไม่อาศัย prose นอก release path',
    tone: 'warning',
  },
  {
    title: 'Pilot boundary',
    emphasis: 'full branch/customer rendering stayed out of pilot scope',
    detail: 'surface นี้เน้น governance review และ released-read preview บน current main โดยยังไม่ขยายไปเป็น consumer-facing rendering layer เต็มรูปแบบ',
    tone: 'neutral',
  },
];

const governanceChecklist: readonly string[] = [
  'release path ต้องล็อกไว้กับ active release projection ก่อนเปลี่ยนเป็น released',
  'superseded ต้องชี้ label ใหม่ที่ menu_key และ locale เดียวกัน',
  'payload_json เป็น runtime-facing object ไม่ใช่ freeform draft note blob',
  'released labels ควรตรวจคู่กับ allergen and market wording ก่อนปล่อย',
];

const fieldClassName = 'mt-1 w-full rounded-2xl border border-stone-200 bg-white px-3 py-2 text-sm text-stone-700 outline-none transition focus:border-stone-400';

function isDigitalLabelStatus(value: unknown): value is DigitalLabelStatus {
  return typeof value === 'string' && digitalLabelStatuses.includes(value as DigitalLabelStatus);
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

function getStatusTone(status: string): MessageTone {
  if (status === 'approved' || status === 'released') {
    return 'success';
  }

  if (status === 'superseded') {
    return 'info';
  }

  if (status === 'retired') {
    return 'warning';
  }

  return 'neutral';
}

function getModeTone(snapshot: DigitalLabelsBackendSnapshot): MessageTone {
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

function getPayloadString(payload: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = payload[key];
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }
  }

  return null;
}

function formatPayloadList(value: unknown): string | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const entries = value.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0);
  return entries.length > 0 ? entries.join(', ') : null;
}

function buildPayloadHighlights(payload: Record<string, unknown>): string[] {
  const highlights: string[] = [];
  const title = getPayloadString(payload, ['title', 'menu_name', 'menuName', 'display_name', 'displayName']);
  if (title) {
    highlights.push(`Title: ${title}`);
  }

  const allergen = getPayloadString(payload, ['allergen_statement', 'allergenStatement', 'allergens']);
  if (allergen) {
    highlights.push(`Allergen: ${allergen}`);
  }

  const qrRef = getPayloadString(payload, ['qr_reference', 'qrReference', 'qr_url', 'qrUrl']);
  if (qrRef) {
    highlights.push(`QR: ${qrRef}`);
  }

  const claims = getPayloadString(payload, ['claim_statement', 'claimStatement']) ?? formatPayloadList(payload.market_claims) ?? formatPayloadList(payload.marketClaims);
  if (claims) {
    highlights.push(`Claims: ${claims}`);
  }

  if (highlights.length === 0) {
    const keys = Object.keys(payload);
    if (keys.length > 0) {
      highlights.push(`Payload keys: ${keys.slice(0, 5).join(', ')}`);
    }
  }

  return highlights;
}

function buildPayloadDocumentLink(label: DigitalLabelSummary): string | null {
  if (label.artifactUri) {
    return label.artifactUri;
  }

  return getPayloadString(label.payload, ['pdf_url', 'pdfUrl', 'document_url', 'documentUrl', 'qr_url', 'qrUrl']);
}

function canUseAsSupersedingLabel(candidate: Pick<DigitalLabelSummary, 'labelStatus' | 'hasActiveReleaseProjection'>): boolean {
  return candidate.labelStatus === 'released' && candidate.hasActiveReleaseProjection;
}

function getSupersedingCandidates(
  label: DigitalLabelSummary,
  candidatesByLabelId: Record<string, DigitalLabelSummary[]>,
  allLabels: DigitalLabelSummary[],
): DigitalLabelSummary[] {
  const rawCandidates = candidatesByLabelId[label.id] ?? allLabels.filter((candidate) => (
    candidate.id !== label.id && candidate.menuKey === label.menuKey && candidate.locale === label.locale
  ));

  return rawCandidates.filter((candidate) => (
    candidate.id !== label.id
    && candidate.menuKey === label.menuKey
    && candidate.locale === label.locale
    && canUseAsSupersedingLabel(candidate)
  ));
}

function getTransitionOptions(label: DigitalLabelSummary, claims: DigitalLabelsBackendSnapshot['liveClaims']): DigitalLabelStatus[] {
  if (!isDigitalLabelStatus(label.labelStatus)) {
    return [];
  }

  const currentStatus = label.labelStatus;

  return digitalLabelStatuses.filter((status) => canTransitionDigitalLabelStatus(
    claims,
    currentStatus,
    status,
    label.hasActiveReleaseProjection,
  ));
}

function getReleaseProjectionStatusText(label: DigitalLabelSummary): string {
  if (!label.releaseProjectionId) {
    return 'ไม่มี linked projection';
  }

  return label.hasActiveReleaseProjection ? 'active' : 'inactive';
}

function createLabelActionDraft(label: DigitalLabelSummary, claims: DigitalLabelsBackendSnapshot['liveClaims']): LabelActionDraft {
  const nextStatus = getTransitionOptions(label, claims)[0] ?? (isDigitalLabelStatus(label.labelStatus) ? label.labelStatus : 'draft');

  return {
    nextStatus,
    supersededByLabelId: '',
  };
}

function resolveLabelActionState(
  label: DigitalLabelSummary,
  draft: LabelActionDraft,
  claims: DigitalLabelsBackendSnapshot['liveClaims'],
  candidatesByLabelId: Record<string, DigitalLabelSummary[]>,
  allLabels: DigitalLabelSummary[],
): ResolvedLabelActionState {
  const transitionOptions = getTransitionOptions(label, claims);
  const supersedingCandidates = getSupersedingCandidates(label, candidatesByLabelId, allLabels);
  const nextStatusIsValid = transitionOptions.includes(draft.nextStatus);
  const selectedNextStatus = nextStatusIsValid ? draft.nextStatus : '';
  const supersedingLabelIsValid = selectedNextStatus === 'superseded'
    && supersedingCandidates.some((candidate) => candidate.id === draft.supersededByLabelId);

  return {
    transitionOptions,
    supersedingCandidates,
    selectedNextStatus,
    nextStatusIsValid,
    selectedSupersededByLabelId: supersedingLabelIsValid ? draft.supersededByLabelId : '',
    supersedingLabelIsValid,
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

export function DigitalLabelsTab() {
  const [backendSnapshot, setBackendSnapshot] = useState(() => createLocalOnlyDigitalLabelsBackendSnapshot());
  const [liveSnapshot, setLiveSnapshot] = useState(() => createEmptyDigitalLabelsLiveSnapshot());
  const [authMessage, setAuthMessage] = useState<InlineMessage | null>(null);
  const [actionMessage, setActionMessage] = useState<InlineMessage | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [liveEmail, setLiveEmail] = useState('');
  const [livePassword, setLivePassword] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [labelDrafts, setLabelDrafts] = useState<Record<string, LabelActionDraft>>({});
  const [mutatingLabelId, setMutatingLabelId] = useState<string | null>(null);
  const { beginRequest: beginRefreshRequest } = useLatestRequestGate();

  const canManage = canManageDigitalLabels(backendSnapshot.liveClaims);
  const releasedLabelCount = liveSnapshot.labels.filter((label) => label.labelStatus === 'released').length;
  const supersedingCandidatesByLabelId = liveSnapshot.supersedingCandidatesByLabelId ?? {};
  const visibleLabels = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (query.length === 0) {
      return liveSnapshot.labels;
    }

    return liveSnapshot.labels.filter((label) => (
      label.labelCode.toLowerCase().includes(query)
      || label.menuKey.toLowerCase().includes(query)
      || label.locale.toLowerCase().includes(query)
      || label.labelType.toLowerCase().includes(query)
      || String(label.labelStatus).toLowerCase().includes(query)
    ));
  }, [liveSnapshot.labels, searchQuery]);

  async function refreshLiveState(announceSuccess: boolean = false, isActive: (() => boolean) | null = null) {
    const refreshRequest = beginRefreshRequest();
    const shouldApply = () => (isActive ? isActive() : true) && refreshRequest.isCurrent();
    if (shouldApply()) {
      setIsRefreshing(true);
    }

    try {
      const nextBackendSnapshot = await loadDigitalLabelsBackendSnapshot();
      if (!shouldApply()) {
        return;
      }

      setBackendSnapshot(nextBackendSnapshot);

      if (nextBackendSnapshot.mode !== 'supabase-ready') {
        setLiveSnapshot(createEmptyDigitalLabelsLiveSnapshot());
        if (announceSuccess) {
          setActionMessage({ tone: getModeTone(nextBackendSnapshot), text: nextBackendSnapshot.detail });
        }
        return;
      }

      const nextLiveSnapshot = await loadDigitalLabelsLiveSnapshot();
      if (!shouldApply()) {
        return;
      }

      setLiveSnapshot(nextLiveSnapshot);
      if (nextLiveSnapshot.error) {
        setActionMessage({ tone: 'danger', text: `Live digital labels snapshot failed: ${nextLiveSnapshot.error}` });
      } else if (announceSuccess) {
        setActionMessage({ tone: 'success', text: `Refreshed ${nextLiveSnapshot.labels.length} visible labels` });
      }
    } catch (error) {
      if (!shouldApply()) {
        return;
      }

      setBackendSnapshot((currentSnapshot) => ({
        mode: 'supabase-error',
        sourceLabel: 'Supabase error',
        detail: normalizeDigitalLabelsBackendError(error instanceof Error ? error : String(error)),
        actor: null,
        liveClaims: currentSnapshot.liveClaims,
        liveLabelCount: null,
        configured: true,
      }));
      setLiveSnapshot(createEmptyDigitalLabelsLiveSnapshot());
      setActionMessage({
        tone: 'danger',
        text: `Refresh failed: ${normalizeDigitalLabelsBackendError(error instanceof Error ? error : String(error))}`,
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

    const unsubscribe = subscribeToDigitalLabelsSessionChanges({
      onChange: () => {
        void refreshLiveState(true, () => isMounted);
      },
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  function upsertLabelDraft(label: DigitalLabelSummary, patch: Partial<LabelActionDraft>) {
    setLabelDrafts((currentDrafts) => ({
      ...currentDrafts,
      [label.id]: {
        ...(currentDrafts[label.id] ?? createLabelActionDraft(label, backendSnapshot.liveClaims)),
        ...patch,
      },
    }));
  }

  async function handleSignIn() {
    setIsSigningIn(true);
    try {
      const result = await signInDigitalLabelsSession({ email: liveEmail, password: livePassword });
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
      const result = await signOutDigitalLabelsSession();
      setAuthMessage({ tone: result.ok ? 'success' : 'danger', text: result.message });
      if (result.ok) {
        await refreshLiveState(true);
      }
    } finally {
      setIsSigningOut(false);
    }
  }

  async function handleLabelStatusSubmit(label: DigitalLabelSummary) {
    const liveLabel = liveSnapshot.labels.find((currentLabel) => currentLabel.id === label.id) ?? label;
    const draft = labelDrafts[liveLabel.id] ?? createLabelActionDraft(liveLabel, backendSnapshot.liveClaims);
    const labelActionState = resolveLabelActionState(
      liveLabel,
      draft,
      backendSnapshot.liveClaims,
      supersedingCandidatesByLabelId,
      liveSnapshot.labels,
    );

    if (labelActionState.transitionOptions.length === 0) {
      setActionMessage({ tone: 'warning', text: 'Digital label row นี้ไม่มี valid transition ภายใต้ live state ปัจจุบันแล้ว' });
      return;
    }

    if (!labelActionState.nextStatusIsValid) {
      setActionMessage({ tone: 'warning', text: 'Live digital label state changed after refresh. Choose a current transition before submitting.' });
      return;
    }

    if (labelActionState.selectedNextStatus === 'superseded') {
      if (labelActionState.selectedSupersededByLabelId.trim().length === 0) {
        setActionMessage({ tone: 'danger', text: 'การ supersede digital label ต้องระบุ replacement label ที่ released แล้วภายใต้ active projection' });
        return;
      }

      if (!labelActionState.supersedingCandidates.some((candidate) => candidate.id === labelActionState.selectedSupersededByLabelId)) {
        setActionMessage({ tone: 'danger', text: 'Replacement label ต้องเป็น row ที่ released แล้วและยังผูกกับ active release projection เดียวกัน' });
        return;
      }
    }

    setMutatingLabelId(liveLabel.id);
    try {
      const result = await setDigitalLabelStatus({
        input: {
          labelId: liveLabel.id,
          currentStatus: liveLabel.labelStatus,
          nextStatus: labelActionState.selectedNextStatus as DigitalLabelStatus,
          supersededByLabelId: labelActionState.selectedSupersededByLabelId,
          expectedUpdatedAt: liveLabel.updatedAt,
        },
      });

      setActionMessage({ tone: result.ok ? 'success' : 'danger', text: result.message });
      if (result.ok) {
        setLabelDrafts((currentDrafts) => {
          const nextDrafts = { ...currentDrafts };
          delete nextDrafts[liveLabel.id];
          return nextDrafts;
        });
        await refreshLiveState(false);
      }
    } finally {
      setMutatingLabelId(null);
    }
  }

  return (
    <div className="grid grid-cols-12 gap-6">
      <section className="col-span-12 xl:col-span-5">
        <div className="rounded-[1.75rem] border border-stone-200 bg-stone-50/70 px-5 py-5 shadow-sm sm:px-6">
          <SectionHeading
            eyebrow="Digital label governance"
            title="Released labels + guarded status transitions"
            detail="หน้าจอนี้ให้ governance team เห็น digital label rows ภายใต้ RLS จริง และใช้ RPC เดิมสำหรับ approve, release, supersede, และ retire"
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
        </div>
      </section>

      <section className="col-span-12 xl:col-span-7 space-y-6">
        <div className="rounded-[1.75rem] border border-stone-200 bg-white px-5 py-5 shadow-sm sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <SectionHeading
              eyebrow="Live lane"
              title="Supabase digital labels"
              detail="runtime read จะเห็น released labels ตาม RLS ส่วน governance roles จะเห็นทุกสถานะและ mutate ได้ผ่าน set_digital_label_status(...)"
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
              <p className="mt-1 text-sm text-stone-600">Markets: {backendSnapshot.liveClaims.marketScopes.join(', ') || 'none'}</p>
            </div>

            <div className="rounded-[1.25rem] border border-stone-200 bg-stone-50 px-4 py-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Visible labels</p>
              <p className="mt-3 text-lg font-black text-stone-800">{backendSnapshot.liveLabelCount ?? '—'} total · {releasedLabelCount} released</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <ToneBadge label={canManage ? 'label_manage_yes' : 'label_manage_no'} tone={canManage ? 'success' : 'neutral'} />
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
                  <p className="mt-2 text-sm leading-relaxed text-stone-600">ใช้ session ปัจจุบันสำหรับ preview released rows และ mutate governance-only transitions ตาม JWT claims</p>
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
                  <input value={liveEmail} onChange={(event) => setLiveEmail(event.target.value)} className={fieldClassName} placeholder="qa.release@thai-curry.local" />
                </label>
                <label className="block text-sm font-medium text-stone-700">
                  Password
                  <input type="password" value={livePassword} onChange={(event) => setLivePassword(event.target.value)} className={fieldClassName} placeholder="Supabase auth password" />
                </label>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-stone-600">ใช้ sign in นี้เพื่อดูและเปลี่ยนสถานะ label ตาม policy จริงของ environment ปัจจุบัน</p>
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

          <div className="mt-5 rounded-[1.25rem] border border-stone-200 bg-stone-50 px-4 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Visible label preview</p>
                <p className="mt-2 text-sm leading-relaxed text-stone-600">released rows จะโผล่ให้ authenticated runtime เห็นตาม policy ส่วน governance session จะเห็น draft/approved/superseded/retired ครบ</p>
              </div>
              <label className="block text-sm font-medium text-stone-700">
                Search
                <input value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} className={fieldClassName} placeholder="label code, menu key, locale" />
              </label>
            </div>
          </div>
        </div>

        <div className="rounded-[1.75rem] border border-stone-200 bg-white px-5 py-5 shadow-sm sm:px-6">
          <SectionHeading
            eyebrow="Label rows"
            title={`Visible rows · ${visibleLabels.length}`}
            detail="รายการนี้สะท้อน RLS จริงของ session ปัจจุบัน ไม่ใช่ local mock collection"
          />

          <div className="mt-5 space-y-4">
            {visibleLabels.length === 0 ? (
              <div className="rounded-[1.4rem] border border-dashed border-stone-300 bg-stone-50 px-4 py-6 text-sm text-stone-600">
                ยังไม่มี digital label row ที่มองเห็นได้ภายใต้ session ปัจจุบัน
              </div>
            ) : visibleLabels.map((label) => {
              const draft = labelDrafts[label.id] ?? createLabelActionDraft(label, backendSnapshot.liveClaims);
              const labelActionState = resolveLabelActionState(
                label,
                draft,
                backendSnapshot.liveClaims,
                supersedingCandidatesByLabelId,
                liveSnapshot.labels,
              );
              const transitionOptions = labelActionState.transitionOptions;
              const supersedingCandidates = labelActionState.supersedingCandidates;
              const payloadHighlights = buildPayloadHighlights(label.payload);
              const documentLink = buildPayloadDocumentLink(label);
              const isSupersedeBlocked = labelActionState.selectedNextStatus === 'superseded' && supersedingCandidates.length === 0;
              const isSupersedingSelectionMissing = labelActionState.selectedNextStatus === 'superseded'
                && supersedingCandidates.length > 0
                && !labelActionState.supersedingLabelIsValid;

              return (
                <article key={label.id} className="rounded-[1.4rem] border border-stone-200 bg-stone-50 px-4 py-4 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-white px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">{label.labelCode}</span>
                        <ToneBadge label={getDigitalLabelStatusLabel(label.labelStatus)} tone={getStatusTone(label.labelStatus)} />
                      </div>
                      <h3 className="mt-3 text-lg font-black text-stone-800">{label.menuKey} · {label.locale}</h3>
                      <p className="mt-1 text-sm text-stone-600">Type {label.labelType} · Package {label.packageId ?? 'n/a'} · Release projection {label.releaseProjectionId ?? 'n/a'} · {getReleaseProjectionStatusText(label)}</p>
                    </div>
                    {documentLink ? (
                      <a href={documentLink} target="_blank" rel="noreferrer" className="rounded-full border border-stone-300 px-3 py-1 text-xs font-semibold text-stone-700 transition hover:border-stone-500">
                        Open label asset
                      </a>
                    ) : null}
                  </div>

                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                    <div className="rounded-2xl border border-stone-200 bg-white px-3 py-3 text-sm text-stone-600">
                      <p className="font-semibold text-stone-800">Payload highlights</p>
                      <ul className="mt-2 space-y-2">
                        {payloadHighlights.map((item) => <li key={item}>{item}</li>)}
                      </ul>
                    </div>
                    <div className="rounded-2xl border border-stone-200 bg-white px-3 py-3 text-sm text-stone-600">
                      <p className="font-semibold text-stone-800">Audit trail</p>
                      <p className="mt-2">Approved: {formatTimestamp(label.approvedAt)}</p>
                      <p className="mt-1">Released: {formatTimestamp(label.releasedAt)}</p>
                      <p className="mt-1">Superseded by: {label.supersededByLabelId ?? 'n/a'}</p>
                      <p className="mt-1">Checksum: {label.checksumSha256 ?? 'n/a'}</p>
                    </div>
                  </div>

                  <details className="mt-3 rounded-2xl border border-stone-200 bg-white px-3 py-3 text-sm text-stone-600">
                    <summary className="cursor-pointer font-semibold text-stone-800">Payload JSON</summary>
                    <pre className="mt-3 overflow-x-auto whitespace-pre-wrap break-all rounded-xl bg-stone-50 px-3 py-3 text-xs text-stone-700">{JSON.stringify(label.payload, null, 2)}</pre>
                  </details>

                  {canManage && transitionOptions.length > 0 ? (
                    <div className="mt-4 grid gap-3 md:grid-cols-[minmax(0,220px)_minmax(0,1fr)]">
                      <label className="block text-sm font-medium text-stone-700">
                        Next status
                        <select
                          value={labelActionState.selectedNextStatus}
                          onChange={(event) => upsertLabelDraft(label, { nextStatus: event.target.value as DigitalLabelStatus })}
                          className={fieldClassName}
                        >
                          {!labelActionState.nextStatusIsValid ? (
                            <option value="">Select a current transition</option>
                          ) : null}
                          {transitionOptions.map((status) => (
                            <option key={status} value={status}>{getDigitalLabelStatusLabel(status)}</option>
                          ))}
                        </select>
                        {!labelActionState.nextStatusIsValid ? (
                          <p className="mt-2 text-xs text-amber-700">Live digital label state changed after refresh. Choose a current transition before submitting.</p>
                        ) : null}
                      </label>

                      {labelActionState.selectedNextStatus === 'superseded' ? (
                        <label className="block text-sm font-medium text-stone-700">
                          Superseding label
                          <select
                            value={labelActionState.selectedSupersededByLabelId}
                            onChange={(event) => upsertLabelDraft(label, { supersededByLabelId: event.target.value })}
                            className={fieldClassName}
                            disabled={supersedingCandidates.length === 0}
                          >
                            <option value="">{supersedingCandidates.length === 0 ? 'No released replacement label available' : 'Select replacement label'}</option>
                            {supersedingCandidates.map((candidate) => (
                              <option key={candidate.id} value={candidate.id}>{candidate.labelCode} · {String(candidate.labelStatus)}</option>
                            ))}
                          </select>
                          <p className="mt-2 text-xs text-stone-500">Replacement label must already be released under an active release projection.</p>
                          {isSupersedingSelectionMissing ? (
                            <p className="mt-2 text-xs text-amber-700">Choose a current released replacement label before submitting.</p>
                          ) : null}
                        </label>
                      ) : (
                        <div className="rounded-2xl border border-stone-200 bg-white px-3 py-3 text-sm text-stone-600">
                          <p className="font-semibold text-stone-800">Transition guard</p>
                          <p className="mt-2">
                            {label.releaseProjectionId === null
                              ? 'Release requires linked active release projection; final authority stillอยู่ที่ RPC/SQL guards.'
                              : label.hasActiveReleaseProjection
                                ? 'Linked release projection is active; final release authority stillอยู่ที่ RPC/SQL guards.'
                                : 'Linked release projection is not active yet, so release stays blocked until that projection is activated.'}
                          </p>
                        </div>
                      )}
                    </div>
                  ) : null}

                  {canManage ? (
                    <div className="mt-4 flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          void handleLabelStatusSubmit(label);
                        }}
                        disabled={transitionOptions.length === 0 || !labelActionState.nextStatusIsValid || mutatingLabelId === label.id || isSupersedeBlocked || isSupersedingSelectionMissing}
                        className="rounded-full bg-stone-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {mutatingLabelId === label.id
                          ? 'Updating…'
                          : transitionOptions.length === 0
                            ? 'No valid transition'
                            : !labelActionState.nextStatusIsValid
                              ? 'Review current transition'
                            : isSupersedeBlocked
                              ? 'No released replacement label'
                              : isSupersedingSelectionMissing
                                ? 'Select replacement label'
                              : 'Update label status'}
                      </button>
                    </div>
                  ) : (
                    <p className="mt-4 rounded-2xl border border-stone-200 bg-white px-3 py-3 text-sm text-stone-600">
                      Session ปัจจุบันอ่าน row ได้ แต่ไม่มีสิทธิ์ mutate digital label status
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}