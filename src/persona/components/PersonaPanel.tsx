import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { buildStubPersonaResult } from '../fixtures/stubPersonas';
import { ageLabel, isStale } from '../lib/staleness';
import { usePersonaCache } from '../lib/usePersonaCache';
import type { PersonaSearchResult } from '../types/persona';
import { PersonaCard } from './PersonaCard';
import { PersonaInlineChat } from './PersonaInlineChat';

interface PersonaPanelProps {
  screen_id: string;
  onClose: () => void;
}

function withOfflineFallback(result: PersonaSearchResult): PersonaSearchResult {
  return {
    ...result,
    stale: true,
    degraded: true,
    degradation_reason: 'Showing last-known advisors — browser offline.',
  };
}

export function PersonaPanel({ screen_id, onClose }: PersonaPanelProps) {
  const { get, set } = usePersonaCache();
  const [result, setResult] = useState<PersonaSearchResult | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [loadSource, setLoadSource] = useState<'cache' | 'fixture'>('fixture');

  useEffect(() => {
    const animationFrame = window.requestAnimationFrame(() => setIsVisible(true));
    return () => window.cancelAnimationFrame(animationFrame);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    const cached = get(screen_id);
    const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;

    if (cached) {
      setLoadSource('cache');
      setResult(isOffline ? withOfflineFallback(cached) : cached);
      return;
    }

    const fixture = buildStubPersonaResult(screen_id);
    set(screen_id, fixture);
    setLoadSource('fixture');
    setResult(isOffline ? withOfflineFallback(fixture) : fixture);
  }, [get, screen_id, set]);

  const stale = useMemo(() => (result ? isStale(result) : false), [result]);

  if (!result) {
    return null;
  }

  const resolvedQuadrantLabel = result.resolved_quadrant.replace('_', ' ');

  return (
    <>
      <div className="fixed inset-0 z-40 bg-stone-950/35 backdrop-blur-[2px]" onClick={onClose} aria-hidden="true" />

      <aside
        id="persona-panel"
        role="dialog"
        aria-modal="true"
        aria-label={`Persona advisor for ${resolvedQuadrantLabel}`}
        className={`fixed top-0 right-0 z-50 flex h-full w-full flex-col bg-white shadow-2xl transition-transform duration-300 sm:w-[420px] ${isVisible ? 'translate-x-0' : 'translate-x-full'}`}
      >
        <header className="flex items-center justify-between border-b border-stone-200 bg-[#2D5A27] px-5 py-4 text-white">
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] opacity-80">
              {result.resolution_source.replace('_', ' ')}
            </p>
            <h2 className="text-base font-semibold capitalize">{resolvedQuadrantLabel} Advisors</h2>
            <p className="mt-1 text-xs text-white/75">
              {loadSource === 'cache' ? 'In-memory cache' : 'Fixture seed'} · Cached {ageLabel(result)}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close persona panel"
            onClick={onClose}
            className="-mr-2 rounded-full p-2 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        {(result.degraded || stale) ? (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-900"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{result.degradation_reason ?? 'Showing last-known advisors — live retrieval unavailable.'}</span>
          </div>
        ) : null}

        <div className="flex-1 overflow-y-auto">
          <section className="space-y-3 p-5" aria-label="Top advisors">
            {result.briefs.length === 0 ? (
              <p className="text-sm text-stone-500">No advisors matched yet. Try a different question below.</p>
            ) : (
              result.briefs.map((brief) => <PersonaCard key={brief.expert_id} brief={brief} />)
            )}
          </section>

          <section className="border-t border-stone-200 p-5" aria-label="Ask a follow-up">
            <PersonaInlineChat
              screen_id={screen_id}
              quadrant={result.resolved_quadrant}
              briefs={result.briefs}
            />
          </section>
        </div>
      </aside>
    </>
  );
}