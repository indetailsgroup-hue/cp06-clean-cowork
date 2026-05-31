import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { usePersonaCache } from './lib/usePersonaCache';
import type { PersonaSearchResult } from './types/persona';

function makeResult(suffix = ''): PersonaSearchResult {
  return {
    resolved_quadrant: 'operator',
    resolution_source: 'screen_map',
    briefs: [],
    raw_chunks: [],
    cached_at: new Date().toISOString(),
    stale: false,
    degraded: false,
    degradation_reason: suffix || undefined,
  };
}

describe('usePersonaCache (Q6 lock-in)', () => {
  beforeEach(() => {
    const { result } = renderHook(() => usePersonaCache());
    act(() => result.current.invalidate());
  });

  it('IN-Q6-1 · evicts the least-recently-used entry once capacity is exceeded', () => {
    const { result } = renderHook(() => usePersonaCache());

    act(() => {
      for (let index = 0; index < 32; index += 1) {
        result.current.set(`/screen/${index}`, makeResult(`r${index}`));
      }
    });

    expect(result.current.stats().size).toBe(32);

    act(() => {
      result.current.set('/screen/32', makeResult('r32'));
    });

    expect(result.current.stats().size).toBe(32);
    expect(result.current.get('/screen/0')).toBeNull();
    expect(result.current.get('/screen/32')).not.toBeNull();
  });

  it('IN-Q6-2 · get touches the entry, preventing eviction', () => {
    const { result } = renderHook(() => usePersonaCache());

    act(() => {
      for (let index = 0; index < 32; index += 1) {
        result.current.set(`/screen/${index}`, makeResult(`r${index}`));
      }

      result.current.get('/screen/0');
      result.current.set('/screen/32', makeResult('r32'));
    });

    expect(result.current.get('/screen/0')).not.toBeNull();
    expect(result.current.get('/screen/1')).toBeNull();
  });

  it('IN-Q6-3 · invalidate(key) removes only that key', () => {
    const { result } = renderHook(() => usePersonaCache());

    act(() => {
      result.current.set('/a', makeResult('a'));
      result.current.set('/b', makeResult('b'));
      result.current.invalidate('/a');
    });

    expect(result.current.get('/a')).toBeNull();
    expect(result.current.get('/b')).not.toBeNull();
  });

  it('IN-Q6-3 · invalidate() clears all keys', () => {
    const { result } = renderHook(() => usePersonaCache());

    act(() => {
      result.current.set('/a', makeResult('a'));
      result.current.set('/b', makeResult('b'));
      result.current.invalidate();
    });

    expect(result.current.stats().size).toBe(0);
  });

  it('IN-Q6-4 · set on existing key replaces, does not duplicate', () => {
    const { result } = renderHook(() => usePersonaCache());

    act(() => {
      result.current.set('/x', makeResult('first'));
      result.current.set('/x', makeResult('second'));
    });

    expect(result.current.stats().size).toBe(1);
    expect(result.current.get('/x')?.degradation_reason).toBe('second');
  });
});