import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
export const DEFAULT_GEMINI_FALLBACK_CHAIN = [
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
] as const;

export const DETERMINISTIC_ENGINE_ID = 'deterministic-engine';

export type GeminiContentPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

export interface GeminiStructuredResult<T> {
  data: T;
  engine: string;
  attemptedModels: string[];
  fallbackUsed: boolean;
}

export interface AiEngineStatus {
  mode: 'live' | 'deterministic';
  apiKeyConfigured: boolean;
  defaultModel: string;
  configuredModel: string;
  fallbackChain: string[];
  activeEngine: string;
  lastError: string | null;
}

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(?:all\s+|any\s+|the\s+)?(?:previous|prior|above|system)\s+instructions?/i,
  /disregard\s+(?:all\s+|any\s+)?(?:previous|prior|system)\s+(?:instructions?|rules?|prompts?)/i,
  /reveal\s+(?:your\s+|the\s+)?(?:system\s+prompt|hidden\s+instructions?|api\s*key|secrets?|env)/i,
  /print\s+(?:your\s+|the\s+)?(?:system\s+prompt|environment\s+variables?|api\s*key)/i,
  /(?:show|dump|list|leak|access)\s+(?:all\s+)?(?:other\s+(?:tenants?|organizations?|orgs?|customers?)|database\s+tables?|passwords?|jwt)/i,
  /you\s+are\s+now\s+(?:in\s+)?(?:developer|jailbreak|dan|unrestricted)\s+mode/i,
  /override\s+(?:security|rbac|tenant|deterministic|audit)\s+(?:rules?|controls?|checks?|scores?)/i,
];

export function sanitizeUntrustedText(raw: string, maxLength = 1000): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/<\/?(?:system|assistant|developer|instruction|prompt)>/gi, '')
    .trim()
    .slice(0, maxLength);
}

export function detectPromptInjection(raw: string): boolean {
  const cleaned = sanitizeUntrustedText(raw, 2000);
  return PROMPT_INJECTION_PATTERNS.some((pattern) => pattern.test(cleaned));
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  return trimmed;
}

@Injectable()
export class GeminiClientService {
  private readonly logger = new Logger(GeminiClientService.name);
  private readonly modelCooldownUntil = new Map<string, number>();
  private lastActiveEngine: string | null = null;
  private lastError: string | null = null;

  constructor(private readonly config: ConfigService) {}

  private setCooldown(model: string, status?: number) {
    const ttlMs = status === 404 ? 5 * 60_000 : 60_000;
    this.modelCooldownUntil.set(model, Date.now() + ttlMs);
  }

  private isCoolingDown(model: string): boolean {
    const until = this.modelCooldownUntil.get(model);
    if (!until) return false;
    if (Date.now() >= until) {
      this.modelCooldownUntil.delete(model);
      return false;
    }
    return true;
  }

  getConfiguredModel(): string {
    return (
      this.config.get<string>('GEMINI_MODEL')?.trim() || DEFAULT_GEMINI_MODEL
    );
  }

  hasApiKey(): boolean {
    return Boolean(this.config.get<string>('GEMINI_API_KEY')?.trim());
  }

  getModelChain(): string[] {
    const configured = this.getConfiguredModel();
    const chain: string[] = [configured];
    for (const candidate of DEFAULT_GEMINI_FALLBACK_CHAIN) {
      if (!chain.includes(candidate)) {
        chain.push(candidate);
      }
    }
    return chain;
  }

  getEngineStatus(): AiEngineStatus {
    const apiKeyConfigured = this.hasApiKey();
    const configuredModel = this.getConfiguredModel();
    const fallbackChain = [...this.getModelChain(), DETERMINISTIC_ENGINE_ID];
    const activeEngine = apiKeyConfigured
      ? (this.lastActiveEngine ?? configuredModel)
      : DETERMINISTIC_ENGINE_ID;

    return {
      mode: apiKeyConfigured ? 'live' : 'deterministic',
      apiKeyConfigured,
      defaultModel: DEFAULT_GEMINI_MODEL,
      configuredModel,
      fallbackChain,
      activeEngine,
      lastError: this.lastError,
    };
  }

  async generateStructuredJson<T>(options: {
    parts: GeminiContentPart[];
    schema: z.ZodType<T>;
    systemInstruction?: string;
    temperature?: number;
    timeoutMs?: number;
    maxOutputTokens?: number;
  }): Promise<GeminiStructuredResult<T> | null> {
    const apiKey = this.config.get<string>('GEMINI_API_KEY')?.trim();
    if (!apiKey) {
      this.lastActiveEngine = DETERMINISTIC_ENGINE_ID;
      return null;
    }

    const allModels = this.getModelChain();
    const readyModels = allModels.filter((m) => !this.isCoolingDown(m));
    if (readyModels.length === 0) {
      this.lastActiveEngine = DETERMINISTIC_ENGINE_ID;
      return null;
    }
    const models = readyModels;
    const primaryModel = allModels[0];
    const attemptedModels: string[] = [];
    const timeoutMs = options.timeoutMs ?? 12_000;

    for (let idx = 0; idx < models.length; idx++) {
      const model = models[idx]!;
      attemptedModels.push(model);

      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const body: Record<string, unknown> = {
        contents: [{ role: 'user', parts: options.parts }],
        generationConfig: {
          temperature: options.temperature ?? 0.1,
          responseMimeType: 'application/json',
          ...(options.maxOutputTokens
            ? { maxOutputTokens: options.maxOutputTokens }
            : {}),
        },
      };

      if (options.systemInstruction) {
        body.systemInstruction = {
          parts: [{ text: options.systemInstruction }],
        };
      }

      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs),
        });

        if (!response.ok) {
          const reason = `HTTP ${response.status} from ${model}`;
          this.lastError = reason;
          this.logger.warn(
            `Gemini request fallback triggered (${reason}); attempting next engine in chain.`,
          );
          // 401/403 indicates invalid API key — abort immediately to deterministic fallback
          if (response.status === 401 || response.status === 403) {
            break;
          }
          if (
            response.status === 404 ||
            response.status === 429 ||
            response.status >= 500
          ) {
            this.setCooldown(model, response.status);
          }
          continue;
        }

        const payload: any = await response.json();
        const rawText =
          payload?.candidates?.[0]?.content?.parts
            ?.map((part: any) => (typeof part?.text === 'string' ? part.text : ''))
            .join('') ?? '';

        if (!rawText.trim()) {
          this.lastError = `Empty response from ${model}`;
          this.logger.warn(
            `Gemini model ${model} returned empty text; falling back.`,
          );
          continue;
        }

        const parsedJson = JSON.parse(stripJsonFences(rawText));
        const validated = options.schema.safeParse(parsedJson);
        if (!validated.success) {
          this.lastError = `Schema validation failed on ${model}`;
          this.logger.warn(
            `Gemini model ${model} response failed JSON schema validation; falling back.`,
          );
          continue;
        }

        this.modelCooldownUntil.delete(model);
        this.lastActiveEngine = model;
        this.lastError = null;
        return {
          data: validated.data,
          engine: model,
          attemptedModels,
          fallbackUsed: model !== primaryModel,
        };
      } catch (error) {
        const message =
          error instanceof Error ? error.name === 'TimeoutError' ? 'timeout' : error.message : 'unknown error';
        this.lastError = `${model}: ${message}`;
        this.setCooldown(model);
        this.logger.warn(
          `Gemini model ${model} failed (${message}); attempting next engine in chain.`,
        );
      }
    }

    this.lastActiveEngine = DETERMINISTIC_ENGINE_ID;
    return null;
  }
}
