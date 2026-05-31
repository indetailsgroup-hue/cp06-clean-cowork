import { useState, type FormEvent } from 'react';
import { Send } from 'lucide-react';
import type { InlineChatMessage, PersonaBrief, Quadrant } from '../types/persona';

interface PersonaInlineChatProps {
  screen_id: string;
  quadrant: Quadrant;
  briefs: PersonaBrief[];
}

export function PersonaInlineChat({ screen_id, quadrant, briefs }: PersonaInlineChatProps) {
  const [messages, setMessages] = useState<InlineChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || busy) {
      return;
    }

    const persona = briefs[0];
    const userMessage: InlineChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };

    setMessages((currentMessages) => [...currentMessages, userMessage]);
    setDraft('');
    setBusy(true);

    const reply: InlineChatMessage = {
      id: `persona-${Date.now()}`,
      role: persona ? 'persona' : 'system',
      expert_id: persona?.expert_id,
      content: persona
        ? `(spike echo) ${persona.display_name} would frame this through "${persona.one_liner}".`
        : `No persona resolved for ${quadrant} on ${screen_id}. Try widening the question.`,
      timestamp: new Date().toISOString(),
    };

    window.setTimeout(() => {
      setMessages((currentMessages) => [...currentMessages, reply]);
      setBusy(false);
    }, 250);
  }

  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">
        Ask a follow-up
      </h3>

      {messages.length > 0 ? (
        <ul className="max-h-64 space-y-2 overflow-y-auto pr-1" aria-label="Chat transcript" aria-live="polite">
          {messages.map((message) => (
            <li
              key={message.id}
              className={message.role === 'user'
                ? 'ml-auto max-w-[85%] rounded-[1.25rem] rounded-br-sm bg-[#2D5A27] px-3 py-2 text-sm text-white'
                : 'max-w-[85%] rounded-[1.25rem] rounded-bl-sm bg-stone-100 px-3 py-2 text-sm text-stone-900'}
            >
              {message.content}
            </li>
          ))}
        </ul>
      ) : null}

      <form onSubmit={onSubmit} className="flex items-center gap-2">
        <label htmlFor="persona-chat-input" className="sr-only">
          Ask the resolved persona a follow-up question
        </label>
        <input
          id="persona-chat-input"
          type="text"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Ask a follow-up..."
          disabled={busy}
          className="flex-1 rounded-[1.25rem] border border-stone-300 px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2D5A27]/40 disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={!draft.trim() || busy}
          aria-label="Send"
          className="rounded-full bg-[#2D5A27] p-2 text-white transition-colors hover:bg-[#1f3f1b] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2D5A27]/40"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}