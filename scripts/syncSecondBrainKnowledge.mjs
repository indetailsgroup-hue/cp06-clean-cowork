/**
 * syncSecondBrainKnowledge.mjs
 * ─────────────────────────────────────────────────────────────────────────────
 * อ่าน Obsidian Second Brain vault → สร้าง aiSopKnowledgeBaseVault.ts อัตโนมัติ
 *
 * Usage:
 *   node scripts/syncSecondBrainKnowledge.mjs
 *   node scripts/syncSecondBrainKnowledge.mjs --vault-root "C:\path\to\Second Brain"
 *   node scripts/syncSecondBrainKnowledge.mjs --dry-run   (preview only)
 *
 * Env variable (fallback if --vault-root not provided):
 *   SECOND_BRAIN_VAULT_PATH="C:\Users\thai3\...\Second Brain"
 *
 * Output: src/components/tabs/ai-sop/aiSopKnowledgeBaseVault.ts
 */

import { readdir, readFile, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const OUTPUT_PATH = path.join(REPO_ROOT, 'src/components/tabs/ai-sop/aiSopKnowledgeBaseVault.ts');

// ─── Vault folder targets ──────────────────────────────────────────────────
const TECH_REF_SUBFOLDER = '03-Resources/Technical References';
const ZETTELKASTEN_SUBFOLDER = '05-Zettelkasten';
const INGREDIENT_KNOWLEDGE_SUBFOLDER = '03-Resources/Ingredient Knowledge';

// ─── Output paths ──────────────────────────────────────────────────────────
const INGREDIENT_GEN_DIR = path.join(REPO_ROOT, 'src/data/ingredient-knowledge/generated');

// ─── CLI args ──────────────────────────────────────────────────────────────
function parseArgs() {
  const argv = process.argv.slice(2);
  const args = { vaultRoot: null, dryRun: false, allowMissingVault: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--vault-root') args.vaultRoot = argv[++i];
    if (argv[i] === '--dry-run') args.dryRun = true;
    if (argv[i] === '--allow-missing-vault') args.allowMissingVault = true;
  }
  return args;
}

// ─── Resolve vault path ────────────────────────────────────────────────────
function resolveVaultPath(argVaultRoot) {
  // 1. CLI arg
  if (argVaultRoot) return argVaultRoot;

  // 2. Env variable
  const envPath = process.env.SECOND_BRAIN_VAULT_PATH;
  if (envPath) return envPath;

  // 3. Auto-detect mounted path (Cowork / Linux VM)
  const coworkMount = '/sessions/awesome-keen-ritchie/mnt/Second Brain';
  return coworkMount;
}

// ─── Read all .md files from a directory ──────────────────────────────────
async function readMarkdownFiles(dir) {
  try {
    const s = await stat(dir);
    if (!s.isDirectory()) return [];
  } catch {
    return [];
  }
  const entries = await readdir(dir);
  const mdFiles = entries.filter(f => f.endsWith('.md') && !f.startsWith('_') && !f.startsWith('README'));
  return Promise.all(mdFiles.map(async f => ({
    name: f,
    content: await readFile(path.join(dir, f), 'utf8'),
  })));
}

// ─── Extract slug key from Technical Reference filename ───────────────────
function techRefKey(filename) {
  // e.g. "2026-04 GMP 420 Thailand Compliance Technical Reference.md"
  // → "gmp 420"
  const stem = filename.replace(/\.md$/, '').replace(/^[\d-]+\s+/, '').replace(/ Technical Reference$/i, '');
  // Take first 3 meaningful words as the key
  const words = stem.toLowerCase().split(/\s+/).filter(w => w.length > 2).slice(0, 3);
  return words.join(' ');
}

// ─── Extract slug key from Zettelkasten filename ──────────────────────────
function zettelKey(filename) {
  // e.g. "20260413-018-Fingerroot-กระชาย-Essential-Oil-—-Natural-Antimicrobial-สำหรับ-Meat.md"
  // → "fingerroot กระชาย"
  const stem = filename.replace(/\.md$/, '').replace(/^\d+-\d+-/, '');
  const parts = stem.split('-').filter(p => p && p !== '—');
  // Take first 2-3 words
  const keyWords = parts.slice(0, 3).map(p => p.toLowerCase()).join(' ');
  return keyWords;
}

// ─── Parse Technical Reference → compact response string ──────────────────
function parseTechRef(content, filename) {
  const lines = content.split('\n');

  // Title
  const titleLine = lines.find(l => l.startsWith('# '));
  const title = titleLine ? titleLine.replace(/^#\s*/, '').replace(/^📑\s*Technical Reference:\s*/i, '').trim() : filename.replace('.md', '');

  // Extract "Core Objective" or first paragraph after metadata
  let objective = '';
  let inObjective = false;
  let paragraphCount = 0;
  for (const line of lines) {
    if (/^##.*Objective|^##.*Core|^##.*Overview/i.test(line)) { inObjective = true; continue; }
    if (inObjective && /^##/.test(line)) break;
    if (inObjective && line.trim() && !line.startsWith('**') && paragraphCount < 2) {
      objective += line.trim() + ' ';
      if (line.trim().endsWith('.') || line.trim().endsWith('ม')) paragraphCount++;
    }
  }
  objective = objective.trim().slice(0, 300);

  // Extract key numbers from tables (look for | Value | rows)
  const tableRows = [];
  let inTable = false;
  for (const line of lines) {
    if (line.includes('|') && line.includes('---')) { inTable = true; continue; }
    if (inTable && line.includes('|')) {
      const cells = line.split('|').map(c => c.trim()).filter(Boolean);
      if (cells.length >= 2 && !cells[0].toLowerCase().includes('parameter') && !cells[0].includes('---')) {
        // Take first 2 cells as key-value
        const label = cells[0].replace(/\*\*/g, '');
        const value = cells[1].replace(/\*\*/g, '');
        if (label && value && value !== ':---' && label !== ':---') {
          tableRows.push(`• ${label}: ${value}`);
        }
      }
    } else if (inTable && !line.includes('|') && line.trim()) {
      inTable = false;
    }
  }

  // Extract TCCK implications
  let tcckSection = '';
  let inTcck = false;
  for (const line of lines) {
    if (/^##.*TCCK|^##.*Application|^##.*Implication/i.test(line)) { inTcck = true; continue; }
    if (inTcck && /^##/.test(line)) break;
    if (inTcck && line.trim() && tcckSection.length < 400) {
      tcckSection += line.trim() + '\n';
    }
  }

  // Build response
  const parts = [`📚 ${title}:`];
  if (objective) parts.push('\n' + objective);
  if (tableRows.length > 0) {
    parts.push('\n\n📊 Key Data:\n' + tableRows.slice(0, 8).join('\n'));
  }
  if (tcckSection.trim()) {
    parts.push('\n\n🍛 TCCK:\n' + tcckSection.trim().slice(0, 300));
  }

  return parts.join('');
}

// ─── Parse Zettelkasten note → compact response string ────────────────────
function parseZettel(content, filename) {
  const lines = content.split('\n');

  // Title from H1
  const titleLine = lines.find(l => l.startsWith('# '));
  const title = titleLine ? titleLine.replace(/^#\s*Z-\d+:\s*/, '').trim() : filename.replace('.md', '');

  // Core Idea section
  let coreIdea = '';
  let inCore = false;
  for (const line of lines) {
    if (/^##.*Core Idea|^## 💡/i.test(line)) { inCore = true; continue; }
    if (inCore && /^##/.test(line)) break;
    if (inCore && line.trim() && !line.startsWith('>')) {
      coreIdea += line.trim() + ' ';
    }
  }
  coreIdea = coreIdea.trim().slice(0, 400);

  // Key Numbers table
  const keyNumbers = [];
  let inTable = false;
  for (const line of lines) {
    if (line.includes('|') && line.includes('---')) { inTable = true; continue; }
    if (inTable && line.includes('|')) {
      const cells = line.split('|').map(c => c.trim()).filter(Boolean);
      if (cells.length >= 2 && !cells[0].toLowerCase().includes('parameter') && !cells[0].includes('---')) {
        const label = cells[0].replace(/\*\*/g, '');
        const value = cells[1].replace(/\*\*/g, '');
        if (label && value && value !== ':---') {
          keyNumbers.push(`• ${label}: ${value}`);
        }
      }
    } else if (inTable && !line.includes('|') && line.trim()) {
      inTable = false;
    }
  }

  const parts = [`⚛️ ${title}:`];
  if (coreIdea) parts.push('\n' + coreIdea);
  if (keyNumbers.length > 0) {
    parts.push('\n\n📐 Key Numbers:\n' + keyNumbers.slice(0, 6).join('\n'));
  }

  return parts.join('');
}

// ─── Sanitize key for TypeScript object key ────────────────────────────────
function sanitizeKey(key) {
  return key.trim().toLowerCase()
    .replace(/[^a-z0-9ก-ฮเแโใไ ]/g, '')  // keep Thai + alphanumeric + space
    .replace(/\s+/g, ' ')
    .trim();
}

// ─── Main ──────────────────────────────────────────────────────────────────
async function main() {
  const args = parseArgs();
  const vaultRoot = resolveVaultPath(args.vaultRoot);

  console.log(`\n🔍 Second Brain Sync`);
  console.log(`   Vault: ${vaultRoot}`);
  console.log(`   Output: ${OUTPUT_PATH}`);
  if (args.dryRun) console.log('   Mode: DRY RUN (no files written)\n');

  // Verify vault exists
  try {
    await stat(vaultRoot);
  } catch {
    if (args.allowMissingVault) {
      console.warn(`⚠️  Vault not found: ${vaultRoot}`);
      console.warn('   Skipping sync because --allow-missing-vault was set.');
      return;
    }
    console.error(`❌ Vault not found: ${vaultRoot}`);
    console.error('   Set SECOND_BRAIN_VAULT_PATH env variable or use --vault-root <path>');
    process.exit(1);
  }

  const techRefDir = path.join(vaultRoot, TECH_REF_SUBFOLDER);
  const zettelDir = path.join(vaultRoot, ZETTELKASTEN_SUBFOLDER);

  // Read files
  const [techRefs, zettels] = await Promise.all([
    readMarkdownFiles(techRefDir),
    readMarkdownFiles(zettelDir),
  ]);

  console.log(`\n📚 Technical References: ${techRefs.length} files`);
  console.log(`⚛️  Zettelkasten: ${zettels.length} files`);

  // Generate entries
  const entries = new Map();

  // Technical References
  for (const { name, content } of techRefs) {
    const rawKey = techRefKey(name);
    const key = sanitizeKey(rawKey);
    if (!key || key.length < 3) continue;
    const value = parseTechRef(content, name);
    if (value.length > 50) entries.set(key, value);
  }

  // Zettelkasten (only Z-XXX notes)
  for (const { name, content } of zettels) {
    if (!/^\d{8}-\d{3}/.test(name)) continue; // skip non-Z files
    const rawKey = zettelKey(name);
    const key = sanitizeKey(rawKey);
    if (!key || key.length < 3) continue;
    const value = parseZettel(content, name);
    if (value.length > 50 && !entries.has(key)) {
      entries.set(key, value);
    }
  }

  console.log(`\n✅ Generated ${entries.size} knowledge entries`);

  if (args.dryRun) {
    console.log('\n📋 Preview (first 5 keys):');
    let count = 0;
    for (const [k, v] of entries) {
      if (count++ >= 5) break;
      console.log(`   "${k}": ${v.slice(0, 80)}...`);
    }
    return;
  }

  // Generate TypeScript file
  const now = new Date().toISOString();
  const tsLines = [
    `/**`,
    ` * aiSopKnowledgeBaseVault.ts`,
    ` * AUTO-GENERATED by scripts/syncSecondBrainKnowledge.mjs`,
    ` * DO NOT EDIT MANUALLY — regenerated on every sync`,
    ` * Last synced: ${now}`,
    ` * Source: ${vaultRoot}`,
    ` * Entries: ${entries.size} (${techRefs.length} Technical References + ${zettels.filter(z => /^\d{8}-\d{3}/.test(z.name)).length} Zettelkasten)`,
    ` */`,
    ``,
    `export const VAULT_RESPONSES: Record<string, string> = {`,
  ];

  for (const [key, value] of entries) {
    // Escape value for TypeScript string
    const escaped = value
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "\\'")
      .replace(/\n/g, '\\n');
    tsLines.push(`  '${key}': '${escaped}',`);
    tsLines.push(``);
  }

  tsLines.push(`};`);
  tsLines.push(``);

  const tsContent = tsLines.join('\n');
  await writeFile(OUTPUT_PATH, tsContent, 'utf8');

  console.log(`\n💾 Written: ${OUTPUT_PATH}`);
  console.log(`   ${tsContent.split('\n').length} lines, ${(tsContent.length / 1024).toFixed(1)} KB`);

  // ── PHASE 2: Sync Ingredient Knowledge JSON packages ──────────────────
  await syncIngredientPackages(vaultRoot, args.dryRun);

  console.log(`\n🎉 Sync complete!\n`);
}

// ─── JSON Auto-Repair (handles Obsidian truncation) ───────────────────────
// When editing in Obsidian, large JSON files can get an incomplete node
// appended at the end. This function detects and repairs common patterns.

function tryRepairJson(raw, filename) {
  // First: try parsing as-is
  try {
    JSON.parse(raw);
    return { content: raw, wasRepaired: false };
  } catch {
    // Fall through to repair
  }

  // Strategy 1: Find last valid closing of a node: "      }\n    },"
  // then close the nodes array + root object
  const patterns = [
    /\s{6}\}\n\s{4}\},/g,   // "      }\n    }," (node with trailing comma)
    /\s{6}\}\n\s{4}\}/g,    // "      }\n    }" (last node, no trailing comma)
  ];

  for (const pattern of patterns) {
    const matches = [...raw.matchAll(pattern)];
    if (matches.length === 0) continue;
    const lastMatch = matches[matches.length - 1];
    // Cut right after the last valid node (closing brace only, no comma)
    const cutAt = lastMatch.index + lastMatch[0].replace(/,$/, '').length;
    const candidate = raw.slice(0, cutAt) + '\n  ]\n}\n';
    try {
      JSON.parse(candidate);
      console.log(`   🔧 tryRepairJson: fixed ${filename} (trimmed ${raw.length - candidate.length} chars)`);
      return { content: candidate, wasRepaired: true };
    } catch {
      continue;
    }
  }

  // Strategy 2: Try removing content from last { (incomplete node start)
  const lastBrace = raw.lastIndexOf('\n    {');
  if (lastBrace > 0) {
    const beforeLastBrace = raw.slice(0, lastBrace).trimEnd();
    // Remove trailing comma if present
    const trimmed = beforeLastBrace.endsWith(',')
      ? beforeLastBrace.slice(0, -1)
      : beforeLastBrace;
    const candidate = trimmed + '\n  ]\n}\n';
    try {
      JSON.parse(candidate);
      console.log(`   🔧 tryRepairJson: fixed ${filename} (removed incomplete trailing node)`);
      return { content: candidate, wasRepaired: true };
    } catch { /* continue */ }
  }

  // Could not repair — return original (will fail at import time, caught later)
  console.error(`   ❌ tryRepairJson: could not repair ${filename}`);
  return { content: raw, wasRepaired: false };
}

// ─── Ingredient Knowledge Sync ────────────────────────────────────────────

async function syncIngredientPackages(vaultRoot, dryRun) {
  const ingredientDir = path.join(vaultRoot, INGREDIENT_KNOWLEDGE_SUBFOLDER);

  try {
    await stat(ingredientDir);
  } catch {
    console.log(`\n⚠️  No Ingredient Knowledge folder found — skipping ingredient sync`);
    console.log(`   (Create: ${ingredientDir})`);
    return;
  }

  // Find all *_family.json and *_nodes*.json files recursively
  const jsonFiles = await collectJsonFiles(ingredientDir);
  const packageFiles = jsonFiles.filter(f =>
    path.basename(f).endsWith('_family.json') ||
    path.basename(f).includes('_package.json')
  );

  console.log(`\n📦 Ingredient packages found: ${packageFiles.length}`);
  if (packageFiles.length === 0) {
    console.log(`   No *_family.json or *_package.json files found yet`);
    return;
  }

  if (dryRun) {
    packageFiles.forEach(f => console.log(`   ${path.relative(ingredientDir, f)}`));
    return;
  }

  // Copy JSON files to generated dir (with auto-repair for truncated files)
  const { mkdir, copyFile } = await import('node:fs/promises');
  await mkdir(INGREDIENT_GEN_DIR, { recursive: true });

  const copiedFiles = [];
  let repairedCount = 0;
  for (const srcPath of packageFiles) {
    const destName = path.basename(srcPath).replace('.json', '_package.json').replace('_package_package', '_package');
    const destPath = path.join(INGREDIENT_GEN_DIR, destName);

    // Auto-repair truncated/broken JSON before copying
    const raw = await readFile(srcPath, 'utf8');
    const { content: repairedContent, wasRepaired } = tryRepairJson(raw, path.basename(srcPath));
    if (wasRepaired) {
      repairedCount++;
      await writeFile(destPath, repairedContent, 'utf8');
      console.log(`   🔧 Repaired + Copied: ${path.basename(srcPath)} → generated/${destName}`);
    } else {
      await copyFile(srcPath, destPath);
      console.log(`   ✓ Copied: ${path.basename(srcPath)} → generated/${destName}`);
    }
    copiedFiles.push(destName);
  }
  if (repairedCount > 0) {
    console.log(`   ⚠️  Auto-repaired ${repairedCount} truncated JSON file(s). Review originals in vault.`);
  }

  // Regenerate ingredientPackages.ts with all copied files
  const importLines = copiedFiles.map((f, i) => {
    const varName = `pkg${i}`;
    const name = f.replace('.json', '');
    return { importLine: `import ${varName} from './${name}.json';`, varName };
  });

  const pkgTs = [
    `/**`,
    ` * ingredientPackages.ts`,
    ` * AUTO-GENERATED by scripts/syncSecondBrainKnowledge.mjs`,
    ` * DO NOT EDIT MANUALLY`,
    ` * Last synced: ${new Date().toISOString()}`,
    ` * Packages: ${copiedFiles.length}`,
    ` */`,
    ``,
    `import type { IngredientFamilyPackage } from '../types';`,
    ``,
    ...importLines.map(l => l.importLine),
    ``,
    `export const INGREDIENT_PACKAGES: IngredientFamilyPackage[] = [`,
    ...importLines.map(l => `  ${l.varName} as IngredientFamilyPackage,`),
    `];`,
    ``,
  ].join('\n');

  const pkgTsPath = path.join(INGREDIENT_GEN_DIR, 'ingredientPackages.ts');
  await writeFile(pkgTsPath, pkgTs, 'utf8');
  console.log(`\n💾 Updated: src/data/ingredient-knowledge/generated/ingredientPackages.ts`);
  console.log(`   ${copiedFiles.length} packages loaded`);
}

async function collectJsonFiles(dir) {
  const result = [];
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory() && entry.name !== 'schema') {
        const sub = await collectJsonFiles(fullPath);
        result.push(...sub);
      } else if (entry.isFile() && entry.name.endsWith('.json') && entry.name !== 'schema') {
        result.push(fullPath);
      }
    }
  } catch { /* ignore */ }
  return result;
}

main().catch(err => {
  console.error('❌ Sync failed:', err.message);
  process.exit(1);
});
