import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export const CHILI_ONTOLOGY_DATA_FILES = {
  sourceRegistry: 'pepper_source_registry.json',
  nodeRelations: 'pepper_node_relations.json',
  analyticalRecords: 'pepper_analytical_sample_records.json',
  qcSchema: 'pepper_qc_schema.json',
  procurementRules: 'pepper_procurement_rules.json',
  integrationTemplate: 'master_node_integration_template_v2.json',
};

export const CHILI_ONTOLOGY_SCHEMA_FILES = {
  sourceRegistry: 'pepper_source_registry.schema.json',
  nodeRelations: 'pepper_node_relations.schema.json',
  analyticalRecords: 'pepper_analytical_sample_records.schema.json',
  qcSchema: 'pepper_qc_schema.schema.json',
  procurementRules: 'pepper_procurement_rules.schema.json',
  integrationTemplate: 'master_node_integration_template_v2.schema.json',
};

export const DEFAULT_CHILI_ONTOLOGY_DATA_DIR = 'data/chili-ontology';
export const DEFAULT_CHILI_ONTOLOGY_SCHEMA_DIR = 'schemas/chili-ontology';
export const DEFAULT_CHILI_ONTOLOGY_REPORT_PATH = 'artifacts/chili-ontology-validation-summary.json';

const REQUIRED_RELEASE_FILES = Object.values(CHILI_ONTOLOGY_DATA_FILES);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeType(schemaType) {
  if (schemaType === 'integer') {
    return 'number';
  }
  return schemaType;
}

function isValidDateTime(value) {
  if (typeof value !== 'string' || !value.includes('T')) {
    return false;
  }
  return !Number.isNaN(Date.parse(value));
}

function describeValueType(value) {
  if (Array.isArray(value)) {
    return 'array';
  }
  if (value === null) {
    return 'null';
  }
  return typeof value;
}

export function validateWithSimpleSchema(value, schema, path = '$') {
  const errors = [];

  const push = (message) => {
    errors.push(`${path}: ${message}`);
  };

  if (schema.type) {
    const expectedType = normalizeType(schema.type);
    const actualType = describeValueType(value);
    const typeMatches = expectedType === actualType
      && (schema.type !== 'integer' || Number.isInteger(value));

    if (!typeMatches) {
      push(`expected type ${schema.type} but received ${actualType}`);
      return errors;
    }
  }

  if (schema.enum && !schema.enum.includes(value)) {
    push(`must be one of ${schema.enum.map((item) => JSON.stringify(item)).join(', ')}`);
  }

  if (Object.prototype.hasOwnProperty.call(schema, 'const') && value !== schema.const) {
    push(`must equal ${JSON.stringify(schema.const)}`);
  }

  if (typeof value === 'string') {
    if (typeof schema.minLength === 'number' && value.length < schema.minLength) {
      push(`string length must be >= ${schema.minLength}`);
    }
    if (typeof schema.pattern === 'string') {
      const regex = new RegExp(schema.pattern);
      if (!regex.test(value)) {
        push(`must match pattern ${schema.pattern}`);
      }
    }
    if (schema.format === 'date-time' && !isValidDateTime(value)) {
      push('must be a valid date-time string');
    }
  }

  if (typeof value === 'number') {
    if (typeof schema.minimum === 'number' && value < schema.minimum) {
      push(`must be >= ${schema.minimum}`);
    }
    if (typeof schema.maximum === 'number' && value > schema.maximum) {
      push(`must be <= ${schema.maximum}`);
    }
  }

  if (Array.isArray(value)) {
    if (typeof schema.minItems === 'number' && value.length < schema.minItems) {
      push(`array length must be >= ${schema.minItems}`);
    }
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) {
      push(`array length must be <= ${schema.maxItems}`);
    }
    if (schema.uniqueItems) {
      const serialized = value.map((item) => JSON.stringify(item));
      if (new Set(serialized).size !== serialized.length) {
        push('array items must be unique');
      }
    }
    if (schema.items) {
      value.forEach((item, index) => {
        errors.push(...validateWithSimpleSchema(item, schema.items, `${path}[${index}]`));
      });
    }
  }

  if (isPlainObject(value)) {
    const required = Array.isArray(schema.required) ? schema.required : [];
    required.forEach((property) => {
      if (!Object.prototype.hasOwnProperty.call(value, property)) {
        errors.push(`${path}: missing required property "${property}"`);
      }
    });

    if (schema.additionalProperties === false && isPlainObject(schema.properties)) {
      Object.keys(value).forEach((property) => {
        if (!Object.prototype.hasOwnProperty.call(schema.properties, property)) {
          errors.push(`${path}: unexpected property "${property}"`);
        }
      });
    }

    if (isPlainObject(schema.properties)) {
      Object.entries(schema.properties).forEach(([property, propertySchema]) => {
        if (Object.prototype.hasOwnProperty.call(value, property)) {
          errors.push(...validateWithSimpleSchema(value[property], propertySchema, `${path}.${property}`));
        }
      });
    }
  }

  return errors;
}

async function readJsonFile(filePath) {
  const raw = await readFile(filePath, 'utf8');
  return JSON.parse(raw);
}

export async function loadChiliOntologyValidationInputs(options = {}) {
  const dataDir = resolve(options.dataDir || DEFAULT_CHILI_ONTOLOGY_DATA_DIR);
  const schemaDir = resolve(options.schemaDir || DEFAULT_CHILI_ONTOLOGY_SCHEMA_DIR);

  const data = {};
  const schemas = {};
  const loadErrors = [];

  await Promise.all(Object.entries(CHILI_ONTOLOGY_DATA_FILES).map(async ([key, fileName]) => {
    const filePath = resolve(dataDir, fileName);
    try {
      data[key] = await readJsonFile(filePath);
    } catch (error) {
      loadErrors.push(`Data file ${fileName}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }));

  await Promise.all(Object.entries(CHILI_ONTOLOGY_SCHEMA_FILES).map(async ([key, fileName]) => {
    const filePath = resolve(schemaDir, fileName);
    try {
      schemas[key] = await readJsonFile(filePath);
    } catch (error) {
      loadErrors.push(`Schema file ${fileName}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }));

  return {
    dataDir,
    schemaDir,
    data,
    schemas,
    loadErrors,
  };
}

function buildGate(key, label) {
  return {
    key,
    label,
    status: 'passed',
    errors: [],
    warnings: [],
    metrics: {},
  };
}

function failGate(gate, message) {
  gate.status = 'failed';
  gate.errors.push(message);
}

function collectIdIndex(payload) {
  const nodes = new Map((payload.nodeRelations?.nodes || []).map((node) => [node.node_id, node]));
  const sources = new Map((payload.sourceRegistry?.sources || []).map((source) => [source.source_id, source]));
  const analytical = new Map((payload.analyticalRecords?.sample_records || []).map((record) => [record.analytical_record_id, record]));
  const qcRules = new Map((payload.qcSchema?.qc_rules || []).map((rule) => [rule.qc_rule_id, rule]));
  const procurementRules = new Map((payload.procurementRules?.procurement_rules || []).map((rule) => [rule.procurement_rule_id, rule]));

  return { nodes, sources, analytical, qcRules, procurementRules };
}

function runSchemaGate(payload, schemas) {
  const gate = buildGate('schema', 'Schema Validation');

  Object.keys(CHILI_ONTOLOGY_DATA_FILES).forEach((key) => {
    const dataDoc = payload[key];
    const schemaDoc = schemas[key];
    if (!schemaDoc || dataDoc === undefined) {
      failGate(gate, `Missing data or schema for ${key}`);
      return;
    }

    const errors = validateWithSimpleSchema(dataDoc, schemaDoc, '$');
    if (errors.length > 0) {
      gate.status = 'failed';
      errors.forEach((error) => gate.errors.push(`${key}: ${error}`));
    }
  });

  gate.metrics.checkedDocuments = Object.keys(CHILI_ONTOLOGY_DATA_FILES).length;
  return gate;
}

function runReferenceIntegrityGate(payload, idIndex) {
  const gate = buildGate('reference_integrity', 'Reference Integrity');
  let unresolvedReferences = 0;
  let duplicateIds = 0;

  const markDuplicateIds = (items, keyName, label) => {
    const seen = new Set();
    (items || []).forEach((item) => {
      const value = item?.[keyName];
      if (!value) {
        return;
      }
      if (seen.has(value)) {
        duplicateIds += 1;
        failGate(gate, `${label}: duplicate ${keyName} ${value}`);
        return;
      }
      seen.add(value);
    });
  };

  const requireNode = (ref, context) => {
    if (!idIndex.nodes.has(ref)) {
      unresolvedReferences += 1;
      failGate(gate, `${context}: unresolved node_id ${ref}`);
    }
  };

  const requireSource = (ref, context) => {
    if (!idIndex.sources.has(ref)) {
      unresolvedReferences += 1;
      failGate(gate, `${context}: unresolved source_id ${ref}`);
    }
  };

  markDuplicateIds(payload.sourceRegistry?.sources, 'source_id', 'source_registry');
  markDuplicateIds(payload.nodeRelations?.nodes, 'node_id', 'node_relations.nodes');
  markDuplicateIds(payload.nodeRelations?.relations, 'relation_id', 'node_relations.relations');
  markDuplicateIds(payload.analyticalRecords?.sample_records, 'analytical_record_id', 'analytical_records');
  markDuplicateIds(payload.qcSchema?.qc_rules, 'qc_rule_id', 'qc_schema');
  markDuplicateIds(payload.procurementRules?.procurement_rules, 'procurement_rule_id', 'procurement_rules');

  (payload.nodeRelations?.nodes || []).forEach((node) => {
    if (node.parent_node_id) {
      requireNode(node.parent_node_id, `node ${node.node_id}`);
    }
  });

  (payload.nodeRelations?.relations || []).forEach((relation) => {
    requireNode(relation.from_node_id, `relation ${relation.relation_id}`);
    requireNode(relation.to_node_id, `relation ${relation.relation_id}`);
    requireSource(relation.source_id, `relation ${relation.relation_id}`);
  });

  (payload.analyticalRecords?.sample_records || []).forEach((record) => {
    requireNode(record.node_id, `analytical ${record.analytical_record_id}`);
    requireSource(record.source_id, `analytical ${record.analytical_record_id}`);
  });

  (payload.qcSchema?.qc_rules || []).forEach((rule) => {
    requireNode(rule.applies_to_node_id, `qc ${rule.qc_rule_id}`);
    requireSource(rule.source_id, `qc ${rule.qc_rule_id}`);
  });

  (payload.procurementRules?.procurement_rules || []).forEach((rule) => {
    requireNode(rule.applies_to_node_id, `procurement ${rule.procurement_rule_id}`);
    requireSource(rule.source_id, `procurement ${rule.procurement_rule_id}`);
  });

  (payload.integrationTemplate?.assembly_candidates || []).forEach((candidate) => {
    requireNode(candidate.node_id, `assembly ${candidate.candidate_id}`);
    (candidate.source_ids || []).forEach((sourceId) => requireSource(sourceId, `assembly ${candidate.candidate_id}`));
    (candidate.qc_rule_ids || []).forEach((ruleId) => {
      if (!idIndex.qcRules.has(ruleId)) {
        unresolvedReferences += 1;
        failGate(gate, `assembly ${candidate.candidate_id}: unresolved qc_rule_id ${ruleId}`);
      }
    });
    (candidate.procurement_rule_ids || []).forEach((ruleId) => {
      if (!idIndex.procurementRules.has(ruleId)) {
        unresolvedReferences += 1;
        failGate(gate, `assembly ${candidate.candidate_id}: unresolved procurement_rule_id ${ruleId}`);
      }
    });
    (candidate.analytical_record_ids || []).forEach((recordId) => {
      if (!idIndex.analytical.has(recordId)) {
        unresolvedReferences += 1;
        failGate(gate, `assembly ${candidate.candidate_id}: unresolved analytical_record_id ${recordId}`);
      }
    });
  });

  gate.metrics.unresolvedReferences = unresolvedReferences;
  gate.metrics.duplicateIds = duplicateIds;
  return gate;
}

function runScientificDisciplineGate(payload, idIndex) {
  const gate = buildGate('scientific_discipline', 'Scientific Discipline');
  const forbiddenNodeKeys = new Set(['sample_id', 'metric', 'value', 'unit', 'method', 'analytical_record_id']);

  (payload.nodeRelations?.nodes || []).forEach((node) => {
    Object.keys(node).forEach((key) => {
      if (forbiddenNodeKeys.has(key)) {
        failGate(gate, `node ${node.node_id} includes sample-level field "${key}"`);
      }
    });
  });

  (payload.analyticalRecords?.sample_records || []).forEach((record) => {
    const node = idIndex.nodes.get(record.node_id);
    if (!node) {
      return;
    }
    if (node.node_level <= 2) {
      failGate(gate, `analytical record ${record.analytical_record_id} targets broad node ${record.node_id} (level ${node.node_level})`);
    }
  });

  return gate;
}

function runOperationalReadinessGate(payload, idIndex) {
  const gate = buildGate('operational_readiness', 'Operational Readiness');
  let requiredCandidates = 0;
  let invalidQcComparators = 0;

  (payload.qcSchema?.qc_rules || []).forEach((rule) => {
    if (rule.comparison === 'between' && !(rule.threshold_max > rule.threshold_min)) {
      invalidQcComparators += 1;
      failGate(gate, `qc rule ${rule.qc_rule_id} uses comparison=between but threshold_max <= threshold_min`);
    }
    if (rule.comparison === '<=' && typeof rule.threshold_max !== 'number') {
      invalidQcComparators += 1;
      failGate(gate, `qc rule ${rule.qc_rule_id} uses comparison=<= but threshold_max is missing`);
    }
    if (rule.comparison === '>=' && typeof rule.threshold_min !== 'number') {
      invalidQcComparators += 1;
      failGate(gate, `qc rule ${rule.qc_rule_id} uses comparison=>= but threshold_min is missing`);
    }
    if (rule.comparison === '==' && rule.threshold_min !== rule.threshold_max) {
      invalidQcComparators += 1;
      failGate(gate, `qc rule ${rule.qc_rule_id} uses comparison== but threshold_min != threshold_max`);
    }
  });

  (payload.integrationTemplate?.assembly_candidates || []).forEach((candidate) => {
    if (!candidate.operational_required) {
      return;
    }
    requiredCandidates += 1;
    if (!Array.isArray(candidate.qc_rule_ids) || candidate.qc_rule_ids.length === 0) {
      failGate(gate, `assembly ${candidate.candidate_id} is operational_required but has no qc_rule_ids`);
    }
    if (!Array.isArray(candidate.procurement_rule_ids) || candidate.procurement_rule_ids.length === 0) {
      failGate(gate, `assembly ${candidate.candidate_id} is operational_required but has no procurement_rule_ids`);
    }

    (candidate.qc_rule_ids || []).forEach((ruleId) => {
      const rule = idIndex.qcRules.get(ruleId);
      if (rule && rule.applies_to_node_id !== candidate.node_id) {
        failGate(gate, `assembly ${candidate.candidate_id} references qc rule ${ruleId} for ${rule.applies_to_node_id} instead of ${candidate.node_id}`);
      }
    });

    (candidate.procurement_rule_ids || []).forEach((ruleId) => {
      const rule = idIndex.procurementRules.get(ruleId);
      if (rule && rule.applies_to_node_id !== candidate.node_id) {
        failGate(gate, `assembly ${candidate.candidate_id} references procurement rule ${ruleId} for ${rule.applies_to_node_id} instead of ${candidate.node_id}`);
      }
    });
  });

  if (requiredCandidates === 0) {
    failGate(gate, 'no operational_required assembly candidates were found');
  }

  gate.metrics.operationalCandidateCount = requiredCandidates;
  gate.metrics.invalidQcComparators = invalidQcComparators;
  return gate;
}

function runReleaseGate(payload, idIndex, options = {}) {
  const gate = buildGate('release', 'Release Assembly');
  const requiredFileSet = new Set(payload.integrationTemplate?.required_files || []);
  const strictRelease = options.strictRelease === true;

  REQUIRED_RELEASE_FILES.forEach((fileName) => {
    if (!requiredFileSet.has(fileName)) {
      failGate(gate, `required_files does not include ${fileName}`);
    }
  });

  const releaseVersion = payload.integrationTemplate?.release_candidate?.release_version || '';
  const releaseTag = payload.integrationTemplate?.release_candidate?.tag || '';
  const semverPattern = /^\d+\.\d+\.\d+$/;
  if (!semverPattern.test(releaseVersion)) {
    failGate(gate, `release_version must follow semver (received "${releaseVersion}")`);
  }
  if (!/^v\d+\.\d+\.\d+$/.test(releaseTag)) {
    failGate(gate, `tag must follow vMAJOR.MINOR.PATCH (received "${releaseTag}")`);
  }

  let assembledNodeCount = 0;
  (payload.integrationTemplate?.assembly_candidates || []).forEach((candidate) => {
    const node = idIndex.nodes.get(candidate.node_id);
    if (!node) {
      return;
    }

    const sources = (candidate.source_ids || []).map((sourceId) => idIndex.sources.get(sourceId)).filter(Boolean);
    const qcRules = (candidate.qc_rule_ids || []).map((ruleId) => idIndex.qcRules.get(ruleId)).filter(Boolean);
    const procurementRules = (candidate.procurement_rule_ids || []).map((ruleId) => idIndex.procurementRules.get(ruleId)).filter(Boolean);
    const analyticalRecords = (candidate.analytical_record_ids || []).map((recordId) => idIndex.analytical.get(recordId)).filter(Boolean);

    const hasMissing =
      sources.length !== (candidate.source_ids || []).length
      || qcRules.length !== (candidate.qc_rule_ids || []).length
      || procurementRules.length !== (candidate.procurement_rule_ids || []).length
      || analyticalRecords.length !== (candidate.analytical_record_ids || []).length;

    if (hasMissing) {
      failGate(gate, `assembly ${candidate.candidate_id} has missing linked entities`);
      return;
    }

    assembledNodeCount += 1;
  });

  if (assembledNodeCount === 0) {
    failGate(gate, 'integration template could not assemble any complete node object');
  }

  if (!strictRelease) {
    gate.warnings.push('staging import confirmation is not enforced in non-strict mode');
  }

  gate.metrics.assembledNodeCount = assembledNodeCount;
  gate.metrics.strictRelease = strictRelease;
  return gate;
}

export function buildChiliOntologyValidationReport(payload, schemas, options = {}) {
  const syntaxGate = buildGate('syntax', 'JSON Syntax');
  if (options.loadErrors?.length) {
    options.loadErrors.forEach((error) => failGate(syntaxGate, error));
  }

  const gates = [syntaxGate];
  if (syntaxGate.status === 'failed') {
    const failedGateCount = gates.filter((gate) => gate.status === 'failed').length;
    return {
      generatedAt: new Date().toISOString(),
      overallStatus: failedGateCount > 0 ? 'failed' : 'passed',
      gates,
      summary: {
        totalGateCount: gates.length,
        passedGateCount: gates.length - failedGateCount,
        failedGateCount,
      },
    };
  }

  const schemaGate = runSchemaGate(payload, schemas);
  gates.push(schemaGate);

  const idIndex = collectIdIndex(payload);
  gates.push(runReferenceIntegrityGate(payload, idIndex));
  gates.push(runScientificDisciplineGate(payload, idIndex));
  gates.push(runOperationalReadinessGate(payload, idIndex));
  gates.push(runReleaseGate(payload, idIndex, options));

  const failedGateCount = gates.filter((gate) => gate.status === 'failed').length;
  const releaseVersion = payload.integrationTemplate?.release_candidate?.release_version
    || payload.sourceRegistry?.version
    || null;

  return {
    generatedAt: new Date().toISOString(),
    packageId: payload.sourceRegistry?.package_id || null,
    releaseVersion,
    overallStatus: failedGateCount > 0 ? 'failed' : 'passed',
    gates,
    summary: {
      totalGateCount: gates.length,
      passedGateCount: gates.length - failedGateCount,
      failedGateCount,
      unresolvedReferences: gates.find((gate) => gate.key === 'reference_integrity')?.metrics?.unresolvedReferences || 0,
      assembledNodeCount: gates.find((gate) => gate.key === 'release')?.metrics?.assembledNodeCount || 0,
    },
  };
}

export function renderChiliOntologyValidationSummary(report) {
  const lines = [];
  lines.push(`Chili ontology validation: ${report.overallStatus.toUpperCase()}`);
  if (report.packageId) {
    lines.push(`Package: ${report.packageId}`);
  }
  if (report.releaseVersion) {
    lines.push(`Release version: ${report.releaseVersion}`);
  }
  lines.push('');
  report.gates.forEach((gate) => {
    lines.push(`- ${gate.label}: ${gate.status.toUpperCase()}`);
    gate.errors.forEach((error) => lines.push(`  error: ${error}`));
    gate.warnings.forEach((warning) => lines.push(`  warning: ${warning}`));
  });
  lines.push('');
  lines.push(`Summary: ${report.summary.passedGateCount}/${report.summary.totalGateCount} gates passed`);
  return lines.join('\n');
}
