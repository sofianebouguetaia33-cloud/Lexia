import { GoogleGenAI, ThinkingLevel } from '@google/genai';

export interface AIGenerateRequest {
  model: string;
  contents: string;
  systemInstruction?: string;
  thinkingLevel?: ThinkingLevel;
  responseMimeType?: string;
  responseSchema?: unknown;
}

export interface AIOcrRequest {
  model: string;
  thinkingLevel?: ThinkingLevel;
  mimeType: string;
  base64Data: string;
  prompt: string;
}

export interface AIUsageEstimate {
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedCostEur: number;
}

export interface AIProvider {
  readonly key: string;
  readonly name: string;
  readonly isConfigured: boolean;
  generateContent(req: AIGenerateRequest): Promise<{ text: string }>;
  generateContentStream(req: AIGenerateRequest): AsyncIterable<string>;
  ocrDocument(req: AIOcrRequest): Promise<string>;
  getCapabilities(): {
    streaming: boolean;
    structuredJsonSchema: boolean;
    multimodalOcr: boolean;
  };
}

/**
 * Estimation transparente et conservative de la consommation de jetons et coûts API (€)
 * (~4 caractères/jeton en français juridique ; tarifs indicatifs publics).
 */
export function estimateTokensAndCostEur(
  inputChars: number,
  outputChars: number,
  model: string
): AIUsageEstimate {
  const estimatedInputTokens = Math.max(1, Math.ceil(inputChars / 3.8));
  const estimatedOutputTokens = Math.max(1, Math.ceil(outputChars / 3.8));
  const isFast = model.toLowerCase().includes('flash') || model.toLowerCase().includes('mini');
  // Ordres de grandeur indicatifs EUR / 1M tokens
  const inputRatePerM = isFast ? 0.12 : 1.15;
  const outputRatePerM = isFast ? 0.45 : 4.6;
  const estimatedCostEur = Number(
    (
      (estimatedInputTokens / 1_000_000) * inputRatePerM +
      (estimatedOutputTokens / 1_000_000) * outputRatePerM
    ).toFixed(5)
  );
  return {
    estimatedInputTokens,
    estimatedOutputTokens,
    estimatedCostEur,
  };
}

export class GeminiAIProvider implements AIProvider {
  readonly key = 'gemini';
  readonly name = 'Google Gemini (@google/genai · Éphémère sans réentraînement)';
  private cachedClient: GoogleGenAI | null = null;
  private cachedKey: string | undefined;

  get isConfigured(): boolean {
    const key = process.env.GEMINI_API_KEY?.trim();
    return Boolean(key && key !== 'MY_GEMINI_API_KEY');
  }

  private getClient(): GoogleGenAI {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      throw new Error(
        'Clé API Gemini manquante côté serveur. Veuillez configurer GEMINI_API_KEY dans Settings > Secrets.'
      );
    }
    if (!this.cachedClient || this.cachedKey !== apiKey) {
      this.cachedKey = apiKey;
      this.cachedClient = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
    }
    return this.cachedClient;
  }

  async generateContent(req: AIGenerateRequest): Promise<{ text: string }> {
    const ai = this.getClient();
    const config: Record<string, unknown> = {};
    if (req.systemInstruction) config.systemInstruction = req.systemInstruction;
    if (req.responseMimeType) config.responseMimeType = req.responseMimeType;
    if (req.responseSchema) config.responseSchema = req.responseSchema;
    if (req.thinkingLevel !== undefined) {
      config.thinkingConfig = { thinkingLevel: req.thinkingLevel };
    }

    const res = await ai.models.generateContent({
      model: req.model,
      contents: req.contents,
      config: config as never,
    });
    return { text: res.text || '' };
  }

  async *generateContentStream(req: AIGenerateRequest): AsyncIterable<string> {
    const ai = this.getClient();
    const config: Record<string, unknown> = {};
    if (req.systemInstruction) config.systemInstruction = req.systemInstruction;
    if (req.responseMimeType) config.responseMimeType = req.responseMimeType;
    if (req.responseSchema) config.responseSchema = req.responseSchema;
    if (req.thinkingLevel !== undefined) {
      config.thinkingConfig = { thinkingLevel: req.thinkingLevel };
    }

    const stream = await ai.models.generateContentStream({
      model: req.model,
      contents: req.contents,
      config: config as never,
    });

    for await (const chunk of stream) {
      if (chunk.text) {
        yield chunk.text;
      }
    }
  }

  async ocrDocument(req: AIOcrRequest): Promise<string> {
    const ai = this.getClient();
    const res = await ai.models.generateContent({
      model: req.model,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: req.mimeType,
              data: req.base64Data,
            },
          },
          { text: req.prompt },
        ],
      },
      config:
        req.thinkingLevel !== undefined
          ? ({ thinkingConfig: { thinkingLevel: req.thinkingLevel } } as never)
          : undefined,
    });
    return (res.text || '').trim();
  }

  getCapabilities() {
    return {
      streaming: true,
      structuredJsonSchema: true,
      multimodalOcr: true,
    };
  }
}

/**
 * Adaptateur standard OpenAI-compatible (Mistral souverain, OVHcloud AI, Scaleway, Azure, OpenAI)
 * permettant de changer de fournisseur via LEXIA_AI_PROVIDER=openai sans toucher à la logique juridique.
 */
export class OpenAICompatibleProvider implements AIProvider {
  readonly key = 'openai';
  readonly name = 'Fournisseur compatible OpenAI / Souverain (API Chat Completions)';

  private get baseUrl(): string {
    return (process.env.LEXIA_OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  }

  private get apiKey(): string {
    return process.env.OPENAI_API_KEY?.trim() || '';
  }

  get isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  private mapModel(geminiModel: string): string {
    if (process.env.LEXIA_OPENAI_MODEL?.trim()) {
      return process.env.LEXIA_OPENAI_MODEL.trim();
    }
    return geminiModel.includes('flash') ? 'gpt-4.1-mini' : 'gpt-4.1';
  }

  async generateContent(req: AIGenerateRequest): Promise<{ text: string }> {
    if (!this.isConfigured) {
      throw new Error(
        'OPENAI_API_KEY manquant côté serveur pour le fournisseur compatible OpenAI.'
      );
    }
    const messages: Array<{ role: string; content: string }> = [];
    if (req.systemInstruction) {
      messages.push({ role: 'system', content: req.systemInstruction });
    }
    messages.push({ role: 'user', content: req.contents });

    const body: Record<string, unknown> = {
      model: this.mapModel(req.model),
      messages,
      temperature: 0.15,
    };
    if (req.responseMimeType === 'application/json') {
      body.response_format = { type: 'json_object' };
    }

    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      throw new Error(`Erreur fournisseur compatible OpenAI (${res.status}).`);
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return { text: data.choices?.[0]?.message?.content || '' };
  }

  async *generateContentStream(req: AIGenerateRequest): AsyncIterable<string> {
    if (!this.isConfigured) {
      throw new Error(
        'OPENAI_API_KEY manquant côté serveur pour le fournisseur compatible OpenAI.'
      );
    }
    const messages: Array<{ role: string; content: string }> = [];
    if (req.systemInstruction) {
      messages.push({ role: 'system', content: req.systemInstruction });
    }
    messages.push({ role: 'user', content: req.contents });

    const body: Record<string, unknown> = {
      model: this.mapModel(req.model),
      messages,
      stream: true,
      temperature: 0.15,
    };
    if (req.responseMimeType === 'application/json') {
      body.response_format = { type: 'json_object' };
    }

    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify(body),
    });

    if (!res.ok || !res.body) {
      throw new Error(`Erreur streaming compatible OpenAI (${res.status}).`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === '[DONE]') return;
        try {
          const parsed = JSON.parse(payload) as {
            choices?: Array<{ delta?: { content?: string } }>;
          };
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) yield delta;
        } catch {
          // Ignore partial SSE keepalives
        }
      }
    }
  }

  async ocrDocument(_req: AIOcrRequest): Promise<string> {
    throw new Error(
      "L'OCR multimodal natif PDF/image utilise actuellement le fournisseur Gemini ou un service OCR dédié."
    );
  }

  getCapabilities() {
    return {
      streaming: true,
      structuredJsonSchema: false,
      multimodalOcr: false,
    };
  }
}

const geminiInstance = new GeminiAIProvider();
const openaiInstance = new OpenAICompatibleProvider();

export function getActiveAIProvider(): AIProvider {
  const configured = (process.env.LEXIA_AI_PROVIDER || 'gemini').trim().toLowerCase();
  if (configured === 'openai' || configured === 'mistral' || configured === 'sovereign') {
    return openaiInstance;
  }
  return geminiInstance;
}

export function getAvailableProvidersList(): string[] {
  return ['gemini', 'openai (compatible Mistral / OVH / Scaleway / OpenAI)'];
}
