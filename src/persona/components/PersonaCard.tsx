import { BookOpen, ShieldAlert } from 'lucide-react';
import type { PersonaBrief } from '../types/persona';

interface PersonaCardProps {
  brief: PersonaBrief;
}

const tierColors: Record<PersonaBrief['credential_tier'], string> = {
  A: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  B: 'bg-sky-100 text-sky-800 border-sky-300',
  C: 'bg-amber-100 text-amber-800 border-amber-300',
  D: 'bg-stone-100 text-stone-700 border-stone-300',
};

const confidenceLabels: Record<PersonaBrief['confidence_overall'], string> = {
  High: 'High confidence',
  Medium: 'Medium confidence',
  Low: 'Low confidence — verify',
};

export function PersonaCard({ brief }: PersonaCardProps) {
  return (
    <article
      className="rounded-[1.5rem] border border-stone-200 bg-[#F8F9F5] p-4 shadow-sm transition-colors hover:border-[#2D5A27]/40"
      aria-labelledby={`persona-${brief.expert_id}-name`}
    >
      <header className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3
            id={`persona-${brief.expert_id}-name`}
            className="truncate text-sm font-semibold text-stone-900"
          >
            {brief.display_name}
          </h3>
          <p className="truncate text-xs text-stone-500">{brief.theme}</p>
        </div>
        <span
          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] ${tierColors[brief.credential_tier]}`}
          aria-label={`Credential tier ${brief.credential_tier}`}
        >
          Tier {brief.credential_tier}
        </span>
      </header>

      <p className="mb-3 text-sm leading-snug text-stone-800">{brief.one_liner}</p>

      {brief.top_quotes.length > 0 ? (
        <ul className="mb-3 space-y-2" aria-label="Selected quotes">
          {brief.top_quotes.slice(0, 3).map((quote, index) => (
            <li
              key={`${brief.expert_id}-quote-${index}`}
              className="border-l-2 border-[#2D5A27]/40 pl-3 text-xs italic text-stone-700"
            >
              "{quote}"
            </li>
          ))}
        </ul>
      ) : null}

      <footer className="flex flex-wrap items-center gap-3 text-xs text-stone-500">
        <span>{confidenceLabels[brief.confidence_overall]}</span>
        <span className="flex items-center gap-1" aria-label="Source count">
          <BookOpen className="h-3 w-3" aria-hidden="true" />
          {brief.source_count}
        </span>
        {brief.rrule_hint ? (
          <span
            className="ml-auto flex items-center gap-1 font-mono text-[#2D5A27]"
            aria-label={`Wired to rule ${brief.rrule_hint}`}
          >
            <ShieldAlert className="h-3 w-3" aria-hidden="true" />
            {brief.rrule_hint}
          </span>
        ) : null}
      </footer>
    </article>
  );
}