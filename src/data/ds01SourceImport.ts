import { createDefaultDs01IntakeInput, type Ds01IntakeDomainType, type Ds01IntakeInput } from './ds01Intake';

type MammothLikeModule = {
  extractRawText: (input: { arrayBuffer: ArrayBuffer }) => Promise<{
    value: string;
    messages: Array<{ type: string; message: string }>;
  }>;
};

type PdfJsTextItem = {
  str: string;
  hasEOL?: boolean;
};

type PdfJsPageTextContent = {
  items: Array<PdfJsTextItem | { type: string }>;
};

type PdfJsPageProxyLike = {
  getTextContent: () => Promise<PdfJsPageTextContent>;
};

type PdfJsDocumentLike = {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfJsPageProxyLike>;
  cleanup?: () => void;
  destroy?: () => void | Promise<void>;
};

type PdfJsLoadingTaskLike = {
  promise: Promise<PdfJsDocumentLike>;
  destroy?: () => void | Promise<void>;
};

type PdfJsLikeModule = {
  getDocument: (input: { data: Uint8Array }) => PdfJsLoadingTaskLike;
  GlobalWorkerOptions: {
    workerSrc: string;
  };
};

type PdfJsDependencyBundle = {
  pdfjs: PdfJsLikeModule;
  workerUrl: string;
};

let pdfJsDependencyPromise: Promise<PdfJsDependencyBundle> | null = null;

export type Ds01ImportExtractionQuality = 'ok' | 'review' | 'low';
export type Ds01ImportedSourceRecoveryMode = 'ready' | 'ocr_required';

type Ds01ImportExtractionAssessment = {
  warnings: string[];
  extractionQuality: Ds01ImportExtractionQuality;
};

export type Ds01ImportedSource = {
  fileName: string;
  sourceType: 'docx' | 'pdf' | 'image' | 'text';
  rawText: string;
  paragraphCount: number;
  previewParagraphs: string[];
  detectedSignals: Ds01ImportedSourceSignalBucket[];
  warnings: string[];
  extractionQuality: Ds01ImportExtractionQuality;
  recoveryMode: Ds01ImportedSourceRecoveryMode;
  suggestedInput: Ds01IntakeInput;
};

type Ds01OutlineDocCode = 'PK01' | 'PK02' | 'PK03';

type Ds01StructuredOutlineSignals = Record<Ds01OutlineDocCode, string[]>;

type Ds01StructuredMatrixSignals = Record<Ds01OutlineDocCode, string[]>;

export type Ds01ImportedSourceSignalBucket = {
  docCode: Ds01OutlineDocCode;
  sectionHeadings: string[];
  matrixRows: string[];
};

const extractionQualityPriority: Record<Ds01ImportExtractionQuality, number> = {
  ok: 0,
  review: 1,
  low: 2,
};

const pdfNoTextLayerErrorMessage = 'PDF นี้ไม่พบ text layer ที่ใช้สร้าง DS-01 scaffold ได้ อาจเป็นไฟล์สแกนภาพล้วน';
const imageOcrRecoveryMessage = 'ไฟล์ภาพนี้ต้องใช้ OCR ก่อนจึงจะสร้าง DS-01 scaffold ต่อได้';
const supportedImageExtensions = ['png', 'jpg', 'jpeg', 'webp'];

function elevateExtractionQuality(
  current: Ds01ImportExtractionQuality,
  candidate: Ds01ImportExtractionQuality,
): Ds01ImportExtractionQuality {
  return extractionQualityPriority[candidate] > extractionQualityPriority[current] ? candidate : current;
}

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function humanizeFileName(fileName: string): string {
  const stem = fileName.replace(/\.[^.]+$/, '');
  return normalizeWhitespace(
    stem
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/^ds[-_\s]*\d+[-_\s]*/i, '')
      .replace(/\b(sop|draft|docx|document)\b/ig, '')
      .replace(/[_-]+/g, ' '),
  );
}

function splitParagraphs(rawText: string): string[] {
  const lines = rawText
    .replace(/\u0000/g, ' ')
    .split(/\r?\n+/)
    .map((line) => normalizeWhitespace(line))
    .filter((line) => line.length > 0);

  const deduped: string[] = [];
  for (const line of lines) {
    if (deduped[deduped.length - 1] !== line) {
      deduped.push(line);
    }
  }

  return deduped;
}

function cleanTitleCandidate(value: string): string {
  return normalizeWhitespace(
    value
      .replace(/^ds[-_\s]*\d+\s*[:\-–_]*/i, '')
      .replace(/\b(sop|standard operating procedure|docx|document)\b/ig, ''),
  );
}

function isWeakTitleCandidate(value: string): boolean {
  return value.length < 4
    || value.length > 90
    || /^(cloud kitchen|scientific foundation|quick reference|module|production system|reference card)/i.test(value);
}

function deriveWorkingTitle(fileName: string, paragraphs: string[]): string {
  for (const paragraph of paragraphs.slice(0, 8)) {
    const cleaned = cleanTitleCandidate(paragraph);
    if (!isWeakTitleCandidate(cleaned)) {
      return cleaned;
    }
  }

  const fallback = cleanTitleCandidate(humanizeFileName(fileName));
  return isWeakTitleCandidate(fallback) ? 'New DS-01 Menu Intake' : fallback;
}

function deriveDomainType(title: string, paragraphs: string[]): Ds01IntakeDomainType {
  const corpus = `${title}\n${paragraphs.join('\n')}`.toLowerCase();

  if (/master sauce|sauce line|sauce encyclopedia|เครื่องแกง|ซอส/.test(corpus)) {
    return 'master_sauce';
  }

  if (/dessert|sticky rice|mango|custard|sweet|ขนม|ของหวาน|มะม่วง|ข้าวเหนียว/.test(corpus)) {
    return 'dessert_line';
  }

  return 'menu_family';
}

function takeUnique(items: string[], limit: number): string[] {
  const unique: string[] = [];
  for (const item of items) {
    if (!unique.includes(item)) {
      unique.push(item);
    }
    if (unique.length >= limit) {
      break;
    }
  }

  return unique;
}

function truncateLine(value: string, maxLength = 180): string {
  return value.length > maxLength ? `${value.slice(0, maxLength - 3)}...` : value;
}

function isStructuredSectionCue(paragraph: string): boolean {
  return paragraph.length >= 8
    && paragraph.length <= 140
    && (
      /^(pk0[123]|module|section|part|phase|step|chapter|document)\b/i.test(paragraph)
      || /^\d+(?:(?:\.\d+)+|[.)])\s+/.test(paragraph)
      || (/^[A-Z][A-Za-z0-9/&(),:'’\-\s]{7,120}$/.test(paragraph) && !/[.!?]$/.test(paragraph))
      || (/^[ก-๙][ก-๙A-Za-z0-9/&(),:'’\-\s]{7,120}$/.test(paragraph) && !/[.!?]$/.test(paragraph))
    );
}

function normalizeStructuredSectionCue(paragraph: string): string {
  return normalizeWhitespace(
    paragraph
      .replace(/^pk0[123]\s*[:\-–_]*/i, '')
      .replace(/^(module|section|part|phase|step|chapter|document)\s+[A-Za-z0-9IVXivx.-]+\s*[:\-–_]*/i, '')
      .replace(/^\d+(?:(?:\.\d+)+|[.)])\s+/, ''),
  );
}

function countPatternMatches(value: string, patterns: RegExp[]): number {
  return patterns.reduce((score, pattern) => score + (pattern.test(value) ? 1 : 0), 0);
}

function classifyStructuredSectionCue(paragraph: string): Ds01OutlineDocCode | null {
  if (/^pk01\b/i.test(paragraph)) {
    return 'PK01';
  }

  if (/^pk02\b/i.test(paragraph)) {
    return 'PK02';
  }

  if (/^pk03\b/i.test(paragraph)) {
    return 'PK03';
  }

  const normalized = paragraph.toLowerCase();
  let pk01Score = countPatternMatches(normalized, [
    /product|identity|formulation|ingredient|recipe|bom|raw material|specification|allergen|taxonomy|module\s+[ab]\b|intended market|macro/,
    /yield|portion|cost|pricing|commercial|economics|วัตถุดิบ|สูตร|ส่วนผสม|allergen|ต้นทุน/,
  ]);
  let pk02Score = countPatternMatches(normalized, [
    /process|flow|sop|thermal|temperature|cook|blanch|braise|boil|steam|cool|cooling|chill|ccp|hazard|monitor|corrective|validation|troubleshoot|timeline|operating/,
    /process validation|assembly system|service lane|ขั้นตอน|ประกอบ|อุณหภูมิ|ความเสี่ยง|ควบคุม/,
  ]);
  let pk03Score = countPatternMatches(normalized, [
    /packaging|label|shelf|storage|dispatch|handoff|rider|serve|cultural|history|anthropology|positioning|heritage|context|vacuum|retort|frozen|chilled/,
    /market context|commercial framing|เก็บรักษา|บรรจุ|ฉลาก|ประวัติ|วัฒนธรรม|ชั้นวาง/,
  ]);

  if (/assembly/.test(normalized) && /(dispatch|handoff|rider|serve|seal|label|plating)/.test(normalized)) {
    pk03Score += 2;
  }

  if (/assembly/.test(normalized) && /(timeline|system|step|process|sop|flow|90-second|90 second)/.test(normalized)) {
    pk02Score += 2;
  }

  const scoredBuckets: Array<{ docCode: Ds01OutlineDocCode; score: number }> = [
    { docCode: 'PK01', score: pk01Score },
    { docCode: 'PK02', score: pk02Score },
    { docCode: 'PK03', score: pk03Score },
  ];
  const highestScore = Math.max(...scoredBuckets.map((bucket) => bucket.score));

  if (highestScore <= 0) {
    return null;
  }

  return scoredBuckets.find((bucket) => bucket.score === highestScore)?.docCode ?? null;
}

function deriveStructuredOutlineSignals(paragraphs: string[]): Ds01StructuredOutlineSignals {
  const signals: Ds01StructuredOutlineSignals = {
    PK01: [],
    PK02: [],
    PK03: [],
  };

  for (const paragraph of paragraphs.slice(0, 80)) {
    if (!isStructuredSectionCue(paragraph)) {
      continue;
    }

    const normalizedCue = truncateLine(normalizeStructuredSectionCue(paragraph), 120);
    if (normalizedCue.length < 8) {
      continue;
    }

    const docCode = classifyStructuredSectionCue(paragraph);
    if (!docCode) {
      continue;
    }

    if (!signals[docCode].includes(normalizedCue)) {
      signals[docCode].push(normalizedCue);
    }
  }

  return signals;
}

function interleaveStructuredOutlineSignals(structuredOutlineSignals: Ds01StructuredOutlineSignals): string[] {
  const interleaved: string[] = [];
  const maxSignalLength = Math.max(
    structuredOutlineSignals.PK01.length,
    structuredOutlineSignals.PK02.length,
    structuredOutlineSignals.PK03.length,
  );

  for (let index = 0; index < maxSignalLength; index += 1) {
    for (const docCode of ['PK01', 'PK02', 'PK03'] as const) {
      const candidate = structuredOutlineSignals[docCode][index];
      if (!candidate || interleaved.includes(candidate)) {
        continue;
      }

      interleaved.push(candidate);
    }
  }

  return interleaved;
}

function isStructuredMatrixCue(paragraph: string): boolean {
  const normalized = paragraph.toLowerCase();

  return paragraph.length >= 10
    && paragraph.length <= 180
    && (
      /\|/.test(paragraph)
      || /^[A-Za-zก-๙0-9][^.!?]{0,80}:\s+/.test(paragraph)
      || /^\d+\s*[-–]\s*\d+\s*(?:sec|secs|second|seconds|min|mins|minute|minutes|hr|hrs|hour|hours)\b/i.test(paragraph)
    )
    && (
      /%|°c|\b(?:sec|secs|second|seconds|min|mins|minute|minutes|hr|hrs|hour|hours|day|days|month|months|g|kg|ml|l)\b/i.test(normalized)
      || /ingredient|allergen|bom|weight|batch|shelf|storage|vacuum|frozen|chilled|thermal|cool|ccp|hazard|monitor|dispatch|assembly|timeline|packag|label|yield|portion|retort/.test(normalized)
    );
}

function normalizeStructuredMatrixCue(paragraph: string): string {
  return truncateLine(normalizeWhitespace(paragraph), 160);
}

function classifyStructuredMatrixCue(paragraph: string): Ds01OutlineDocCode | null {
  const normalized = paragraph.toLowerCase();
  let pk01Score = countPatternMatches(normalized, [
    /ingredient|raw material|allergen|weight|batch|bom|specification|portion|yield|mat-\d+/,
    /(?:^|\s)(?:g|kg|ml|l|%)\b/,
  ]);
  let pk02Score = countPatternMatches(normalized, [
    /thermal|temperature|°c|minute|minutes|min|hour|hours|hr|sec|second|timeline|process|cook|blanch|braise|boil|steam|cool|cooling|ccp|hazard|monitor|corrective|hold/,
    /assembly|service lane|dispatch line|reheat|regenerate/,
  ]);
  let pk03Score = countPatternMatches(normalized, [
    /shelf|storage|chilled|frozen|vacuum|retort|label|packag|dispatch|handoff|rider|seal|assembled set|service window|ambient/,
    /day|days|month|months|hour|hours/,
  ]);

  if (/^\d+\s*[-–]\s*\d+\s*(?:sec|secs|second|seconds|min|mins|minute|minutes)\b/i.test(paragraph)) {
    pk02Score += 2;
  }

  if (/:/.test(paragraph) && /(seal|label|handoff|dispatch|rider)/.test(normalized)) {
    pk03Score += 2;
  }

  const scoredBuckets: Array<{ docCode: Ds01OutlineDocCode; score: number }> = [
    { docCode: 'PK01', score: pk01Score },
    { docCode: 'PK02', score: pk02Score },
    { docCode: 'PK03', score: pk03Score },
  ];
  const highestScore = Math.max(...scoredBuckets.map((bucket) => bucket.score));

  if (highestScore <= 0) {
    return null;
  }

  return scoredBuckets.find((bucket) => bucket.score === highestScore)?.docCode ?? null;
}

function deriveStructuredMatrixSignals(paragraphs: string[]): Ds01StructuredMatrixSignals {
  const signals: Ds01StructuredMatrixSignals = {
    PK01: [],
    PK02: [],
    PK03: [],
  };

  for (const paragraph of paragraphs.slice(0, 120)) {
    if (!isStructuredMatrixCue(paragraph)) {
      continue;
    }

    const normalizedCue = normalizeStructuredMatrixCue(paragraph);
    const docCode = classifyStructuredMatrixCue(paragraph);
    if (!docCode || normalizedCue.length < 10) {
      continue;
    }

    if (!signals[docCode].includes(normalizedCue)) {
      signals[docCode].push(normalizedCue);
    }
  }

  return signals;
}

function interleaveStructuredSignalsByDocCode(...signalGroups: Array<Record<Ds01OutlineDocCode, string[]>>): string[] {
  const interleaved: string[] = [];
  const maxSignalLength = Math.max(
    0,
    ...signalGroups.flatMap((signalGroup) => [
      signalGroup.PK01.length,
      signalGroup.PK02.length,
      signalGroup.PK03.length,
    ]),
  );

  for (let index = 0; index < maxSignalLength; index += 1) {
    for (const docCode of ['PK01', 'PK02', 'PK03'] as const) {
      for (const signalGroup of signalGroups) {
        const candidate = signalGroup[docCode][index];
        if (!candidate || interleaved.includes(candidate)) {
          continue;
        }

        interleaved.push(candidate);
      }
    }
  }

  return interleaved;
}

function deriveMatrixCueBullets(
  docCode: Ds01OutlineDocCode,
  structuredMatrixSignals: Ds01StructuredMatrixSignals,
): string[] {
  const docSignals = structuredMatrixSignals[docCode].map((signal) => signal.toLowerCase());
  const bullets: string[] = [];

  if (docCode === 'PK01' && docSignals.some((signal) => /ingredient|raw material|allergen|weight|batch|bom|mat-\d+/.test(signal))) {
    bullets.push('Ingredient / BOM table cues from source');
  }

  if (docCode === 'PK02' && docSignals.some((signal) => /thermal|temperature|°c|min|minute|hour|hr|cool|ccp|hazard|monitor|braise|boil|steam|hold/.test(signal))) {
    bullets.push('Operating window / thermal matrix from source');
  }

  if (docCode === 'PK02' && docSignals.some((signal) => /assembly|timeline|dispatch line|reheat|regenerate|sec|second/.test(signal))) {
    bullets.push('Assembly timeline cues from source');
  }

  if (docCode === 'PK03' && docSignals.some((signal) => /shelf|storage|chilled|frozen|vacuum|retort|ambient|day|days|month|months|hour|hours/.test(signal))) {
    bullets.push('Shelf-life / storage matrix from source');
  }

  return bullets;
}

function buildDetectedSignalBuckets(
  structuredOutlineSignals: Ds01StructuredOutlineSignals,
  structuredMatrixSignals: Ds01StructuredMatrixSignals,
): Ds01ImportedSourceSignalBucket[] {
  return (['PK01', 'PK02', 'PK03'] as const)
    .map((docCode) => ({
      docCode,
      sectionHeadings: structuredOutlineSignals[docCode],
      matrixRows: structuredMatrixSignals[docCode],
    }))
    .filter((bucket) => bucket.sectionHeadings.length > 0 || bucket.matrixRows.length > 0);
}

function deriveSourceHighlights(
  title: string,
  paragraphs: string[],
  structuredOutlineSignals: Ds01StructuredOutlineSignals,
  structuredMatrixSignals: Ds01StructuredMatrixSignals,
): string[] {
  const structuredCandidates = interleaveStructuredSignalsByDocCode(structuredOutlineSignals, structuredMatrixSignals)
    .filter((paragraph) => paragraph !== title && paragraph.length >= 14 && paragraph.length <= 180);
  const highlightCandidates = paragraphs.filter((paragraph) => (
    paragraph !== title
    && paragraph.length >= 24
    && paragraph.length <= 180
    && /(scientific|heritage|history|cultural|module|assembly|cloud kitchen|packaging|shelf|storage|quality|yield|cost|dispatch|validation|process|thermal|anthropology|standardized|sop|สูตร|ประวัติ|วัฒนธรรม|ประกอบ|บรรจุ|เก็บรักษา|ควบคุมคุณภาพ)/i.test(paragraph)
  ));

  const fallbackCandidates = paragraphs.filter((paragraph) => paragraph !== title && paragraph.length >= 24 && paragraph.length <= 180);
  const selected = structuredCandidates.length > 0
    ? [...structuredCandidates, ...(highlightCandidates.length > 0 ? highlightCandidates : fallbackCandidates)]
    : highlightCandidates.length > 0
      ? highlightCandidates
      : fallbackCandidates;

  return takeUnique(selected.map((paragraph) => truncateLine(paragraph)), 4);
}

function deriveOutlineFromCorpus(
  corpus: string,
  title: string,
  docCode: 'PK01' | 'PK02' | 'PK03',
  structuredOutlineSignals: Ds01StructuredOutlineSignals,
  structuredMatrixSignals: Ds01StructuredMatrixSignals,
): string[] {
  const bullets: string[] = [];
  const matrixCueBullets = deriveMatrixCueBullets(docCode, structuredMatrixSignals);

  if (docCode === 'PK01') {
    bullets.push(`Product identity และ intended market ของ ${title}`);
    bullets.push(...structuredOutlineSignals[docCode]);
    bullets.push(...matrixCueBullets);
    if (/(ingredient|formulation|recipe|bom|raw material|specification|วัตถุดิบ|สูตร|ส่วนผสม)/i.test(corpus)) {
      bullets.push('Formulation / ingredient specification');
    }
    if (/(allergen|แพ้|soy|wheat|shellfish|label)/i.test(corpus)) {
      bullets.push('Allergen and raw-material review');
    }
    if (/(yield|portion|cost|gp|pricing|economics|ต้นทุน|portion)/i.test(corpus)) {
      bullets.push('Yield / costing hooks');
    }
    if (/(channel|market|commercial|positioning|intended)/i.test(corpus)) {
      bullets.push('Commercial scope and intended channel');
    }
  }

  if (docCode === 'PK02') {
    bullets.push('Process flow and SOP draft');
    bullets.push(...structuredOutlineSignals[docCode]);
    bullets.push(...matrixCueBullets);
    if (/(thermal|temperature|cook|blanch|braise|boil|steam|reheat|°c|minute|hr|ชั่วโมง|อุณหภูมิ)/i.test(corpus)) {
      bullets.push('Thermal and operating windows');
    }
    if (/(cool|chill|danger zone|core temp|storage transition|cooling)/i.test(corpus)) {
      bullets.push('Cooling path and post-cook handling');
    }
    if (/(ccp|critical control|hazard|monitoring|corrective action|oprp|ความเสี่ยง)/i.test(corpus)) {
      bullets.push('Hazard / CCP candidate matrix');
    }
    if (/(monitor|record|checklist|validation)/i.test(corpus)) {
      bullets.push('Monitoring and validation notes');
    }
  }

  if (docCode === 'PK03') {
    bullets.push('Packaging and label path');
    bullets.push(...structuredOutlineSignals[docCode]);
    bullets.push(...matrixCueBullets);
    if (/(shelf|storage|chilled|frozen|vacuum|retort|ambient|day|days|month|months|hour|hours|เก็บ|วัน|เดือน)/i.test(corpus)) {
      bullets.push('Shelf-life and storage candidate');
    }
    if (/(assembly|dispatch|rider|serve|plating|handoff|ประกอบ|เสิร์ฟ)/i.test(corpus)) {
      bullets.push('Assembly / dispatch model');
    }
    if (/(heritage|history|cultural|anthropology|peranakan|hokkien|tradition|วัฒนธรรม|ประวัติ)/i.test(corpus)) {
      bullets.push('Cultural / market context');
    }
    if (/(cost|gp|pricing|retail|commercial|economics|กำไร|ต้นทุน)/i.test(corpus)) {
      bullets.push('Commercial framing and costing notes');
    }
  }

  return takeUnique(bullets, 5);
}

function scoreRiskyClaimCandidate(paragraph: string): number {
  let score = 0;

  if (isStructuredMatrixCue(paragraph)) {
    score += 3;
  }

  if (/(vacuum|retort|shelf|storage|ambient|chilled|frozen|ccp|critical limit|temperature|thermal|cool|danger zone|day|days|month|months|hour|hours|°c)/i.test(paragraph)) {
    score += 2;
  }

  if (/[0-9]/.test(paragraph)) {
    score += 1;
  }

  return score;
}

function deriveRiskyClaims(paragraphs: string[]): string[] {
  const matches = paragraphs.filter((paragraph) => (
    /(pH|a_w|f0|shelf|storage|vacuum|retort|ambient|chilled|frozen|day|days|month|months|hour|hours|°c|ccp|critical limit|functional food|anti-inflammatory|antioxidant|phytochemical|clinical|safe|safety|shelf life|เก็บ|ปลอดภัย|อุณหภูมิ|วัน|เดือน|ชั่วโมง)/i.test(paragraph)
    && (/[0-9]/.test(paragraph) || /(safe|safety|functional|critical|limit|claim|ปลอดภัย|อ้างอิง)/i.test(paragraph))
  ));

  const prioritizedMatches = [...matches].sort((left, right) => {
    const scoreDifference = scoreRiskyClaimCandidate(right) - scoreRiskyClaimCandidate(left);
    if (scoreDifference !== 0) {
      return scoreDifference;
    }

    return right.length - left.length;
  });

  return takeUnique(prioritizedMatches.map((paragraph) => truncateLine(paragraph)), 8);
}

export function buildDs01SuggestedInputFromText(fileName: string, rawText: string): Ds01ImportedSource {
  const paragraphs = splitParagraphs(rawText);
  if (paragraphs.length === 0) {
    throw new Error('ไม่พบข้อความที่ใช้สร้าง DS-01 scaffold จากไฟล์นี้');
  }

  const title = deriveWorkingTitle(fileName, paragraphs);
  const domainType = deriveDomainType(title, paragraphs);
  const structuredOutlineSignals = deriveStructuredOutlineSignals(paragraphs);
  const structuredMatrixSignals = deriveStructuredMatrixSignals(paragraphs);
  const detectedSignals = buildDetectedSignalBuckets(structuredOutlineSignals, structuredMatrixSignals);
  const previewParagraphs = deriveSourceHighlights(title, paragraphs, structuredOutlineSignals, structuredMatrixSignals);
  const riskyClaims = deriveRiskyClaims(paragraphs);
  const corpus = `${title}\n${paragraphs.join('\n')}`;
  const defaults = createDefaultDs01IntakeInput();

  return {
    fileName,
    sourceType: 'text',
    rawText,
    paragraphCount: paragraphs.length,
    previewParagraphs,
    detectedSignals,
    warnings: [],
    extractionQuality: 'ok',
    recoveryMode: 'ready',
    suggestedInput: {
      ...defaults,
      workingTitle: title,
      domainType,
      sourceLabel: title,
      sourceReference: `Imported from ${fileName}`,
      sourceHighlights: previewParagraphs.join('\n'),
      packageObjective: `เปลี่ยนเอกสาร ${title} ให้เป็น draft knowledge package ที่ review ได้ก่อน promote ไป runtime layer`,
      pk01Outline: deriveOutlineFromCorpus(corpus, title, 'PK01', structuredOutlineSignals, structuredMatrixSignals).join('\n'),
      pk02Outline: deriveOutlineFromCorpus(corpus, title, 'PK02', structuredOutlineSignals, structuredMatrixSignals).join('\n'),
      pk03Outline: deriveOutlineFromCorpus(corpus, title, 'PK03', structuredOutlineSignals, structuredMatrixSignals).join('\n'),
      riskyClaims: riskyClaims.join('\n'),
      runtimeTarget: defaults.runtimeTarget,
    },
  };
}

async function readTextFile(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }

  if (typeof FileReader === 'undefined') {
    throw new Error('เบราว์เซอร์นี้ไม่รองรับการอ่านไฟล์ต้นฉบับ');
  }

  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('ไม่สามารถอ่านไฟล์ต้นฉบับได้'));
    reader.readAsText(file);
  });
}

function buildDs01ImportedSourceShell(options: {
  fileName: string;
  sourceType: Ds01ImportedSource['sourceType'];
  warnings: string[];
  extractionQuality: Ds01ImportExtractionQuality;
  recoveryMode: Ds01ImportedSourceRecoveryMode;
  sourceReference: string;
}): Ds01ImportedSource {
  const defaults = createDefaultDs01IntakeInput();
  const title = deriveWorkingTitle(options.fileName, []);
  const domainType = deriveDomainType(title, [title]);

  return {
    fileName: options.fileName,
    sourceType: options.sourceType,
    rawText: '',
    paragraphCount: 0,
    previewParagraphs: [],
    detectedSignals: [],
    warnings: options.warnings,
    extractionQuality: options.extractionQuality,
    recoveryMode: options.recoveryMode,
    suggestedInput: {
      ...defaults,
      workingTitle: title,
      domainType,
      sourceLabel: title,
      sourceReference: options.sourceReference,
      sourceHighlights: '',
      packageObjective: `เปลี่ยนเอกสาร ${title} ให้เป็น draft knowledge package ที่ review ได้ก่อน promote ไป runtime layer`,
      pk01Outline: '',
      pk02Outline: '',
      pk03Outline: '',
      riskyClaims: '',
      runtimeTarget: defaults.runtimeTarget,
    },
  };
}

function buildPdfOcrRecoverySource(fileName: string): Ds01ImportedSource {
  return buildDs01ImportedSourceShell({
    fileName,
    sourceType: 'pdf',
    warnings: [
      pdfNoTextLayerErrorMessage,
      'เปิด OCR recovery mode แล้ว: วาง OCR / extracted text ใต้ Source Import เพื่อ parse ต่อในหน้าเดียว',
    ],
    extractionQuality: 'low',
    recoveryMode: 'ocr_required',
    sourceReference: `Imported from ${fileName} (OCR recovery pending)`,
  });
}

function buildImageOcrRecoverySource(fileName: string): Ds01ImportedSource {
  return buildDs01ImportedSourceShell({
    fileName,
    sourceType: 'image',
    warnings: [
      imageOcrRecoveryMessage,
      'เปิด OCR recovery mode แล้ว: รัน embedded OCR หรือวาง OCR / extracted text ใต้ Source Import เพื่อ parse ต่อในหน้าเดียว',
    ],
    extractionQuality: 'low',
    recoveryMode: 'ocr_required',
    sourceReference: `Imported from ${fileName} (OCR recovery pending)`,
  });
}

async function extractDocxText(file: File): Promise<{
  rawText: string;
  warnings: string[];
  extractionQuality: Ds01ImportExtractionQuality;
}> {
  const mammothModule = await import('mammoth');
  const mammoth = ((mammothModule as unknown as { default?: MammothLikeModule })?.default
    ?? (mammothModule as unknown as MammothLikeModule));
  const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });

  return {
    rawText: result.value,
    warnings: result.messages.map((message) => message.message).filter((message) => message.length > 0),
    extractionQuality: result.messages.length > 0 ? 'review' : 'ok',
  };
}

function isPdfTextItem(item: PdfJsPageTextContent['items'][number]): item is PdfJsTextItem {
  return typeof item === 'object' && item !== null && 'str' in item && typeof item.str === 'string';
}

async function loadPdfJsDependencies(): Promise<PdfJsDependencyBundle> {
  if (pdfJsDependencyPromise) {
    return pdfJsDependencyPromise;
  }

  pdfJsDependencyPromise = Promise.all([
    import('pdfjs-dist/build/pdf.mjs'),
    import('pdfjs-dist/build/pdf.worker.mjs?url'),
  ]).then(([pdfjsModule, workerUrlModule]) => ({
    pdfjs: pdfjsModule as unknown as PdfJsLikeModule,
    workerUrl: (workerUrlModule as { default: string }).default,
  }));

  return pdfJsDependencyPromise;
}

function derivePdfExtractionAssessment(options: {
  pageCount: number;
  paragraphs: string[];
  rawText: string;
}): Ds01ImportExtractionAssessment {
  const warnings: string[] = [];
  let extractionQuality: Ds01ImportExtractionQuality = 'ok';
  const normalizedText = normalizeWhitespace(options.rawText);
  const averageCharsPerPage = normalizedText.length / Math.max(options.pageCount, 1);
  const shortParagraphCount = options.paragraphs.filter((paragraph) => paragraph.length <= 18).length;
  const shortParagraphRatio = options.paragraphs.length > 0 ? shortParagraphCount / options.paragraphs.length : 0;

  if (options.paragraphs.length <= options.pageCount + 1 || averageCharsPerPage < 80) {
    warnings.push('PDF text layer ค่อนข้างบางกว่าที่คาด ควรตรวจ scaffold เทียบไฟล์ต้นฉบับอีกครั้ง');
    extractionQuality = elevateExtractionQuality(extractionQuality, averageCharsPerPage < 45 ? 'low' : 'review');
  }

  if (options.paragraphs.length >= 4 && shortParagraphRatio >= 0.45) {
    warnings.push('PDF text ถูกแตกเป็น fragment สั้นจำนวนมาก อาจทำให้ section headings หรือ tables เพี้ยนได้');
    extractionQuality = elevateExtractionQuality(extractionQuality, 'review');
  }

  if (/\uFFFD|�/.test(options.rawText)) {
    warnings.push('PDF text layer มี glyph ที่ถอดไม่ได้บางส่วน ควรตรวจตัวสะกดและตัวเลขสำคัญด้วยมือ');
    extractionQuality = elevateExtractionQuality(extractionQuality, shortParagraphRatio >= 0.45 ? 'low' : 'review');
  }

  return {
    warnings: takeUnique(warnings, 3),
    extractionQuality,
  };
}

async function extractPdfText(file: File): Promise<{
  rawText: string;
  warnings: string[];
  extractionQuality: Ds01ImportExtractionQuality;
}> {
  const { pdfjs, workerUrl } = await loadPdfJsDependencies();

  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  }

  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  let document: PdfJsDocumentLike | null = null;

  try {
    document = await loadingTask.promise;
    const extractedPages: string[] = [];

    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const pageLines: string[] = [];
      let activeLine = '';

      for (const item of textContent.items) {
        if (!isPdfTextItem(item)) {
          continue;
        }

        const chunk = normalizeWhitespace(item.str);
        if (chunk.length === 0) {
          continue;
        }

        activeLine = activeLine.length > 0 ? `${activeLine} ${chunk}` : chunk;
        if (item.hasEOL) {
          pageLines.push(activeLine);
          activeLine = '';
        }
      }

      if (activeLine.length > 0) {
        pageLines.push(activeLine);
      }

      if (pageLines.length > 0) {
        extractedPages.push(pageLines.join('\n'));
      }
    }

    const rawText = extractedPages.join('\n\n');
    if (normalizeWhitespace(rawText).length === 0) {
      throw new Error(pdfNoTextLayerErrorMessage);
    }

    const paragraphs = splitParagraphs(rawText);
    const assessment = derivePdfExtractionAssessment({
      pageCount: document.numPages,
      paragraphs,
      rawText,
    });

    return {
      rawText,
      warnings: assessment.warnings,
      extractionQuality: assessment.extractionQuality,
    };
  } finally {
    document?.cleanup?.();
    await document?.destroy?.();
    await loadingTask.destroy?.();
  }
}

export async function importDs01SourceFile(file: File): Promise<Ds01ImportedSource> {
  const extension = file.name.toLowerCase().split('.').pop() ?? '';
  const isImageExtension = supportedImageExtensions.includes(extension);

  if (!['docx', 'pdf', 'txt', 'md', 'text', ...supportedImageExtensions].includes(extension)) {
    throw new Error('รองรับการนำเข้าเฉพาะ DOCX, PDF, PNG, JPG, JPEG, WEBP, TXT, และ Markdown ในรอบนี้');
  }

  const sourceType = extension === 'docx' ? 'docx' : extension === 'pdf' ? 'pdf' : isImageExtension ? 'image' : 'text';

  if (sourceType === 'image') {
    return buildImageOcrRecoverySource(file.name);
  }

  if (sourceType === 'pdf') {
    try {
      const { rawText, warnings, extractionQuality } = await extractPdfText(file);
      const importedSource = buildDs01SuggestedInputFromText(file.name, rawText);

      return {
        ...importedSource,
        sourceType,
        warnings,
        extractionQuality,
        recoveryMode: 'ready',
      };
    } catch (error) {
      if (error instanceof Error && error.message === pdfNoTextLayerErrorMessage) {
        return buildPdfOcrRecoverySource(file.name);
      }

      throw error;
    }
  }

  const { rawText, warnings, extractionQuality } = sourceType === 'docx'
    ? await extractDocxText(file)
    : { rawText: await readTextFile(file), warnings: [], extractionQuality: 'ok' as const };
  const importedSource = buildDs01SuggestedInputFromText(file.name, rawText);

  return {
    ...importedSource,
    sourceType,
    warnings,
    extractionQuality,
    recoveryMode: 'ready',
  };
}