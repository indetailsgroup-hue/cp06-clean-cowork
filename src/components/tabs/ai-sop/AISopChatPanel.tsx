import type { RefObject } from 'react';
import { Bot, BrainCircuit, Send } from 'lucide-react';
import { Card } from '../../ui/Card';
import type { ChatMessage } from '../../../types';

type AISopChatPanelProps = {
  messages: ChatMessage[];
  input: string;
  onInputChange: (value: string) => void;
  onSend: () => void;
  chatEndRef: RefObject<HTMLDivElement | null>;
};

export function AISopChatPanel({
  messages,
  input,
  onInputChange,
  onSend,
  chatEndRef,
}: AISopChatPanelProps) {
  return (
    <Card className="col-span-12 lg:col-span-7 flex flex-col" style={{ minHeight: '560px' }}>
      <div className="flex items-center gap-3 mb-5 pb-4 border-b border-stone-100">
        <div className="p-2.5 bg-stone-900 rounded-xl"><BrainCircuit size={22} className="text-emerald-400" /></div>
        <div className="flex-1">
          <h3 className="font-black text-stone-800">Claude AI — Kitchen OS</h3>
          <p className="text-xs text-stone-400 font-medium">ระบบวิเคราะห์พฤกษเคมีและ HACCP อัตโนมัติ</p>
        </div>
        <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-600">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />Online
        </span>
      </div>
      <div className="flex-1 overflow-y-auto space-y-4 pr-1 custom-scrollbar">
        {messages.map((message, index) => (
          <div key={index} className={`flex ${message.role === 'user' ? 'justify-end' : 'gap-3'}`}>
            {message.role === 'ai' && (
              <div className="w-8 h-8 rounded-full bg-stone-800 flex items-center justify-center shrink-0 mt-1">
                <Bot size={14} className="text-emerald-400" />
              </div>
            )}
            <div
              className={`max-w-[82%] px-4 py-3 rounded-2xl text-sm leading-relaxed whitespace-pre-line ${
                message.role === 'user'
                  ? 'bg-[#2D5A27] text-white rounded-br-md'
                  : 'bg-stone-50 border border-stone-100 text-stone-700 rounded-bl-md'
              }`}
            >
              {message.text}
            </div>
          </div>
        ))}
        <div ref={chatEndRef} />
      </div>
      <div className="flex gap-3 mt-4 pt-4 border-t border-stone-100">
        <input
          value={input}
          onChange={(event) => onInputChange(event.target.value)}
          onKeyDown={(event) => event.key === 'Enter' && onSend()}
          placeholder="ถามเรื่อง GP, HACCP, กะปิ, น้ำปลา, เกลือ, พริก, เครื่องแกง, VOC, กะทิ, Maillard, Yield..."
          className="flex-1 border border-stone-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] transition-all"
        />
        <button
          type="button"
          aria-label="ส่งข้อความ"
          onClick={onSend}
          className="bg-[#2D5A27] hover:bg-[#1f3f1b] text-white px-5 py-3 rounded-xl transition-colors"
        >
          <Send size={18} />
        </button>
      </div>
    </Card>
  );
}