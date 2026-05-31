import { useCallback } from 'react';
import type { CacheEntry, PersonaSearchResult } from '../types/persona';

const CAPACITY = 32;
const cache = new Map<string, CacheEntry>();

function touch(screenId: string, entry: CacheEntry) {
  entry.last_accessed_at = Date.now();
  entry.hit_count += 1;
  cache.delete(screenId);
  cache.set(screenId, entry);
}

function evictOldest() {
  if (cache.size <= CAPACITY) {
    return;
  }

  const oldestKey = cache.keys().next().value;
  if (oldestKey) {
    cache.delete(oldestKey);
  }
}

export function usePersonaCache() {
  const get = useCallback((screenId: string): PersonaSearchResult | null => {
    const entry = cache.get(screenId);
    if (!entry) {
      return null;
    }

    touch(screenId, entry);
    return entry.result;
  }, []);

  const set = useCallback((screenId: string, result: PersonaSearchResult): void => {
    const now = Date.now();
    cache.delete(screenId);
    cache.set(screenId, {
      key: screenId,
      result,
      hit_count: 0,
      inserted_at: now,
      last_accessed_at: now,
    });
    evictOldest();
  }, []);

  const invalidate = useCallback((screenId?: string): void => {
    if (screenId) {
      cache.delete(screenId);
      return;
    }

    cache.clear();
  }, []);

  const stats = useCallback(() => ({
    size: cache.size,
    capacity: CAPACITY,
    keys: Array.from(cache.keys()),
  }), []);

  return { get, set, invalidate, stats };
}