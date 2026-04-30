import { useState } from 'react';
import { Bot } from 'lucide-react';
import { PersonaPanel } from './PersonaPanel';

interface PersonaFABProps {
  screen_id: string;
}

export function PersonaFAB({ screen_id }: PersonaFABProps) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        aria-label="Open persona advisor"
        aria-expanded={isOpen}
        aria-controls="persona-panel"
        onClick={() => setIsOpen(true)}
        className="fixed right-6 bottom-6 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[#2D5A27] text-white shadow-lg transition-all duration-200 hover:bg-[#1f3f1b] motion-safe:hover:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#2D5A27]/30"
      >
        <Bot className="h-6 w-6" aria-hidden="true" />
      </button>

      {isOpen ? <PersonaPanel screen_id={screen_id} onClose={() => setIsOpen(false)} /> : null}
    </>
  );
}