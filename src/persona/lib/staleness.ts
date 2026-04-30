import type { PersonaSearchResult } from '../types/persona';

export const STALE_THRESHOLD_MS = 5 * 60 * 1000;

export function isStale(result: PersonaSearchResult, now: number = Date.now()): boolean {
  if (result.stale || result.degraded) {
    return true;
  }

  const cachedAt = Date.parse(result.cached_at);
  if (Number.isNaN(cachedAt)) {
    return true;
  }

  return now - cachedAt > STALE_THRESHOLD_MS;
}

export function ageMs(result: PersonaSearchResult, now: number = Date.now()): number {
  const cachedAt = Date.parse(result.cached_at);
  if (Number.isNaN(cachedAt)) {
    return Number.POSITIVE_INFINITY;
  }

  return Math.max(0, now - cachedAt);
}

export function ageLabel(result: PersonaSearchResult, now: number = Date.now()): string {
  const elapsedMs = ageMs(result, now);
  if (elapsedMs === Number.POSITIVE_INFINITY) {
    return 'unknown age';
  }

  const seconds = Math.round(elapsedMs / 1000);
  if (seconds < 60) {
    return `${seconds}s ago`;
  }

  const minutes = Math.round(seconds / 60);
  if (minutes < 60) {
    return `${minutes}m ago`;
  }

  const hours = Math.round(minutes / 60);
  return `${hours}h ago`;
}