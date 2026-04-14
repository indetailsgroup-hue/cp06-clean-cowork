/**
 * ingredientKnowledgeStore.ts
 * ───────────────────────────────────────────────────────────────────────────
 * Loads all IngredientFamilyPackage JSON files bundled at build time,
 * builds a queryable in-memory store, and exposes lookup helpers used by
 * the AI SOP tab and MasterSauceTab ingredient panels.
 *
 * JSON files are imported via Vite's `import.meta.glob` — no runtime fetch needed.
 */

import type {
  IngredientFamilyPackage,
  IngredientNode,
  IngredientKnowledgeStore,
  NodeLevel,
  ThaiDishSystem,
} from './types';

// ─── Vite glob import — picks up all ingredient JSON packages ──────────────
// Bundles every JSON in Second Brain... that's impractical at build time.
// Instead, we use statically imported seed data plus a runtime-loadable path.
// For now, import the pepper family directly.

// This will be auto-populated by scripts/syncSecondBrainKnowledge.mjs
// pointing to src/data/ingredient-knowledge/generated/
import { INGREDIENT_PACKAGES } from './generated/ingredientPackages';

// ─── Store singleton ───────────────────────────────────────────────────────

let _store: IngredientKnowledgeStore | null = null;

function buildStore(packages: IngredientFamilyPackage[]): IngredientKnowledgeStore {
  const nodes = new Map<string, IngredientNode>();
  const byLevel = new Map<NodeLevel, IngredientNode[]>([[1, []], [2, []], [3, []], [4, []]]);
  const byFamily = new Map<string, IngredientNode[]>();

  for (const pkg of packages) {
    const familyNodes: IngredientNode[] = [];

    for (const node of pkg.nodes) {
      nodes.set(node.node_id, node);

      const levelArr = byLevel.get(node.node_level);
      if (levelArr) levelArr.push(node);

      familyNodes.push(node);
    }

    byFamily.set(pkg.family_id, familyNodes);
  }

  return { nodes, byLevel, byFamily };
}

function getStore(): IngredientKnowledgeStore {
  if (!_store) {
    _store = buildStore(INGREDIENT_PACKAGES);
  }
  return _store;
}

// ─── Query helpers ─────────────────────────────────────────────────────────

/** Get a node by its node_id */
export function getNode(nodeId: string): IngredientNode | undefined {
  return getStore().nodes.get(nodeId);
}

/** Get all nodes at a given level */
export function getNodesByLevel(level: NodeLevel): IngredientNode[] {
  return getStore().byLevel.get(level) ?? [];
}

/** Get all nodes for a family */
export function getFamily(familyId: string): IngredientNode[] {
  return getStore().byFamily.get(familyId) ?? [];
}

/** Get all children of a node */
export function getChildren(parentId: string): IngredientNode[] {
  const store = getStore();
  const result: IngredientNode[] = [];
  for (const node of store.nodes.values()) {
    if (node.parent_id === parentId) result.push(node);
  }
  return result;
}

/**
 * Text search across canonical_name, thai_name, and synonyms.
 * Used by the AI SOP keyword lookup.
 */
export function searchNodes(query: string): IngredientNode[] {
  const q = query.toLowerCase();
  const results: IngredientNode[] = [];
  for (const node of getStore().nodes.values()) {
    const inName = node.canonical_name.toLowerCase().includes(q)
      || node.thai_name.toLowerCase().includes(q);
    const inSynonyms = node.synonyms.some(s => s.toLowerCase().includes(q));
    if (inName || inSynonyms) results.push(node);
  }
  return results;
}

/**
 * Get nodes that fit a Thai dish system.
 * Returns nodes where fit_level is 'essential' or 'high'.
 */
export function getNodesForDishSystem(system: ThaiDishSystem | string): IngredientNode[] {
  const results: IngredientNode[] = [];
  for (const node of getStore().nodes.values()) {
    const fit = node.thai_system_fit?.find(f => f.system === system);
    if (fit && (fit.fit_level === 'essential' || fit.fit_level === 'high')) {
      results.push(node);
    }
  }
  return results;
}

/**
 * Generate an AI response string from a node — used by findAiSopReply
 */
export function nodeToAiResponse(node: IngredientNode): string {
  const lines: string[] = [];

  lines.push(`🌿 ${node.thai_name} (${node.canonical_name}) — L${node.node_level} Knowledge Object`);
  lines.push(`Status: ${node.node_status} | Research: ${node.research_depth} | Evidence: ${node.evidence_count} sources`);

  if (node.family_overview) {
    lines.push(`\n${node.family_overview.definition.slice(0, 200)}`);
  }

  if (node.functional_roles?.length) {
    const roles = node.functional_roles
      .map(r => `${r.role} (${r.evidence})`)
      .slice(0, 5)
      .join(', ');
    lines.push(`\n🎯 Functions: ${roles}`);
  }

  if (node.intensity_profile) {
    const ip = node.intensity_profile;
    lines.push(`\n📊 Intensity: Heat ${ip.heat.toFixed(1)} | Aroma ${ip.aroma_strength.toFixed(1)} | Color ${ip.color_impact.toFixed(1)} | Confidence: ${ip.confidence}`);
  }

  if (node.aroma_architecture) {
    const aa = node.aroma_architecture;
    lines.push(`\n🎵 Top: ${aa.top_note.slice(0, 60)} | Role: ${aa.aroma_function}`);
  }

  if (node.central_kitchen) {
    const ck = node.central_kitchen;
    lines.push(`\n🏭 Central Kitchen: ${ck.best_form_for_scale} | Repeatability: ${ck.repeatability_risk} | Batching: ${ck.batching_suitability}`);
    if (ck.qc_checkpoints.length > 0) {
      lines.push(`QC: ${ck.qc_checkpoints.slice(0, 2).join(' | ')}`);
    }
  }

  if (node.thai_system_fit?.length) {
    const essential = node.thai_system_fit
      .filter(f => f.fit_level === 'essential')
      .map(f => f.system)
      .join(', ');
    if (essential) lines.push(`\n✅ Essential for: ${essential}`);
  }

  return lines.join('\n');
}

/**
 * Quick summary for AI SOP keyword lookup — short version
 */
export function nodeToShortResponse(node: IngredientNode): string {
  const ip = node.intensity_profile;
  const ck = node.central_kitchen;
  const roles = node.functional_roles?.slice(0, 3).map(r => r.role).join(', ') ?? '';

  return [
    `🌿 ${node.thai_name} [L${node.node_level}/${node.node_status}]`,
    roles ? `Functions: ${roles}` : '',
    ip ? `Heat ${ip.heat.toFixed(1)} | Aroma ${ip.aroma_strength.toFixed(1)} | Color ${ip.color_impact.toFixed(1)}` : '',
    ck ? `Best form: ${ck.best_form_for_scale} | ${ck.repeatability_risk} risk` : '',
    node.central_kitchen?.key_failure_modes?.[0] ? `⚠️ Failure: ${node.central_kitchen.key_failure_modes[0]}` : '',
  ].filter(Boolean).join('\n');
}

/** Total node count */
export function getNodeCount(): number {
  return getStore().nodes.size;
}
