import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const DEFAULT_HTML_PATH = '.github/skills/eval-review.html';
const DEFAULT_OUTPUT_PATH = '.github/skills/evals/report-data.json';

function printUsage() {
  console.log([
    'Usage: node scripts/extractSkillEvalReviewData.mjs [options]',
    '',
    'Options:',
    '  --input <path>   Source HTML file. Default: .github/skills/eval-review.html',
    '  --output <path>  Output JSON path. Default: .github/skills/evals/report-data.json',
    '  --help           Show this message.',
  ].join('\n'));
}

function parseArgs(argv) {
  const args = {
    input: DEFAULT_HTML_PATH,
    output: DEFAULT_OUTPUT_PATH,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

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

function extractEmbeddedData(htmlText) {
  const embeddedPattern = /const EMBEDDED_DATA = ([\s\S]*?);\n\n\s*const EVAL_CATALOG = /;
  const match = htmlText.match(embeddedPattern);

  if (!match?.[1]) {
    throw new Error('Could not locate EMBEDDED_DATA block in eval-review.html.');
  }

  try {
    return JSON.parse(match[1]);
  } catch (error) {
    throw new Error(`Failed to parse EMBEDDED_DATA: ${error instanceof Error ? error.message : String(error)}`);
  }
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
  const htmlText = await readFile(inputPath, 'utf8');
  const embeddedData = extractEmbeddedData(htmlText);

  await writeFile(outputPath, `${JSON.stringify(embeddedData, null, 2)}\n`, 'utf8');
  console.log(`Wrote eval review data: ${path.relative(repoRoot, outputPath)}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});