import { GoogleGenAI } from '@google/genai';

export class AiServiceError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 500, code = 'AI_ERROR') {
    super(message);
    this.name = 'AiServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY']?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new AiServiceError(
      'AI Assistant is not configured yet. Please add a valid GEMINI_API_KEY in Settings > Secrets.',
      503,
      'MISSING_API_KEY',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function isTransientUpstreamError(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    status === 503 ||
    status === 502 ||
    status === 504 ||
    status === 429 ||
    msg.includes('503') ||
    msg.includes('high demand') ||
    msg.includes('unavailable') ||
    msg.includes('timeout') ||
    msg.includes('econnreset') ||
    msg.includes('fetch failed')
  );
}

function mapGeminiError(err: unknown): AiServiceError {
  if (err instanceof AiServiceError) return err;

  const status = (err as { status?: number })?.status;
  const rawMessage = err instanceof Error ? err.message : String(err);
  const lower = rawMessage.toLowerCase();

  if (
    status === 400 &&
    (lower.includes('api key') || lower.includes('api_key_invalid'))
  ) {
    return new AiServiceError(
      'The configured Gemini API key appears invalid. Please verify GEMINI_API_KEY in Settings > Secrets.',
      502,
      'INVALID_API_KEY',
    );
  }
  if (status === 403 || lower.includes('permission_denied')) {
    return new AiServiceError(
      'Gemini API access was denied for the configured key. Please check key permissions in Settings > Secrets.',
      502,
      'PERMISSION_DENIED',
    );
  }
  if (status === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return new AiServiceError(
      'AI Assistant reached its temporary rate limit. Please wait a moment and try again.',
      429,
      'RATE_LIMITED',
    );
  }
  if (
    status === 503 ||
    status === 502 ||
    status === 504 ||
    lower.includes('high demand') ||
    lower.includes('unavailable') ||
    lower.includes('timeout')
  ) {
    return new AiServiceError(
      'The AI model is experiencing temporary high demand. Please click Retry in a few seconds.',
      503,
      'UPSTREAM_UNAVAILABLE',
    );
  }

  return new AiServiceError(
    rawMessage || 'Unable to generate an AI response right now. Please try again.',
    500,
    'AI_ERROR',
  );
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Request timeout waiting for AI model')), ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function createInteractionWithRetry(
  ai: GoogleGenAI,
  params: {
    input: string;
    system_instruction: string;
    response_format?: {
      type: 'text';
      mime_type: 'application/json';
      schema: Record<string, unknown>;
    };
  },
) {
  const attempts: Array<{ model: 'gemini-3.5-flash-lite' | 'gemini-4-hydrogen'; timeoutMs: number; delayBeforeMs: number }> = [
    { model: 'gemini-3.5-flash-lite', timeoutMs: 12000, delayBeforeMs: 0 },
    { model: 'gemini-4-hydrogen', timeoutMs: 12000, delayBeforeMs: 300 },
    { model: 'gemini-3.5-flash-lite', timeoutMs: 15000, delayBeforeMs: 700 },
  ];

  let lastError: unknown;
  for (const attempt of attempts) {
    if (attempt.delayBeforeMs > 0) {
      await sleep(attempt.delayBeforeMs);
    }
    try {
      return await withTimeout(
        ai.interactions.create({
          model: attempt.model,
          input: params.input,
          system_instruction: params.system_instruction,
          generation_config: { thinking_level: 'low' },
          store: false,
          ...(params.response_format ? { response_format: params.response_format } : {}),
        }),
        attempt.timeoutMs,
      );
    } catch (err) {
      lastError = err;
      if (!isTransientUpstreamError(err)) {
        throw mapGeminiError(err);
      }
    }
  }

  throw mapGeminiError(lastError);
}

export interface BusinessContextPayload {
  role: 'owner' | 'accountant' | 'admin';
  businessName: string;
  userName: string;
  isDemoMode: boolean;
  summary: Record<string, unknown>;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
}

export async function runBusinessAssistantChat(
  question: string,
  context: BusinessContextPayload,
): Promise<string> {
  const ai = getGeminiClient();

  const historyText = (context.history || [])
    .slice(-10)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text}`)
    .join('\n');

  const systemInstruction = `You are VyaparMantra AI Business Assistant — an expert Indian SMB financial, inventory, GST, and accounting copilot.

Capabilities you handle seamlessly:
1. Sales & revenue analysis (daily, weekly, monthly, and selected-period trends)
2. Profit & loss calculations (sales minus expenses and procurement purchases)
3. Inventory & stock management + low-stock alerts (exact SKU, stock left vs reorder level)
4. Customer & party management (top customers, pending Udhaar credit dues)
5. Invoice tracking & unpaid/overdue payment follow-ups (and GST verification status for accountants)
6. Expense analysis by category
7. Practical business growth suggestions grounded in the user's real product performance, margins, and receivables
8. Weekly and monthly executive business reports

Strict Accuracy & Grounding Rules:
- Answer using ONLY the provided Business Data JSON below and the conversation history.
- NEVER invent, estimate, or hallucinate sales figures, product quantities, customer names, or invoice amounts.
- If a metric or category has zero records or is unavailable in the user's live workspace (for example, no sales or no inventory SKUs added yet), clearly tell the user that no matching live data is recorded yet and suggest adding entries (or toggling Demo Mode to explore sample insights).
- When Demo Mode is active, clearly mention once that figures come from Demo Mode sample data.
- Format Indian currency clearly using the ₹ symbol and Indian numbering (e.g., ₹1,45,200).
- Match the user's language: if they ask in Hinglish or Hindi (e.g., "Mera is month ka total profit kitna hai?"), reply warmly in clear Hinglish; if in English, reply in crisp, helpful business English.
- Keep responses well-structured, concise, and easy to scan with short bullet points when listing items or invoices.`;

  const prompt = `Workspace Mode: ${context.isDemoMode ? 'DEMO MODE (Sample Retail/Audit Data)' : 'LIVE WORKSPACE RECORDS'}
Authenticated User: ${context.userName} (Role: ${context.role})
Business / Firm: ${context.businessName}
Current Date: ${new Date().toISOString().slice(0, 10)}

Business Data JSON:
${JSON.stringify(context.summary, null, 2)}

${historyText ? `Conversation History:\n${historyText}\n` : ''}
User Question: ${question}`;

  const interaction = await createInteractionWithRetry(ai, {
    input: prompt,
    system_instruction: systemInstruction,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new AiServiceError('AI Assistant returned an empty response. Please try again.', 502, 'EMPTY_RESPONSE');
  }
  return text;
}

export interface AccountantInsightItem {
  id: string;
  category: 'missing_gst' | 'payment_trend' | 'unusual_tx' | 'bookkeeping';
  title: string;
  detail: string;
  severity: 'info' | 'warning' | 'critical';
}

export async function generateAccountantAiInsights(
  summary: Record<string, unknown>,
  isDemoMode: boolean,
): Promise<AccountantInsightItem[]> {
  const ai = getGeminiClient();

  const interaction = await createInteractionWithRetry(ai, {
    input: `Analyze this ${isDemoMode ? 'DEMO MODE sample' : 'LIVE'} Chartered Accountant client & invoice portfolio and produce up to 4 concrete, actionable audit/bookkeeping insights covering missing GST details, client payment trends, unusual transactions, and bookkeeping alerts:\n${JSON.stringify(summary, null, 2)}`,
    system_instruction:
      'You are an Indian CA & GST compliance auditor assistant for VyaparMantra. Ground every insight strictly in the supplied portfolio JSON. Never invent numbers or clients.',
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            category: {
              type: 'string',
              enum: ['missing_gst', 'payment_trend', 'unusual_tx', 'bookkeeping'],
            },
            title: { type: 'string' },
            detail: { type: 'string' },
            severity: { type: 'string', enum: ['info', 'warning', 'critical'] },
          },
          required: ['id', 'category', 'title', 'detail', 'severity'],
        },
      },
    },
  });

  const raw = interaction.output_text?.trim() || '[]';
  const parsed = JSON.parse(raw) as AccountantInsightItem[];
  return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
}
