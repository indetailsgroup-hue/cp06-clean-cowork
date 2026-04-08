export type Ds01IntakeDomainType = 'menu_family' | 'protein_line' | 'dessert_line' | 'master_sauce';

export type Ds01IntakeInput = {
  workingTitle: string;
  familyCodeOverride: string;
  versionLabel: string;
  domainType: Ds01IntakeDomainType;
  sourceLabel: string;
  sourceReference: string;
  sourceHighlights: string;
  packageObjective: string;
  pk01Outline: string;
  pk02Outline: string;
  pk03Outline: string;
  riskyClaims: string;
  runtimeTarget: string;
};

export type Ds01IntakeSourceProvenance = {
  sourceFileName: string | null;
  sourceType: 'docx' | 'pdf' | 'image' | 'text' | 'manual';
  intakeMethod: 'file_import' | 'manual_text';
  recoveryFlow: 'direct' | 'ocr_recovery';
  ocrMethod: 'none' | 'pasted_ocr' | 'embedded_ocr';
  extractionQuality: 'ok' | 'review' | 'low' | null;
  ocrPageCount: number | null;
  ocrAverageConfidence: number | null;
  warnings: string[];
  sourceReference: string | null;
};

export type Ds01IntakeDocumentDraft = {
  docCode: 'PK01' | 'PK02' | 'PK03';
  title: string;
  documentType: 'science' | 'process' | 'qa';
  sectionKey: string;
  bullets: string[];
  payload: {
    family_code: string;
    package_version: string;
    doc_code: 'PK01' | 'PK02' | 'PK03';
    document_type: 'science' | 'process' | 'qa';
    projection_scope: 'reference_only';
    title: string;
    sections: Array<{
      section_key: string;
      title: string;
      summary: string;
    }>;
  };
};

export type Ds01IntakeDraftBundle = {
  folderName: string;
  familyCode: string;
  packageVersion: string;
  packageTitle: string;
  domainType: Ds01IntakeDomainType;
  projectionScope: 'reference_only';
  packageStatus: 'ai_draft';
  sourceHighlights: string[];
  riskyClaims: string[];
  packageObjective: string;
  runtimeTarget: string;
  sourceProvenance: Ds01IntakeSourceProvenance | null;
  knowledgePackagePayload: {
    family_code: string;
    domain_type: Ds01IntakeDomainType;
    package_version: string;
    package_title: string;
    projection_scope: 'reference_only';
    package_status: 'ai_draft';
    source_label: string | null;
    source_reference: string | null;
    objective: string;
    open_review: boolean;
  };
  documents: Ds01IntakeDocumentDraft[];
};

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function slugifyAscii(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[^\x00-\x7F]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function splitMultilineList(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter((line) => line.length > 0);
}

function takeUnique(items: string[]): string[] {
  const unique: string[] = [];

  for (const item of items.map((value) => value.trim()).filter((value) => value.length > 0)) {
    if (!unique.includes(item)) {
      unique.push(item);
    }
  }

  return unique;
}

export function buildDs01SourceProvenanceSummary(sourceProvenance: Ds01IntakeSourceProvenance | null): string[] {
  if (!sourceProvenance) {
    return [];
  }

  const parts: string[] = [];

  if (sourceProvenance.sourceFileName) {
    parts.push(`source ${sourceProvenance.sourceFileName}`);
  } else if (sourceProvenance.sourceType === 'manual') {
    parts.push('manual text');
  }

  if (sourceProvenance.sourceType !== 'manual') {
    parts.push(sourceProvenance.sourceType);
  }

  if (sourceProvenance.ocrMethod === 'embedded_ocr') {
    parts.push(
      sourceProvenance.ocrAverageConfidence !== null
        ? `embedded OCR ${sourceProvenance.ocrAverageConfidence}%`
        : 'embedded OCR',
    );
  } else if (sourceProvenance.ocrMethod === 'pasted_ocr') {
    parts.push('pasted OCR');
  } else if (sourceProvenance.intakeMethod === 'manual_text') {
    parts.push('manual paste');
  } else {
    parts.push('direct import');
  }

  if (sourceProvenance.extractionQuality) {
    parts.push(`quality ${sourceProvenance.extractionQuality}`);
  }

  return takeUnique(parts);
}

function toCodeStem(input: Ds01IntakeInput): string {
  const candidates = [
    input.familyCodeOverride,
    input.workingTitle,
    input.sourceLabel,
    input.sourceReference,
  ];

  for (const candidate of candidates) {
    const slug = slugifyAscii(candidate);
    if (slug) {
      return slug;
    }
  }

  return 'draft-menu';
}

function normalizeFamilyCode(input: Ds01IntakeInput): string {
  const override = normalizeWhitespace(input.familyCodeOverride).toUpperCase();
  if (override) {
    return override.startsWith('PF-') ? override : `PF-${override}`;
  }

  return `PF-${toCodeStem(input).toUpperCase().replace(/-/g, '-')}`;
}

function normalizeVersionLabel(value: string): string {
  const normalized = normalizeWhitespace(value).replace(/[^A-Za-z0-9.-]/g, '').toUpperCase();
  return normalized || '2026.04-R1';
}

function buildPackageVersion(familyCode: string, versionLabel: string): string {
  const familyStem = familyCode.replace(/^PF-/, '');
  return `KP-${familyStem}-${versionLabel}`;
}

function buildDefaultBullets(docCode: 'PK01' | 'PK02' | 'PK03', workingTitle: string): string[] {
  switch (docCode) {
    case 'PK01':
      return [
        `Product identity และ intended channel ของ ${workingTitle}`,
        'Formulation / BOM draft และ allergen disclosure',
        'Commercial scope, yield hooks, และ evidence gap ที่ยังต้องเติม',
      ];
    case 'PK02':
      return [
        'Process flow, thermal path, cooling path, และ monitoring draft',
        'Hazard / CCP candidate matrix พร้อม corrective action candidate',
        'Operating windows ที่ยังต้อง validate ก่อน promote',
      ];
    case 'PK03':
      return [
        'Packaging path, shelf-life candidate, และ label draft',
        'Cultural context, positioning, และ branch assembly context',
        'Review notes สำหรับ claim เสี่ยงก่อน runtime promotion',
      ];
  }
}

function buildDocumentDraft(
  bundle: Pick<Ds01IntakeDraftBundle, 'familyCode' | 'packageVersion'>,
  workingTitle: string,
  docCode: 'PK01' | 'PK02' | 'PK03',
  outlineText: string,
): Ds01IntakeDocumentDraft {
  const bullets = splitMultilineList(outlineText);
  const resolvedBullets = bullets.length > 0 ? bullets : buildDefaultBullets(docCode, workingTitle);
  const title = docCode === 'PK01'
    ? `${workingTitle} Product / Formulation Draft`
    : docCode === 'PK02'
      ? `${workingTitle} Process / Validation Draft`
      : `${workingTitle} Packaging / Context Draft`;
  const documentType = docCode === 'PK01' ? 'science' : docCode === 'PK02' ? 'process' : 'qa';
  const sectionKey = docCode === 'PK01' ? 'product_formulation' : docCode === 'PK02' ? 'process_validation' : 'packaging_context';

  return {
    docCode,
    title,
    documentType,
    sectionKey,
    bullets: resolvedBullets,
    payload: {
      family_code: bundle.familyCode,
      package_version: bundle.packageVersion,
      doc_code: docCode,
      document_type: documentType,
      projection_scope: 'reference_only',
      title,
      sections: resolvedBullets.map((bullet, index) => ({
        section_key: `${sectionKey}_${index + 1}`,
        title: bullet,
        summary: `${bullet} (draft section)` ,
      })),
    },
  };
}

export function createDefaultDs01IntakeInput(): Ds01IntakeInput {
  return {
    workingTitle: 'New DS-01 Menu Intake',
    familyCodeOverride: '',
    versionLabel: '2026.04-R1',
    domainType: 'menu_family',
    sourceLabel: '',
    sourceReference: '',
    sourceHighlights: '',
    packageObjective: 'เปลี่ยนเอกสารเมนูเชิงลึกให้เป็น draft knowledge package ที่ review ได้ก่อน promote ไป runtime layer',
    pk01Outline: '',
    pk02Outline: '',
    pk03Outline: '',
    riskyClaims: '',
    runtimeTarget: 'reference_only ก่อน แล้วค่อย review เพื่อพิจารณา runtime_manual หรือ guarded_master_data_change ภายหลัง',
  };
}

export function buildDs01IntakeDraftBundle(
  input: Ds01IntakeInput,
  options: {
    sourceProvenance?: Ds01IntakeSourceProvenance | null;
  } = {},
): Ds01IntakeDraftBundle {
  const workingTitle = normalizeWhitespace(input.workingTitle) || 'New DS-01 Menu Intake';
  const familyCode = normalizeFamilyCode(input);
  const versionLabel = normalizeVersionLabel(input.versionLabel);
  const packageVersion = buildPackageVersion(familyCode, versionLabel);
  const packageTitle = `${workingTitle} Draft Knowledge Package`;
  const sourceHighlights = splitMultilineList(input.sourceHighlights);
  const riskyClaims = splitMultilineList(input.riskyClaims);
  const packageObjective = normalizeWhitespace(input.packageObjective)
    || 'เปลี่ยนเอกสารเมนูเชิงลึกให้เป็น draft knowledge package ที่ review ได้ก่อน promote ไป runtime layer';
  const runtimeTarget = normalizeWhitespace(input.runtimeTarget)
    || 'reference_only ก่อน แล้วค่อย review เพื่อพิจารณา runtime_manual หรือ guarded_master_data_change ภายหลัง';
  const folderName = toCodeStem(input);
  const resolvedSourceReference = normalizeWhitespace(input.sourceReference) || options.sourceProvenance?.sourceReference || null;
  const sourceProvenance = options.sourceProvenance
    ? {
      ...options.sourceProvenance,
      warnings: takeUnique(options.sourceProvenance.warnings),
      sourceReference: resolvedSourceReference,
    }
    : null;
  const baseBundle = {
    familyCode,
    packageVersion,
  };

  const documents: Ds01IntakeDocumentDraft[] = [
    buildDocumentDraft(baseBundle, workingTitle, 'PK01', input.pk01Outline),
    buildDocumentDraft(baseBundle, workingTitle, 'PK02', input.pk02Outline),
    buildDocumentDraft(baseBundle, workingTitle, 'PK03', input.pk03Outline),
  ];

  return {
    folderName,
    familyCode,
    packageVersion,
    packageTitle,
    domainType: input.domainType,
    projectionScope: 'reference_only',
    packageStatus: 'ai_draft',
    sourceHighlights,
    riskyClaims,
    packageObjective,
    runtimeTarget,
    sourceProvenance,
    knowledgePackagePayload: {
      family_code: familyCode,
      domain_type: input.domainType,
      package_version: packageVersion,
      package_title: packageTitle,
      projection_scope: 'reference_only',
      package_status: 'ai_draft',
      source_label: normalizeWhitespace(input.sourceLabel) || null,
      source_reference: resolvedSourceReference,
      objective: packageObjective,
      open_review: true,
    },
    documents,
  };
}

export function buildDs01IntakeExportJson(bundle: Ds01IntakeDraftBundle) {
  return {
    schemaVersion: 1,
    type: 'ds01_intake_scaffold',
    packageShell: {
      family_code: bundle.familyCode,
      package_version: bundle.packageVersion,
      package_title: bundle.packageTitle,
      domain_type: bundle.domainType,
      projection_scope: bundle.projectionScope,
      package_status: bundle.packageStatus,
      folder_name: bundle.folderName,
      objective: bundle.packageObjective,
      runtime_target_after_review: bundle.runtimeTarget,
      source_highlights: bundle.sourceHighlights,
      risky_claims: bundle.riskyClaims,
      source_provenance: bundle.sourceProvenance,
    },
    sourceProvenance: bundle.sourceProvenance,
    knowledgePackagePayload: bundle.knowledgePackagePayload,
    knowledgeDocumentPayloads: bundle.documents.map((document) => document.payload),
  };
}

export function buildDs01IntakeExportMarkdown(bundle: Ds01IntakeDraftBundle): string {
  const sourceProvenanceSummary = buildDs01SourceProvenanceSummary(bundle.sourceProvenance);
  const sourceHighlightLines = bundle.sourceHighlights.length > 0
    ? bundle.sourceHighlights.map((item) => `- ${item}`).join('\n')
    : '- ยังไม่ได้ใส่ source highlights ในรอบนี้';
  const sourceProvenanceLines = bundle.sourceProvenance
    ? [
      `- summary: ${sourceProvenanceSummary.length > 0 ? sourceProvenanceSummary.join(' | ') : 'n/a'}`,
      bundle.sourceProvenance.sourceReference ? `- source_reference: ${bundle.sourceProvenance.sourceReference}` : null,
      bundle.sourceProvenance.warnings.length > 0 ? `- warnings: ${bundle.sourceProvenance.warnings.length}` : null,
    ].filter((line): line is string => Boolean(line)).join('\n')
    : '- ไม่มี structured provenance ในรอบนี้';
  const riskyClaimLines = bundle.riskyClaims.length > 0
    ? bundle.riskyClaims.map((item) => `- ${item}`).join('\n')
    : '- ยังไม่ได้ระบุ risky claims ในรอบนี้';
  const documentSections = bundle.documents
    .map((document) => [
      `## ${document.docCode}: ${document.title}`,
      '',
      `- document_type: ${document.documentType}`,
      `- projection_scope: ${bundle.projectionScope}`,
      '',
      ...document.bullets.map((bullet) => `- ${bullet}`),
    ].join('\n'))
    .join('\n\n');

  return [
    `# DS-01 Intake Scaffold: ${bundle.packageTitle}`,
    '',
    '## Package Shell',
    '',
    `- family_code: ${bundle.familyCode}`,
    `- package_version: ${bundle.packageVersion}`,
    `- domain_type: ${bundle.domainType}`,
    `- projection_scope: ${bundle.projectionScope}`,
    `- package_status: ${bundle.packageStatus}`,
    `- folder_name: ${bundle.folderName}`,
    '',
    '## Objective',
    '',
    bundle.packageObjective,
    '',
    '## Source Highlights',
    '',
    sourceHighlightLines,
    '',
    '## Source Provenance',
    '',
    sourceProvenanceLines,
    '',
    '## Suggested Documents',
    '',
    documentSections,
    '',
    '## Risky Claims To Review',
    '',
    riskyClaimLines,
    '',
    '## Runtime Target After Review',
    '',
    bundle.runtimeTarget,
  ].join('\n');
}