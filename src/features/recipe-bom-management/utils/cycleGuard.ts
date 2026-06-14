// src/features/recipe-bom-management/utils/cycleGuard.ts
//
// Pure write-time cycle guard for Recipe / BOM Management (A3) (Req 5.1, 5.2,
// 5.3; P3). This is the in-memory mirror of the `recipe_dependency` traversal
// `add_bom_line` performs before persisting a Sub_Recipe BomLine: adding the
// edge `parentRecipeId -> childRecipeId` must not create a Cycle in the
// recipe -> sub-recipe reference graph (including a direct self-reference where
// `parentRecipeId === childRecipeId`).
//
// The graph maps each recipe to the set of recipes it directly references as
// sub-recipes. Adding `parent -> child` closes a cycle exactly when `parent` is
// already reachable from `child` (or `parent === child`). This module is pure:
// no IO, no side effects, deterministic.

/**
 * True when adding the edge `parentRecipeId -> childRecipeId` to the recipe ->
 * sub-recipe reference graph would create a Cycle (Req 5.1, 5.2, 5.3; P3).
 *
 *   - A direct self-reference (`parentRecipeId === childRecipeId`) is always a
 *     cycle (Req 5.1).
 *   - Otherwise the edge closes a cycle iff `parentRecipeId` is reachable from
 *     `childRecipeId` along existing edges — i.e. the child already (directly or
 *     transitively) depends on the parent, so pointing the parent at the child
 *     would loop back (Req 5.2, 5.3).
 *
 * Reachability is a depth-first walk from `childRecipeId` with a visited set, so
 * it terminates on any graph (including one that already, defensively, contains
 * a cycle).
 *
 * @param graph         adjacency: recipe id -> set of directly-referenced
 *                      sub-recipe ids
 * @param parentRecipeId the recipe that would own the new Sub_Recipe BomLine
 * @param childRecipeId  the Sub_Recipe the new BomLine would reference
 * @returns `true` if the edge would create a cycle, `false` otherwise
 */
export function wouldCreateCycle(
  graph: ReadonlyMap<string, Set<string>>,
  parentRecipeId: string,
  childRecipeId: string,
): boolean {
  // Direct self-reference: a recipe can never include itself (Req 5.1).
  if (parentRecipeId === childRecipeId) {
    return true;
  }

  // The edge parent -> child closes a cycle iff parent is reachable from child.
  const visited = new Set<string>();
  const stack: string[] = [childRecipeId];

  while (stack.length > 0) {
    const current = stack.pop() as string;
    if (current === parentRecipeId) {
      return true;
    }
    if (visited.has(current)) {
      continue;
    }
    visited.add(current);

    const neighbors = graph.get(current);
    if (neighbors === undefined) {
      continue;
    }
    for (const neighbor of neighbors) {
      if (!visited.has(neighbor)) {
        stack.push(neighbor);
      }
    }
  }

  return false;
}
