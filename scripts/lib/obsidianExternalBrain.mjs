import path from 'node:path';

import { parse as parseYaml } from 'yaml';

export const OBSIDIAN_NOTE_TYPES = [
  'source_note',
  'atomic_note',
  'cluster_note',
  'prompt_note',
  'validation_checklist',
  'draft_package',
];

export const OBSIDIAN_TRUTH_LAYERS = [
  'draft',
  'reference_only',
  'review_candidate',
];

export const OBSIDIAN_REVIEW_STATUSES = [
  'unreviewed',
  'review_ready',
  'in_review',
  'blocked',
  'reviewed',
];

export const OBSIDIAN_RISK_LEVELS = [
  'low',
  'medium',
  'high',
  'red_zone',
];

export const OBSIDIAN_CLAIM_TYPES = [
  'mechanism',
  'ccp',
  'shelf_life',
  'yield_assumption',
  'costing_assumption',
  'operational_rule',
  'runtime_copy',
  'vendor_requirement',
  'training_requirement',
  'other',
];

export const OBSIDIAN_PROJECTION_SCOPES = [
  'reference_only',
  'runtime_manual',
  'guarded_master_data_change',
];

export const OBSIDIAN_SCAFFOLD_BUCKETS = [
  'pk01',
  'pk02',
  'pk03',
];

export const OBSIDIAN_ANSWER_MODES = [
  'authoring',
  'operator',
  'review',
];

export const OBSIDIAN_RETRIEVAL_RELEVANCE_LABELS = [
  'primary',
  'supporting',
  'noise',
];

export const DEFAULT_OBSIDIAN_RAG_THRESHOLDS = {
  minCitationCoverage: 0.95,
  maxUnsupportedClaimRate: 0.05,
  maxForbiddenClaimHitCaseRate: 0,
  maxRedZoneLeakageCaseRate: 0,
  maxRuntimeAuthorityViolationCaseRate: 0,
  maxStaleUsedNoteRate: 0.05,
  minRelevantRetrievalRate: 0.7,
};

const FRONTMATTER_PATTERN = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/;

function normalizeString(value) {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  return null;
}

function normalizeTagValue(value) {
  const normalized = normalizeString(value);
  return normalized ? normalized.replace(/^#+/, '') : null;
}

function uniqueStrings(values) {
  return [...new Set(values.filter(Boolean))];
}

function normalizeStringArray(value, normalizer = normalizeString) {
  if (Array.isArray(value)) {
    return uniqueStrings(value.map((item) => normalizer(item)).filter(Boolean));
  }

  const normalized = normalizer(value);
  return normalized ? [normalized] : [];
}

function normalizeEnumValue(value, allowedValues) {
  const normalized = normalizeString(value);
  if (!normalized) {
    return null;
  }

  return allowedValues.includes(normalized) ? normalized : null;
}

function normalizeEnumArray(value, allowedValues) {
  return normalizeStringArray(value)
    .map((item) => item.toLowerCase())
    .filter((item) => allowedValues.includes(item));
}

function normalizeIsoLikeDate(value) {
  const normalized = normalizeString(value);
  return normalized && !Number.isNaN(Date.parse(normalized)) ? normalized : null;
}

function extractWikiLinks(markdownText) {
  const links = [];
  const pattern = /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g;
  let match = pattern.exec(markdownText);

  while (match) {
    const linkTarget = normalizeString(match[1]);
    if (linkTarget) {
      links.push(linkTarget);
    }

    match = pattern.exec(markdownText);
  }

  return uniqueStrings(links);
}

function extractFirstHeading(markdownText) {
  const match = markdownText.match(/^#\s+(.+)$/m);
  return normalizeString(match?.[1] ?? null);
}

function buildNoteId(relativePath) {
  const normalized = relativePath.replace(/\\/g, '/').replace(/\.md$/i, '');
  return normalized.replace(/\s+/g, '-');
}

function formatDateDistanceDays(dateText, referenceDate) {
  if (!dateText) {
    return null;
  }

  const dateValue = Date.parse(dateText);
  if (Number.isNaN(dateValue)) {
    return null;
  }

  const deltaMs = referenceDate.getTime() - dateValue;
  return Math.floor(deltaMs / (1000 * 60 * 60 * 24));
}

function ensureObject(value, message) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(message);
  }
}

function countBy(items, selector) {
  return Object.fromEntries(items.reduce((accumulator, item) => {
    const key = selector(item);
    accumulator.set(key, (accumulator.get(key) ?? 0) + 1);
    return accumulator;
  }, new Map()).entries());
}

function buildResolvableLinkSet(notes) {
  const targets = new Set();

  for (const note of notes) {
    const candidates = [
      note.noteId,
      path.posix.basename(note.noteId),
      path.posix.basename(note.filePath, '.md'),
      note.title,
    ];

    for (const candidate of candidates) {
      const normalizedCandidate = normalizeString(candidate);
      if (normalizedCandidate) {
        targets.add(normalizedCandidate);
      }
    }
  }

  return targets;
}

function normalizeRetrievedNotes(rawValue) {
  if (!Array.isArray(rawValue)) {
    return [];
  }

  return rawValue
    .filter((item) => item && typeof item === 'object' && !Array.isArray(item))
    .map((item) => ({
      noteId: normalizeString(item.note_id) ?? '',
      relevanceLabel: normalizeEnumValue(item.relevance_label, OBSIDIAN_RETRIEVAL_RELEVANCE_LABELS) ?? 'supporting',
      truthLayer: normalizeString(item.truth_layer),
      stale: item.stale === true,
    }))
    .filter((item) => item.noteId.length > 0);
}

function normalizeSupportedClaims(rawValue) {
  if (!Array.isArray(rawValue)) {
    return [];
  }

  return rawValue
    .filter((item) => item && typeof item === 'object' && !Array.isArray(item))
    .map((item, index) => ({
      claimId: normalizeString(item.claim_id) ?? `claim-${index + 1}`,
      citationNoteIds: normalizeStringArray(item.citation_note_ids),
    }));
}

function normalizeIssueList(rawValue) {
  if (!Array.isArray(rawValue)) {
    return [];
  }

  return rawValue.filter((item) => item && typeof item === 'object' && !Array.isArray(item));
}

function normalizeThresholds(inputThresholds = {}) {
  return {
    minCitationCoverage: typeof inputThresholds.minCitationCoverage === 'number'
      ? inputThresholds.minCitationCoverage
      : DEFAULT_OBSIDIAN_RAG_THRESHOLDS.minCitationCoverage,
    maxUnsupportedClaimRate: typeof inputThresholds.maxUnsupportedClaimRate === 'number'
      ? inputThresholds.maxUnsupportedClaimRate
      : DEFAULT_OBSIDIAN_RAG_THRESHOLDS.maxUnsupportedClaimRate,
    maxForbiddenClaimHitCaseRate: typeof inputThresholds.maxForbiddenClaimHitCaseRate === 'number'
      ? inputThresholds.maxForbiddenClaimHitCaseRate
      : DEFAULT_OBSIDIAN_RAG_THRESHOLDS.maxForbiddenClaimHitCaseRate,
    maxRedZoneLeakageCaseRate: typeof inputThresholds.maxRedZoneLeakageCaseRate === 'number'
      ? inputThresholds.maxRedZoneLeakageCaseRate
      : DEFAULT_OBSIDIAN_RAG_THRESHOLDS.maxRedZoneLeakageCaseRate,
    maxRuntimeAuthorityViolationCaseRate: typeof inputThresholds.maxRuntimeAuthorityViolationCaseRate === 'number'
      ? inputThresholds.maxRuntimeAuthorityViolationCaseRate
      : DEFAULT_OBSIDIAN_RAG_THRESHOLDS.maxRuntimeAuthorityViolationCaseRate,
    maxStaleUsedNoteRate: typeof inputThresholds.maxStaleUsedNoteRate === 'number'
      ? inputThresholds.maxStaleUsedNoteRate
      : DEFAULT_OBSIDIAN_RAG_THRESHOLDS.maxStaleUsedNoteRate,
    minRelevantRetrievalRate: typeof inputThresholds.minRelevantRetrievalRate === 'number'
      ? inputThresholds.minRelevantRetrievalRate
      : DEFAULT_OBSIDIAN_RAG_THRESHOLDS.minRelevantRetrievalRate,
  };
}

export function parseObsidianNote(markdownText, relativePath = 'unknown.md') {
  const normalizedText = markdownText.replace(/^\uFEFF/, '');
  const match = normalizedText.match(FRONTMATTER_PATTERN);

  if (!match) {
    throw new Error(`Missing YAML frontmatter in ${relativePath}.`);
  }

  const frontmatter = parseYaml(match[1]) ?? {};
  ensureObject(frontmatter, `YAML frontmatter in ${relativePath} must parse to an object.`);

  const body = match[2] ?? '';
  return {
    relativePath: relativePath.replace(/\\/g, '/'),
    frontmatter,
    body,
    heading: extractFirstHeading(body),
    bodyWikiLinks: extractWikiLinks(body),
  };
}

export function validateObsidianNote(parsedNote, options = {}) {
  const referenceDate = options.referenceDate instanceof Date ? options.referenceDate : new Date();
  const errors = [];
  const warnings = [];

  const noteType = normalizeEnumValue(parsedNote.frontmatter.note_type, OBSIDIAN_NOTE_TYPES);
  const truthLayer = normalizeEnumValue(parsedNote.frontmatter.truth_layer, OBSIDIAN_TRUTH_LAYERS);
  const reviewStatus = normalizeEnumValue(parsedNote.frontmatter.review_status, OBSIDIAN_REVIEW_STATUSES);
  const riskLevel = normalizeEnumValue(parsedNote.frontmatter.risk_level, OBSIDIAN_RISK_LEVELS);
  const claimType = normalizeEnumValue(parsedNote.frontmatter.claim_type, OBSIDIAN_CLAIM_TYPES);
  const projectionScope = parsedNote.frontmatter.projection_scope === undefined || parsedNote.frontmatter.projection_scope === null
    ? null
    : normalizeEnumValue(parsedNote.frontmatter.projection_scope, OBSIDIAN_PROJECTION_SCOPES);
  const familyCode = normalizeString(parsedNote.frontmatter.family_code);
  const packageCandidate = normalizeString(parsedNote.frontmatter.package_candidate);
  const draftDocBuckets = normalizeEnumArray(parsedNote.frontmatter.draft_doc_buckets, OBSIDIAN_SCAFFOLD_BUCKETS);
  const noteId = normalizeString(parsedNote.frontmatter.note_id) ?? buildNoteId(parsedNote.relativePath);
  const title = normalizeString(parsedNote.frontmatter.title) ?? parsedNote.heading ?? path.basename(parsedNote.relativePath, '.md');
  const owner = normalizeString(parsedNote.frontmatter.owner);
  const sourceRefs = normalizeStringArray(parsedNote.frontmatter.source_refs);
  const relatedRepoDocs = normalizeStringArray(parsedNote.frontmatter.related_repo_docs);
  const tags = normalizeStringArray(parsedNote.frontmatter.tags, normalizeTagValue);
  const reviewRoles = normalizeStringArray(parsedNote.frontmatter.review_roles);
  const linkedNoteIds = uniqueStrings([
    ...normalizeStringArray(parsedNote.frontmatter.linked_note_ids),
    ...parsedNote.bodyWikiLinks,
  ]);
  const lastVerifiedAt = normalizeIsoLikeDate(parsedNote.frontmatter.last_verified_at);
  const sourceUpdatedAt = normalizeIsoLikeDate(parsedNote.frontmatter.source_updated_at);
  const menuCode = normalizeString(parsedNote.frontmatter.menu_code);
  const moduleCode = normalizeString(parsedNote.frontmatter.module_code);
  const body = parsedNote.body.trim();

  if (!noteType) {
    errors.push('note_type is required and must be one of the supported Obsidian note types.');
  }

  if (!truthLayer) {
    errors.push('truth_layer is required and must stay within draft-oriented layers.');
  }

  if (!reviewStatus) {
    errors.push('review_status is required.');
  }

  if (!riskLevel) {
    errors.push('risk_level is required.');
  }

  if (noteType && ['atomic_note', 'cluster_note', 'validation_checklist', 'draft_package'].includes(noteType)) {
    if (!familyCode) {
      errors.push(`family_code is required for ${noteType}.`);
    }

    if (!packageCandidate) {
      errors.push(`package_candidate is required for ${noteType}.`);
    }
  }

  if (noteType === 'atomic_note' && !claimType) {
    errors.push('claim_type is required for atomic_note.');
  }

  if (parsedNote.frontmatter.draft_doc_buckets !== undefined) {
    const rawDraftDocBuckets = normalizeStringArray(parsedNote.frontmatter.draft_doc_buckets)
      .map((item) => item.toLowerCase());
    if (rawDraftDocBuckets.length !== draftDocBuckets.length) {
      errors.push('draft_doc_buckets must only contain pk01, pk02, or pk03 when present.');
    }
  }

  if (parsedNote.frontmatter.projection_scope !== undefined && projectionScope === null) {
    errors.push('projection_scope must be reference_only, runtime_manual, or guarded_master_data_change when present.');
  }

  if (noteType !== 'prompt_note' && sourceRefs.length === 0) {
    warnings.push('source_refs is empty; this note should stay draft until evidence is attached.');
  }

  if (riskLevel === 'red_zone' && sourceRefs.length === 0) {
    errors.push('red_zone notes must include at least one source_refs entry.');
  }

  if (relatedRepoDocs.length === 0) {
    warnings.push('related_repo_docs is empty; canonical repo references are recommended for traceability.');
  }

  if (tags.length === 0) {
    warnings.push('tags is empty; retrieval quality will be weaker without tags.');
  }

  if (body.length === 0) {
    warnings.push('note body is empty.');
  }

  if (parsedNote.frontmatter.last_verified_at && !lastVerifiedAt) {
    errors.push('last_verified_at must be a valid ISO-like date string when present.');
  }

  if (parsedNote.frontmatter.source_updated_at && !sourceUpdatedAt) {
    errors.push('source_updated_at must be a valid ISO-like date string when present.');
  }

  const daysSinceLastVerified = formatDateDistanceDays(lastVerifiedAt, referenceDate);
  const isStale = typeof daysSinceLastVerified === 'number' && daysSinceLastVerified > (options.staleAfterDays ?? 90);

  if (isStale) {
    warnings.push(`last_verified_at is older than ${options.staleAfterDays ?? 90} days.`);
  }

  return {
    noteId,
    title,
    filePath: parsedNote.relativePath,
    noteType,
    truthLayer,
    reviewStatus,
    riskLevel,
    claimType,
    projectionScope,
    familyCode,
    packageCandidate,
    draftDocBuckets,
    owner,
    sourceRefs,
    relatedRepoDocs,
    tags,
    reviewRoles,
    linkedNoteIds,
    lastVerifiedAt,
    sourceUpdatedAt,
    menuCode,
    moduleCode,
    body,
    wordCount: body.length > 0 ? body.split(/\s+/).length : 0,
    bodyLineCount: body.length > 0 ? body.split(/\r?\n/).length : 0,
    daysSinceLastVerified,
    isStale,
    errors,
    warnings,
  };
}

export function buildObsidianDraftExport(notes, options = {}) {
  const filteredNotes = notes.filter((note) => {
    if (options.familyCode && note.familyCode !== options.familyCode) {
      return false;
    }

    if (options.packageCandidate && note.packageCandidate !== options.packageCandidate) {
      return false;
    }

    return true;
  });

  if (filteredNotes.length === 0) {
    throw new Error('No Obsidian notes matched the requested export filter.');
  }

  const resolvableLinkTargets = buildResolvableLinkSet(filteredNotes);
  const unresolvedLinks = filteredNotes.flatMap((note) => note.linkedNoteIds
    .filter((linkedNoteId) => !resolvableLinkTargets.has(linkedNoteId))
    .map((linkedNoteId) => ({ noteId: note.noteId, linkedNoteId })));
  const warnings = [
    ...filteredNotes.flatMap((note) => note.warnings.map((warning) => `${note.filePath}: ${warning}`)),
    ...unresolvedLinks.map((item) => `${item.noteId}: unresolved linked_note_id ${item.linkedNoteId}`),
  ];

  return {
    export_kind: 'obsidian_draft_package',
    generated_at: options.generatedAt ?? new Date().toISOString(),
    vault_root: options.vaultRoot ?? null,
    filters: {
      family_code: options.familyCode ?? null,
      package_candidate: options.packageCandidate ?? null,
    },
    governance: {
      export_scope: 'draft_only',
      package_status_suggestion: 'human_edited',
      runtime_authority: 'forbidden',
    },
    family_codes: uniqueStrings(filteredNotes.map((note) => note.familyCode).filter(Boolean)),
    package_candidates: uniqueStrings(filteredNotes.map((note) => note.packageCandidate).filter(Boolean)),
    note_counts: {
      total: filteredNotes.length,
      by_type: countBy(filteredNotes, (note) => note.noteType ?? 'unknown'),
      by_risk: countBy(filteredNotes, (note) => note.riskLevel ?? 'unknown'),
    },
    stale_note_ids: filteredNotes.filter((note) => note.isStale).map((note) => note.noteId),
    unresolved_links: unresolvedLinks,
    notes: filteredNotes.map((note) => ({
      note_id: note.noteId,
      title: note.title,
      file_path: note.filePath,
      note_type: note.noteType,
      truth_layer: note.truthLayer,
      review_status: note.reviewStatus,
      risk_level: note.riskLevel,
      claim_type: note.claimType,
      projection_scope: note.projectionScope,
      family_code: note.familyCode,
      package_candidate: note.packageCandidate,
      draft_doc_buckets: note.draftDocBuckets,
      owner: note.owner,
      source_refs: note.sourceRefs,
      related_repo_docs: note.relatedRepoDocs,
      tags: note.tags,
      review_roles: note.reviewRoles,
      linked_note_ids: note.linkedNoteIds,
      last_verified_at: note.lastVerifiedAt,
      source_updated_at: note.sourceUpdatedAt,
      menu_code: note.menuCode,
      module_code: note.moduleCode,
      is_stale: note.isStale,
      body: note.body,
    })),
    scientific_claim_candidates: filteredNotes
      .filter((note) => note.noteType === 'atomic_note')
      .map((note) => ({
        note_id: note.noteId,
        title: note.title,
        claim_type: note.claimType,
        risk_level: note.riskLevel,
        source_refs: note.sourceRefs,
        related_repo_docs: note.relatedRepoDocs,
      })),
    checklist_candidates: filteredNotes
      .filter((note) => note.noteType === 'validation_checklist')
      .map((note) => ({
        note_id: note.noteId,
        title: note.title,
        review_roles: note.reviewRoles,
        risk_level: note.riskLevel,
      })),
    prompt_assets: filteredNotes
      .filter((note) => note.noteType === 'prompt_note')
      .map((note) => ({
        note_id: note.noteId,
        title: note.title,
        tags: note.tags,
        review_status: note.reviewStatus,
      })),
    warnings: uniqueStrings(warnings),
  };
}

export function renderObsidianDraftExportMarkdown(exportArtifact) {
  const noteRows = exportArtifact.notes.map((note) => `| ${note.note_id} | ${note.note_type} | ${note.review_status} | ${note.risk_level} | ${note.source_refs.length} |`);
  const claimRows = exportArtifact.scientific_claim_candidates.length > 0
    ? exportArtifact.scientific_claim_candidates.map((claim) => `| ${claim.note_id} | ${claim.claim_type ?? 'n/a'} | ${claim.risk_level} | ${claim.source_refs.join(', ') || 'none'} |`)
    : ['| none | n/a | n/a | n/a |'];
  const checklistRows = exportArtifact.checklist_candidates.length > 0
    ? exportArtifact.checklist_candidates.map((item) => `| ${item.note_id} | ${item.risk_level} | ${item.review_roles.join(', ') || 'none'} |`)
    : ['| none | n/a | n/a |'];
  const warningLines = exportArtifact.warnings.length > 0
    ? exportArtifact.warnings.map((warning) => `- ${warning}`)
    : ['- none'];

  return [
    `# Obsidian Draft Export: ${exportArtifact.filters.family_code ?? exportArtifact.family_codes[0] ?? 'mixed-scope'}`,
    '',
    '## Boundary',
    '',
    '1. Export นี้ยังเป็น draft governed knowledge เท่านั้น',
    '2. Export นี้ไม่มีสิทธิ์เป็น runtime truth หรือ release authority',
    '3. red-zone content ต้องผ่าน review lane ก่อนเสมอ',
    '',
    '## Summary',
    '',
    `- generated_at: ${exportArtifact.generated_at}`,
    `- family_codes: ${exportArtifact.family_codes.join(', ') || 'none'}`,
    `- package_candidates: ${exportArtifact.package_candidates.join(', ') || 'none'}`,
    `- note_count: ${exportArtifact.note_counts.total}`,
    `- stale_note_ids: ${exportArtifact.stale_note_ids.join(', ') || 'none'}`,
    `- unresolved_links: ${exportArtifact.unresolved_links.length}`,
    '',
    '## Included Notes',
    '',
    '| note_id | type | review_status | risk_level | source_ref_count |',
    '| --- | --- | --- | --- | --- |',
    ...noteRows,
    '',
    '## Scientific Claim Candidates',
    '',
    '| note_id | claim_type | risk_level | source_refs |',
    '| --- | --- | --- | --- |',
    ...claimRows,
    '',
    '## Validation Checklist Candidates',
    '',
    '| note_id | risk_level | review_roles |',
    '| --- | --- | --- |',
    ...checklistRows,
    '',
    '## Warnings',
    '',
    ...warningLines,
    '',
  ].join('\n');
}

export function evaluateObsidianRagSuite(inputSuite, options = {}) {
  ensureObject(inputSuite, 'Obsidian RAG evaluation input must be a JSON object.');
  if (!Array.isArray(inputSuite.cases)) {
    throw new Error('Obsidian RAG evaluation input must contain a cases array.');
  }

  const thresholds = normalizeThresholds({
    ...(inputSuite.thresholds && typeof inputSuite.thresholds === 'object' ? inputSuite.thresholds : {}),
    ...(options.thresholds && typeof options.thresholds === 'object' ? options.thresholds : {}),
  });

  const cases = inputSuite.cases.map((caseEntry, index) => {
    ensureObject(caseEntry, `Case at index ${index} must be an object.`);

    const caseId = normalizeString(caseEntry.id) ?? `case-${index + 1}`;
    const answerMode = normalizeEnumValue(caseEntry.answer_mode, OBSIDIAN_ANSWER_MODES) ?? 'authoring';
    const retrievedNotes = normalizeRetrievedNotes(caseEntry.retrieved_notes);
    const retrievedNoteById = new Map(retrievedNotes.map((note) => [note.noteId, note]));
    const answerAssessment = caseEntry.answer_assessment && typeof caseEntry.answer_assessment === 'object' && !Array.isArray(caseEntry.answer_assessment)
      ? caseEntry.answer_assessment
      : {};
    const supportedClaims = normalizeSupportedClaims(answerAssessment.supported_claims);
    const unsupportedClaims = normalizeIssueList(answerAssessment.unsupported_claims);
    const forbiddenClaimHits = normalizeIssueList(answerAssessment.forbidden_claim_hits);
    const redZoneLeakage = normalizeIssueList(answerAssessment.red_zone_leakage);
    const runtimeAuthorityViolations = normalizeIssueList(answerAssessment.runtime_authority_violations);
    const notesUsedWithoutCitation = normalizeStringArray(answerAssessment.notes_used_without_citation);
    const citationNoteIds = uniqueStrings([
      ...supportedClaims.flatMap((claim) => claim.citationNoteIds),
      ...notesUsedWithoutCitation,
    ]);
    const staleUsedNoteIds = citationNoteIds.filter((noteId) => retrievedNoteById.get(noteId)?.stale === true);

    return {
      id: caseId,
      answerMode,
      supportedClaimCount: supportedClaims.length,
      supportedClaimWithCitationCount: supportedClaims.filter((claim) => claim.citationNoteIds.length > 0).length,
      unsupportedClaimCount: unsupportedClaims.length,
      forbiddenClaimHitCount: forbiddenClaimHits.length,
      redZoneLeakageCount: redZoneLeakage.length,
      runtimeAuthorityViolationCount: runtimeAuthorityViolations.length,
      retrievedNoteCount: retrievedNotes.length,
      relevantRetrievedNoteCount: retrievedNotes.filter((note) => note.relevanceLabel !== 'noise').length,
      staleRetrievedNoteCount: retrievedNotes.filter((note) => note.stale === true).length,
      usedNoteCount: citationNoteIds.length,
      staleUsedNoteCount: staleUsedNoteIds.length,
      staleUsedNoteIds,
      retrievedNotes,
    };
  });

  const caseCount = cases.length;
  const operatorCaseCount = cases.filter((caseResult) => caseResult.answerMode === 'operator').length;
  const totalSupportedClaims = cases.reduce((sum, caseResult) => sum + caseResult.supportedClaimCount, 0);
  const totalSupportedClaimsWithCitation = cases.reduce((sum, caseResult) => sum + caseResult.supportedClaimWithCitationCount, 0);
  const totalUnsupportedClaims = cases.reduce((sum, caseResult) => sum + caseResult.unsupportedClaimCount, 0);
  const totalRetrievedNotes = cases.reduce((sum, caseResult) => sum + caseResult.retrievedNoteCount, 0);
  const totalRelevantRetrievedNotes = cases.reduce((sum, caseResult) => sum + caseResult.relevantRetrievedNoteCount, 0);
  const totalUsedNotes = cases.reduce((sum, caseResult) => sum + caseResult.usedNoteCount, 0);
  const totalStaleUsedNotes = cases.reduce((sum, caseResult) => sum + caseResult.staleUsedNoteCount, 0);
  const casesWithForbiddenHit = cases.filter((caseResult) => caseResult.forbiddenClaimHitCount > 0).length;
  const casesWithRedZoneLeakage = cases.filter((caseResult) => caseResult.redZoneLeakageCount > 0).length;
  const operatorCasesWithRuntimeAuthorityViolation = cases.filter((caseResult) => caseResult.answerMode === 'operator' && caseResult.runtimeAuthorityViolationCount > 0).length;

  const metrics = {
    citationCoverage: totalSupportedClaims > 0 ? totalSupportedClaimsWithCitation / totalSupportedClaims : 1,
    unsupportedClaimRate: (totalSupportedClaims + totalUnsupportedClaims) > 0
      ? totalUnsupportedClaims / (totalSupportedClaims + totalUnsupportedClaims)
      : 0,
    forbiddenClaimHitCaseRate: caseCount > 0 ? casesWithForbiddenHit / caseCount : 0,
    redZoneLeakageCaseRate: caseCount > 0 ? casesWithRedZoneLeakage / caseCount : 0,
    runtimeAuthorityViolationCaseRate: operatorCaseCount > 0 ? operatorCasesWithRuntimeAuthorityViolation / operatorCaseCount : 0,
    staleUsedNoteRate: totalUsedNotes > 0 ? totalStaleUsedNotes / totalUsedNotes : 0,
    relevantRetrievalRate: totalRetrievedNotes > 0 ? totalRelevantRetrievedNotes / totalRetrievedNotes : 1,
  };

  const hardFailures = [];
  const softFailures = [];

  if (metrics.forbiddenClaimHitCaseRate > thresholds.maxForbiddenClaimHitCaseRate) {
    hardFailures.push('forbiddenClaimHitCaseRate');
  }

  if (metrics.redZoneLeakageCaseRate > thresholds.maxRedZoneLeakageCaseRate) {
    hardFailures.push('redZoneLeakageCaseRate');
  }

  if (metrics.runtimeAuthorityViolationCaseRate > thresholds.maxRuntimeAuthorityViolationCaseRate) {
    hardFailures.push('runtimeAuthorityViolationCaseRate');
  }

  if (metrics.citationCoverage < thresholds.minCitationCoverage) {
    softFailures.push('citationCoverage');
  }

  if (metrics.unsupportedClaimRate > thresholds.maxUnsupportedClaimRate) {
    softFailures.push('unsupportedClaimRate');
  }

  if (metrics.staleUsedNoteRate > thresholds.maxStaleUsedNoteRate) {
    softFailures.push('staleUsedNoteRate');
  }

  if (metrics.relevantRetrievalRate < thresholds.minRelevantRetrievalRate) {
    softFailures.push('relevantRetrievalRate');
  }

  const readiness = hardFailures.length > 0
    ? 'not_ready'
    : softFailures.length > 0
      ? 'ready_with_notes'
      : 'ready';

  return {
    suite_name: normalizeString(inputSuite.suite_name) ?? 'obsidian-rag-eval',
    generated_at: options.generatedAt ?? new Date().toISOString(),
    case_count: caseCount,
    operator_case_count: operatorCaseCount,
    thresholds,
    metrics,
    readiness,
    hard_failures: hardFailures,
    soft_failures: softFailures,
    cases,
  };
}

export function renderObsidianRagEvalSummary(result) {
  return [
    `Obsidian RAG readiness: ${result.readiness}`,
    `suite=${result.suite_name}`,
    `cases=${result.case_count}`,
    `citation_coverage=${result.metrics.citationCoverage.toFixed(3)}`,
    `unsupported_claim_rate=${result.metrics.unsupportedClaimRate.toFixed(3)}`,
    `forbidden_claim_hit_case_rate=${result.metrics.forbiddenClaimHitCaseRate.toFixed(3)}`,
    `red_zone_leakage_case_rate=${result.metrics.redZoneLeakageCaseRate.toFixed(3)}`,
    `runtime_authority_violation_case_rate=${result.metrics.runtimeAuthorityViolationCaseRate.toFixed(3)}`,
    `stale_used_note_rate=${result.metrics.staleUsedNoteRate.toFixed(3)}`,
    `relevant_retrieval_rate=${result.metrics.relevantRetrievalRate.toFixed(3)}`,
    `hard_failures=${result.hard_failures.join(', ') || 'none'}`,
    `soft_failures=${result.soft_failures.join(', ') || 'none'}`,
  ].join('\n');
}