import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { evaluateObsidianRagSuite, renderObsidianRagEvalSummary } from './lib/obsidianExternalBrain.mjs';

const DEFAULT_INPUT_PATH = 'artifacts/obsidian-rag-eval.template.json';
const DEFAULT_OUTPUT_PATH = 'artifacts/obsidian-rag-eval-summary.json';

function printUsage() {
  console.log([
    'Usage: node scripts/evaluateObsidianRag.mjs [options]',
    '',
    'Options:',
    '  --input <path>                 Input evaluation JSON. Default: artifacts/obsidian-rag-eval.template.json',
    '  --output <path>                Output summary JSON. Default: artifacts/obsidian-rag-eval-summary.json',
    '  --json                         Print summary JSON to stdout.',
    '  --check                        Exit non-zero unless readiness is ready.',
    '  --allow-ready-with-notes       With --check, allow ready_with_notes to pass.',
    '  --help                         Show this message.',
  ].join('\n'));
}

function parseArgs(argv) {
  const args = {
    input: DEFAULT_INPUT_PATH,
    output: DEFAULT_OUTPUT_PATH,
    json: false,
    check: false,
    allowReadyWithNotes: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === '--json') {
      args.json = true;
      continue;
    }

    if (arg === '--check') {
      args.check = true;
      continue;
    }

    if (arg === '--allow-ready-with-notes') {
      args.allowReadyWithNotes = true;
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
    } else if (arg === '--output') {
      args.output = nextValue;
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

async function writeJsonFile(filePath, value) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }

  const repoRoot = process.cwd();
  const inputPath = resolvePath(repoRoot, args.input);
  const outputPath = resolvePath(repoRoot, args.output);
  const inputSuite = JSON.parse((await readFile(inputPath, 'utf8')).replace(/^\uFEFF/, ''));
  const result = evaluateObsidianRagSuite(inputSuite);

  await writeJsonFile(outputPath, result);

  if (args.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(renderObsidianRagEvalSummary(result));
    console.log(`Wrote evaluation summary: ${path.relative(repoRoot, outputPath)}`);
  }

  if (args.check) {
    const pass = result.readiness === 'ready' || (args.allowReadyWithNotes && result.readiness === 'ready_with_notes');
    if (!pass) {
      process.exitCode = 1;
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});