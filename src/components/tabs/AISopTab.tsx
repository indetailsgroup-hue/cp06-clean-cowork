import { CP_DATABASE } from '../../data/masterSauceScience';
import { useEffect, useRef, useState } from 'react';
import type { ChatMessage, CurryPaste } from '../../types';
import { AISopChatPanel } from './ai-sop/AISopChatPanel';
import { AISopReferenceSidebar } from './ai-sop/AISopReferenceSidebar';
import {
  buildFallbackAiSopBundle,
  findAiSopReply,
  loadAiSopReleaseSource,
  type AiSopReleaseSource,
} from './ai-sop/aiSopData';

interface AISopTabProps {
  cpDatabase?: Record<string, CurryPaste>;
}

export function AISopTab({ cpDatabase = CP_DATABASE }: AISopTabProps) {
  const fallbackBundleRef = useRef(buildFallbackAiSopBundle());
  const [releaseSource, setReleaseSource] = useState<AiSopReleaseSource>(() => ({
    status: 'local-fallback',
    bundle: fallbackBundleRef.current,
    projectionId: null,
    releasedAt: null,
    detail: 'local-bootstrap',
  }));
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'ai',
      text: fallbackBundleRef.current.initialAiMessage,
    },
  ]);
  const [input, setInput] = useState('');
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let ignore = false;

    void loadAiSopReleaseSource().then((nextSource) => {
      if (!ignore) {
        setReleaseSource(nextSource);
        setMessages((prev) => {
          if (prev.length !== 1 || prev[0]?.role !== 'ai' || prev[0].text === nextSource.bundle.initialAiMessage) {
            return prev;
          }

          return [{ role: 'ai', text: nextSource.bundle.initialAiMessage }];
        });
      }
    });

    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    setMessages((prev) => {
      if (prev.length !== 1 || prev[0]?.role !== 'ai' || prev[0].text === releaseSource.bundle.initialAiMessage) {
        return prev;
      }

      return [{ role: 'ai', text: releaseSource.bundle.initialAiMessage }];
    });
  }, [releaseSource.bundle.initialAiMessage]);

  const send = () => {
    if (!input.trim()) return;

    const reply = findAiSopReply(input, releaseSource.bundle);

    setMessages((prev) => [...prev, { role: 'user', text: input }, { role: 'ai', text: reply }]);
    setInput('');
    setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
  };

  const openAsset = (file: string) => {
    window.open(`../assets/${file}`, '_blank');
  };

  const runtimeSourceLabel = releaseSource.status === 'release-projection'
    ? 'Runtime source · active release projection'
    : releaseSource.status === 'supabase-error'
      ? 'Runtime source · local fallback bundle (Supabase unavailable)'
      : 'Runtime source · local fallback bundle';

  return (
    <div className="grid grid-cols-12 gap-6">
      <div className="col-span-12 rounded-3xl border border-stone-200/70 bg-stone-50/80 px-5 py-4">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{runtimeSourceLabel}</p>
        {releaseSource.status === 'release-projection' && releaseSource.projectionId ? (
          <p className="mt-1 text-sm text-stone-600">Projection {releaseSource.projectionId}</p>
        ) : null}
      </div>
      <AISopChatPanel
        messages={messages}
        input={input}
        onInputChange={setInput}
        onSend={send}
        chatEndRef={chatEndRef}
      />
      <AISopReferenceSidebar cpDatabase={cpDatabase} bundle={releaseSource.bundle} onOpenAsset={openAsset} />
    </div>
  );
}