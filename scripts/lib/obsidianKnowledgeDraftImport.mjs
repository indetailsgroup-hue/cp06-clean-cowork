import path from 'node:path';

function ensureObject(value, message) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(message);
  }
}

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

function normalizeStringArray(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  return [...new Set(value.map((item) => normalizeString(item)).filter(Boolean))];
}

function normalizeToken(value) {
  return normalizeString(value)?.toLowerCase().replace(/[_\s]+/g, '-').replace(/[^a-z0-9-ก-๙]+/g, '-') ?? '';
}

function normalizeBucketArray(value) {
  return [...new Set(normalizeStringArray(value).map((item) => item.toLowerCase()).filter((item) => ['pk01', 'pk02', 'pk03'].includes(item)))];
}

const PK01_TAGS = new Set([
  'product', 'product-identity', 'identity', 'formulation', 'formula', 'ingredient', 'ingredients', 'bom', 'allergen', 'yield', 'cost', 'costing', 'portion', 'module-inventory', 'macro-spec', 'nutrition', 'commercialization',
]);

const PK02_TAGS = new Set([
  'process', 'process-flow', 'sop', 'thermal', 'heat', 'cooling', 'assembly', 'hazard', 'ccp', 'monitoring', 'corrective-action', 'operating-window', 'timeline', 'batch', 'process-control', 'service-window',
]);

const PK03_TAGS = new Set([
  'packaging', 'package', 'packaging-path', 'label', 'storage', 'storage-matrix', 'shelf-life', 'service', 'dispatch', 'logistics', 'rider', 'transport', 'freshness', 'use-by', 'handoff', 'branch-playbook', 'branch',
]);

function slugify(value) {
  const normalized = normalizeString(value) ?? 'obsidian-import';
  return normalized
    .replace(/^PF-/i, '')
    .replace(/^KP-/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'obsidian-import';
}

function renderCode(value) {
  const normalized = normalizeString(value);
  return normalized ? `\`${normalized}\`` : 'n/a';
}

function renderInlineList(items) {
  return items.length > 0 ? items.map((item) => renderCode(item)).join(', ') : 'none';
}

function renderBulletList(items, fallback = '- none') {
  return items.length > 0 ? items.map((item) => `- ${item}`).join('\n') : fallback;
}

function sortNotes(notes) {
  return notes.slice().sort((left, right) => left.note_id.localeCompare(right.note_id));
}

function normalizeLowerText(value) {
  return normalizeString(value)?.toLowerCase() ?? '';
}

function includesAny(haystack, needles) {
  return needles.some((needle) => haystack.includes(needle));
}

function buildClassificationSignals(note) {
  const tags = normalizeStringArray(note.tags).map((tag) => normalizeToken(tag)).filter(Boolean);
  const title = normalizeLowerText(note.title);
  const body = normalizeLowerText(note.body);
  const claimType = normalizeLowerText(note.claim_type);
  const reviewRoles = normalizeStringArray(note.review_roles).map((item) => normalizeToken(item)).filter(Boolean);
  const combinedText = [title, body, ...tags, claimType, ...reviewRoles].filter(Boolean).join(' ');

  return {
    claimType,
    combinedText,
    tags,
    reviewRoles,
  };
}

function scoreTagMatches(tags, allowedTags) {
  return tags.reduce((score, tag) => score + (allowedTags.has(tag) ? 2 : 0), 0);
}

function classifyNoteBuckets(note) {
  const manualBuckets = normalizeBucketArray(note.draft_doc_buckets);
  if (manualBuckets.length > 0) {
    return manualBuckets;
  }

  const signals = buildClassificationSignals(note);
  const scores = {
    pk01: 0,
    pk02: 0,
    pk03: 0,
  };

  const pk01Keywords = [
    'product', 'formulation', 'formula', 'ingredient', 'bom', 'allergen', 'yield', 'cost', 'portion', 'identity', 'macro', 'commercial',
    'สูตร', 'วัตถุดิบ', 'ต้นทุน', 'ปริมาณ', 'อัตลักษณ์', 'สารก่อภูมิแพ้',
  ];
  const pk02Keywords = [
    'process', 'sop', 'thermal', 'heat', 'cooling', 'assembly', 'hazard', 'ccp', 'monitor', 'corrective', 'window', 'station', 'cook', 'batch',
    'process-control', 'service-window', 'กระบวนการ', 'ขั้นตอน', 'ความร้อน', 'ความเย็น', 'ประกอบ', 'ควบคุม', 'แก้ไข',
  ];
  const pk03Keywords = [
    'packaging', 'package', 'label', 'storage', 'shelf', 'service', 'logistics', 'dispatch', 'rider', 'transport', 'bain', 'freshness', 'use-by', 'handoff', 'branch',
    'บรรจุ', 'ฉลาก', 'เก็บ', 'อายุการเก็บ', 'ขนส่ง', 'จัดส่ง', 'สาขา', 'บริการ',
  ];

  scores.pk01 += scoreTagMatches(signals.tags, PK01_TAGS);
  scores.pk02 += scoreTagMatches(signals.tags, PK02_TAGS);
  scores.pk03 += scoreTagMatches(signals.tags, PK03_TAGS);

  if (includesAny(signals.combinedText, pk01Keywords)) {
    scores.pk01 += 2;
  }

  if (includesAny(signals.combinedText, pk02Keywords)) {
    scores.pk02 += 2;
  }

  if (includesAny(signals.combinedText, pk03Keywords)) {
    scores.pk03 += 2;
  }

  if (signals.claimType === 'yield_assumption' || signals.claimType === 'costing_assumption') {
    scores.pk01 += 3;
  }

  if (signals.claimType === 'mechanism') {
    scores.pk01 += 2;
  }

  if (signals.claimType === 'ccp') {
    scores.pk02 += 3;
  }

  if (signals.claimType === 'operational_rule') {
    if (includesAny(signals.combinedText, pk02Keywords)) {
      scores.pk02 += 2;
    }
    if (includesAny(signals.combinedText, pk03Keywords)) {
      scores.pk03 += 2;
    }
    if (scores.pk02 === 0 && scores.pk03 === 0) {
      scores.pk01 += 1;
    }
  }

  if (signals.claimType === 'shelf_life' || signals.claimType === 'vendor_requirement' || signals.claimType === 'training_requirement') {
    scores.pk03 += 3;
  }

  if (note.note_type === 'validation_checklist') {
    if (includesAny(signals.combinedText, pk02Keywords)) {
      scores.pk02 += 2;
    }
    if (includesAny(signals.combinedText, pk03Keywords)) {
      scores.pk03 += 2;
    }
    if (includesAny(signals.combinedText, pk01Keywords)) {
      scores.pk01 += 2;
    }
  }

  const highestScore = Math.max(scores.pk01, scores.pk02, scores.pk03);
  if (highestScore <= 0) {
    return [];
  }

  return Object.entries(scores)
    .filter(([, score]) => score === highestScore)
    .map(([bucket]) => bucket)
    .sort();
}

function resolveNoteBuckets(note) {
  const manualBuckets = normalizeBucketArray(note.draft_doc_buckets);
  if (manualBuckets.length > 0) {
    return {
      buckets: manualBuckets,
      source: 'manual',
    };
  }

  const inferredBuckets = classifyNoteBuckets(note);
  return {
    buckets: inferredBuckets,
    source: inferredBuckets.length > 0 ? 'inferred' : 'unassigned',
  };
}

function summarizeNoteTable(notes) {
  if (notes.length === 0) {
    return ['| none | n/a | n/a | none |', '| --- | --- | --- | --- |'];
  }

  return notes.map((note) => `| ${note.note_id} | ${note.note_type} | ${note.risk_level} | ${renderInlineList(note.tags)} |`);
}

function renderNoteSections(notes) {
  if (notes.length === 0) {
    return ['ไม่มี note ที่ถูกจัดเข้า scaffold ส่วนนี้'];
  }

  return notes.map((note) => [
    `### ${note.title}`,
    '',
    `- note_id: ${renderCode(note.note_id)}`,
    `- note_type: ${renderCode(note.note_type)}`,
    `- review_status: ${renderCode(note.review_status)}`,
    `- risk_level: ${renderCode(note.risk_level)}`,
    `- claim_type: ${renderCode(note.claim_type)}`,
    `- source_refs: ${renderInlineList(note.source_refs)}`,
    '',
    note.body && note.body.trim().length > 0 ? note.body : '_empty note body_',
    '',
  ].join('\n'));
}

function renderClaimReviewList(notes, fallbackText) {
  const candidates = notes.filter((note) => normalizeString(note.claim_type));
  if (candidates.length === 0) {
    return [`1. ${fallbackText}`];
  }

  return candidates.map((note, index) => `${index + 1}. ${renderCode(note.note_id)}: ${renderCode(note.claim_type)} จาก ${note.title}`);
}

function renderPk01Doc(context, notes) {
  const sortedNotes = sortNotes(notes);
  return [
    `# PK01: ${context.primaryFamilyCode} Product / Formulation Draft`,
    '',
    '## 1. Document Metadata',
    '',
    '| Field | Draft Value |',
    '| --- | --- |',
    `| Family code | ${renderCode(context.primaryFamilyCode)} |`,
    `| Package version | ${renderCode(context.primaryPackageCandidate)} |`,
    '| Doc code | `PK01` |',
    '| Document type | `science` + `yield` |',
    '| Projection scope | `reference_only` |',
    '',
    '## 2. Product / Formulation Candidate Inputs',
    '',
    '| note_id | type | risk_level | tags |',
    '| --- | --- | --- | --- |',
    ...summarizeNoteTable(sortedNotes),
    '',
    '## 3. Imported Note Excerpts',
    '',
    ...renderNoteSections(sortedNotes),
    '',
    '## 4. Product-Science / Yield Notes Worth Preserving',
    '',
    'ข้อความในส่วนนี้ยังเป็น draft knowledge เท่านั้น และควรถูกใช้เพื่อ preserve rationale ก่อนเข้าสู่ review lane',
    '',
    '## 5. Draft Claims To Review',
    '',
    ...renderClaimReviewList(sortedNotes, 'ยังไม่มี claim_type ที่ importer จัดเป็น PK01 โดยตรง ต้อง review จาก note inventory ต่อ'),
    '',
    '## 6. Completeness Gap',
    '',
    '1. ตรวจว่ามี ingredient/BOM/allergen/portion data เพียงพอหรือยัง',
    '2. แยก yield หรือ costing assumptions ที่ควร map เข้า `yield_models`',
    '3. รักษา language ให้เป็น candidate หรือ draft claim จนกว่าจะมี review',
    '',
  ].join('\n');
}

function renderPk02Doc(context, notes) {
  const sortedNotes = sortNotes(notes);
  return [
    `# PK02: ${context.primaryFamilyCode} Process / Validation Draft`,
    '',
    '## 1. Document Metadata',
    '',
    '| Field | Draft Value |',
    '| --- | --- |',
    `| Family code | ${renderCode(context.primaryFamilyCode)} |`,
    `| Package version | ${renderCode(context.primaryPackageCandidate)} |`,
    '| Doc code | `PK02` |',
    '| Document type | `process` |',
    '| Projection scope | `reference_only` |',
    '',
    '## 2. Process / Hazard / Operating Window Candidate Inputs',
    '',
    '| note_id | type | risk_level | tags |',
    '| --- | --- | --- | --- |',
    ...summarizeNoteTable(sortedNotes),
    '',
    '## 3. Imported Note Excerpts',
    '',
    ...renderNoteSections(sortedNotes),
    '',
    '## 4. Not Yet A Runtime SOP',
    '',
    '1. scaffold นี้ยังไม่ใช่ live SOP',
    '2. CCP, monitoring, corrective action, และ operating windows ยังต้องอยู่ใน review lane จนกว่าจะ validated',
    '3. ถ้าจะ promote ต่อ ต้องแยกให้ชัดว่าอะไรเป็น process-control candidate และอะไรเป็น hard operational limit',
    '',
    '## 5. Draft Claims To Review',
    '',
    ...renderClaimReviewList(sortedNotes, 'ยังไม่มี claim_type ที่ importer จัดเป็น PK02 โดยตรง ต้อง review จาก note inventory ต่อ'),
    '',
  ].join('\n');
}

function renderPk03Doc(context, notes) {
  const sortedNotes = sortNotes(notes);
  return [
    `# PK03: ${context.primaryFamilyCode} Packaging / Storage / Service Draft`,
    '',
    '## 1. Document Metadata',
    '',
    '| Field | Draft Value |',
    '| --- | --- |',
    `| Family code | ${renderCode(context.primaryFamilyCode)} |`,
    `| Package version | ${renderCode(context.primaryPackageCandidate)} |`,
    '| Doc code | `PK03` |',
    '| Document type | `qa` + `branch` |',
    '| Projection scope | `reference_only` |',
    '',
    '## 2. Packaging / Storage / Service Candidate Inputs',
    '',
    '| note_id | type | risk_level | tags |',
    '| --- | --- | --- | --- |',
    ...summarizeNoteTable(sortedNotes),
    '',
    '## 3. Imported Note Excerpts',
    '',
    ...renderNoteSections(sortedNotes),
    '',
    '## 4. Draft Statements That Need Qualification',
    '',
    '1. storage, shelf-life, labeling, dispatch, และ service-window wording ต้องอยู่ในภาษาระดับ candidate จนกว่าจะมี validation',
    '2. ถ้ามี packaging path หรือ rider-handover logic ที่พร้อมใช้จริง ให้ treat เป็น draft branch-playbook candidate เท่านั้น',
    '',
    '## 5. Draft Claims To Review',
    '',
    ...renderClaimReviewList(sortedNotes, 'ยังไม่มี claim_type ที่ importer จัดเป็น PK03 โดยตรง ต้อง review จาก note inventory ต่อ'),
    '',
  ].join('\n');
}

function renderDs01IntakeNote(context, exportArtifact, scaffoldAssignments) {
  const assignmentSources = exportArtifact.scaffold_assignment_sources ?? {};
  const rows = sortNotes(Array.isArray(exportArtifact.notes) ? exportArtifact.notes : []).map((note) => {
    const buckets = scaffoldAssignments[note.note_id] ?? [];
    const source = assignmentSources[note.note_id] ?? 'unassigned';
    return `| ${note.note_id} | ${note.note_type} | ${buckets.map((bucket) => renderCode(bucket.toUpperCase())).join(', ') || 'none'} | ${renderCode(source)} | ${note.review_status} | ${note.risk_level} |`;
  });

  return [
    `# DS01 Obsidian Intake Note: ${context.primaryFamilyCode}`,
    '',
    '## 1. Intake Envelope',
    '',
    `- family_code: ${renderCode(context.primaryFamilyCode)}`,
    `- package_candidate: ${renderCode(context.primaryPackageCandidate)}`,
    `- export_scope: ${renderCode(exportArtifact?.governance?.export_scope ?? 'draft_only')}`,
    `- runtime_authority: ${renderCode(exportArtifact?.governance?.runtime_authority ?? 'forbidden')}`,
    '',
    '## 2. PK Mapping Summary',
    '',
    '| note_id | note_type | scaffold bucket | assignment source | review_status | risk_level |',
    '| --- | --- | --- | --- | --- | --- |',
    ...(rows.length > 0 ? rows : ['| none | n/a | none | n/a | n/a | n/a |']),
    '',
    '## 3. Boundary',
    '',
    '1. note allocations ในไฟล์นี้เป็น importer classification เท่านั้น',
    '2. PK01/PK02/PK03 ที่ generate ขึ้นยังต้อง review และ refine ต่อ',
    '3. ไม่มี note ใดใน intake นี้ถูกยกเป็น runtime truth จากการ import เพียงอย่างเดียว',
    '4. ถ้ามี `draft_doc_buckets` ใน frontmatter ให้ถือว่าเป็น manual override ที่ importer ต้องเชื่อฟังก่อน taxonomy inference',
    '',
    '## 4. Recommended Next Step',
    '',
    '1. ใช้ PK01/PK02/PK03 scaffolds เป็น starting point สำหรับ curator',
    '2. review atomic notes ที่ถูกจัดเข้า PK02 และ PK03 เป็นพิเศษถ้าแตะ CCP, shelf life, packaging, หรือ dispatch',
    '3. ถ้าพบ note ที่ importer จัด bucket ไม่เหมาะ ให้แก้ tags หรือ claim_type ใน vault แล้ว export/import ใหม่',
    '',
  ].join('\n');
}

function renderFileLink(outputRootDisplay, folderSlug, fileName) {
  const normalizedRoot = outputRootDisplay.replace(/\\/g, '/').replace(/\/$/, '');
  const normalizedPath = `${normalizedRoot}/${folderSlug}/${fileName}`;
  return `[${normalizedPath}](${normalizedPath})`;
}

function buildContext(exportArtifact, options = {}) {
  const familyCodes = normalizeStringArray(exportArtifact.family_codes);
  const packageCandidates = normalizeStringArray(exportArtifact.package_candidates);
  const primaryFamilyCode = normalizeString(options.familyCode)
    ?? normalizeString(exportArtifact?.filters?.family_code)
    ?? familyCodes[0]
    ?? 'mixed-scope';
  const primaryPackageCandidate = normalizeString(options.packageCandidate)
    ?? normalizeString(exportArtifact?.filters?.package_candidate)
    ?? packageCandidates[0]
    ?? null;
  const folderSlug = normalizeString(options.slug) ?? slugify(primaryFamilyCode);
  const outputRootDisplay = normalizeString(options.outputRootDisplay) ?? 'docs/knowledge-drafts';

  return {
    primaryFamilyCode,
    primaryPackageCandidate,
    folderSlug,
    outputRootDisplay,
  };
}

function buildGeneratedFiles(context, exportArtifact) {
  const fileNames = [
    'PACKAGE_OVERVIEW_TH.md',
    'OBSIDIAN_NOTE_INVENTORY_TH.md',
    'SCIENTIFIC_CLAIM_CANDIDATES_TH.md',
    'REVIEW_CHECKLIST_CANDIDATES_TH.md',
    'PK01_PRODUCT_FORMULATION_TH.md',
    'PK02_PROCESS_VALIDATION_TH.md',
    'PK03_PACKAGING_CONTEXT_TH.md',
    'DS01_OBSIDIAN_INTAKE_NOTE_TH.md',
    'OBSIDIAN_IMPORT_MANIFEST.json',
  ];

  if (Array.isArray(exportArtifact.prompt_assets) && exportArtifact.prompt_assets.length > 0) {
    fileNames.splice(4, 0, 'PROMPT_LIBRARY_ASSETS_TH.md');
  }

  return fileNames;
}

function renderPackageOverview(context, exportArtifact, generatedFiles) {
  const deliverables = generatedFiles
    .filter((fileName) => fileName.endsWith('.md') && fileName !== 'PACKAGE_OVERVIEW_TH.md')
    .map((fileName, index) => `${index + 1}. ${renderFileLink(context.outputRootDisplay, context.folderSlug, fileName)}`)
    .join('\n');
  const warnings = normalizeStringArray(exportArtifact.warnings);
  const unresolvedLinks = Array.isArray(exportArtifact.unresolved_links) ? exportArtifact.unresolved_links : [];
  const noteCountsByType = exportArtifact?.note_counts?.by_type && typeof exportArtifact.note_counts.by_type === 'object'
    ? Object.entries(exportArtifact.note_counts.by_type).map(([key, value]) => `${key}: ${value}`)
    : [];
  const noteCountsByRisk = exportArtifact?.note_counts?.by_risk && typeof exportArtifact.note_counts.by_risk === 'object'
    ? Object.entries(exportArtifact.note_counts.by_risk).map(([key, value]) => `${key}: ${value}`)
    : [];
  const assignmentSources = exportArtifact.scaffold_assignment_sources && typeof exportArtifact.scaffold_assignment_sources === 'object'
    ? Object.values(exportArtifact.scaffold_assignment_sources)
    : [];
  const manualAssignmentCount = assignmentSources.filter((source) => source === 'manual').length;
  const inferredAssignmentCount = assignmentSources.filter((source) => source === 'inferred').length;

  return [
    `# Package Overview: ${context.primaryFamilyCode} Obsidian Draft Import`,
    '',
    '## 1. Package Metadata',
    '',
    '| Field | Draft Value |',
    '| --- | --- |',
    `| Family code | ${renderCode(context.primaryFamilyCode)} |`,
    `| Package candidate | ${renderCode(context.primaryPackageCandidate)} |`,
    `| Export scope | ${renderCode(exportArtifact?.governance?.export_scope ?? 'draft_only')} |`,
    `| Package status suggestion | ${renderCode(exportArtifact?.governance?.package_status_suggestion ?? 'human_edited')} |`,
    `| Runtime authority | ${renderCode(exportArtifact?.governance?.runtime_authority ?? 'forbidden')} |`,
    `| Imported note count | ${renderCode(exportArtifact?.note_counts?.total ?? 0)} |`,
    `| Source channel | ${renderCode('obsidian_vault_export')} |`,
    `| Vault root | ${renderCode(exportArtifact.vault_root)} |`,
    '',
    '## 2. Objective',
    '',
    `แปลง Obsidian draft export สำหรับ ${renderCode(context.primaryFamilyCode)} ให้เข้า knowledge-drafts ของ repo ในรูปแบบที่ review ได้จริง โดยยังคง boundary เดิมว่า artifact ชุดนี้เป็น draft governed knowledge เท่านั้น`,
    '',
    '## 3. Deliverables ใน import นี้',
    '',
    deliverables,
    '',
    '## 4. Scope Boundary',
    '',
    'สิ่งที่ import นี้ทำ:',
    '',
    '1. ย้าย note metadata และ draft note bodies จาก Obsidian export มาเป็น draft package folder ที่ trace ได้',
    '2. แยก scientific claim candidates, review checklist candidates, และ prompt assets ออกจากกัน',
    '3. สร้าง manifest JSON สำหรับต่อยอดไปสู่ package intake automation ในอนาคต',
    '',
    'สิ่งที่ import นี้ยังไม่ทำ:',
    '',
    '1. ไม่ activate release projection',
    '2. ไม่เขียน runtime bundle หรือ operator-facing reference โดยตรง',
    '3. ไม่แปลว่า note ใน Obsidian ถูก review แล้ว',
    '4. ไม่ bypass food science, operations, finance, หรือ release gates',
    '',
    '## 5. Import Summary',
    '',
    `- notes by type: ${noteCountsByType.join(', ') || 'none'}`,
    `- notes by risk: ${noteCountsByRisk.join(', ') || 'none'}`,
    `- scaffold assignment source: manual=${manualAssignmentCount}, inferred=${inferredAssignmentCount}`,
    `- stale notes: ${normalizeStringArray(exportArtifact.stale_note_ids).map((item) => renderCode(item)).join(', ') || 'none'}`,
    `- unresolved links: ${unresolvedLinks.length}`,
    '',
    '## 6. Review Gates ที่ควรเกิดถัดจากจุดนี้',
    '',
    '1. Knowledge curator ตรวจ mapping ของ note types, package candidate, และ draft boundaries',
    '2. Food science review สำหรับ claim candidates ที่เกี่ยวกับ CCP, pH, a_w, shelf life, yield, หรือ cost assumptions',
    '3. Operations หรือ finance review ตาม review roles ที่แนบมากับ checklist candidates',
    '4. release path ต้องเริ่มหลังจาก import ชุดนี้ถูกย่อยเข้า governed package flow แล้วเท่านั้น',
    '',
    '## 7. Import Warnings',
    '',
    renderBulletList(warnings, '- none'),
    '',
  ].join('\n');
}

function renderNoteInventory(context, exportArtifact) {
  const notes = sortNotes(Array.isArray(exportArtifact.notes) ? exportArtifact.notes : []);
  const tableRows = notes.length > 0
    ? notes.map((note) => `| ${note.note_id} | ${note.note_type} | ${note.review_status} | ${note.risk_level} | ${note.source_refs.length} | ${note.file_path} |`)
    : ['| none | n/a | n/a | n/a | 0 | n/a |'];
  const detailSections = notes.length > 0
    ? notes.map((note) => [
      `### ${note.title}`,
      '',
      `- note_id: ${renderCode(note.note_id)}`,
      `- note_type: ${renderCode(note.note_type)}`,
      `- truth_layer: ${renderCode(note.truth_layer)}`,
      `- review_status: ${renderCode(note.review_status)}`,
      `- risk_level: ${renderCode(note.risk_level)}`,
      `- claim_type: ${renderCode(note.claim_type)}`,
      `- projection_scope: ${renderCode(note.projection_scope)}`,
      `- source_refs: ${renderInlineList(note.source_refs)}`,
      `- related_repo_docs: ${renderInlineList(note.related_repo_docs)}`,
      `- linked_note_ids: ${renderInlineList(note.linked_note_ids)}`,
      '',
      '#### Draft Note Body',
      '',
      note.body && note.body.trim().length > 0 ? note.body : '_empty note body_',
      '',
    ].join('\n'))
    : ['ไม่มี note ที่ถูก import'];

  return [
    `# Obsidian Note Inventory: ${context.primaryFamilyCode}`,
    '',
    '## 1. Summary Table',
    '',
    '| note_id | type | review_status | risk_level | source_ref_count | source_path |',
    '| --- | --- | --- | --- | --- | --- |',
    ...tableRows,
    '',
    '## 2. Imported Notes',
    '',
    ...detailSections,
    '',
  ].join('\n');
}

function renderClaimCandidates(context, exportArtifact) {
  const claims = sortNotes(Array.isArray(exportArtifact.scientific_claim_candidates) ? exportArtifact.scientific_claim_candidates : []);
  const sections = claims.length > 0
    ? claims.map((claim) => {
      const note = (Array.isArray(exportArtifact.notes) ? exportArtifact.notes : []).find((item) => item.note_id === claim.note_id);
      return [
        `## ${claim.title}`,
        '',
        `- note_id: ${renderCode(claim.note_id)}`,
        `- claim_type: ${renderCode(claim.claim_type)}`,
        `- risk_level: ${renderCode(claim.risk_level)}`,
        `- source_refs: ${renderInlineList(claim.source_refs)}`,
        `- related_repo_docs: ${renderInlineList(claim.related_repo_docs)}`,
        '',
        '### Draft Note Body',
        '',
        note?.body && note.body.trim().length > 0 ? note.body : '_empty note body_',
        '',
      ].join('\n');
    })
    : ['ไม่มี scientific claim candidates ใน export นี้'];

  return [
    `# Scientific Claim Candidates: ${context.primaryFamilyCode}`,
    '',
    'ไฟล์นี้รวบรวม atomic notes ที่ importer มองว่าเป็น candidate สำหรับ `scientific_claims` หรือ review lane ที่เกี่ยวข้อง',
    '',
    ...sections,
    '',
  ].join('\n');
}

function renderChecklistCandidates(context, exportArtifact) {
  const items = sortNotes(Array.isArray(exportArtifact.checklist_candidates) ? exportArtifact.checklist_candidates : []);
  const sections = items.length > 0
    ? items.map((item) => {
      const note = (Array.isArray(exportArtifact.notes) ? exportArtifact.notes : []).find((candidate) => candidate.note_id === item.note_id);
      return [
        `## ${item.title}`,
        '',
        `- note_id: ${renderCode(item.note_id)}`,
        `- risk_level: ${renderCode(item.risk_level)}`,
        `- review_roles: ${renderInlineList(item.review_roles)}`,
        '',
        '### Draft Note Body',
        '',
        note?.body && note.body.trim().length > 0 ? note.body : '_empty note body_',
        '',
      ].join('\n');
    })
    : ['ไม่มี validation checklist candidates ใน export นี้'];

  return [
    `# Review Checklist Candidates: ${context.primaryFamilyCode}`,
    '',
    'ไฟล์นี้รวบรวม note ที่ map เข้า `review_tasks.checklist_json` หรือ review acceptance criteria ได้ในรอบถัดไป',
    '',
    ...sections,
    '',
  ].join('\n');
}

function renderPromptAssets(context, exportArtifact) {
  const items = sortNotes(Array.isArray(exportArtifact.prompt_assets) ? exportArtifact.prompt_assets : []);
  const sections = items.length > 0
    ? items.map((item) => {
      const note = (Array.isArray(exportArtifact.notes) ? exportArtifact.notes : []).find((candidate) => candidate.note_id === item.note_id);
      return [
        `## ${item.title}`,
        '',
        `- note_id: ${renderCode(item.note_id)}`,
        `- review_status: ${renderCode(item.review_status)}`,
        `- tags: ${renderInlineList(item.tags)}`,
        '',
        '### Draft Note Body',
        '',
        note?.body && note.body.trim().length > 0 ? note.body : '_empty note body_',
        '',
      ].join('\n');
    })
    : ['ไม่มี prompt assets ใน export นี้'];

  return [
    `# Prompt Library Assets: ${context.primaryFamilyCode}`,
    '',
    'ไฟล์นี้รวบรวม prompt-note assets จาก Obsidian export เพื่อใช้ต่อใน authoring workflow โดยยังไม่ใช่ runtime truth',
    '',
    ...sections,
    '',
  ].join('\n');
}

function buildManifest(context, exportArtifact, generatedFiles) {
  const assignmentEntries = (Array.isArray(exportArtifact.notes) ? exportArtifact.notes : [])
    .map((note) => [note.note_id, resolveNoteBuckets(note)]);
  const noteAssignments = Object.fromEntries(assignmentEntries.map(([noteId, result]) => [noteId, result.buckets]));
  const noteAssignmentSources = Object.fromEntries(assignmentEntries.map(([noteId, result]) => [noteId, result.source]));

  return {
    import_kind: 'obsidian_knowledge_draft_import',
    imported_at: new Date().toISOString(),
    folder_slug: context.folderSlug,
    output_root: context.outputRootDisplay,
    family_code: context.primaryFamilyCode,
    package_candidate: context.primaryPackageCandidate,
    source_export_generated_at: exportArtifact.generated_at ?? null,
    vault_root: exportArtifact.vault_root ?? null,
    governance: exportArtifact.governance ?? {
      export_scope: 'draft_only',
      package_status_suggestion: 'human_edited',
      runtime_authority: 'forbidden',
    },
    generated_files: generatedFiles,
    scaffold_assignments: noteAssignments,
    scaffold_assignment_sources: noteAssignmentSources,
    note_counts: exportArtifact.note_counts ?? null,
    stale_note_ids: exportArtifact.stale_note_ids ?? [],
    unresolved_links: exportArtifact.unresolved_links ?? [],
    warnings: exportArtifact.warnings ?? [],
  };
}

export function buildKnowledgeDraftImportArtifacts(exportArtifact, options = {}) {
  ensureObject(exportArtifact, 'Obsidian draft export artifact must be a JSON object.');
  if (!Array.isArray(exportArtifact.notes)) {
    throw new Error('Obsidian draft export artifact must contain a notes array.');
  }

  const context = buildContext(exportArtifact, options);
  const generatedFiles = buildGeneratedFiles(context, exportArtifact);
  const manifest = buildManifest(context, exportArtifact, generatedFiles);
  const allNotes = Array.isArray(exportArtifact.notes) ? exportArtifact.notes : [];
  const scaffoldAssignments = manifest.scaffold_assignments ?? {};
  const renderExportArtifact = {
    ...exportArtifact,
    scaffold_assignment_sources: manifest.scaffold_assignment_sources ?? {},
  };
  const pk01Notes = sortNotes(allNotes.filter((note) => (scaffoldAssignments[note.note_id] ?? []).includes('pk01')));
  const pk02Notes = sortNotes(allNotes.filter((note) => (scaffoldAssignments[note.note_id] ?? []).includes('pk02')));
  const pk03Notes = sortNotes(allNotes.filter((note) => (scaffoldAssignments[note.note_id] ?? []).includes('pk03')));

  const files = {
    'PACKAGE_OVERVIEW_TH.md': renderPackageOverview(context, renderExportArtifact, generatedFiles),
    'OBSIDIAN_NOTE_INVENTORY_TH.md': renderNoteInventory(context, renderExportArtifact),
    'SCIENTIFIC_CLAIM_CANDIDATES_TH.md': renderClaimCandidates(context, renderExportArtifact),
    'REVIEW_CHECKLIST_CANDIDATES_TH.md': renderChecklistCandidates(context, renderExportArtifact),
    'PK01_PRODUCT_FORMULATION_TH.md': renderPk01Doc(context, pk01Notes),
    'PK02_PROCESS_VALIDATION_TH.md': renderPk02Doc(context, pk02Notes),
    'PK03_PACKAGING_CONTEXT_TH.md': renderPk03Doc(context, pk03Notes),
    'DS01_OBSIDIAN_INTAKE_NOTE_TH.md': renderDs01IntakeNote(context, renderExportArtifact, scaffoldAssignments),
    'OBSIDIAN_IMPORT_MANIFEST.json': `${JSON.stringify(manifest, null, 2)}\n`,
  };

  if (generatedFiles.includes('PROMPT_LIBRARY_ASSETS_TH.md')) {
    files['PROMPT_LIBRARY_ASSETS_TH.md'] = renderPromptAssets(context, renderExportArtifact);
  }

  return {
    folderSlug: context.folderSlug,
    outputRootDisplay: context.outputRootDisplay,
    primaryFamilyCode: context.primaryFamilyCode,
    primaryPackageCandidate: context.primaryPackageCandidate,
    generatedFiles,
    files,
    manifest,
  };
}