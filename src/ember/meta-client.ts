import {
  calculateEmberCostUsd,
  estimateTokens,
  type UsageBudgetLedger,
} from "../budget/ledger.js";
import type { ChapterInput, EntityType, ExtractedFact, FactMutability } from "../types.js";
import {
  ADJUDICATION_SYSTEM_PROMPT,
  EMBER_BASE_URL,
  EMBER_MODEL_ID,
  EXTRACTION_SYSTEM_PROMPT,
  type AdjudicationRequest,
  type AdjudicationResult,
  type EmberClient,
  type ExtractionResult,
} from "./client.js";

interface OpenAIChatResponse {
  choices?: Array<{
    finish_reason?: string;
    message?: {
      content?: string | null;
      reasoning_content?: string | null;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    prompt_tokens_details?: {
      cached_tokens?: number;
    };
  };
}

export type ReasoningEffort = "minimal" | "low" | "medium" | "high" | "xhigh" | "max";

export interface MetaEmberClientOptions {
  apiKey?: string;
  baseUrl?: string;
  maxRetries?: number;
  baseBackoffMs?: number;
  timeoutMs?: number;
  useJsonObjectResponseFormat?: boolean;
  extractionReasoningEffort?: ReasoningEffort;
  adjudicationReasoningEffort?: ReasoningEffort;
  fetchFn?: typeof fetch;
  sleepFn?: (ms: number) => Promise<void>;
}

const VALID_ENTITY_TYPES = new Set<EntityType>([
  "character",
  "place",
  "item",
  "faction",
  "rule",
  "event",
]);

const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Defensively parses JSON from small-model responses, handling markdown code fences
 * and leading/trailing explanatory prose around the JSON object.
 */
export function parseEmberJson<T>(rawContent: string): T {
  const trimmed = rawContent.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(unfenced) as T;
  } catch {
    const firstBrace = unfenced.indexOf("{");
    const lastBrace = unfenced.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(unfenced.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error(`Muse Ember returned non-JSON content: ${trimmed.slice(0, 160)}`);
  }
}

function normalizeEntityType(raw: unknown): EntityType {
  const s = String(raw ?? "").trim().toLowerCase() as EntityType;
  return VALID_ENTITY_TYPES.has(s) ? s : "character";
}

function normalizeMutability(raw: unknown): FactMutability {
  return String(raw ?? "").trim().toLowerCase() === "immutable" ? "immutable" : "stateful";
}

export class MetaEmberClient implements EmberClient {
  readonly mode = "ember" as const;
  readonly model = EMBER_MODEL_ID;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly budget: UsageBudgetLedger;
  private readonly maxRetries: number;
  private readonly baseBackoffMs: number;
  private readonly timeoutMs: number;
  private useJsonObjectResponseFormat: boolean;
  private readonly extractionReasoningEffort: ReasoningEffort;
  private readonly adjudicationReasoningEffort: ReasoningEffort;
  private readonly fetchFn: typeof fetch;
  private readonly sleepFn: (ms: number) => Promise<void>;

  constructor(
    budget: UsageBudgetLedger,
    apiKeyOrOptions?: string | MetaEmberClientOptions,
    baseUrl = EMBER_BASE_URL,
  ) {
    const opts: MetaEmberClientOptions =
      typeof apiKeyOrOptions === "string"
        ? { apiKey: apiKeyOrOptions, baseUrl }
        : apiKeyOrOptions ?? {};

    const key = opts.apiKey ?? process.env.MODEL_API_KEY;
    if (!key) {
      throw new Error(
        "MODEL_API_KEY is required for MetaEmberClient. Use --mock for local fixture development or set your key in Settings.",
      );
    }
    this.apiKey = key;
    this.baseUrl = (opts.baseUrl ?? baseUrl).replace(/\/$/, "");
    this.budget = budget;
    this.maxRetries = opts.maxRetries ?? 3;
    this.baseBackoffMs = opts.baseBackoffMs ?? 600;
    this.timeoutMs = opts.timeoutMs ?? 45_000;
    this.useJsonObjectResponseFormat = opts.useJsonObjectResponseFormat ?? true;
    this.extractionReasoningEffort = opts.extractionReasoningEffort ?? "minimal";
    this.adjudicationReasoningEffort = opts.adjudicationReasoningEffort ?? "low";
    this.fetchFn = opts.fetchFn ?? fetch;
    this.sleepFn = opts.sleepFn ?? sleep;
  }

  private async fetchWithRetry(bodyObj: Record<string, unknown>): Promise<Response> {
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        const response = await this.fetchFn(`${this.baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.apiKey}`,
          },
          body: JSON.stringify(bodyObj),
          signal: AbortSignal.timeout(this.timeoutMs),
        });

        // If the API rejects response_format with 400 on first call, gracefully retry without it
        if (response.status === 400 && bodyObj.response_format) {
          const errText = await response.text();
          if (/response_format/i.test(errText)) {
            this.useJsonObjectResponseFormat = false;
            const withoutFormat = { ...bodyObj };
            delete withoutFormat.response_format;
            bodyObj = withoutFormat;
            continue;
          }
          throw new Error(`Meta Ember API error (400): ${errText.slice(0, 400)}`);
        }

        if (RETRYABLE_STATUSES.has(response.status) && attempt < this.maxRetries) {
          const retryAfter = Number.parseFloat(response.headers.get("retry-after") ?? "");
          const delayMs = Number.isFinite(retryAfter) && retryAfter > 0
            ? Math.min(retryAfter * 1000, 10_000)
            : this.baseBackoffMs * Math.pow(2, attempt);
          await this.sleepFn(delayMs);
          continue;
        }

        return response;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        if (attempt < this.maxRetries) {
          await this.sleepFn(this.baseBackoffMs * Math.pow(2, attempt));
          continue;
        }
        throw lastError;
      }
    }

    throw lastError ?? new Error("Meta Ember request failed after retries.");
  }

  private async callChatJson<T>(
    operation: "extract_chapter" | "adjudicate_collision",
    systemPrompt: string,
    userPrompt: string,
    maxOutputTokens: number,
    reasoningEffort: ReasoningEffort,
    chapter?: number,
  ): Promise<{
    data: T;
    inputTokens: number;
    outputTokens: number;
    cachedInputTokens: number;
    costUsd: number;
  }> {
    const estInput = estimateTokens(systemPrompt) + estimateTokens(userPrompt);
    const worstCaseCost = calculateEmberCostUsd(estInput, maxOutputTokens);

    // Atomic reservation BEFORE network dispatch so parallel workers cannot race past $9.00
    const reservation = this.budget.reserve(worstCaseCost, "ember");

    try {
      const requestBody: Record<string, unknown> = {
        model: this.model,
        temperature: 0,
        max_tokens: maxOutputTokens,
        // Muse Ember defaults to reasoning_effort="max" when omitted; set explicitly so
        // internal thinking tokens don't exhaust max_tokens or inflate bulk extraction cost.
        reasoning_effort: reasoningEffort,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      };
      if (this.useJsonObjectResponseFormat) {
        requestBody.response_format = { type: "json_object" };
      }

      const response = await this.fetchWithRetry(requestBody);

      if (!response.ok) {
        const errBody = await response.text();
        throw new Error(`Meta Ember API error (${response.status}): ${errBody.slice(0, 400)}`);
      }

      const payload = (await response.json()) as OpenAIChatResponse;
      const choice = payload.choices?.[0];
      const content = choice?.message?.content ?? "";
      const inputTokens = payload.usage?.prompt_tokens ?? estInput;
      const outputTokens = payload.usage?.completion_tokens ?? estimateTokens(content);
      const cachedInputTokens = payload.usage?.prompt_tokens_details?.cached_tokens ?? 0;
      const costUsd = calculateEmberCostUsd(inputTokens, outputTokens);

      this.budget.record(
        {
          timestamp: new Date().toISOString(),
          mode: "ember",
          model: this.model,
          operation,
          chapter,
          promptSummary: `${operation}${chapter ? ` ch.${chapter}` : ""} (${inputTokens} in / ${outputTokens} out, effort=${reasoningEffort})`,
          inputTokens,
          outputTokens,
          cachedInputTokens,
          costUsd,
        },
        reservation,
      );

      if (!content.trim()) {
        throw new Error(
          `Muse Ember returned empty content for ${operation} (finish_reason=${choice?.finish_reason ?? "unknown"}, output_tokens=${outputTokens}).`,
        );
      }

      const data = parseEmberJson<T>(content);

      return { data, inputTokens, outputTokens, cachedInputTokens, costUsd };
    } catch (err) {
      this.budget.release(reservation);
      throw err;
    }
  }

  async extractChapterFacts(chapter: ChapterInput): Promise<ExtractionResult> {
    const userPrompt = `Chapter Number: ${chapter.chapterNumber}\nChapter Title: ${chapter.title}\n\n---\n${chapter.content}\n---`;
    const result = await this.callChatJson<{ facts?: Array<Partial<ExtractedFact>> }>(
      "extract_chapter",
      EXTRACTION_SYSTEM_PROMPT,
      userPrompt,
      4096,
      this.extractionReasoningEffort,
      chapter.chapterNumber,
    );

    const rawFacts = Array.isArray(result.data.facts) ? result.data.facts : [];
    const facts: ExtractedFact[] = rawFacts
      .filter((f) => Boolean(f.entity && f.attribute && f.value))
      .map((f) => ({
        entity: String(f.entity).trim(),
        entityType: normalizeEntityType(f.entityType),
        aliases: Array.isArray(f.aliases) ? f.aliases.map(String).filter(Boolean) : [],
        attribute: String(f.attribute).trim(),
        value: String(f.value).trim(),
        mutability: normalizeMutability(f.mutability),
        chapter: chapter.chapterNumber,
        quote: String(f.quote ?? "").trim(),
        confidence:
          typeof f.confidence === "number" && f.confidence >= 0 && f.confidence <= 1
            ? f.confidence
            : 0.85,
        ambiguous: Boolean(f.ambiguous),
        ambiguityReason: f.ambiguityReason ? String(f.ambiguityReason) : undefined,
        relatedEntities: Array.isArray(f.relatedEntities)
          ? f.relatedEntities.map(String).filter(Boolean)
          : [],
      }));

    return {
      facts,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      cachedInputTokens: result.cachedInputTokens,
      costUsd: result.costUsd,
    };
  }

  async adjudicateCollision(request: AdjudicationRequest): Promise<AdjudicationResult> {
    const userPrompt = JSON.stringify(request, null, 2);
    const result = await this.callChatJson<{
      verdict?: "contradiction" | "progression" | "ambiguous";
      confidence?: number;
      explanation?: string;
    }>(
      "adjudicate_collision",
      ADJUDICATION_SYSTEM_PROMPT,
      userPrompt,
      1024,
      this.adjudicationReasoningEffort,
      request.newChapter,
    );

    const verdict =
      result.data.verdict === "contradiction" ||
      result.data.verdict === "progression" ||
      result.data.verdict === "ambiguous"
        ? result.data.verdict
        : "ambiguous";

    return {
      verdict,
      confidence:
        typeof result.data.confidence === "number" &&
        result.data.confidence >= 0 &&
        result.data.confidence <= 1
          ? result.data.confidence
          : 0.75,
      explanation: result.data.explanation
        ? String(result.data.explanation)
        : "Adjudicated by Muse Ember.",
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      cachedInputTokens: result.cachedInputTokens,
      costUsd: result.costUsd,
    };
  }
}
