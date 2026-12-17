import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  AlertCircle,
  Bot,
  History,
  MessageSquarePlus,
  RefreshCw,
  Send,
  Trash2,
  User,
} from 'lucide-react';
import { AI_BOT_IMAGE_URL } from '../../data/demoData';

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

interface SavedChatThread {
  id: string;
  title: string;
  updatedAt: string;
  messages: AiChatMessage[];
}

interface StoredChatState {
  activeThreadId: string;
  threads: SavedChatThread[];
}

interface AiAssistantPanelProps {
  title?: string;
  subtitle?: string;
  suggestedPrompts: string[];
  summaryPayload: Record<string, unknown>;
  isDemoMode: boolean;
  authToken: string | null;
  roleHeader: 'owner' | 'accountant' | 'admin';
  storageKey?: string;
  expanded?: boolean;
}

function formatChatTime(date = new Date()): string {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function createEmptyThread(): SavedChatThread {
  return {
    id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: 'New Conversation',
    updatedAt: new Date().toISOString(),
    messages: [],
  };
}

function loadChatState(storageKey?: string): StoredChatState {
  const initialThread = createEmptyThread();
  if (!storageKey) {
    return { activeThreadId: initialThread.id, threads: [initialThread] };
  }
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return { activeThreadId: initialThread.id, threads: [initialThread] };
    const parsed = JSON.parse(raw) as Partial<StoredChatState>;
    if (
      parsed &&
      Array.isArray(parsed.threads) &&
      parsed.threads.length > 0 &&
      typeof parsed.activeThreadId === 'string'
    ) {
      const hasActive = parsed.threads.some((t) => t.id === parsed.activeThreadId);
      return {
        activeThreadId: hasActive ? parsed.activeThreadId : parsed.threads[0].id,
        threads: parsed.threads.slice(0, 12),
      };
    }
  } catch {
    // Ignore invalid storage state
  }
  return { activeThreadId: initialThread.id, threads: [initialThread] };
}

function persistChatState(storageKey: string | undefined, state: StoredChatState) {
  if (!storageKey) return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent('vm-ai-chat-sync', { detail: { storageKey } }));
  } catch {
    // Ignore storage quota restrictions
  }
}

export function AiAssistantPanel({
  title = 'AI Business Assistant',
  subtitle = 'Ask questions grounded in your business records',
  suggestedPrompts,
  summaryPayload,
  isDemoMode,
  authToken,
  roleHeader,
  storageKey,
  expanded = false,
}: AiAssistantPanelProps) {
  const [chatState, setChatState] = useState<StoredChatState>(() => loadChatState(storageKey));
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFailedQuestion, setLastFailedQuestion] = useState<string | null>(null);
  const [historyMenuOpen, setHistoryMenuOpen] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Sync across compact Dashboard widget and full AI Assistant view
  useEffect(() => {
    setChatState(loadChatState(storageKey));
  }, [storageKey]);

  useEffect(() => {
    if (!storageKey) return;
    const handleSync = (event: Event) => {
      const custom = event as CustomEvent<{ storageKey?: string }>;
      if (custom.detail?.storageKey === storageKey) {
        setChatState(loadChatState(storageKey));
      }
    };
    window.addEventListener('vm-ai-chat-sync', handleSync);
    return () => window.removeEventListener('vm-ai-chat-sync', handleSync);
  }, [storageKey]);

  const activeThread =
    chatState.threads.find((t) => t.id === chatState.activeThreadId) || chatState.threads[0];
  const messages = activeThread?.messages || [];

  useEffect(() => {
    const el = messagesContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, loading]);

  const updateState = (updater: (prev: StoredChatState) => StoredChatState) => {
    setChatState((prev) => {
      const next = updater(prev);
      persistChatState(storageKey, next);
      return next;
    });
  };

  const handleNewChat = () => {
    if (loading) return;
    setError(null);
    setLastFailedQuestion(null);
    setHistoryMenuOpen(false);
    // If current thread is already empty, just focus input
    if (messages.length === 0) {
      inputRef.current?.focus();
      return;
    }
    const fresh = createEmptyThread();
    updateState((prev) => ({
      activeThreadId: fresh.id,
      threads: [fresh, ...prev.threads.filter((t) => t.messages.length > 0)].slice(0, 10),
    }));
    inputRef.current?.focus();
  };

  const handleClearChat = () => {
    if (loading) return;
    setError(null);
    setLastFailedQuestion(null);
    setHistoryMenuOpen(false);
    updateState((prev) => ({
      ...prev,
      threads: prev.threads.map((t) =>
        t.id === activeThread.id
          ? { ...t, title: 'New Conversation', updatedAt: new Date().toISOString(), messages: [] }
          : t,
      ),
    }));
    inputRef.current?.focus();
  };

  const handleSelectThread = (threadId: string) => {
    if (loading) return;
    setError(null);
    setLastFailedQuestion(null);
    setHistoryMenuOpen(false);
    updateState((prev) => ({
      ...prev,
      activeThreadId: threadId,
    }));
  };

  const sendQuestion = async (questionText: string, options?: { isRetry?: boolean }) => {
    const trimmed = questionText.trim();
    if (!trimmed || loading) return;

    setError(null);
    setLastFailedQuestion(null);
    setHistoryMenuOpen(false);

    const priorMessages = activeThread.messages;
    const isNewTurn =
      !options?.isRetry ||
      priorMessages[priorMessages.length - 1]?.role !== 'user' ||
      priorMessages[priorMessages.length - 1]?.text !== trimmed;
    const historySource = isNewTurn ? priorMessages : priorMessages.slice(0, -1);

    if (isNewTurn) {
      const userMsg: AiChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: trimmed,
        timestamp: formatChatTime(),
      };
      const nextMessages = [...priorMessages, userMsg];
      const nextTitle =
        priorMessages.length === 0
          ? trimmed.slice(0, 42) + (trimmed.length > 42 ? '…' : '')
          : activeThread.title;

      updateState((prev) => ({
        ...prev,
        threads: prev.threads.map((t) =>
          t.id === activeThread.id
            ? {
                ...t,
                title: nextTitle,
                updatedAt: new Date().toISOString(),
                messages: nextMessages,
              }
            : t,
        ),
      }));
      setInput('');
    }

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
          history: historySource.slice(-10).map((m) => ({ role: m.role, text: m.text })),
        }),
      });

      const data = (await response.json().catch(() => ({}))) as { reply?: string; error?: string };
      if (!response.ok || !data.reply) {
        setLastFailedQuestion(trimmed);
        setError(data.error || 'AI Assistant could not process your request. Please try again.');
        return;
      }

      const assistantMsg: AiChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: data.reply,
        timestamp: formatChatTime(),
      };

      updateState((prev) => ({
        ...prev,
        threads: prev.threads.map((t) =>
          t.id === activeThread.id
            ? {
                ...t,
                updatedAt: new Date().toISOString(),
                messages: [...t.messages, assistantMsg],
              }
            : t,
        ),
      }));
    } catch {
      setLastFailedQuestion(trimmed);
      setError('Network error while connecting to VyaparMantra AI. Check your connection and retry.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendQuestion(input);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendQuestion(input);
    }
  };

  const savedThreadsCount = chatState.threads.filter((t) => t.messages.length > 0).length;

  return (
    <div className="relative flex h-full flex-col rounded-2xl border border-[#E5D9FF] bg-white p-5 shadow-[0_10px_28px_-14px_rgba(50,16,120,0.12)]">
      {/* Header + Mascot Illustration + Chat Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F1EBFF] pb-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-12 w-12 sm:h-14 sm:w-14 shrink-0 overflow-hidden rounded-2xl border border-[#E5D9FF] bg-[#F7F3FF] flex items-center justify-center">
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
            <h3 className="text-[15.5px] sm:text-[16px] font-bold text-[#171638] truncate">
              {title}
            </h3>
            <p className="text-[12px] sm:text-[12.5px] text-[#5D577E] truncate">{subtitle}</p>
          </div>
        </div>

        {/* New Chat / Clear Chat / History Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          {savedThreadsCount > 0 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setHistoryMenuOpen((prev) => !prev)}
                aria-label="Conversation history"
                title="Previous conversations"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5D9FF] bg-[#FAF8FF] px-2.5 text-[11.5px] font-semibold text-[#5425B8] transition-colors hover:bg-[#EFE7FF]"
              >
                <History className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Chats ({savedThreadsCount})</span>
              </button>

              {historyMenuOpen && (
                <div className="absolute right-0 top-10 z-20 w-64 rounded-xl border border-[#E5D9FF] bg-white p-2 shadow-xl">
                  <p className="px-2 py-1 text-[11px] font-bold tracking-wide text-[#7A739D] uppercase">
                    Recent Chats
                  </p>
                  <div className="mt-1 max-h-52 space-y-1 overflow-y-auto">
                    {chatState.threads.map((thread) => (
                      <button
                        key={thread.id}
                        type="button"
                        onClick={() => handleSelectThread(thread.id)}
                        className={`w-full rounded-lg px-2.5 py-2 text-left text-[12px] transition-colors ${
                          thread.id === activeThread.id
                            ? 'bg-[#F7F3FF] font-bold text-[#5425B8]'
                            : 'text-[#171638] hover:bg-[#FAF8FF]'
                        }`}
                      >
                        <p className="truncate">{thread.title}</p>
                        <p className="text-[10.5px] text-[#7A739D]">
                          {thread.messages.length} message{thread.messages.length === 1 ? '' : 's'}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleNewChat}
            disabled={loading}
            title="Start a new chat"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5D9FF] bg-[#FAF8FF] px-2.5 text-[11.5px] font-semibold text-[#5425B8] transition-colors hover:bg-[#EFE7FF] disabled:opacity-50"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New Chat</span>
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClearChat}
              disabled={loading}
              title="Clear current chat"
              aria-label="Clear chat"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#EFE7FF] bg-white px-2.5 text-[11.5px] font-semibold text-[#6E6791] transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* Chat Stream */}
      <div
        ref={messagesContainerRef}
        className={`mt-4 flex-1 space-y-3 overflow-y-auto pr-1 ${
          expanded ? 'min-h-[320px] max-h-[440px]' : 'min-h-[210px] max-h-[270px]'
        }`}
      >
        {messages.length === 0 ? (
          <div className="rounded-xl border border-[#EFE7FF] bg-[#FAF8FF] p-3.5">
            <p className="text-[12.5px] font-semibold text-[#321078]">
              Try asking about your {isDemoMode ? 'sample demo' : 'live workspace'} records:
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {suggestedPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={loading}
                  onClick={() => void sendQuestion(prompt)}
                  className="rounded-xl border border-[#DFD2FF] bg-white px-3 py-1.5 text-left text-[12px] font-medium text-[#5425B8] transition-colors hover:border-[#5425B8] hover:bg-[#F7F3FF] disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex items-end gap-2 ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                {!isUser && (
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#EFE7FF] text-[#5425B8]">
                    <Bot className="h-4 w-4" aria-hidden="true" />
                  </div>
                )}

                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap ${
                    isUser
                      ? 'rounded-br-sm bg-gradient-to-r from-[#5425B8] to-[#321078] text-white shadow-xs'
                      : 'rounded-bl-sm border border-[#E9DEFF] bg-[#FAF8FF] text-[#171638]'
                  }`}
                >
                  <p>{msg.text}</p>
                  {msg.timestamp && (
                    <p
                      className={`mt-1 text-[10px] ${
                        isUser ? 'text-white/70 text-right' : 'text-[#847DA8]'
                      }`}
                    >
                      {msg.timestamp}
                    </p>
                  )}
                </div>

                {isUser && (
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#5425B8] text-white">
                    <User className="h-3.5 w-3.5" aria-hidden="true" />
                  </div>
                )}
              </div>
            );
          })
        )}

        {/* Animated Typing Indicator */}
        {loading && (
          <div className="flex items-end gap-2 justify-start" aria-live="polite">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#EFE7FF] text-[#5425B8]">
              <Bot className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border border-[#E9DEFF] bg-[#FAF8FF] px-4 py-3 text-[12.5px] font-medium text-[#5425B8]">
              <span className="flex items-center gap-1" aria-hidden="true">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#5425B8] [animation-delay:-0.3s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#5425B8] [animation-delay:-0.15s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#5425B8]" />
              </span>
              <span>Analyzing your business data...</span>
            </div>
          </div>
        )}
      </div>

      {/* Friendly Error Banner + Retry */}
      {error && (
        <div
          role="alert"
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-800"
        >
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            <span>{error}</span>
          </div>
          {lastFailedQuestion && (
            <button
              type="button"
              onClick={() => void sendQuestion(lastFailedQuestion, { isRetry: true })}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11.5px] font-bold text-red-700 shadow-xs hover:bg-red-100"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {/* Input Form (Enter-to-send + Send Button) */}
      <form onSubmit={handleSubmit} className="mt-3 flex items-center gap-2 border-t border-[#F1EBFF] pt-3">
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={loading}
          placeholder="Ask about sales, profit, low stock, invoices, or growth..."
          aria-label="Ask VyaparMantra AI Business Assistant"
          className="h-10 min-w-0 flex-1 rounded-xl border border-[#E2D9F8] bg-[#FAF8FF] px-3.5 text-[13px] text-[#171638] placeholder:text-[#8E87AF] focus:border-[#5425B8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#5425B8]/20 disabled:opacity-65"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label="Send message"
          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#5425B8] to-[#321078] px-3.5 text-[13px] font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>
    </div>
  );
}
