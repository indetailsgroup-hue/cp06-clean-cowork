/**
 * generateIngredientTemplate.mjs
 * ─────────────────────────────────────────────────────────────────────────────
 * CLI tool: scaffold a new ingredient family JSON in Second Brain vault
 *
 * Usage:
 *   node scripts/generateIngredientTemplate.mjs --family-id LEMONGRASS --thai-name ตะไคร้ --en-name "Lemongrass"
 *   node scripts/generateIngredientTemplate.mjs --family-id FINGERROOT --thai-name กระชาย --en-name "Fingerroot"
 *   node scripts/generateIngredientTemplate.mjs --list   (show all existing families)
 *
 * Output: Second Brain/03-Resources/Ingredient Knowledge/<slug>/<slug>_family.json
 */

import { writeFile, mkdir, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

const COWORK_VAULT = '/sessions/awesome-keen-ritchie/mnt/Second Brain';
const INGREDIENT_SUBFOLDER = '03-Resources/Ingredient Knowledge';

function resolveVaultPath() {
  const env = process.env.SECOND_BRAIN_VAULT_PATH;
  if (env) return env;
  return COWORK_VAULT;
}

function parseArgs() {
  const argv = process.argv.slice(2);
  const args = { familyId: null, thaiName: null, enName: null, list: false, species: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--family-id')  args.familyId  = argv[++i];
    if (argv[i] === '--thai-name')  args.thaiName  = argv[++i];
    if (argv[i] === '--en-name')    args.enName    = argv[++i];
    if (argv[i] === '--species')    args.species   = argv[++i];
    if (argv[i] === '--list')       args.list      = true;
  }
  return args;
}

function toSlug(familyId) {
  return familyId.toLowerCase().replace(/[^a-z0-9]/g, '_');
}

function buildTemplate(familyId, thaiName, enName, species) {
  const today = new Date().toISOString().split('T')[0];
  const slug = toSlug(familyId);

  return {
    schema_version: '1.0',
    family_id: familyId.toUpperCase(),
    family_name_th: thaiName,
    family_name_en: enName,
    generated_at: today,
    author: 'TCCK Knowledge System',
    source_refs: [
      '⚠️ TODO: Add peer-reviewed sources',
      'TCCK Research Session'
    ],
    nodes: [
      {
        node_id: familyId.toUpperCase(),
        parent_id: null,
        node_level: 1,
        node_status: 'provisional',
        canonical_name: enName,
        thai_name: thaiName,
        synonyms: ['⚠️ TODO: Add synonyms'],
        species: species || '⚠️ TODO: Add Linnean binomial',
        classification_type: 'taxonomic',
        ambiguity_status: 'clear',
        evidence_count: 0,
        source_domains: ['food_chemistry', 'sensory_science'],
        taxonomy_type: '⚠️ TODO: Add taxonomy',
        thai_culinary_priority: 'high',
        commercial_importance: 'high',
        research_depth: 'shallow',
        last_updated: today,
        family_overview: {
          definition: `⚠️ TODO: Define ${thaiName} — species, key compounds, sensory signature`,
          why_matters: `⚠️ TODO: Why does ${thaiName} matter in Thai food systems?`,
          subdivision_logic: '⚠️ TODO: How to subdivide? (cultivar / maturity / form / region)',
          key_variation_axes: [
            '⚠️ TODO: Axis 1 (e.g., cultivar / regional variety)',
            '⚠️ TODO: Axis 2 (e.g., maturity stage)',
            '⚠️ TODO: Axis 3 (e.g., processing form)',
          ]
        }
      },
      {
        node_id: `${familyId.toUpperCase()}-MAIN`,
        parent_id: familyId.toUpperCase(),
        node_level: 2,
        node_status: 'provisional',
        canonical_name: `${enName} (Main Type)`,
        thai_name: `${thaiName} (หลัก)`,
        synonyms: [],
        species: species || null,
        classification_type: 'culinary',
        ambiguity_status: 'clear',
        evidence_count: 0,
        source_domains: ['food_chemistry', 'sensory_science'],
        taxonomy_type: '⚠️ TODO',
        thai_culinary_priority: 'high',
        commercial_importance: 'high',
        research_depth: 'shallow',
        last_updated: today,
        functional_roles: [
          { role: '⚠️ TODO: primary_role', evidence: 'inferred', notes: '⚠️ TODO' }
        ],
        intensity_profile: {
          overall_impact: 0.0,
          umami: 0.0, sweetness: 0.0, saltiness: 0.0,
          sourness: 0.0, bitterness: 0.0, heat: 0.0,
          aroma_strength: 0.0, pungency: 0.0, astringency: 0.0,
          herbal_freshness: 0.0, sulfur_intensity: 0.0,
          fatty_richness: 0.0, color_impact: 0.0,
          confidence: 'low',
          notes: '⚠️ TODO: Fill in 0.0–1.0 values based on evidence'
        },
        aroma_architecture: {
          top_note: '⚠️ TODO',
          middle_note: '⚠️ TODO',
          base_note: '⚠️ TODO',
          dominant_layer: 'middle',
          role_in_thai_system: '⚠️ TODO',
          aroma_function: 'body',
          key_volatile_compounds: ['⚠️ TODO: List key VOCs']
        },
        processing_behavior: {
          heat_response: '⚠️ TODO',
          volatility: 'medium',
          water_solubility: 'medium',
          oil_behavior: '⚠️ TODO',
          maillard_participation: false,
          enzymatic_release: '⚠️ TODO',
          oxidation_sensitivity: 'medium',
          degradation_risks: ['⚠️ TODO'],
          bitterness_risks: ['⚠️ TODO'],
          color_changes: '⚠️ TODO',
          coconut_milk_compatibility: '⚠️ TODO',
          frying_roasting_simmering: '⚠️ TODO'
        },
        chemical_composition: {
          key_compounds: [
            { compound: '⚠️ TODO: Primary compound', value: '⚠️ TODO', significance: '⚠️ TODO', evidence: 'inferred' }
          ]
        },
        usage_constraints: {
          recommended_range: '⚠️ TODO: g per 10kg batch',
          practical_thai_range: '⚠️ TODO: % of paste weight [inferred]',
          overuse_effects: ['⚠️ TODO'],
          sensory_overload_risks: ['⚠️ TODO'],
          bitterness_risks: ['⚠️ TODO'],
          instability_risks: ['⚠️ TODO'],
          safety_concerns: ['⚠️ TODO'],
          allergen_concerns: ['⚠️ TODO'],
          storage_limits: '⚠️ TODO',
          lot_variability_notes: '⚠️ TODO',
          evidence: 'inferred'
        },
        temporal_profile: {
          onset: '⚠️ TODO',
          peak: '⚠️ TODO',
          finish: '⚠️ TODO',
          lingering_effects: '⚠️ TODO',
          aftertaste: '⚠️ TODO',
          trigeminal_persistence: 'low',
          aroma_persistence: 'medium'
        },
        thai_system_fit: [
          {
            system: '⚠️ TODO: Which Thai dish?',
            fit_level: 'high',
            role: '⚠️ TODO: What role?',
            pairing_notes: '⚠️ TODO'
          }
        ],
        central_kitchen: {
          repeatability_risk: 'medium',
          lot_variability: 'medium',
          best_form_for_scale: '⚠️ TODO',
          prep_difficulty: 'medium',
          process_losses: '⚠️ TODO',
          aroma_stability: 'medium',
          storage_stability: 'medium',
          batching_suitability: 'good',
          chilled_frozen_suitability: '⚠️ TODO',
          qc_checkpoints: ['⚠️ TODO: QC checkpoint 1', '⚠️ TODO: QC checkpoint 2'],
          key_failure_modes: ['⚠️ TODO: Failure mode 1']
        }
      }
    ]
  };
}

async function listExisting(vaultRoot) {
  const ingredientDir = path.join(vaultRoot, INGREDIENT_SUBFOLDER);
  const entries = await readdir(ingredientDir, { withFileTypes: true }).catch(() => []);
  const families = entries
    .filter(e => e.isDirectory() && e.name !== 'schema')
    .map(e => e.name);
  if (families.length === 0) {
    console.log('No ingredient families found yet.');
    return;
  }
  console.log('\n📦 Existing ingredient families:');
  for (const f of families) {
    const jsonFiles = await readdir(path.join(ingredientDir, f)).catch(() => []);
    const pkg = jsonFiles.find(j => j.endsWith('_family.json'));
    console.log(`  ${f}/${pkg || '(no _family.json yet)'}`);
  }
}

async function main() {
  const args = parseArgs();
  const vaultRoot = resolveVaultPath();

  if (args.list) {
    await listExisting(vaultRoot);
    return;
  }

  if (!args.familyId || !args.thaiName || !args.enName) {
    console.log(`
Usage:
  node scripts/generateIngredientTemplate.mjs --family-id ID --thai-name ไทย --en-name "English"

Options:
  --family-id    Unique ID in UPPERCASE (e.g., LEMONGRASS, FINGERROOT)
  --thai-name    Thai name (e.g., ตะไคร้)
  --en-name      English name (e.g., "Lemongrass")
  --species      Optional: Linnean binomial (e.g., "Cymbopogon citratus")
  --list         List all existing ingredient families

Examples:
  node scripts/generateIngredientTemplate.mjs --family-id LEMONGRASS --thai-name ตะไคร้ --en-name "Lemongrass" --species "Cymbopogon citratus"
  node scripts/generateIngredientTemplate.mjs --family-id FINGERROOT --thai-name กระชาย --en-name "Fingerroot" --species "Boesenbergia pandurata"
  node scripts/generateIngredientTemplate.mjs --family-id TURMERIC --thai-name ขมิ้นชัน --en-name "Turmeric" --species "Curcuma longa"
  node scripts/generateIngredientTemplate.mjs --family-id KAPI --thai-name กะปิ --en-name "Shrimp Paste"
`);
    return;
  }

  const slug = toSlug(args.familyId);
  const outDir = path.join(vaultRoot, INGREDIENT_SUBFOLDER, slug);
  const outFile = path.join(outDir, `${slug}_family.json`);

  try { await stat(outFile); console.log(`⚠️  Already exists: ${outFile}\n   Use --list to see all families.`); return; } catch { /* ok */ }

  await mkdir(outDir, { recursive: true });
  const template = buildTemplate(args.familyId, args.thaiName, args.enName, args.species);
  await writeFile(outFile, JSON.stringify(template, null, 2), 'utf8');

  console.log(`\n✅ Created: ${outFile}`);
  console.log(`\n📋 Next steps:`);
  console.log(`   1. Open file in Obsidian or VS Code`);
  console.log(`   2. Search for "⚠️ TODO" — 17 placeholders to fill`);
  console.log(`   3. Fill L1 family_overview first, then L2 analysis`);
  console.log(`   4. Add L3 subtypes/cultivars as needed`);
  console.log(`   5. Add L4 processing forms as needed`);
  console.log(`   6. Run: npm run sync:kb  (auto-injects into ERP AI SOP)`);
  console.log(`\n💡 Use the HIERARCHICAL EXTRACTION PROMPT to fill each node:\n   "Build full food science knowledge for node: ${args.thaiName}"`);
}

main().catch(err => {
  console.error('❌ Error:', err.message);
  process.exit(1);
});
