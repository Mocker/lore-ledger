import type { ChapterInput, ExtractedFact } from "../types.js";

export const EMBER_MODEL_ID = "muse-ember-1.0";
export const EMBER_BASE_URL = "https://api.meta.ai/v1";

export interface ExtractionResult {
  facts: ExtractedFact[];
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  costUsd: number;
}

export interface AdjudicationRequest {
  entity: string;
  attribute: string;
  existingChapter: number;
  existingValue: string;
  existingQuote: string;
  newChapter: number;
  newValue: string;
  newQuote: string;
  chapterContext: string;
}

export interface AdjudicationResult {
  verdict: "contradiction" | "progression" | "ambiguous";
  confidence: number;
  explanation: string;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  costUsd: number;
}

/**
 * Provider seam: FakeEmberClient (mock fixtures) and MetaEmberClient (real Muse Ember API)
 * are the ONLY implementations. Nothing else in the codebase touches the network.
 */
export interface EmberClient {
  readonly mode: "mock" | "ember";
  readonly model: string;
  extractChapterFacts(chapter: ChapterInput): Promise<ExtractionResult>;
  adjudicateCollision(request: AdjudicationRequest): Promise<AdjudicationResult>;
}

export const EXTRACTION_SYSTEM_PROMPT = `You are LoreLedger's canon extractor for serial fiction and LitRPG manuscripts.
Extract concrete, verifiable canon facts from the chapter as strict JSON.
Rules:
1. Every fact MUST include an exact verbatim quote copied from the chapter text. Never paraphrase a quote.
2. Classify each entity into: character, place, item, faction, rule, or event.
3. Include known aliases/titles mentioned for that entity in aliases[].
4. Classify mutability:
   - "immutable": traits that do not normally change (eye_color, birthplace, parentage, species, world_rule, founding_date).
   - "stateful": values that can progress over time (level, rank, class, location, status, condition, owner, allegiance).
   - For any character actively speaking, moving, or interacting in the present scene, extract attribute "status" with value "alive" (or "dead" if killed/deceased in the chapter).
   - For named weapons or key items used or damaged, extract attribute "condition" (e.g. "intact", "destroyed", "shattered").
5. If a fact is stated vaguely, speculatively, or via rumor, set ambiguous: true and provide ambiguityReason.
6. Return ONLY valid JSON matching: { "facts": [ { "entity", "entityType", "aliases", "attribute", "value", "mutability", "chapter", "quote", "confidence", "ambiguous", "ambiguityReason", "relatedEntities" } ] }.`;

export const ADJUDICATION_SYSTEM_PROMPT = `You are LoreLedger's continuity adjudicator.
Given an earlier canon fact and a new chapter fact for the same entity and attribute, decide whether the change is:
- "contradiction": an unintended canon error (impossible regression, forgotten trait, dead character acting, destroyed item reappearing).
- "progression": a natural or explained narrative change over time (character traveled, leveled up, healed, acquired/lost item).
- "ambiguous": unclear from the text whether it is an error or intentional twist.
Return ONLY valid JSON: { "verdict": "contradiction" | "progression" | "ambiguous", "confidence": 0.0-1.0, "explanation": "concise 1-sentence reason" }.`;
