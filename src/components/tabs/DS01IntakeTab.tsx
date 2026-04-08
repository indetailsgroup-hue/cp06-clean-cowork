import { Download, FileJson, FileText, FolderKanban, RotateCcw, ShieldAlert, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { canOperateAgentControlPlane } from '../../data/accessControl';
import {
  loadAgentControlPlaneBackendSnapshot,
  normalizeAgentControlPlaneBackendError,
  seedDs01IntakeLiveWorkflow,
} from '../../data/agentControlPlaneBackend';
import {
  type Ds01IntakeDomainType,
  type Ds01IntakeInput,
  type Ds01IntakeSourceProvenance,
  buildDs01IntakeDraftBundle,
  buildDs01IntakeExportJson,
  buildDs01IntakeExportMarkdown,
  createDefaultDs01IntakeInput,
} from '../../data/ds01Intake';
import {
  persistPendingAgentControlPlaneWorkflowJump,
  type AgentControlPlaneWorkflowJump,
} from '../../data/agentControlPlaneNavigation';
import {
  loadAgentControlPlaneState,
  persistAgentControlPlaneState,
  seedDs01IntakeWorkflow,
} from '../../data/agentControlPlaneStore';
import {
  buildDs01SuggestedInputFromText,
  importDs01SourceFile,
  type Ds01ImportedSource,
} from '../../data/ds01SourceImport';
import {
  ds01EmbeddedOcrAbortErrorMessage,
  runDs01EmbeddedPdfOcr,
  type Ds01EmbeddedOcrResult,
} from '../../data/ds01EmbeddedOcr';
import { downloadTextFile } from '../../utils/downloadTextFile';

const fieldClassName = 'mt-1 w-full rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm font-medium text-stone-700 placeholder:text-stone-400 focus:border-stone-400 focus:outline-none';
const textAreaClassName = `${fieldClassName} min-h-[7rem] resize-y`;

const domainOptions: Array<{ value: Ds01IntakeDomainType; label: string }> = [
  { value: 'menu_family', label: 'menu_family' },
  { value: 'protein_line', label: 'protein_line' },
  { value: 'dessert_line', label: 'dessert_line' },
  { value: 'master_sauce', label: 'master_sauce' },
];

const liveDs01SiteCode = 'BKK-HQ-01';
const liveDs01RuntimeKey = 'ds01-intake-live';

type DS01IntakeTabProps = {
  setActiveTab?: (tab: string) => void;
};

type Ds01CueTargetField = 'sourceHighlights' | 'pk01Outline' | 'pk02Outline' | 'pk03Outline' | 'riskyClaims';

const parserDerivedFieldOrder: Ds01CueTargetField[] = ['sourceHighlights', 'pk01Outline', 'pk02Outline', 'pk03Outline', 'riskyClaims'];

const extractionQualityBadgeClassNames = {
  ok: 'border-sky-200 bg-sky-50 text-sky-700',
  review: 'border-amber-200 bg-amber-50 text-amber-700',
  low: 'border-rose-200 bg-rose-50 text-rose-700',
} satisfies Record<Ds01ImportedSource['extractionQuality'], string>;

const pdfExtractionQualityLabels = {
  ok: 'pdf extraction: ok',
  review: 'pdf extraction: manual review',
  low: 'pdf extraction: low confidence',
} satisfies Record<Ds01ImportedSource['extractionQuality'], string>;

const importedSourceRecoveryLabels = {
  ready: 'parser-ready',
  ocr_required: 'ocr recovery required',
} satisfies Record<Ds01ImportedSource['recoveryMode'], string>;

const detectedSignalToneClassNames = {
  PK01: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  PK02: 'border-sky-200 bg-sky-50 text-sky-700',
  PK03: 'border-amber-200 bg-amber-50 text-amber-700',
} satisfies Record<NonNullable<Ds01ImportedSource['detectedSignals'][number]>['docCode'], string>;

const cueTargetFieldLabels = {
  sourceHighlights: 'source highlights',
  pk01Outline: 'PK01 outline',
  pk02Outline: 'PK02 outline',
  pk03Outline: 'PK03 outline',
  riskyClaims: 'risky claims',
} satisfies Record<Ds01CueTargetField, string>;

const parserFieldDisplayLabels = {
  sourceHighlights: 'Source highlights',
  pk01Outline: 'PK01 outline',
  pk02Outline: 'PK02 outline',
  pk03Outline: 'PK03 outline',
  riskyClaims: 'Risky claims',
} satisfies Record<Ds01CueTargetField, string>;

const cueOutlineFieldByDocCode = {
  PK01: 'pk01Outline',
  PK02: 'pk02Outline',
  PK03: 'pk03Outline',
} satisfies Record<NonNullable<Ds01ImportedSource['detectedSignals'][number]>['docCode'], Ds01CueTargetField>;

const parserFieldStatusClassNames = {
  aligned: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  edited: 'border-amber-200 bg-amber-50 text-amber-700',
} as const;

function normalizeMultilineFieldLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function splitMultilineFieldValue(value: string): string[] {
  return value.split(/\r?\n+/).map((line) => normalizeMultilineFieldLine(line)).filter((line) => line.length > 0);
}

function areMultilineFieldValuesEquivalent(left: string, right: string): boolean {
  const leftLines = splitMultilineFieldValue(left);
  const rightLines = splitMultilineFieldValue(right);

  if (leftLines.length !== rightLines.length) {
    return false;
  }

  return leftLines.every((line, index) => line === rightLines[index]);
}

function dedupeCueList(cues: string[]): string[] {
  const unique: string[] = [];

  for (const cue of cues.map((item) => normalizeMultilineFieldLine(item)).filter((item) => item.length > 0)) {
    if (!unique.includes(cue)) {
      unique.push(cue);
    }
  }

  return unique;
}

function buildDetectedCueFieldMap(detectedSignals: Ds01ImportedSource['detectedSignals']): Record<Ds01CueTargetField, string[]> {
  const cueFieldMap: Record<Ds01CueTargetField, string[]> = {
    sourceHighlights: [],
    pk01Outline: [],
    pk02Outline: [],
    pk03Outline: [],
    riskyClaims: [],
  };

  for (const bucket of detectedSignals) {
    const bucketCues = dedupeCueList([...bucket.sectionHeadings, ...bucket.matrixRows]);
    cueFieldMap.sourceHighlights.push(...bucketCues);
    cueFieldMap[cueOutlineFieldByDocCode[bucket.docCode]].push(...bucketCues);
    cueFieldMap.riskyClaims.push(...bucket.matrixRows);
  }

  return {
    sourceHighlights: dedupeCueList(cueFieldMap.sourceHighlights),
    pk01Outline: dedupeCueList(cueFieldMap.pk01Outline),
    pk02Outline: dedupeCueList(cueFieldMap.pk02Outline),
    pk03Outline: dedupeCueList(cueFieldMap.pk03Outline),
    riskyClaims: dedupeCueList(cueFieldMap.riskyClaims),
  };
}

function buildImportSuccessMessage(fileName: string, imported: Ds01ImportedSource): string {
  if (imported.recoveryMode === 'ocr_required') {
    if (imported.sourceType === 'image') {
      return `นำเข้า ${fileName} ได้ ระบบเปิด OCR recovery mode สำหรับ image source ให้ตรวจและแปลงข้อความต่อในหน้าเดียว`;
    }

    return `นำเข้า ${fileName} ได้ แต่ไม่พบ text layer ระบบเปิด OCR recovery mode ให้ paste OCR text ต่อในหน้าเดียว`;
  }

  if (imported.extractionQuality === 'low') {
    return `นำเข้า ${fileName} สำเร็จ แต่ extraction confidence ต่ำ ควรเทียบต้นฉบับแบบ manual ก่อนใช้ scaffold`;
  }

  if (imported.extractionQuality === 'review') {
    return `นำเข้า ${fileName} สำเร็จ พร้อม parser warnings ${imported.warnings.length} รายการ ควรตรวจ scaffold เทียบต้นฉบับอีกครั้ง`;
  }

  return `นำเข้า ${fileName} สำเร็จ และสร้าง DS-01 scaffold ให้แล้ว`;
}

function buildSourceProvenance(options: {
  sourceFileName: string | null;
  sourceType: Ds01IntakeSourceProvenance['sourceType'];
  intakeMethod: Ds01IntakeSourceProvenance['intakeMethod'];
  recoveryFlow: Ds01IntakeSourceProvenance['recoveryFlow'];
  ocrMethod: Ds01IntakeSourceProvenance['ocrMethod'];
  extractionQuality: Ds01IntakeSourceProvenance['extractionQuality'];
  ocrPageCount?: number | null;
  ocrAverageConfidence?: number | null;
  warnings?: string[];
  sourceReference?: string | null;
}): Ds01IntakeSourceProvenance {
  return {
    sourceFileName: options.sourceFileName,
    sourceType: options.sourceType,
    intakeMethod: options.intakeMethod,
    recoveryFlow: options.recoveryFlow,
    ocrMethod: options.ocrMethod,
    extractionQuality: options.extractionQuality,
    ocrPageCount: options.ocrPageCount ?? null,
    ocrAverageConfidence: options.ocrAverageConfidence ?? null,
    warnings: options.warnings ?? [],
    sourceReference: options.sourceReference ?? null,
  };
}

export function DS01IntakeTab({ setActiveTab }: DS01IntakeTabProps = {}) {
  const [input, setInput] = useState<Ds01IntakeInput>(createDefaultDs01IntakeInput());
  const [importedSource, setImportedSource] = useState<Ds01ImportedSource | null>(null);
  const [sourceProvenance, setSourceProvenance] = useState<Ds01IntakeSourceProvenance | null>(null);
  const [importStatus, setImportStatus] = useState<{ tone: 'success' | 'error' | 'warning'; text: string } | null>(null);
  const [handoffStatus, setHandoffStatus] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [isSeedingLiveWorkflow, setIsSeedingLiveWorkflow] = useState(false);
  const [ocrSourceFile, setOcrSourceFile] = useState<File | null>(null);
  const [isRunningEmbeddedOcr, setIsRunningEmbeddedOcr] = useState(false);
  const [embeddedOcrProgress, setEmbeddedOcrProgress] = useState(0);
  const [embeddedOcrStatus, setEmbeddedOcrStatus] = useState<{ tone: 'info' | 'success' | 'error'; text: string } | null>(null);
  const [embeddedOcrWarnings, setEmbeddedOcrWarnings] = useState<string[]>([]);
  const [embeddedOcrOutcome, setEmbeddedOcrOutcome] = useState<Pick<Ds01EmbeddedOcrResult, 'pageCount' | 'averageConfidence'> | null>(null);
  const [pendingManualSourceMethod, setPendingManualSourceMethod] = useState<'manual' | 'embedded_ocr' | null>(null);
  const [manualSourceText, setManualSourceText] = useState('');
  const [queuedWorkflowJump, setQueuedWorkflowJump] = useState<AgentControlPlaneWorkflowJump | null>(null);
  const embeddedOcrAbortControllerRef = useRef<AbortController | null>(null);
  const sourceFileInputRef = useRef<HTMLInputElement | null>(null);
  const manualSourceTextRef = useRef<HTMLTextAreaElement | null>(null);
  const parserFieldRefs = {
    sourceHighlights: useRef<HTMLTextAreaElement | null>(null),
    pk01Outline: useRef<HTMLTextAreaElement | null>(null),
    pk02Outline: useRef<HTMLTextAreaElement | null>(null),
    pk03Outline: useRef<HTMLTextAreaElement | null>(null),
    riskyClaims: useRef<HTMLTextAreaElement | null>(null),
  } satisfies Record<Ds01CueTargetField, React.RefObject<HTMLTextAreaElement | null>>;
  const bundle = buildDs01IntakeDraftBundle(input, { sourceProvenance });
  const detectedCueFieldMap = importedSource ? buildDetectedCueFieldMap(importedSource.detectedSignals) : null;
  const parserDerivedFieldStatuses = importedSource
    ? parserDerivedFieldOrder.map((field) => ({
      field,
      label: parserFieldDisplayLabels[field],
      currentOnlyLines: dedupeCueList(splitMultilineFieldValue(input[field])).filter((line) => !dedupeCueList(splitMultilineFieldValue(importedSource.suggestedInput[field])).includes(line)),
      parserOnlyLines: dedupeCueList(splitMultilineFieldValue(importedSource.suggestedInput[field])).filter((line) => !dedupeCueList(splitMultilineFieldValue(input[field])).includes(line)),
      aligned: areMultilineFieldValuesEquivalent(input[field], importedSource.suggestedInput[field]),
      currentLineCount: splitMultilineFieldValue(input[field]).length,
      suggestedLineCount: splitMultilineFieldValue(importedSource.suggestedInput[field]).length,
      orderingChanged: !areMultilineFieldValuesEquivalent(input[field], importedSource.suggestedInput[field])
        && dedupeCueList(splitMultilineFieldValue(input[field])).every((line) => dedupeCueList(splitMultilineFieldValue(importedSource.suggestedInput[field])).includes(line))
        && dedupeCueList(splitMultilineFieldValue(importedSource.suggestedInput[field])).every((line) => dedupeCueList(splitMultilineFieldValue(input[field])).includes(line)),
    }))
    : [];
  const editedParserDerivedFields = parserDerivedFieldStatuses.filter((status) => !status.aligned);
  const alignedParserDerivedFieldCount = parserDerivedFieldStatuses.length - editedParserDerivedFields.length;

  useEffect(() => () => {
    embeddedOcrAbortControllerRef.current?.abort();
    embeddedOcrAbortControllerRef.current = null;
  }, []);

  const abortActiveEmbeddedOcr = (mode: 'user' | 'silent' = 'user') => {
    const abortController = embeddedOcrAbortControllerRef.current;
    if (!abortController) {
      return;
    }

    embeddedOcrAbortControllerRef.current = null;
    abortController.abort();
    setIsRunningEmbeddedOcr(false);
    setEmbeddedOcrProgress(0);
    setEmbeddedOcrWarnings([]);
    setEmbeddedOcrOutcome(null);
    setPendingManualSourceMethod(null);

    if (mode === 'user') {
      setEmbeddedOcrStatus({
        tone: 'info',
        text: 'ยกเลิก embedded OCR แล้ว คุณสามารถ paste ข้อความเองหรือกด run embedded OCR ใหม่ได้',
      });
      setImportStatus({
        tone: 'warning',
        text: 'ยกเลิก embedded OCR แล้ว ระบบยังคงอยู่ใน OCR recovery mode เพื่อให้ paste ข้อความเองหรือ retry ได้ทันที',
      });
      return;
    }

    setEmbeddedOcrStatus(null);
  };

  const handleFieldChange = <Field extends keyof Ds01IntakeInput>(field: Field, value: Ds01IntakeInput[Field]) => {
    setInput((currentState) => ({
      ...currentState,
      [field]: value,
    }));
  };

  const fieldContainsCue = (field: Ds01CueTargetField, cue: string) => (
    splitMultilineFieldValue(input[field]).includes(normalizeMultilineFieldLine(cue))
  );

  const getMissingCuesForField = (field: Ds01CueTargetField, cues: string[]) => {
    const existingLines = splitMultilineFieldValue(input[field]);
    return dedupeCueList(cues).filter((cue) => !existingLines.includes(cue));
  };

  const handleAppendCuesToField = (field: Ds01CueTargetField, cues: string[]) => {
    const normalizedCues = dedupeCueList(cues);
    if (normalizedCues.length === 0) {
      return;
    }

    setInput((currentState) => {
      const existingLines = splitMultilineFieldValue(currentState[field]);
      const missingCues = normalizedCues.filter((cue) => !existingLines.includes(cue));
      if (missingCues.length === 0) {
        return currentState;
      }

      return {
        ...currentState,
        [field]: [...existingLines, ...missingCues].join('\n'),
      };
    });
  };

  const handleAppendDetectedCueMappings = (fields: Ds01CueTargetField[]) => {
    if (!detectedCueFieldMap) {
      return;
    }

    setInput((currentState) => {
      let nextState = currentState;
      let changed = false;

      for (const field of fields) {
        const existingLines = splitMultilineFieldValue(nextState[field]);
        const missingCues = detectedCueFieldMap[field].filter((cue) => !existingLines.includes(cue));
        if (missingCues.length === 0) {
          continue;
        }

        nextState = {
          ...nextState,
          [field]: [...existingLines, ...missingCues].join('\n'),
        };
        changed = true;
      }

      return changed ? nextState : currentState;
    });
  };

  const handleRestoreParserDerivedFields = (fields: Ds01CueTargetField[] = parserDerivedFieldOrder) => {
    if (!importedSource) {
      return;
    }

    setInput((currentState) => {
      let nextState = currentState;
      let changed = false;

      for (const field of fields) {
        const suggestedValue = importedSource.suggestedInput[field];
        if (nextState[field] === suggestedValue) {
          continue;
        }

        nextState = {
          ...nextState,
          [field]: suggestedValue,
        };
        changed = true;
      }

      return changed ? nextState : currentState;
    });
    setImportStatus({
      tone: 'success',
      text: 'คืนค่า source highlights / PK outlines / risky claims ตาม parser scaffold แล้ว',
    });
  };

  const handleRestoreEditedParserFields = () => {
    if (editedParserDerivedFields.length === 0) {
      return;
    }

    handleRestoreParserDerivedFields(editedParserDerivedFields.map((status) => status.field));
  };

  const handleFocusParserField = (field: Ds01CueTargetField) => {
    const fieldElement = parserFieldRefs[field].current;
    if (!fieldElement) {
      return;
    }

    fieldElement.focus();
    if (typeof fieldElement.scrollIntoView === 'function') {
      fieldElement.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  };

  const handleFocusManualSourceText = () => {
    const fieldElement = manualSourceTextRef.current;
    if (!fieldElement) {
      return;
    }

    fieldElement.focus();
    if (typeof fieldElement.scrollIntoView === 'function') {
      fieldElement.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  };

  const handleAppendParserOnlyLines = (field: Ds01CueTargetField) => {
    const fieldStatus = parserDerivedFieldStatuses.find((status) => status.field === field);
    if (!fieldStatus || fieldStatus.parserOnlyLines.length === 0) {
      return;
    }

    handleAppendCuesToField(field, fieldStatus.parserOnlyLines);
    setImportStatus({
      tone: 'success',
      text: `เติม parser-only lines กลับเข้า ${cueTargetFieldLabels[field]} แล้ว`,
    });
  };

  const renderParserFieldHeader = (label: string, field: Ds01CueTargetField) => {
    if (!importedSource) {
      return label;
    }

    const isAligned = areMultilineFieldValuesEquivalent(input[field], importedSource.suggestedInput[field]);

    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>{label}</span>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] ${isAligned ? parserFieldStatusClassNames.aligned : parserFieldStatusClassNames.edited}`}>
            {isAligned ? 'parser-aligned' : 'edited vs parser'}
          </span>
          {!isAligned ? (
            <button
              type="button"
              onClick={() => handleRestoreParserDerivedFields([field])}
              aria-label={`restore ${cueTargetFieldLabels[field]} from parser`}
              className="inline-flex items-center rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-600 transition-colors hover:bg-stone-100"
            >
              restore field
            </button>
          ) : null}
        </div>
      </div>
    );
  };

  const handleAppendCueToField = (field: Ds01CueTargetField, cue: string) => {
    handleAppendCuesToField(field, [cue]);
  };

  const handleReset = () => {
    abortActiveEmbeddedOcr('silent');
    setInput(createDefaultDs01IntakeInput());
    setImportedSource(null);
    setSourceProvenance(null);
    setImportStatus(null);
    setHandoffStatus(null);
    setOcrSourceFile(null);
    setIsRunningEmbeddedOcr(false);
    setEmbeddedOcrProgress(0);
    setEmbeddedOcrStatus(null);
    setEmbeddedOcrWarnings([]);
    setEmbeddedOcrOutcome(null);
    setPendingManualSourceMethod(null);
    setManualSourceText('');
    setQueuedWorkflowJump(null);
  };

  const handleOpenSourceImport = () => {
    sourceFileInputRef.current?.click();
  };

  const handleSourceFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = event.target.files?.[0];
    if (!selectedFile) {
      return;
    }

    abortActiveEmbeddedOcr('silent');
    setOcrSourceFile(null);
    setIsRunningEmbeddedOcr(false);
    setEmbeddedOcrProgress(0);
    setEmbeddedOcrStatus(null);
    setEmbeddedOcrWarnings([]);
    setEmbeddedOcrOutcome(null);
    setPendingManualSourceMethod(null);

    try {
      const imported = await importDs01SourceFile(selectedFile);
      setInput(imported.suggestedInput);
      setImportedSource(imported);
      setSourceProvenance(buildSourceProvenance({
        sourceFileName: selectedFile.name,
        sourceType: imported.sourceType,
        intakeMethod: 'file_import',
        recoveryFlow: imported.recoveryMode === 'ocr_required' ? 'ocr_recovery' : 'direct',
        ocrMethod: 'none',
        extractionQuality: imported.extractionQuality,
        warnings: imported.warnings,
        sourceReference: imported.suggestedInput.sourceReference,
      }));
      setManualSourceText(imported.rawText);
      setOcrSourceFile(imported.recoveryMode === 'ocr_required' && (imported.sourceType === 'pdf' || imported.sourceType === 'image') ? selectedFile : null);
      setImportStatus({
        tone: imported.extractionQuality === 'ok' ? 'success' : 'warning',
        text: buildImportSuccessMessage(selectedFile.name, imported),
      });
    } catch (error) {
      setOcrSourceFile(null);
      setSourceProvenance(null);
      setImportStatus({
        tone: 'error',
        text: error instanceof Error ? error.message : 'ไม่สามารถนำเข้าไฟล์ต้นฉบับได้',
      });
    } finally {
      event.target.value = '';
    }
  };

  const handleManualSourceImport = () => {
    const trimmedSourceText = manualSourceText.trim();
    if (trimmedSourceText.length === 0) {
      setImportStatus({
        tone: 'error',
        text: 'กรุณาวางข้อความ source หรือ OCR text ก่อนสร้าง DS-01 scaffold',
      });
      return;
    }

    try {
      const isOcrRecoveryImport = importedSource?.recoveryMode === 'ocr_required';
      const recoverySourceFileName = isOcrRecoveryImport ? importedSource.fileName : 'pasted-source.txt';
      const manualSourceMethod = pendingManualSourceMethod;
      const latestEmbeddedOcrOutcome = embeddedOcrOutcome;
      const imported = buildDs01SuggestedInputFromText(recoverySourceFileName, trimmedSourceText);
      const nextSourceReference = isOcrRecoveryImport
        ? manualSourceMethod === 'embedded_ocr'
          ? `Imported from ${recoverySourceFileName} via embedded OCR text`
          : `Imported from ${recoverySourceFileName} via pasted OCR text`
        : 'Imported from pasted source text';
      const nextWarnings = isOcrRecoveryImport
        ? Array.from(new Set([
          ...importedSource.warnings,
          ...(manualSourceMethod === 'embedded_ocr' ? embeddedOcrWarnings : []),
          manualSourceMethod === 'embedded_ocr'
            ? 'Parser scaffold รอบนี้สร้างจาก embedded OCR; ควรเทียบตัวเลข thermal / shelf-life กับภาพสแกนต้นฉบับอีกครั้ง'
            : 'Parser scaffold รอบนี้สร้างจาก pasted OCR text; ควรเทียบตัวเลข thermal / shelf-life กับภาพสแกนต้นฉบับอีกครั้ง',
        ]))
        : imported.warnings;

      setInput({
        ...imported.suggestedInput,
        sourceReference: nextSourceReference,
      });
      setImportedSource({
        ...imported,
        fileName: recoverySourceFileName,
        sourceType: isOcrRecoveryImport ? importedSource.sourceType : imported.sourceType,
        rawText: trimmedSourceText,
        warnings: nextWarnings,
        extractionQuality: isOcrRecoveryImport ? 'review' : imported.extractionQuality,
        recoveryMode: 'ready',
      });
      setSourceProvenance(buildSourceProvenance({
        sourceFileName: isOcrRecoveryImport ? recoverySourceFileName : null,
        sourceType: isOcrRecoveryImport ? importedSource.sourceType : 'manual',
        intakeMethod: isOcrRecoveryImport ? 'file_import' : 'manual_text',
        recoveryFlow: isOcrRecoveryImport ? 'ocr_recovery' : 'direct',
        ocrMethod: isOcrRecoveryImport
          ? manualSourceMethod === 'embedded_ocr'
            ? 'embedded_ocr'
            : 'pasted_ocr'
          : 'none',
        extractionQuality: isOcrRecoveryImport ? 'review' : imported.extractionQuality,
        ocrPageCount: manualSourceMethod === 'embedded_ocr' ? latestEmbeddedOcrOutcome?.pageCount ?? null : null,
        ocrAverageConfidence: manualSourceMethod === 'embedded_ocr' ? latestEmbeddedOcrOutcome?.averageConfidence ?? null : null,
        warnings: nextWarnings,
        sourceReference: nextSourceReference,
      }));
      setOcrSourceFile(null);
      setEmbeddedOcrWarnings([]);
      setEmbeddedOcrOutcome(null);
      setEmbeddedOcrStatus(null);
      setEmbeddedOcrProgress(0);
      setPendingManualSourceMethod(null);
      setImportStatus({
        tone: 'success',
        text: isOcrRecoveryImport
          ? manualSourceMethod === 'embedded_ocr'
            ? `ใช้ embedded OCR text จาก ${recoverySourceFileName} แล้วสร้าง DS-01 scaffold สำเร็จ`
            : `ใช้ OCR text จาก ${recoverySourceFileName} แล้วสร้าง DS-01 scaffold สำเร็จ`
          : 'ใช้ข้อความที่ paste แล้วสร้าง DS-01 scaffold สำเร็จ',
      });
    } catch (error) {
      setImportStatus({
        tone: 'error',
        text: error instanceof Error ? error.message : 'ไม่สามารถสร้าง DS-01 scaffold จากข้อความที่ paste ได้',
      });
    }
  };

  const handleRunEmbeddedOcr = async () => {
    if (!ocrSourceFile) {
      setEmbeddedOcrStatus({
        tone: 'error',
        text: 'ไม่พบ PDF ต้นฉบับสำหรับรัน embedded OCR',
      });
      return;
    }

    const abortController = new AbortController();
    embeddedOcrAbortControllerRef.current = abortController;

    setIsRunningEmbeddedOcr(true);
    setEmbeddedOcrProgress(0);
    setEmbeddedOcrWarnings([]);
    setEmbeddedOcrOutcome(null);
    setEmbeddedOcrStatus({
      tone: 'info',
      text: 'กำลังเตรียม embedded OCR สำหรับ source นี้ อาจใช้เวลาสักครู่โดยเฉพาะครั้งแรกที่ต้องโหลด worker และภาษา',
    });

    try {
      const result = await runDs01EmbeddedPdfOcr(ocrSourceFile, {
        signal: abortController.signal,
        onProgress: (progress) => {
          if (embeddedOcrAbortControllerRef.current !== abortController) {
            return;
          }

          setEmbeddedOcrProgress(progress.progress);
          setEmbeddedOcrStatus({
            tone: 'info',
            text: progress.pageCount > 0
              ? `${progress.message} (${progress.pageNumber}/${progress.pageCount})`
              : progress.message,
          });
        },
      });

      if (embeddedOcrAbortControllerRef.current !== abortController) {
        return;
      }

      setManualSourceText(result.text);
      setPendingManualSourceMethod('embedded_ocr');
      setEmbeddedOcrWarnings(result.warnings);
      setEmbeddedOcrOutcome({
        pageCount: result.pageCount,
        averageConfidence: result.averageConfidence,
      });
      setEmbeddedOcrProgress(1);
      setEmbeddedOcrStatus({
        tone: 'success',
        text: `Embedded OCR extracted text from ${result.pageCount} pages${result.averageConfidence !== null ? ` with average confidence ${result.averageConfidence}%` : ''}; review the text below and click Use pasted text to create the scaffold`,
      });
      setImportStatus({
        tone: 'warning',
        text: `embedded OCR พร้อมแล้วสำหรับ ${ocrSourceFile.name}; ตรวจข้อความในกล่อง Paste OCR / extracted text แล้วกดใช้ข้อความที่ paste เพื่อสร้าง scaffold`,
      });
    } catch (error) {
      if (embeddedOcrAbortControllerRef.current !== abortController) {
        return;
      }

      if (error instanceof Error && error.message === ds01EmbeddedOcrAbortErrorMessage) {
        setEmbeddedOcrProgress(0);
        setPendingManualSourceMethod(null);
        setEmbeddedOcrWarnings([]);
        setEmbeddedOcrOutcome(null);
        setEmbeddedOcrStatus({
          tone: 'info',
          text: 'ยกเลิก embedded OCR แล้ว คุณสามารถ paste ข้อความเองหรือกด run embedded OCR ใหม่ได้',
        });
        setImportStatus({
          tone: 'warning',
          text: 'ยกเลิก embedded OCR แล้ว ระบบยังคงอยู่ใน OCR recovery mode เพื่อให้ paste ข้อความเองหรือ retry ได้ทันที',
        });
        return;
      }

      setEmbeddedOcrProgress(0);
      setPendingManualSourceMethod(null);
      setEmbeddedOcrWarnings([]);
      setEmbeddedOcrOutcome(null);
      setEmbeddedOcrStatus({
        tone: 'error',
        text: error instanceof Error
          ? `ไม่สามารถรัน embedded OCR ได้: ${error.message}`
          : 'ไม่สามารถรัน embedded OCR ได้',
      });
    } finally {
      if (embeddedOcrAbortControllerRef.current === abortController) {
        embeddedOcrAbortControllerRef.current = null;
        setIsRunningEmbeddedOcr(false);
      }
    }
  };

  const handleDownloadJson = () => {
    downloadTextFile(
      `${JSON.stringify(buildDs01IntakeExportJson(bundle), null, 2)}\n`,
      `${bundle.folderName}-ds01-intake.json`,
      'application/json;charset=utf-8',
    );
  };

  const handleDownloadMarkdown = () => {
    downloadTextFile(
      `${buildDs01IntakeExportMarkdown(bundle)}\n`,
      `${bundle.folderName}-ds01-intake.md`,
      'text/markdown;charset=utf-8',
    );
  };

  const handleSeedControlPlaneWorkflow = () => {
    setHandoffStatus(null);
    setQueuedWorkflowJump(null);

    try {
      const seeded = seedDs01IntakeWorkflow(loadAgentControlPlaneState(), {
        bundle,
        requestedBy: 'curator@thai-curry.local',
        siteCode: 'BKK-HQ-01',
        sourceFileName: sourceProvenance?.sourceFileName ?? importedSource?.fileName ?? null,
      });

      persistAgentControlPlaneState(seeded.state);
      setQueuedWorkflowJump({
        scope: 'local',
        workflowCode: seeded.workflow.workflowCode,
      });
      setHandoffStatus({
        tone: 'success',
        text: `ส่ง scaffold เข้า Local AI Agents queue แล้ว (${seeded.workflow.workflowCode}) พร้อม ${seeded.artifactCount} artifacts สำหรับ review / approve / promote ต่อใน AI Agents & Control Plane`,
      });
    } catch (error) {
      setHandoffStatus({
        tone: 'error',
        text: error instanceof Error ? error.message : 'ไม่สามารถส่ง scaffold เข้า Local AI Agents queue ได้',
      });
    }
  };

  const handleSeedLiveControlPlaneWorkflow = async () => {
    setHandoffStatus(null);
    setQueuedWorkflowJump(null);
    setIsSeedingLiveWorkflow(true);

    try {
      const backendSnapshot = await loadAgentControlPlaneBackendSnapshot();
      if (backendSnapshot.mode !== 'supabase-ready') {
        setHandoffStatus({
          tone: 'error',
          text: backendSnapshot.detail,
        });
        return;
      }

      if (!canOperateAgentControlPlane(backendSnapshot.liveClaims)) {
        setHandoffStatus({
          tone: 'error',
          text: 'authenticated session นี้ยังไม่มี governance claims สำหรับ queue/control-plane operations',
        });
        return;
      }

      const result = await seedDs01IntakeLiveWorkflow({
        input: {
          bundle,
          siteCode: liveDs01SiteCode,
          runtimeKey: liveDs01RuntimeKey,
          sourceFileName: sourceProvenance?.sourceFileName ?? importedSource?.fileName ?? null,
        },
      });

      if (result.ok && result.workflowCode) {
        setQueuedWorkflowJump({
          scope: 'live',
          workflowCode: result.workflowCode,
        });
      }

      setHandoffStatus({
        tone: result.ok ? 'success' : 'error',
        text: result.message,
      });
    } catch (error) {
      setHandoffStatus({
        tone: 'error',
        text: normalizeAgentControlPlaneBackendError(error instanceof Error ? error : String(error)),
      });
    } finally {
      setIsSeedingLiveWorkflow(false);
    }
  };

  const handleOpenSeededWorkflow = () => {
    if (!queuedWorkflowJump || !setActiveTab) {
      return;
    }

    persistPendingAgentControlPlaneWorkflowJump(queuedWorkflowJump);
    setActiveTab('ai_agents');
  };

  const importStatusClassName = importStatus?.tone === 'error'
    ? 'border-rose-200 bg-rose-50 text-rose-700'
    : importStatus?.tone === 'warning'
      ? 'border-amber-200 bg-amber-50 text-amber-800'
    : importStatus?.tone === 'success'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
      : 'border-stone-200 bg-stone-50 text-stone-600';
  const embeddedOcrStatusClassName = embeddedOcrStatus?.tone === 'error'
    ? 'border-rose-200 bg-rose-50 text-rose-700'
    : embeddedOcrStatus?.tone === 'success'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
      : 'border-sky-200 bg-sky-50 text-sky-700';
  const handoffStatusClassName = handoffStatus?.tone === 'error'
    ? 'border-rose-200 bg-rose-50 text-rose-700'
    : 'border-emerald-200 bg-emerald-50 text-emerald-700';
  const pdfQualityBadgeClassName = importedSource?.sourceType === 'pdf'
    ? extractionQualityBadgeClassNames[importedSource.extractionQuality]
    : extractionQualityBadgeClassNames.ok;
  const isOcrRecoveryPending = importedSource?.recoveryMode === 'ocr_required';
  const isGovernanceActionBlocked = isOcrRecoveryPending || isRunningEmbeddedOcr;

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-[2rem] border border-stone-200 bg-[radial-gradient(circle_at_top_left,_rgba(245,158,11,0.16),_transparent_38%),linear-gradient(135deg,rgba(255,251,235,0.96),rgba(240,249,255,0.94))] px-5 py-5 shadow-sm sm:px-6 sm:py-6 lg:px-8 lg:py-8">
        <div className="inline-flex rounded-full border border-amber-200 bg-white/80 px-3 py-1 text-[11px] font-black uppercase tracking-[0.18em] text-amber-700">
          DS-01 Guided Intake Workspace
        </div>
        <h2 className="mt-4 max-w-4xl text-2xl font-black text-stone-900 sm:text-3xl">เปลี่ยนเอกสารเมนูใหม่ให้เป็น governed draft package ก่อนปล่อยเข้าสู่ review</h2>
        <p className="mt-3 max-w-4xl text-sm leading-relaxed text-stone-600">
          แท็บนี้คือ self-service รอบแรกสำหรับ user ฝั่ง governance: กรอก metadata, สรุป source, แตก PK01/PK02/PK03,
          แล้ว export scaffold JSON/Markdown ไปใช้ต่อกับ knowledge workflow ได้ทันที โดยทุกอย่างยังถูกตรึงไว้ที่ reference_only
        </p>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <div className="rounded-[1.5rem] border border-white/80 bg-white/70 px-4 py-4 shadow-sm">
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-stone-400">Step 1</p>
            <p className="mt-2 text-sm font-bold text-stone-800">เปิด package shell</p>
            <p className="mt-1 text-xs leading-relaxed text-stone-500">สร้าง family code, package version, และ projection scope แบบ reference_only</p>
          </div>
          <div className="rounded-[1.5rem] border border-white/80 bg-white/70 px-4 py-4 shadow-sm">
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-stone-400">Step 2</p>
            <p className="mt-2 text-sm font-bold text-stone-800">แตก draft documents</p>
            <p className="mt-1 text-xs leading-relaxed text-stone-500">แยก PK01, PK02, PK03 พร้อม section payload สำหรับ knowledge document promotion</p>
          </div>
          <div className="rounded-[1.5rem] border border-white/80 bg-white/70 px-4 py-4 shadow-sm">
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-stone-400">Step 3</p>
            <p className="mt-2 text-sm font-bold text-stone-800">คัด claim เสี่ยงออกก่อน</p>
            <p className="mt-1 text-xs leading-relaxed text-stone-500">ระบุ shelf-life, thermal, vacuum, หรือ phytochemical wording แยกไว้เพื่อ review ภายหลัง</p>
          </div>
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
        <div className="space-y-5">
          <div className="rounded-[1.75rem] border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.16em] text-stone-400">Source Import</p>
                <h3 className="mt-1 text-lg font-black text-stone-900">นำเข้า DOCX / PDF / Image / TXT / Markdown เพื่อช่วยเติม scaffold</h3>
              </div>
              <button
                type="button"
                onClick={handleOpenSourceImport}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-stone-700 max-sm:w-full"
              >
                <Upload size={16} /> นำเข้าเอกสารต้นฉบับ
              </button>
            </div>
            <input
              ref={sourceFileInputRef}
              data-testid="ds01-source-file-input"
              type="file"
              accept=".docx,.pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.text"
              className="sr-only"
              onChange={handleSourceFileChange}
            />
            <p className="mt-3 text-sm leading-relaxed text-stone-600">
              รอบนี้รองรับ `.docx`, `.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.txt`, และ `.md` เพื่อ extract ข้อความและเดา working title, source highlights,
              PK01/PK02/PK03 outline, และ risky claims ให้ก่อน และเมื่อ parser เจอ cue สำคัญ user สามารถ route กลับเข้า fields เหล่านี้ได้โดยไม่ต้องคัดลอกมือ; โดย PDF จะดึงได้เฉพาะไฟล์ที่มี text layer และถ้าเป็นไฟล์สแกนภาพล้วนหรือไฟล์ภาพระบบจะเข้า OCR recovery mode ให้ parse ต่อในหน้าเดียว
            </p>
            <div className="mt-4 rounded-[1.25rem] border border-stone-200 bg-stone-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-black uppercase tracking-[0.14em] text-stone-400">Paste OCR / Extracted Text</p>
                  <p className="mt-1 text-xs leading-relaxed text-stone-500">
                    {importedSource?.recoveryMode === 'ocr_required'
                      ? `ไฟล์ ${importedSource.fileName} เข้า OCR recovery mode แล้ว: วาง OCR text ที่นี่แล้วกดใช้ข้อความที่ paste เพื่อ parse ต่อจาก shell เดิม`
                      : 'สำหรับ scanned PDF, image source, หรือ source ที่ extract ภายนอกแล้ว ให้วางข้อความที่นี่แล้ว parse ต่อในหน้าเดียว หรือใช้ embedded OCR ถ้าระบบเปิด recovery mode ให้'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleManualSourceImport}
                  disabled={isRunningEmbeddedOcr}
                  className="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm font-bold text-stone-700 transition-colors hover:bg-stone-100"
                >
                  <FileText size={16} /> ใช้ข้อความที่ paste
                </button>
              </div>
              <label className="mt-3 block text-sm font-semibold text-stone-700">
                Paste OCR / extracted text
                <textarea
                  ref={manualSourceTextRef}
                  value={manualSourceText}
                  onChange={(event) => setManualSourceText(event.target.value)}
                  className={textAreaClassName}
                  placeholder="วาง OCR text หรือ extracted text จาก scanned PDF, image source, หรือ external source ที่นี่"
                />
              </label>
            </div>
            {importStatus ? (
              <p className={`mt-4 rounded-2xl border px-4 py-3 text-sm font-bold ${importStatusClassName}`}>
                {importStatus.text}
              </p>
            ) : null}
            {importedSource ? (
              <div className="mt-4 rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <FileText size={18} className="text-stone-500" />
                    <div>
                      <p className="text-sm font-black text-stone-900">Imported Source Preview</p>
                      <p className="mt-1 text-[11px] font-medium text-stone-500">
                        {importedSource.fileName} | {importedSource.sourceType.toUpperCase()} | {importedSource.paragraphCount} paragraphs extracted
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {importedSource.sourceType === 'pdf' ? (
                      <span className={`rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-[0.16em] ${pdfQualityBadgeClassName}`}>
                        {pdfExtractionQualityLabels[importedSource.extractionQuality]}
                      </span>
                    ) : null}
                    {importedSource.recoveryMode === 'ocr_required' ? (
                      <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-amber-700">
                        {importedSourceRecoveryLabels[importedSource.recoveryMode]}
                      </span>
                    ) : null}
                    <span className="rounded-full border border-stone-200 bg-white px-3 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-stone-500">
                      suggested domain: {input.domainType}
                    </span>
                  </div>
                </div>
                {importedSource.recoveryMode === 'ocr_required' ? (
                  <div className="mt-4 rounded-[1.25rem] border border-amber-200 bg-amber-50 px-4 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-[11px] font-black uppercase tracking-[0.16em] text-amber-700">OCR Recovery Mode</p>
                        <p className="mt-1 text-sm font-black text-amber-900">ต้นทางนี้ยังต้องผ่าน OCR ก่อน แต่ระบบเปิด shell จากชื่อไฟล์ไว้ให้แล้ว</p>
                        <p className="mt-1 text-xs leading-relaxed text-amber-800">
                          รัน embedded OCR ในหน้าเดียวหรือ OCR ภายนอกก็ได้ จากนั้นวาง/ตรวจข้อความในกล่อง Paste OCR / extracted text ก่อนยืนยัน scaffold เพื่อไม่ให้ shell เปล่าหลุดเข้า review path
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            void handleRunEmbeddedOcr();
                          }}
                          disabled={!ocrSourceFile || isRunningEmbeddedOcr}
                          className="inline-flex items-center rounded-xl border border-amber-200 bg-white px-4 py-2 text-sm font-bold text-amber-800 transition-colors hover:bg-amber-100 disabled:cursor-not-allowed disabled:border-amber-100 disabled:bg-amber-100/70 disabled:text-amber-500"
                        >
                          {isRunningEmbeddedOcr ? 'กำลังรัน embedded OCR...' : 'run embedded OCR'}
                        </button>
                        {isRunningEmbeddedOcr ? (
                          <button
                            type="button"
                            onClick={() => abortActiveEmbeddedOcr('user')}
                            className="inline-flex items-center rounded-xl border border-rose-200 bg-white px-4 py-2 text-sm font-bold text-rose-700 transition-colors hover:bg-rose-50"
                          >
                            cancel embedded OCR
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={handleFocusManualSourceText}
                          className="inline-flex items-center rounded-xl border border-amber-200 bg-white px-4 py-2 text-sm font-bold text-amber-800 transition-colors hover:bg-amber-100"
                        >
                          focus OCR paste box
                        </button>
                      </div>
                    </div>
                    <p className="mt-3 text-xs leading-relaxed text-amber-800">
                      Embedded OCR เป็น best-effort browser path: ครั้งแรกอาจต้องโหลด worker และ language data เพิ่ม, ใช้ได้ทั้ง scanned PDF และ image source, สามารถยกเลิกแล้ว retry ได้, และผลลัพธ์ยังต้อง review ก่อน seed workflow
                    </p>
                    {embeddedOcrStatus ? (
                      <div className={`mt-3 rounded-2xl border px-4 py-3 text-sm font-bold ${embeddedOcrStatusClassName}`}>
                        {embeddedOcrStatus.text}
                      </div>
                    ) : null}
                    {isRunningEmbeddedOcr ? (
                      <div className="mt-3">
                        <div className="h-2 overflow-hidden rounded-full bg-white/70">
                          <div className="h-full rounded-full bg-amber-500 transition-[width]" style={{ width: `${Math.max(6, Math.round(embeddedOcrProgress * 100))}%` }} />
                        </div>
                        <p className="mt-2 text-[11px] font-bold uppercase tracking-[0.14em] text-amber-700">
                          embedded OCR progress {Math.round(embeddedOcrProgress * 100)}%
                        </p>
                      </div>
                    ) : null}
                    {embeddedOcrWarnings.length > 0 ? (
                      <div className="mt-3 rounded-2xl border border-amber-200 bg-white/80 px-4 py-3 text-xs leading-relaxed text-amber-800">
                        <p className="font-black uppercase tracking-[0.14em]">Embedded OCR warnings</p>
                        <ul className="mt-2 space-y-1.5">
                          {embeddedOcrWarnings.map((warning) => (
                            <li key={warning}>{warning}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                ) : null}
                <div className="mt-4 space-y-2">
                  {importedSource.previewParagraphs.length > 0 ? importedSource.previewParagraphs.map((paragraph) => (
                    <div key={paragraph} className="rounded-xl border border-white bg-white px-3 py-2 text-sm text-stone-700">
                      {paragraph}
                    </div>
                  )) : importedSource.recoveryMode === 'ocr_required' ? (
                    <div className="rounded-xl border border-dashed border-amber-300 bg-white/80 px-3 py-3 text-sm text-amber-800">
                      ยังไม่มี extracted preview เพราะต้นทางนี้ยังต้องผ่าน OCR; วาง OCR text ด้านบนเพื่อให้ parser สร้าง source highlights, PK outlines, และ risky claims ต่อ
                    </div>
                  ) : null}
                </div>
                {importedSource.detectedSignals.length > 0 ? (
                  <div className="mt-4 rounded-[1.25rem] border border-stone-200 bg-white px-4 py-4">
                    {(() => {
                      const missingDetectedSourceHighlightCues = detectedCueFieldMap ? getMissingCuesForField('sourceHighlights', detectedCueFieldMap.sourceHighlights) : [];
                      const missingDetectedPk01OutlineCues = detectedCueFieldMap ? getMissingCuesForField('pk01Outline', detectedCueFieldMap.pk01Outline) : [];
                      const missingDetectedPk02OutlineCues = detectedCueFieldMap ? getMissingCuesForField('pk02Outline', detectedCueFieldMap.pk02Outline) : [];
                      const missingDetectedPk03OutlineCues = detectedCueFieldMap ? getMissingCuesForField('pk03Outline', detectedCueFieldMap.pk03Outline) : [];
                      const missingDetectedRiskyClaimRows = detectedCueFieldMap ? getMissingCuesForField('riskyClaims', detectedCueFieldMap.riskyClaims) : [];
                      const hasMissingDetectedOutlineCues = missingDetectedPk01OutlineCues.length > 0
                        || missingDetectedPk02OutlineCues.length > 0
                        || missingDetectedPk03OutlineCues.length > 0;
                      const hasAnyMissingDetectedMappings = missingDetectedSourceHighlightCues.length > 0
                        || hasMissingDetectedOutlineCues
                        || missingDetectedRiskyClaimRows.length > 0;

                      return (
                        <>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-[11px] font-black uppercase tracking-[0.16em] text-stone-400">Detected Source Signals</p>
                        <p className="mt-1 text-xs leading-relaxed text-stone-500">
                          section headings และ matrix/timeline rows ที่ parser ใช้เติม source highlights, PK outlines, และ risky-claim queue รอบนี้
                        </p>
                      </div>
                      <span className="rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-stone-500">
                        {importedSource.detectedSignals.reduce((count, bucket) => count + bucket.sectionHeadings.length + bucket.matrixRows.length, 0)} detected cues
                      </span>
                    </div>
                    {hasAnyMissingDetectedMappings ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {missingDetectedSourceHighlightCues.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => handleAppendDetectedCueMappings(['sourceHighlights'])}
                            aria-label="add all detected cues to source highlights"
                            className="inline-flex items-center rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-bold text-stone-600 transition-colors hover:bg-stone-100"
                          >
                            add all cues to source highlights
                          </button>
                        ) : null}
                        {hasMissingDetectedOutlineCues ? (
                          <button
                            type="button"
                            onClick={() => handleAppendDetectedCueMappings(['pk01Outline', 'pk02Outline', 'pk03Outline'])}
                            aria-label="add all detected cues to matching outlines"
                            className="inline-flex items-center rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-bold text-stone-600 transition-colors hover:bg-stone-100"
                          >
                            add all cues to matching outlines
                          </button>
                        ) : null}
                        {missingDetectedRiskyClaimRows.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => handleAppendDetectedCueMappings(['riskyClaims'])}
                            aria-label="add all detected matrix rows to risky claims"
                            className="inline-flex items-center rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-bold text-stone-600 transition-colors hover:bg-stone-100"
                          >
                            add all matrix rows to risky claims
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => handleAppendDetectedCueMappings(['sourceHighlights', 'pk01Outline', 'pk02Outline', 'pk03Outline', 'riskyClaims'])}
                          aria-label="apply all detected cue mappings"
                          className="inline-flex items-center rounded-lg border border-stone-200 bg-stone-900 px-2.5 py-1 text-[11px] font-bold text-white transition-colors hover:bg-stone-700"
                        >
                          apply all detected cue mappings
                        </button>
                      </div>
                    ) : null}
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleRestoreParserDerivedFields()}
                        aria-label="restore parser scaffold fields"
                        className="inline-flex items-center rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-600 transition-colors hover:bg-stone-100"
                      >
                        restore parser scaffold fields
                      </button>
                    </div>
                    <div className="mt-4 grid gap-3 lg:grid-cols-3">
                      {importedSource.detectedSignals.map((bucket) => {
                        const outlineTargetField = cueOutlineFieldByDocCode[bucket.docCode];
                        const bucketCues = dedupeCueList([...bucket.sectionHeadings, ...bucket.matrixRows]);
                        const missingSourceHighlightCues = getMissingCuesForField('sourceHighlights', bucketCues);
                        const missingOutlineCues = getMissingCuesForField(outlineTargetField, bucketCues);
                        const missingRiskyClaimRows = getMissingCuesForField('riskyClaims', bucket.matrixRows);

                        return (
                        <div key={bucket.docCode} className="rounded-[1.25rem] border border-stone-200 bg-stone-50 px-4 py-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-black text-stone-900">{bucket.docCode} detected cues</p>
                            <span className={`rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-[0.16em] ${detectedSignalToneClassNames[bucket.docCode]}`}>
                              {bucket.sectionHeadings.length} headings | {bucket.matrixRows.length} matrix rows
                            </span>
                          </div>
                          {missingSourceHighlightCues.length > 0 || missingOutlineCues.length > 0 || missingRiskyClaimRows.length > 0 ? (
                            <div className="mt-3 flex flex-wrap gap-2">
                              {missingSourceHighlightCues.length > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => handleAppendCuesToField('sourceHighlights', bucketCues)}
                                  aria-label={`add ${bucket.docCode} cues to ${cueTargetFieldLabels.sourceHighlights}`}
                                  className="inline-flex items-center rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-600 transition-colors hover:bg-stone-100"
                                >
                                  add bucket to source highlights
                                </button>
                              ) : null}
                              {missingOutlineCues.length > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => handleAppendCuesToField(outlineTargetField, bucketCues)}
                                  aria-label={`add ${bucket.docCode} cues to ${cueTargetFieldLabels[outlineTargetField]}`}
                                  className="inline-flex items-center rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-600 transition-colors hover:bg-stone-100"
                                >
                                  add bucket to {cueTargetFieldLabels[outlineTargetField]}
                                </button>
                              ) : null}
                              {missingRiskyClaimRows.length > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => handleAppendCuesToField('riskyClaims', bucket.matrixRows)}
                                  aria-label={`add ${bucket.docCode} matrix rows to ${cueTargetFieldLabels.riskyClaims}`}
                                  className="inline-flex items-center rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-600 transition-colors hover:bg-stone-100"
                                >
                                  add matrix rows to risky claims
                                </button>
                              ) : null}
                            </div>
                          ) : null}
                          {bucket.sectionHeadings.length > 0 ? (
                            <div className="mt-3">
                              <p className="text-[11px] font-black uppercase tracking-[0.14em] text-stone-400">Section Headings</p>
                              <div className="mt-2 space-y-2">
                                {bucket.sectionHeadings.map((heading) => {
                                  const usageBadges = [
                                    fieldContainsCue('sourceHighlights', heading) ? 'in source highlights' : null,
                                    fieldContainsCue(outlineTargetField, heading) ? `in ${cueTargetFieldLabels[outlineTargetField]}` : null,
                                  ].filter((value): value is string => value !== null);
                                  const availableActions: Array<{ field: Ds01CueTargetField; label: string }> = [];

                                  if (!fieldContainsCue('sourceHighlights', heading)) {
                                    availableActions.push({
                                      field: 'sourceHighlights',
                                      label: cueTargetFieldLabels.sourceHighlights,
                                    });
                                  }

                                  if (!fieldContainsCue(outlineTargetField, heading)) {
                                    availableActions.push({
                                      field: outlineTargetField,
                                      label: cueTargetFieldLabels[outlineTargetField],
                                    });
                                  }

                                  return (
                                    <div key={heading} className="rounded-xl border border-white bg-white px-3 py-3 text-sm text-stone-700">
                                      <p>{heading}</p>
                                      <div className="mt-2 flex flex-wrap items-center gap-2">
                                        {usageBadges.length > 0 ? usageBadges.map((badge) => (
                                          <span key={badge} className="rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] text-stone-500">
                                            {badge}
                                          </span>
                                        )) : (
                                          <span className="rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] text-stone-400">
                                            not mapped yet
                                          </span>
                                        )}
                                      </div>
                                      {availableActions.length > 0 ? (
                                        <div className="mt-2 flex flex-wrap gap-2">
                                          {availableActions.map((action) => (
                                            <button
                                              key={`${heading}-${action.field}`}
                                              type="button"
                                              onClick={() => handleAppendCueToField(action.field, heading)}
                                              aria-label={`add detected cue ${heading} to ${action.label}`}
                                              className="inline-flex items-center rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-bold text-stone-600 transition-colors hover:bg-stone-100"
                                            >
                                              add to {action.label}
                                            </button>
                                          ))}
                                        </div>
                                      ) : null}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ) : null}
                          {bucket.matrixRows.length > 0 ? (
                            <div className="mt-3">
                              <p className="text-[11px] font-black uppercase tracking-[0.14em] text-stone-400">Matrix / Timeline Rows</p>
                              <div className="mt-2 space-y-2">
                                {bucket.matrixRows.map((row) => {
                                  const usageBadges = [
                                    fieldContainsCue('sourceHighlights', row) ? 'in source highlights' : null,
                                    fieldContainsCue(outlineTargetField, row) ? `in ${cueTargetFieldLabels[outlineTargetField]}` : null,
                                    fieldContainsCue('riskyClaims', row) ? 'in risky claims' : null,
                                  ].filter((value): value is string => value !== null);
                                  const availableActions: Array<{ field: Ds01CueTargetField; label: string }> = [];

                                  if (!fieldContainsCue('sourceHighlights', row)) {
                                    availableActions.push({
                                      field: 'sourceHighlights',
                                      label: cueTargetFieldLabels.sourceHighlights,
                                    });
                                  }

                                  if (!fieldContainsCue(outlineTargetField, row)) {
                                    availableActions.push({
                                      field: outlineTargetField,
                                      label: cueTargetFieldLabels[outlineTargetField],
                                    });
                                  }

                                  if (!fieldContainsCue('riskyClaims', row)) {
                                    availableActions.push({
                                      field: 'riskyClaims',
                                      label: cueTargetFieldLabels.riskyClaims,
                                    });
                                  }

                                  return (
                                    <div key={row} className="rounded-xl border border-dashed border-stone-200 bg-white px-3 py-3 text-sm text-stone-700">
                                      <p>{row}</p>
                                      <div className="mt-2 flex flex-wrap items-center gap-2">
                                        {usageBadges.length > 0 ? usageBadges.map((badge) => (
                                          <span key={badge} className="rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] text-stone-500">
                                            {badge}
                                          </span>
                                        )) : (
                                          <span className="rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] text-stone-400">
                                            not mapped yet
                                          </span>
                                        )}
                                      </div>
                                      {availableActions.length > 0 ? (
                                        <div className="mt-2 flex flex-wrap gap-2">
                                          {availableActions.map((action) => (
                                            <button
                                              key={`${row}-${action.field}`}
                                              type="button"
                                              onClick={() => handleAppendCueToField(action.field, row)}
                                              aria-label={`add detected cue ${row} to ${action.label}`}
                                              className="inline-flex items-center rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-bold text-stone-600 transition-colors hover:bg-stone-100"
                                            >
                                              add to {action.label}
                                            </button>
                                          ))}
                                        </div>
                                      ) : null}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ) : null}
                        </div>
                      );})}
                    </div>
                        </>
                      );
                    })()}
                  </div>
                ) : null}
                {importedSource.warnings.length > 0 ? (
                  <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-800">
                    <p className="font-black uppercase tracking-[0.14em]">Parser warnings</p>
                    <ul className="mt-2 space-y-1.5">
                      {importedSource.warnings.map((warning) => (
                        <li key={warning}>{warning}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          {importedSource && importedSource.recoveryMode !== 'ocr_required' ? (
            <div className="rounded-[1.75rem] border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-black uppercase tracking-[0.16em] text-stone-400">Parser Field Status</p>
                  <h3 className="mt-1 text-lg font-black text-stone-900">source-derived fields vs current form</h3>
                </div>
                <span className="rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-stone-500">
                  {alignedParserDerivedFieldCount} parser-aligned | {editedParserDerivedFields.length} edited fields
                </span>
              </div>
              {editedParserDerivedFields.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleRestoreEditedParserFields}
                    aria-label="restore edited parser fields"
                    className="inline-flex items-center rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-600 transition-colors hover:bg-stone-100"
                  >
                    restore edited parser fields
                  </button>
                </div>
              ) : (
                <p className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs leading-relaxed text-emerald-700">
                  ทุก field ที่ derive จาก source ยัง aligned กับ parser suggestion
                </p>
              )}
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                {parserDerivedFieldStatuses.map((status) => (
                  <div key={status.field} className="rounded-xl border border-stone-200 bg-stone-50 px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-black text-stone-900">{status.label}</p>
                      <span className={`rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] ${status.aligned ? parserFieldStatusClassNames.aligned : parserFieldStatusClassNames.edited}`}>
                        {status.aligned ? 'parser-aligned' : 'edited vs parser'}
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-stone-500">
                      current {status.currentLineCount} lines | parser {status.suggestedLineCount} lines
                    </p>
                    {!status.aligned ? (
                      <p className="mt-1 text-xs leading-relaxed text-stone-500">
                        {status.currentOnlyLines.length} current-only | {status.parserOnlyLines.length} parser-only{status.orderingChanged ? ' | same lines, different order' : ''}
                      </p>
                    ) : null}
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleFocusParserField(status.field)}
                        aria-label={`focus ${cueTargetFieldLabels[status.field]} field`}
                        className="inline-flex items-center rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-600 transition-colors hover:bg-stone-100"
                      >
                        focus field
                      </button>
                      {status.parserOnlyLines.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => handleAppendParserOnlyLines(status.field)}
                          aria-label={`append parser-only lines to ${cueTargetFieldLabels[status.field]}`}
                          className="inline-flex items-center rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-600 transition-colors hover:bg-stone-100"
                        >
                          append parser-only lines
                        </button>
                      ) : null}
                    </div>
                    {!status.aligned ? (
                      <details className="mt-2 rounded-lg border border-stone-200 bg-white px-3 py-2">
                        <summary className="cursor-pointer text-[11px] font-bold uppercase tracking-[0.14em] text-stone-500">Diff Preview</summary>
                        {status.parserOnlyLines.length > 0 ? (
                          <div className="mt-2">
                            <p className="text-[11px] font-black uppercase tracking-[0.14em] text-emerald-600">Parser-only lines</p>
                            <div className="mt-2 space-y-1.5">
                              {status.parserOnlyLines.map((line) => (
                                <div key={`${status.field}-parser-only-${line}`} className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-xs text-emerald-800">
                                  {line}
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : null}
                        {status.currentOnlyLines.length > 0 ? (
                          <div className="mt-2">
                            <p className="text-[11px] font-black uppercase tracking-[0.14em] text-amber-600">Current-only lines</p>
                            <div className="mt-2 space-y-1.5">
                              {status.currentOnlyLines.map((line) => (
                                <div key={`${status.field}-current-only-${line}`} className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs text-amber-800">
                                  {line}
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : null}
                        {status.orderingChanged ? (
                          <p className="mt-2 text-xs leading-relaxed text-stone-500">Same lines are present, but the order differs from the parser suggestion.</p>
                        ) : null}
                      </details>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="rounded-[1.75rem] border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.16em] text-stone-400">Package Metadata</p>
                <h3 className="mt-1 text-lg font-black text-stone-900">ข้อมูลตั้งต้นของเมนู</h3>
              </div>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-bold text-stone-600 transition-colors hover:bg-stone-100"
              >
                <RotateCcw size={14} /> รีเซ็ตฟอร์ม
              </button>
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <label className="block text-sm font-semibold text-stone-700">
                Working title
                <input
                  type="text"
                  value={input.workingTitle}
                  onChange={(event) => handleFieldChange('workingTitle', event.target.value)}
                  className={fieldClassName}
                  placeholder="เช่น Mu Hong Phuket"
                />
              </label>
              <label className="block text-sm font-semibold text-stone-700">
                Family code override
                <input
                  type="text"
                  value={input.familyCodeOverride}
                  onChange={(event) => handleFieldChange('familyCodeOverride', event.target.value)}
                  className={fieldClassName}
                  placeholder="ปล่อยว่างเพื่อให้ระบบ derive ให้"
                />
              </label>
              <label className="block text-sm font-semibold text-stone-700">
                Version label
                <input
                  type="text"
                  value={input.versionLabel}
                  onChange={(event) => handleFieldChange('versionLabel', event.target.value)}
                  className={fieldClassName}
                />
              </label>
              <label className="block text-sm font-semibold text-stone-700">
                Domain type
                <select
                  value={input.domainType}
                  onChange={(event) => handleFieldChange('domainType', event.target.value as Ds01IntakeDomainType)}
                  className={fieldClassName}
                >
                  {domainOptions.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>
              <label className="block text-sm font-semibold text-stone-700">
                Source label
                <input
                  type="text"
                  value={input.sourceLabel}
                  onChange={(event) => handleFieldChange('sourceLabel', event.target.value)}
                  className={fieldClassName}
                  placeholder="เช่น Original Mu Hong dossier"
                />
              </label>
              <label className="block text-sm font-semibold text-stone-700">
                Source reference
                <input
                  type="text"
                  value={input.sourceReference}
                  onChange={(event) => handleFieldChange('sourceReference', event.target.value)}
                  className={fieldClassName}
                  placeholder="เช่น user upload / doc path / vendor file"
                />
              </label>
            </div>

            <div className="mt-4 grid gap-4">
              <label className="block text-sm font-semibold text-stone-700">
                Package objective
                <textarea
                  value={input.packageObjective}
                  onChange={(event) => handleFieldChange('packageObjective', event.target.value)}
                  className={textAreaClassName}
                />
              </label>
              <label className="block text-sm font-semibold text-stone-700">
                {renderParserFieldHeader('Source highlights', 'sourceHighlights')}
                <textarea
                  ref={parserFieldRefs.sourceHighlights}
                  aria-label="Source highlights"
                  value={input.sourceHighlights}
                  onChange={(event) => handleFieldChange('sourceHighlights', event.target.value)}
                  className={textAreaClassName}
                  placeholder="หนึ่งบรรทัดต่อหนึ่ง insight เช่น\nHeritage menu with full dish assembly\nCloud-kitchen serving logic"
                />
              </label>
            </div>
          </div>

          <div className="rounded-[1.75rem] border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-stone-400">Draft Split</p>
            <h3 className="mt-1 text-lg font-black text-stone-900">แตกเอกสาร PK01 / PK02 / PK03</h3>
            <div className="mt-4 space-y-4">
              <label className="block text-sm font-semibold text-stone-700">
                {renderParserFieldHeader('PK01 outline', 'pk01Outline')}
                <textarea
                  ref={parserFieldRefs.pk01Outline}
                  aria-label="PK01 outline"
                  value={input.pk01Outline}
                  onChange={(event) => handleFieldChange('pk01Outline', event.target.value)}
                  className={textAreaClassName}
                  placeholder="หนึ่งบรรทัดต่อหนึ่ง section เช่น\nProduct identity\nNormalized formulation\nAllergen disclosure"
                />
              </label>
              <label className="block text-sm font-semibold text-stone-700">
                {renderParserFieldHeader('PK02 outline', 'pk02Outline')}
                <textarea
                  ref={parserFieldRefs.pk02Outline}
                  aria-label="PK02 outline"
                  value={input.pk02Outline}
                  onChange={(event) => handleFieldChange('pk02Outline', event.target.value)}
                  className={textAreaClassName}
                  placeholder="เช่น\nThermal path\nCooling path\nCCP candidate matrix"
                />
              </label>
              <label className="block text-sm font-semibold text-stone-700">
                {renderParserFieldHeader('PK03 outline', 'pk03Outline')}
                <textarea
                  ref={parserFieldRefs.pk03Outline}
                  aria-label="PK03 outline"
                  value={input.pk03Outline}
                  onChange={(event) => handleFieldChange('pk03Outline', event.target.value)}
                  className={textAreaClassName}
                  placeholder="เช่น\nPackaging path\nShelf-life candidate\nCultural context"
                />
              </label>
            </div>
          </div>

          <div className="rounded-[1.75rem] border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-stone-400">Review Queue</p>
            <h3 className="mt-1 text-lg font-black text-stone-900">claim เสี่ยงและ runtime target หลัง review</h3>
            <div className="mt-4 space-y-4">
              <label className="block text-sm font-semibold text-stone-700">
                {renderParserFieldHeader('Risky claims', 'riskyClaims')}
                <textarea
                  ref={parserFieldRefs.riskyClaims}
                  aria-label="Risky claims"
                  value={input.riskyClaims}
                  onChange={(event) => handleFieldChange('riskyClaims', event.target.value)}
                  className={textAreaClassName}
                  placeholder="หนึ่งบรรทัดต่อหนึ่ง claim เช่น\nVacuum shelf life 21 days\nPressure shortcut equals 3-hour braise"
                />
              </label>
              <label className="block text-sm font-semibold text-stone-700">
                Runtime target after review
                <textarea
                  value={input.runtimeTarget}
                  onChange={(event) => handleFieldChange('runtimeTarget', event.target.value)}
                  className={`${fieldClassName} min-h-[5rem] resize-y`}
                />
              </label>
            </div>

            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleDownloadJson}
                disabled={isGovernanceActionBlocked}
                className="inline-flex items-center gap-2 rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-stone-700 disabled:cursor-not-allowed disabled:bg-stone-400"
              >
                <FileJson size={16} /> ส่งออก JSON scaffold
              </button>
              <button
                type="button"
                onClick={handleDownloadMarkdown}
                disabled={isGovernanceActionBlocked}
                className="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm font-bold text-stone-700 transition-colors hover:bg-stone-50 disabled:cursor-not-allowed disabled:border-stone-200 disabled:bg-stone-100 disabled:text-stone-400"
              >
                <Download size={16} /> ส่งออก Markdown scaffold
              </button>
              <button
                type="button"
                onClick={handleSeedControlPlaneWorkflow}
                disabled={isGovernanceActionBlocked}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-emerald-300"
              >
                <FolderKanban size={16} /> ส่งเข้า Local AI Agents queue
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleSeedLiveControlPlaneWorkflow();
                }}
                disabled={isSeedingLiveWorkflow || isGovernanceActionBlocked}
                className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-sky-500 disabled:cursor-not-allowed disabled:bg-sky-300"
              >
                <FolderKanban size={16} /> {isSeedingLiveWorkflow ? 'กำลังส่งเข้า Live queue...' : 'ส่งเข้า Live AI Agents queue'}
              </button>
            </div>
            {isGovernanceActionBlocked ? (
              <p className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-800">
                governance actions ถูกพักไว้ชั่วคราวจนกว่า OCR recovery จะ resolve: ตรวจข้อความ OCR แล้วกด Use pasted text เพื่อสร้าง parser scaffold ที่ review ได้ก่อน export หรือ seed workflow
              </p>
            ) : null}
            {handoffStatus ? (
              <p className={`mt-4 rounded-2xl border px-4 py-3 text-sm font-bold ${handoffStatusClassName}`}>
                {handoffStatus.text}
              </p>
            ) : null}
            {queuedWorkflowJump && setActiveTab ? (
              <button
                type="button"
                onClick={handleOpenSeededWorkflow}
                className="mt-4 inline-flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-sm font-bold text-sky-800 transition-colors hover:bg-sky-100"
              >
                <FolderKanban size={16} /> เปิด {queuedWorkflowJump.scope === 'live' ? 'live' : 'local'} workflow {queuedWorkflowJump.workflowCode} ใน AI Agents
              </button>
            ) : null}
            <p className="mt-4 rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-xs leading-relaxed text-stone-600">
              ปุ่ม Local จะ seed `prompt_package_intake` workflow ลง local simulator ทันที ส่วนปุ่ม Live จะสร้าง workflow, runs, และ DS-01 artifacts จริงใน Supabase เมื่อมี authenticated governance session พร้อมใช้งาน
            </p>
          </div>
        </div>

        <div className="space-y-5">
          <div className="rounded-[1.75rem] border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-center gap-3">
              <FolderKanban size={18} className="text-stone-500" />
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.16em] text-stone-400">Package Shell Preview</p>
                <h3 className="text-lg font-black text-stone-900">สิ่งที่ระบบจะเปิดให้ก่อน</h3>
              </div>
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3">
                <p className="text-[10px] font-black uppercase tracking-[0.16em] text-stone-400">Family Code</p>
                <p className="mt-2 text-sm font-black text-stone-800">{bundle.familyCode}</p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3">
                <p className="text-[10px] font-black uppercase tracking-[0.16em] text-stone-400">Package Version</p>
                <p className="mt-2 text-sm font-black text-stone-800">{bundle.packageVersion}</p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3">
                <p className="text-[10px] font-black uppercase tracking-[0.16em] text-stone-400">Folder Name</p>
                <p className="mt-2 text-sm font-black text-stone-800">docs/knowledge-drafts/{bundle.folderName}</p>
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
                <p className="text-[10px] font-black uppercase tracking-[0.16em] text-amber-600">Projection Scope</p>
                <p className="mt-2 text-sm font-black text-amber-700">{bundle.projectionScope}</p>
              </div>
            </div>
            <p className="mt-4 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs leading-relaxed text-sky-800">
              รอบนี้ระบบ parse ข้อความจาก DOCX/PDF/Image/TXT/MD, surface detected headings และ matrix rows ให้ตรวจใน preview, แล้ว scaffold ให้ก่อน แต่ยังไม่ใช่ full auto-parse ที่แตกทุกตารางจากเอกสารต้นฉบับได้ครบ 100%; scanned PDF และ image source สามารถใช้ embedded OCR recovery ในหน้าเดียวได้แล้ว แต่ผลลัพธ์ยังต้อง review ก่อนส่งต่อ
            </p>
          </div>

          <div className="rounded-[1.75rem] border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-stone-400">Document Drafts</p>
            <div className="mt-4 space-y-3">
              {bundle.documents.map((document) => (
                <div key={document.docCode} className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-black text-stone-900">{document.docCode}: {document.title}</p>
                      <p className="mt-1 text-[11px] font-medium text-stone-500">document_type = {document.documentType} | section_key = {document.sectionKey}</p>
                    </div>
                    <span className="rounded-full bg-white px-3 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-stone-500">{bundle.projectionScope}</span>
                  </div>
                  <ul className="mt-3 space-y-2 text-sm text-stone-700">
                    {document.bullets.map((bullet) => (
                      <li key={bullet} className="rounded-xl border border-white bg-white px-3 py-2">{bullet}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-[1.75rem] border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-center gap-3">
              <ShieldAlert size={18} className="text-rose-500" />
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.16em] text-stone-400">Risk Review Queue</p>
                <h3 className="text-lg font-black text-stone-900">claim ที่ควรแยก review</h3>
              </div>
            </div>
            <div className="mt-4 space-y-2 text-sm text-stone-700">
              {bundle.riskyClaims.length > 0 ? bundle.riskyClaims.map((claim) => (
                <div key={claim} className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2">{claim}</div>
              )) : (
                <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50 px-3 py-3 text-sm text-stone-500">
                  ยังไม่ได้ระบุ risky claims ในรอบนี้ ระบบจะยังสร้าง scaffold ได้ แต่ควรแยก claim เสี่ยงก่อนส่งเข้า review
                </div>
              )}
            </div>
            <div className="mt-4 rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-xs leading-relaxed text-stone-600">
              Runtime target หลัง review: {bundle.runtimeTarget}
            </div>
          </div>

          <div className="rounded-[1.75rem] border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-stone-400">Promotion Payload Preview</p>
            <div className="mt-4 space-y-3">
              <details className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3" open>
                <summary className="cursor-pointer text-sm font-black text-stone-800">Knowledge Package Upsert Payload</summary>
                <pre className="mt-3 overflow-x-auto rounded-xl bg-stone-900 p-4 text-xs leading-relaxed text-stone-100">{JSON.stringify(bundle.knowledgePackagePayload, null, 2)}</pre>
              </details>
              {bundle.documents.map((document) => (
                <details key={document.docCode} className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3">
                  <summary className="cursor-pointer text-sm font-black text-stone-800">{document.docCode} Knowledge Document Payload</summary>
                  <pre className="mt-3 overflow-x-auto rounded-xl bg-stone-900 p-4 text-xs leading-relaxed text-stone-100">{JSON.stringify(document.payload, null, 2)}</pre>
                </details>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}