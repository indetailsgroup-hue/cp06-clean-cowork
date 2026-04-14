import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

import {
  DEFAULT_CHILI_ONTOLOGY_DATA_DIR,
  DEFAULT_CHILI_ONTOLOGY_REPORT_PATH,
  DEFAULT_CHILI_ONTOLOGY_SCHEMA_DIR,
  buildChiliOntologyValidationReport,
  loadChiliOntologyValidationInputs,
  renderChiliOntologyValidationSummary,
} from './lib/chiliOntologyValidation.mjs';

function readArgValue(flagName) {
  const exactIndex = process.argv.findIndex((argument) => argument === flagName);
  if (exactIndex >= 0) {
    return process.argv[exactIndex + 1]?.trim() || null;
  }

  const prefix = `${flagName}=`;
  const inlineArgument = process.argv.find((argument) => argument.startsWith(prefix));
  if (inlineArgument) {
    return inlineArgument.slice(prefix.length).trim() || null;
  }

  return null;
}

const dataDir = readArgValue('--data-dir') || DEFAULT_CHILI_ONTOLOGY_DATA_DIR;
const schemaDir = readArgValue('--schema-dir') || DEFAULT_CHILI_ONTOLOGY_SCHEMA_DIR;
const reportPath = readArgValue('--report-file') || DEFAULT_CHILI_ONTOLOGY_REPORT_PATH;
const strictRelease = process.argv.includes('--strict-release');
const printJson = process.argv.includes('--print-json');

async function writeReport(report) {
  const resolvedPath = resolve(reportPath);
  await mkdir(dirname(resolvedPath), { recursive: true });
  await writeFile(resolvedPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  return resolvedPath;
}

async function main() {
  const loaded = await loadChiliOntologyValidationInputs({ dataDir, schemaDir });
  const report = buildChiliOntologyValidationReport(loaded.data, loaded.schemas, {
    strictRelease,
    loadErrors: loaded.loadErrors,
  });

  const outputPath = await writeReport(report);
  if (printJson) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(renderChiliOntologyValidationSummary(report));
    console.log(`\nWrote report: ${outputPath}`);
  }

  if (report.overallStatus !== 'passed') {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
