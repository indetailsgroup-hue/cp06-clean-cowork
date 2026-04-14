import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const DEFAULT_HTML_PATH = '.github/skills/eval-review.html';
const DEFAULT_CATALOG_PATH = '.github/skills/evals/evals.json';
const DEFAULT_REPORT_DATA_PATH = '.github/skills/evals/report-data.json';
const EMBEDDED_DATA_COMMENT = '// ---- Embedded data (injected by scripts/generateSkillEvalReview.mjs) ----';

function printUsage() {
  console.log([
    'Usage: node scripts/generateSkillEvalReview.mjs [options]',
    '',
    'Options:',
    '  --input <path>        Source HTML file to update. Default: .github/skills/eval-review.html',
    '  --catalog <path>      Canonical eval catalog JSON. Default: .github/skills/evals/evals.json',
    '  --report-data <path>  Optional JSON payload to replace EMBEDDED_DATA before sync.',
    '                        If omitted, the script prefers .github/skills/evals/report-data.json when present,',
    '                        and falls back to the EMBEDDED_DATA already inside the HTML.',
    '  --output <path>       Output HTML path. Default: overwrite --input file.',
    '  --date <YYYY-MM-DD>   Override EVAL_CATALOG.updated_at value.',
    '  --check               Exit non-zero if the HTML would change, without writing.',
    '  --help                Show this message.',
  ].join('\n'));
}

function parseArgs(argv) {
  const args = {
    input: DEFAULT_HTML_PATH,
    catalog: DEFAULT_CATALOG_PATH,
    reportData: null,
    output: null,
    check: false,
    date: null,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === '--check') {
      args.check = true;
      continue;
    }

    if (arg === '--help') {
      args.help = true;
      continue;
    }

    const nextValue = argv[index + 1];
    if (!nextValue) {
      throw new Error(`Missing value for ${arg}`);
    }

    if (arg === '--input') {
      args.input = nextValue;
    } else if (arg === '--catalog') {
      args.catalog = nextValue;
    } else if (arg === '--report-data') {
      args.reportData = nextValue;
    } else if (arg === '--output') {
      args.output = nextValue;
    } else if (arg === '--date') {
      args.date = nextValue;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }

    index += 1;
  }

  return args;
}

function resolvePath(rootDir, targetPath) {
  return path.isAbsolute(targetPath) ? targetPath : path.join(rootDir, targetPath);
}

function assertObject(value, message) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(message);
  }
}

function parseJson(text, sourceLabel) {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`Failed to parse JSON from ${sourceLabel}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function tryReadText(filePath) {
  try {
    return await readFile(filePath, 'utf8');
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return null;
    }

    throw error;
  }
}

function parseCatalog(catalogText, sourceLabel) {
  const catalog = parseJson(catalogText, sourceLabel);

  assertObject(catalog, `${sourceLabel} must be a JSON object.`);
  if (typeof catalog.skill_name !== 'string' || catalog.skill_name.trim().length === 0) {
    throw new Error(`${sourceLabel} must contain a non-empty skill_name.`);
  }
  if (!Array.isArray(catalog.evals)) {
    throw new Error(`${sourceLabel} must contain an evals array.`);
  }

  catalog.evals.forEach((evalEntry, index) => {
    assertObject(evalEntry, `${sourceLabel} eval at index ${index} must be an object.`);
    if (typeof evalEntry.id !== 'number') {
      throw new Error(`${sourceLabel} eval at index ${index} must contain a numeric id.`);
    }
    if (typeof evalEntry.skill !== 'string' || evalEntry.skill.trim().length === 0) {
      throw new Error(`${sourceLabel} eval ${evalEntry.id} must contain a non-empty skill.`);
    }
  });

  return catalog;
}

function extractEmbeddedData(htmlText) {
  const embeddedPattern = /const EMBEDDED_DATA = ([\s\S]*?);\n\n\s*const EVAL_CATALOG = /;
  const match = htmlText.match(embeddedPattern);

  if (!match?.[1]) {
    throw new Error('Could not locate EMBEDDED_DATA block in eval-review.html.');
  }

  return parseJson(match[1], 'EMBEDDED_DATA block');
}

function buildEvalCatalog(catalog, updatedAt) {
  const evalIds = catalog.evals
    .map((evalEntry) => evalEntry.id)
    .sort((left, right) => left - right);

  return {
    skill_name: catalog.skill_name,
    updated_at: updatedAt,
    eval_ids: evalIds,
    eval_skill_map: Object.fromEntries(
      catalog.evals
        .slice()
        .sort((left, right) => left.id - right.id)
        .map((evalEntry) => [evalEntry.id, evalEntry.skill]),
    ),
  };
}

function normalizeEmbeddedData(embeddedData, catalogSkillName) {
  assertObject(embeddedData, 'Report data must be a JSON object.');

  const nextData = structuredClone(embeddedData);
  nextData.skill_name = catalogSkillName;

  if (nextData.benchmark && typeof nextData.benchmark === 'object' && !Array.isArray(nextData.benchmark)) {
    const benchmark = nextData.benchmark;
    const benchmarkRuns = Array.isArray(benchmark.runs) ? benchmark.runs : [];
    const benchmarkMetadata = benchmark.metadata && typeof benchmark.metadata === 'object' && !Array.isArray(benchmark.metadata)
      ? benchmark.metadata
      : {};
    const evalsRun = [...new Set(
      benchmarkRuns
        .map((run) => run?.eval_id)
        .filter((evalId) => typeof evalId === 'number'),
    )].sort((left, right) => left - right);

    benchmark.metadata = {
      ...benchmarkMetadata,
      skill_name: catalogSkillName,
      ...(evalsRun.length > 0 ? { evals_run: evalsRun } : {}),
    };
  }

  return nextData;
}

function replaceBlock(htmlText, pattern, replacementFactory, errorMessage) {
  let replaced = false;
  const nextText = htmlText.replace(pattern, (...args) => {
    replaced = true;
    return replacementFactory(...args);
  });

  if (!replaced) {
    throw new Error(errorMessage);
  }

  return nextText;
}

function buildNextHtml(htmlText, embeddedData, evalCatalog) {
  let nextHtml = htmlText.replace(
    /\/\/ ---- Embedded data \(injected by .*?\) ----/,
    EMBEDDED_DATA_COMMENT,
  );

  nextHtml = replaceBlock(
    nextHtml,
    /(const EMBEDDED_DATA = )([\s\S]*?)(;\n\n\s*const EVAL_CATALOG = )/,
    (fullMatch, prefix, currentValue, suffix) => `${prefix}${JSON.stringify(embeddedData)}${suffix}`,
    'Could not replace EMBEDDED_DATA block in eval-review.html.',
  );

  nextHtml = replaceBlock(
    nextHtml,
    /(const EVAL_CATALOG = )([\s\S]*?)(;\n\n\s*\/\/ ---- State ----)/,
    (fullMatch, prefix, currentValue, suffix) => `${prefix}${JSON.stringify(evalCatalog, null, 2)}${suffix}`,
    'Could not replace EVAL_CATALOG block in eval-review.html.',
  );

  return nextHtml;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }

  const repoRoot = process.cwd();
  const inputPath = resolvePath(repoRoot, args.input);
  const catalogPath = resolvePath(repoRoot, args.catalog);
  const defaultReportDataPath = resolvePath(repoRoot, DEFAULT_REPORT_DATA_PATH);
  const outputPath = resolvePath(repoRoot, args.output || args.input);
  const updatedAt = args.date || new Date().toISOString().slice(0, 10);

  const [htmlText, catalogText] = await Promise.all([
    readFile(inputPath, 'utf8'),
    readFile(catalogPath, 'utf8'),
  ]);

  const catalog = parseCatalog(catalogText, catalogPath);
  const explicitReportDataPath = args.reportData ? resolvePath(repoRoot, args.reportData) : null;
  const implicitReportDataText = explicitReportDataPath === null
    ? await tryReadText(defaultReportDataPath)
    : null;
  const embeddedData = explicitReportDataPath
    ? parseJson(await readFile(explicitReportDataPath, 'utf8'), args.reportData)
    : implicitReportDataText
      ? parseJson(implicitReportDataText, path.relative(repoRoot, defaultReportDataPath))
      : extractEmbeddedData(htmlText);
  const normalizedEmbeddedData = normalizeEmbeddedData(embeddedData, catalog.skill_name);
  const evalCatalog = buildEvalCatalog(catalog, updatedAt);
  const nextHtml = buildNextHtml(htmlText, normalizedEmbeddedData, evalCatalog);

  if (args.check) {
    if (nextHtml !== htmlText) {
      console.error(`Eval review drift detected: ${path.relative(repoRoot, outputPath)}`);
      process.exitCode = 1;
      return;
    }

    console.log(`Eval review is in sync: ${path.relative(repoRoot, outputPath)}`);
    return;
  }

  if (nextHtml === htmlText && outputPath === inputPath) {
    console.log(`No changes needed: ${path.relative(repoRoot, outputPath)}`);
    return;
  }

  await writeFile(outputPath, nextHtml, 'utf8');
  console.log(`Wrote eval review: ${path.relative(repoRoot, outputPath)}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});