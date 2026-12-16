import { GoogleGenAI } from '@google/genai';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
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
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text}`)
    .join('\n');

  const systemInstruction = `You are VyaparMantra AI Business Assistant, a sharp Indian fintech and accounting copilot.
Answer the user's question concisely and accurately using ONLY the provided business records JSON below.
- If the user writes in Hinglish or Hindi (for example: "Mera is month ka total profit kitna hai?"), reply warmly in clear Hinglish with Indian Rupee (₹) formatting (e.g., ₹1,45,200).
- If the user writes in English, reply in crisp, actionable business English with ₹ formatting.
- Note transparently if data is from Demo Mode (sample records) vs Live Workspace records.
- If there are zero records in live mode, tell the user clearly that no transactions are logged yet and suggest adding a sale/expense or toggling Demo Mode.
- Never fabricate numbers not present in the context JSON.`;

  const prompt = `Context (${context.isDemoMode ? 'DEMO MODE - SAMPLE DATA' : 'LIVE RECORDS'}):
User: ${context.userName} (${context.role})
Business/Firm: ${context.businessName}
Financial Snapshot JSON:
${JSON.stringify(context.summary, null, 2)}

${historyText ? `Recent Conversation:\n${historyText}\n` : ''}
Current Question: ${question}`;

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    input: prompt,
    system_instruction: systemInstruction,
    generation_config: { thinking_level: 'low' },
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('AI Assistant returned an empty response.');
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

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    input: `Analyze this ${isDemoMode ? 'DEMO MODE sample' : 'LIVE'} Chartered Accountant client & invoice portfolio and produce up to 4 concrete, actionable audit/bookkeeping insights covering missing GST details, client payment trends, unusual transactions, and bookkeeping alerts:\n${JSON.stringify(summary, null, 2)}`,
    system_instruction:
      'You are an Indian CA & GST compliance auditor assistant for VyaparMantra. Ground every insight strictly in the supplied portfolio JSON.',
    generation_config: { thinking_level: 'low' },
    store: false,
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
