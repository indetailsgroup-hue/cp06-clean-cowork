import { getIngredientTaxonomyDefinitions } from '../../../data/app-config/ingredientTaxonomyRuntime';
import type { IngredientTaxonomyClassification, IngredientTaxonomyDefinition, SupplierSyncItem } from '../../../types';
import { mapStorageLabel } from './storage';

const normalizePipeCategory = (value?: string) => (value || '').replace(/\s+/g, ' ').trim();

const normalizeSearchText = (value: string) => value.toLowerCase().replace(/\s+/g, ' ').trim();

const normalizeLabelText = (value?: string) => (value || '').replace(/\s+/g, ' ').trim().toLowerCase();

const buildCategoryHierarchyIds = (definition: IngredientTaxonomyDefinition) => ([
  `lifecycle:${definition.lifecycleCode}`,
  `l1:${definition.mainCategoryCode}`,
  `l2:${definition.subCategoryCode}`,
  `l3:${definition.specificTypeCode}`,
]);

const toClassification = (definition: IngredientTaxonomyDefinition): IngredientTaxonomyClassification => ({
  lifecycleCode: definition.lifecycleCode,
  lifecycleLabel: definition.lifecycleLabel,
  mainCategoryCode: definition.mainCategoryCode,
  mainCategory: definition.mainCategoryLabel,
  subCategoryCode: definition.subCategoryCode,
  subCategory: definition.subCategoryLabel,
  specificTypeCode: definition.specificTypeCode,
  specificType: definition.specificTypeLabel,
  storageConditionCode: definition.storageConditionCode,
  storage: definition.storageConditionLabel,
  gpcBrickCode: definition.gpcBrickCode,
  ledgerCode: definition.ledgerCode,
  defaultYieldPct: definition.defaultYieldPct,
  shelfLifeDays: definition.shelfLifeDays,
  allergenTags: [...definition.allergenTags],
  categoryHierarchyIds: buildCategoryHierarchyIds(definition),
});

const extractHierarchyCode = (categoryHierarchyIds: string[] | undefined, prefix: string) => (
  categoryHierarchyIds?.find((entry) => entry.startsWith(prefix))?.slice(prefix.length) || null
);

const scoreDefinition = (searchText: string, definition: IngredientTaxonomyDefinition) => definition.matchKeywords.reduce((score, keyword) => {
  const normalizedKeyword = normalizeSearchText(keyword);
  return normalizedKeyword && searchText.includes(normalizedKeyword)
    ? score + normalizedKeyword.length
    : score;
}, 0);

function getTaxonomyDefinitions(taxonomyDefinitions?: IngredientTaxonomyDefinition[]): IngredientTaxonomyDefinition[] {
  return taxonomyDefinitions ?? getIngredientTaxonomyDefinitions();
}

export function resolveIngredientTaxonomyDefinitionFromText(
  text: string,
  taxonomyDefinitions?: IngredientTaxonomyDefinition[],
): IngredientTaxonomyDefinition | null {
  const searchText = normalizeSearchText(text);
  const availableDefinitions = getTaxonomyDefinitions(taxonomyDefinitions);

  const bestMatch = availableDefinitions.reduce<{
    definition: IngredientTaxonomyDefinition;
    score: number;
    index: number;
  } | null>((currentBest, definition, index) => {
    const score = scoreDefinition(searchText, definition);

    if (score <= 0) {
      return currentBest;
    }

    if (!currentBest || score > currentBest.score || (score === currentBest.score && index < currentBest.index)) {
      return { definition, score, index };
    }

    return currentBest;
  }, null);

  return bestMatch?.definition || null;
}

export function resolveIngredientTaxonomyClassificationFromCodes(codes: {
  lifecycleCode?: string;
  mainCategoryCode?: string;
  subCategoryCode?: string;
  specificTypeCode?: string;
  categoryHierarchyIds?: string[];
}, taxonomyDefinitions?: IngredientTaxonomyDefinition[]): IngredientTaxonomyClassification | null {
  const lifecycleCode = codes.lifecycleCode || extractHierarchyCode(codes.categoryHierarchyIds, 'lifecycle:');
  const mainCategoryCode = codes.mainCategoryCode || extractHierarchyCode(codes.categoryHierarchyIds, 'l1:');
  const subCategoryCode = codes.subCategoryCode || extractHierarchyCode(codes.categoryHierarchyIds, 'l2:');
  const specificTypeCode = codes.specificTypeCode || extractHierarchyCode(codes.categoryHierarchyIds, 'l3:');

  if (!lifecycleCode && !mainCategoryCode && !subCategoryCode && !specificTypeCode) {
    return null;
  }

  const availableDefinitions = getTaxonomyDefinitions(taxonomyDefinitions);

  const matchedDefinition = specificTypeCode
    ? availableDefinitions.find((definition) => definition.specificTypeCode === specificTypeCode) || null
    : availableDefinitions.find((definition) => (
      (!lifecycleCode || definition.lifecycleCode === lifecycleCode)
      && (!mainCategoryCode || definition.mainCategoryCode === mainCategoryCode)
      && (!subCategoryCode || definition.subCategoryCode === subCategoryCode)
    )) || null;

  return matchedDefinition ? toClassification(matchedDefinition) : null;
}

export function resolveIngredientTaxonomyClassificationFromStoredTaxonomy(storedTaxonomy: {
  lifecycleCode?: string;
  mainCategoryCode?: string;
  subCategoryCode?: string;
  specificTypeCode?: string;
  categoryHierarchyIds?: string[];
  lifecycleLabel?: string;
  mainCategoryLabel?: string;
  subCategoryLabel?: string;
  specificTypeLabel?: string;
}, taxonomyDefinitions?: IngredientTaxonomyDefinition[]): IngredientTaxonomyClassification | null {
  const codeMatch = resolveIngredientTaxonomyClassificationFromCodes(storedTaxonomy, taxonomyDefinitions);

  if (codeMatch) {
    return codeMatch;
  }

  const lifecycleLabel = normalizeLabelText(storedTaxonomy.lifecycleLabel);
  const mainCategoryLabel = normalizeLabelText(storedTaxonomy.mainCategoryLabel);
  const subCategoryLabel = normalizeLabelText(storedTaxonomy.subCategoryLabel);
  const specificTypeLabel = normalizeLabelText(storedTaxonomy.specificTypeLabel);

  if (!lifecycleLabel && !mainCategoryLabel && !subCategoryLabel && !specificTypeLabel) {
    return null;
  }

  const availableDefinitions = getTaxonomyDefinitions(taxonomyDefinitions);

  const matchedDefinition = availableDefinitions.reduce<{
    definition: IngredientTaxonomyDefinition;
    score: number;
    index: number;
  } | null>((currentBest, definition, index) => {
    let score = 0;

    if (specificTypeLabel) {
      if (normalizeLabelText(definition.specificTypeLabel) !== specificTypeLabel) {
        return currentBest;
      }
      score += 8;
    }

    if (subCategoryLabel) {
      if (normalizeLabelText(definition.subCategoryLabel) !== subCategoryLabel) {
        return currentBest;
      }
      score += 4;
    }

    if (mainCategoryLabel) {
      if (normalizeLabelText(definition.mainCategoryLabel) !== mainCategoryLabel) {
        return currentBest;
      }
      score += 2;
    }

    if (lifecycleLabel) {
      if (normalizeLabelText(definition.lifecycleLabel) !== lifecycleLabel) {
        return currentBest;
      }
      score += 1;
    }

    if (score <= 0) {
      return currentBest;
    }

    if (!currentBest || score > currentBest.score || (score === currentBest.score && index < currentBest.index)) {
      return { definition, score, index };
    }

    return currentBest;
  }, null);

  return matchedDefinition ? toClassification(matchedDefinition.definition) : null;
}

export const classifyBySupplierTaxonomy = (
  item: SupplierSyncItem,
  taxonomyDefinitions?: IngredientTaxonomyDefinition[],
): IngredientTaxonomyClassification => {
  const name = normalizePipeCategory(item.name);
  const rawL1 = normalizePipeCategory(item.taxonomy?.l1);
  const rawL2 = normalizePipeCategory(item.taxonomy?.l2);
  const rawL3 = normalizePipeCategory(item.taxonomy?.l3);
  const rawL4 = normalizePipeCategory(item.taxonomy?.l4);
  const search = normalizeSearchText([name, rawL1, rawL2, rawL3, rawL4].filter(Boolean).join(' '));
  const availableDefinitions = getTaxonomyDefinitions(taxonomyDefinitions);
  const matchedDefinition = resolveIngredientTaxonomyDefinitionFromText(search, availableDefinitions);

  if (matchedDefinition) {
    return toClassification(matchedDefinition);
  }

  const storageFallback = mapStorageLabel(rawL1);
  const fallbackSpecificTypeCode = storageFallback === 'แช่แข็ง (Frozen)'
    ? 'frozen_vegetables'
    : storageFallback === 'ห้อง (Room Temp)'
      ? 'hardy_room_temp_vegetables'
      : 'fresh_vegetables';
  const fallbackDefinition = availableDefinitions.find((definition) => definition.specificTypeCode === fallbackSpecificTypeCode)
    || availableDefinitions[availableDefinitions.length - 1];

  if (!fallbackDefinition) {
    throw new Error('Ingredient taxonomy definitions are unavailable');
  }

  return toClassification(fallbackDefinition);
};

export const classifyByMakroTaxonomy = classifyBySupplierTaxonomy;