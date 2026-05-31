import { describe, expect, it } from 'vitest';
import { resolveInitialActiveTab } from './useAppViewState';

describe('resolveInitialActiveTab', () => {
  it('falls back to dashboard when no tab query is provided', () => {
    expect(resolveInitialActiveTab('')).toBe('dashboard');
  });

  it('accepts the CP-06 tab when the overlay flag is enabled', () => {
    expect(resolveInitialActiveTab('?tab=sensory_panel_cp06', true)).toBe('sensory_panel_cp06');
  });

  it('falls back to dashboard when the CP-06 tab is requested while the flag is disabled', () => {
    expect(resolveInitialActiveTab('?tab=sensory_panel_cp06', false)).toBe('dashboard');
  });

  it('falls back to dashboard for unknown tabs', () => {
    expect(resolveInitialActiveTab('?tab=not-a-real-tab', true)).toBe('dashboard');
  });
});