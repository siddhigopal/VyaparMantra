import { useState, type FormEvent } from 'react';
import { AlertCircle, Bot, Loader2, Send } from 'lucide-react';
import { AI_BOT_IMAGE_URL } from '../../data/demoData';

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface AiAssistantPanelProps {
  title?: string;
  subtitle?: string;
  suggestedPrompts: string[];
  summaryPayload: Record<string, unknown>;
  isDemoMode: boolean;
  authToken: string | null;
  roleHeader: 'owner' | 'accountant' | 'admin';
  expanded?: boolean;
}

export function AiAssistantPanel({
  title = 'AI Business Assistant',
  subtitle = 'Ask questions grounded in your business records',
  suggestedPrompts,
  summaryPayload,
  isDemoMode,
  authToken,
  roleHeader,
  expanded = false,
}: AiAssistantPanelProps) {
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const sendQuestion = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || loading) return;

    setError(null);
    const userMsg: AiChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-vyaparmantra-role': roleHeader,
      };
      if (authToken) {
        headers['Authorization'] = `Bearer ${authToken}`;
      }

      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          question: trimmed,
          isDemoMode,
          summary: summaryPayload,
          history: nextHistory.slice(-6).map((m) => ({ role: m.role, text: m.text })),
        }),
      });

      const data = (await response.json()) as { reply?: string; error?: string };
      if (!response.ok || !data.reply) {
        setError(data.error || 'Could not reach AI Assistant.');
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: data.reply!,
        },
      ]);
    } catch {
      setError('Network error while contacting AI Business Assistant.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendQuestion(input);
  };

  return (
    <div className="flex h-full flex-col rounded-2xl border border-[#E5D9FF] bg-white p-5 shadow-[0_10px_28px_-14px_rgba(50,16,120,0.12)]">
      {/* Header + Mascot Illustration */}
      <div className="flex items-center gap-3.5 border-b border-[#F1EBFF] pb-4">
        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl border border-[#E5D9FF] bg-[#F7F3FF] flex items-center justify-center">
          {!imgFailed ? (
            <img
              src={AI_BOT_IMAGE_URL}
              alt="VyaparMantra AI Business Assistant"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <Bot className="h-7 w-7 text-[#5425B8]" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0">
          <h3 className="text-[16px] font-bold text-[#171638] truncate">{title}</h3>
          <p className="text-[12.5px] text-[#5D577E] truncate">{subtitle}</p>
        </div>
      </div>

      {/* Chat Stream */}
      <div
        className={`mt-4 flex-1 space-y-3 overflow-y-auto pr-1 ${
          expanded ? 'min-h-[300px] max-h-[420px]' : 'min-h-[190px] max-h-[250px]'
        }`}
      >
        {messages.length === 0 ? (
          <div className="rounded-xl border border-[#EFE7FF] bg-[#FAF8FF] p-3.5">
            <p className="text-[12.5px] font-semibold text-[#321078]">
              Try asking about your {isDemoMode ? 'sample demo' : 'live'} records:
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {suggestedPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendQuestion(prompt)}
                  className="rounded-xl border border-[#DFD2FF] bg-white px-3 py-1.5 text-left text-[12px] font-medium text-[#5425B8] transition-colors hover:border-[#5425B8] hover:bg-[#F7F3FF]"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'bg-gradient-to-r from-[#5425B8] to-[#321078] text-white'
                    : 'border border-[#E9DEFF] bg-[#FAF8FF] text-[#171638]'
                }`}
              >
                {msg.text}
              </div>
            </div>
          ))
        )}

        {loading && (
          <div className="flex items-center gap-2 text-[12.5px] font-medium text-[#5425B8]">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Analyzing your financial records...</span>
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Input Form */}
      <form onSubmit={handleSubmit} className="mt-3 flex items-center gap-2 border-t border-[#F1EBFF] pt-3">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask anything about profit, stock, or GST..."
          className="h-10 min-w-0 flex-1 rounded-xl border border-[#E2D9F8] bg-[#FAF8FF] px-3.5 text-[13px] text-[#171638] placeholder:text-[#8E87AF] focus:border-[#5425B8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#5425B8]/20"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label="Send question to AI Assistant"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-r from-[#5425B8] to-[#321078] text-white transition-opacity hover:opacity-95 disabled:opacity-50"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
