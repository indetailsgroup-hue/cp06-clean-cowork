import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

import {
  buildObsidianDraftExport,
  parseObsidianNote,
  renderObsidianDraftExportMarkdown,
  validateObsidianNote,
} from './lib/obsidianExternalBrain.mjs';

const DEFAULT_JSON_OUTPUT = 'artifacts/obsidian-draft-export.json';

function printUsage() {
  console.log([
    'Usage: node scripts/exportObsidianDraftPackage.mjs --vault-root <path> [options]',
    '',
    'Required:',
    '  --vault-root <path>           Path to the Obsidian vault root or subfolder.',
    '  At least one of --family-code or --package-candidate must also be provided.',
    '',
    'Options:',
    '  --family-code <code>          Filter notes by family_code.',
    '  --package-candidate <label>   Filter notes by package_candidate.',
    '  --output-json <path>          Output JSON path. Default: artifacts/obsidian-draft-export.json',
    '  --output-markdown <path>      Optional markdown summary output path.',
    '  --stale-after-days <days>     Mark notes stale after this many days. Default: 90',
    '  --check                       Validate and summarize only; do not write files.',
    '  --fail-on-warning             Exit non-zero if warnings are present.',
    '  --help                        Show this message.',
  ].join('\n'));
}

function parseArgs(argv) {
  const args = {
    vaultRoot: null,
    familyCode: null,
    packageCandidate: null,
    outputJson: DEFAULT_JSON_OUTPUT,
    outputMarkdown: null,
    staleAfterDays: 90,
    check: false,
    failOnWarning: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === '--check') {
      args.check = true;
      continue;
    }

    if (arg === '--fail-on-warning') {
      args.failOnWarning = true;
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

    if (arg === '--vault-root') {
      args.vaultRoot = nextValue;
    } else if (arg === '--family-code') {
      args.familyCode = nextValue;
    } else if (arg === '--package-candidate') {
      args.packageCandidate = nextValue;
    } else if (arg === '--output-json') {
      args.outputJson = nextValue;
    } else if (arg === '--output-markdown') {
      args.outputMarkdown = nextValue;
    } else if (arg === '--stale-after-days') {
      args.staleAfterDays = Number.parseInt(nextValue, 10);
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

async function collectMarkdownFiles(rootPath) {
  const entries = await readdir(rootPath, { withFileTypes: true });
  const filePaths = [];

  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    const nextPath = path.join(rootPath, entry.name);
    if (entry.isDirectory()) {
      filePaths.push(...await collectMarkdownFiles(nextPath));
      continue;
    }

    if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      filePaths.push(nextPath);
    }
  }

  return filePaths;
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

  if (!args.vaultRoot) {
    throw new Error('Use --vault-root to point at the Obsidian vault or subfolder.');
  }

  if (!args.familyCode && !args.packageCandidate) {
    throw new Error('Provide at least one filter: --family-code or --package-candidate.');
  }

  if (!Number.isInteger(args.staleAfterDays) || args.staleAfterDays < 0) {
    throw new Error('--stale-after-days must be a non-negative integer.');
  }

  const repoRoot = process.cwd();
  const vaultRoot = resolvePath(repoRoot, args.vaultRoot);
  const vaultStats = await stat(vaultRoot);
  const markdownFiles = vaultStats.isDirectory() ? await collectMarkdownFiles(vaultRoot) : [vaultRoot];

  if (markdownFiles.length === 0) {
    throw new Error('No markdown files were found under the requested vault root.');
  }

  const referenceDate = new Date();
  const notes = [];
  const errors = [];
  const warnings = [];

  for (const filePath of markdownFiles) {
    const relativePath = path.relative(vaultRoot, filePath) || path.basename(filePath);
    const parsedNote = parseObsidianNote(await readFile(filePath, 'utf8'), relativePath);
    const validatedNote = validateObsidianNote(parsedNote, {
      referenceDate,
      staleAfterDays: args.staleAfterDays,
    });

    if (validatedNote.errors.length > 0) {
      errors.push(...validatedNote.errors.map((message) => `${validatedNote.filePath}: ${message}`));
      continue;
    }

    warnings.push(...validatedNote.warnings.map((message) => `${validatedNote.filePath}: ${message}`));
    notes.push(validatedNote);
  }

  if (errors.length > 0) {
    console.error('Obsidian draft export validation failed:');
    for (const error of errors) {
      console.error(`- ${error}`);
    }
    process.exitCode = 1;
    return;
  }

  const exportArtifact = buildObsidianDraftExport(notes, {
    generatedAt: referenceDate.toISOString(),
    vaultRoot: path.relative(repoRoot, vaultRoot).replace(/\\/g, '/'),
    familyCode: args.familyCode,
    packageCandidate: args.packageCandidate,
  });
  const allWarnings = [...new Set([...warnings, ...exportArtifact.warnings])];

  console.log(`Matched notes: ${exportArtifact.note_counts.total}`);
  console.log(`Family codes: ${exportArtifact.family_codes.join(', ') || 'none'}`);
  console.log(`Package candidates: ${exportArtifact.package_candidates.join(', ') || 'none'}`);
  console.log(`Warnings: ${allWarnings.length}`);

  if (!args.check) {
    const outputJsonPath = resolvePath(repoRoot, args.outputJson);
    await writeTextFile(outputJsonPath, `${JSON.stringify(exportArtifact, null, 2)}\n`);
    console.log(`Wrote JSON export: ${path.relative(repoRoot, outputJsonPath)}`);

    if (args.outputMarkdown) {
      const outputMarkdownPath = resolvePath(repoRoot, args.outputMarkdown);
      await writeTextFile(outputMarkdownPath, renderObsidianDraftExportMarkdown(exportArtifact));
      console.log(`Wrote markdown summary: ${path.relative(repoRoot, outputMarkdownPath)}`);
    }
  }

  if (allWarnings.length > 0) {
    console.log('Warnings:');
    for (const warning of allWarnings) {
      console.log(`- ${warning}`);
    }
  }

  if (args.failOnWarning && allWarnings.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});