import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { buildKnowledgeDraftImportArtifacts } from './lib/obsidianKnowledgeDraftImport.mjs';

const DEFAULT_OUTPUT_ROOT = 'docs/knowledge-drafts';

function printUsage() {
  console.log([
    'Usage: node scripts/importObsidianDraftToKnowledgeDrafts.mjs --input <path> [options]',
    '',
    'Required:',
    '  --input <path>            Path to JSON created by obsidian:export-draft.',
    '',
    'Options:',
    '  --output-root <path>      Destination root for generated knowledge drafts. Default: docs/knowledge-drafts',
    '  --slug <name>             Override output folder slug. Default: derived from family_code',
    '  --overwrite               Allow overwriting an existing generated folder.',
    '  --check                   Validate and preview the import plan without writing files.',
    '  --help                    Show this message.',
  ].join('\n'));
}

function parseArgs(argv) {
  const args = {
    input: null,
    outputRoot: DEFAULT_OUTPUT_ROOT,
    slug: null,
    overwrite: false,
    check: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === '--overwrite') {
      args.overwrite = true;
      continue;
    }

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
    } else if (arg === '--output-root') {
      args.outputRoot = nextValue;
    } else if (arg === '--slug') {
      args.slug = nextValue;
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

async function pathExists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return false;
    }

    throw error;
  }
}

async function writeTextFile(filePath, text) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, text, 'utf8');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }

  if (!args.input) {
    throw new Error('Use --input to point at an obsidian draft export JSON file.');
  }

  const repoRoot = process.cwd();
  const inputPath = resolvePath(repoRoot, args.input);
  const outputRootPath = resolvePath(repoRoot, args.outputRoot);
  const outputRootDisplay = path.isAbsolute(args.outputRoot)
    ? args.outputRoot.replace(/\\/g, '/')
    : args.outputRoot.replace(/\\/g, '/');
  const exportArtifact = JSON.parse((await readFile(inputPath, 'utf8')).replace(/^\uFEFF/, ''));
  const importArtifacts = buildKnowledgeDraftImportArtifacts(exportArtifact, {
    slug: args.slug,
    outputRootDisplay,
  });
  const outputDirPath = path.join(outputRootPath, importArtifacts.folderSlug);

  console.log(`Family code: ${importArtifacts.primaryFamilyCode}`);
  console.log(`Package candidate: ${importArtifacts.primaryPackageCandidate ?? 'n/a'}`);
  console.log(`Output folder: ${path.relative(repoRoot, outputDirPath) || outputDirPath}`);
  console.log(`Generated files: ${importArtifacts.generatedFiles.join(', ')}`);
  console.log(`Scaffold coverage: PK01=${Object.values(importArtifacts.manifest.scaffold_assignments).filter((buckets) => buckets.includes('pk01')).length}, PK02=${Object.values(importArtifacts.manifest.scaffold_assignments).filter((buckets) => buckets.includes('pk02')).length}, PK03=${Object.values(importArtifacts.manifest.scaffold_assignments).filter((buckets) => buckets.includes('pk03')).length}`);

  if (args.check) {
    return;
  }

  if (await pathExists(outputDirPath)) {
    if (!args.overwrite) {
      throw new Error(`Output folder already exists: ${path.relative(repoRoot, outputDirPath) || outputDirPath}. Re-run with --overwrite to replace the generated files.`);
    }
  }

  for (const [fileName, contents] of Object.entries(importArtifacts.files)) {
    await writeTextFile(path.join(outputDirPath, fileName), contents);
  }

  console.log(`Imported Obsidian draft package to ${path.relative(repoRoot, outputDirPath) || outputDirPath}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});