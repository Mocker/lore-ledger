export type EntityType = "character" | "place" | "item" | "faction" | "rule" | "event";

export type FactMutability = "immutable" | "stateful";

export type FactStatus = "active" | "superseded" | "disputed" | "exception";

export type FindingSeverity = "high" | "medium" | "low";

export type FindingAction = "pending" | "confirmed" | "intentional" | "dismissed";

export interface ChapterInput {
  chapterNumber: number;
  title: string;
  content: string;
  sourcePath?: string;
  sha256: string;
}

export interface ExtractedFact {
  entity: string;
  entityType: EntityType;
  aliases: string[];
  attribute: string;
  value: string;
  mutability: FactMutability;
  chapter: number;
  quote: string;
  confidence: number;
  ambiguous?: boolean;
  ambiguityReason?: string;
  relatedEntities?: string[];
}

export interface CanonicalFact {
  id: string;
  entity: string;
  entityType: EntityType;
  aliases: string[];
  attribute: string;
  value: string;
  mutability: FactMutability;
  chapter: number;
  quote: string;
  status: FactStatus;
  confidence: number;
  supersededByChapter?: number;
  supersededById?: string;
  relatedEntities: string[];
}

export interface QuoteVerificationResult {
  fact: ExtractedFact;
  grounded: boolean;
  matchType: "exact" | "normalized" | "ungrounded";
}

export interface ContinuityFinding {
  id: string;
  entity: string;
  entityType: EntityType;
  attribute: string;
  severity: FindingSeverity;
  confidence: number;
  reason: string;
  collisionType: "immutable_conflict" | "impossible_regression" | "adjudicated_conflict";
  existingFact: {
    chapter: number;
    value: string;
    quote: string;
  };
  newFact: {
    chapter: number;
    value: string;
    quote: string;
  };
  action: FindingAction;
  actionNote?: string;
}

export interface AmbiguousFact {
  entity: string;
  entityType: EntityType;
  attribute: string;
  value: string;
  chapter: number;
  quote: string;
  reason: string;
}

export interface SavedException {
  id: string;
  entity: string;
  attribute: string;
  allowedValue?: string;
  reason: string;
  chapter: number;
  createdAt: string;
}

export interface UsageEntry {
  timestamp: string;
  mode: "mock" | "ember";
  model: string;
  operation: "extract_chapter" | "adjudicate_collision";
  chapter?: number;
  promptSummary: string;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  costUsd: number;
}

export interface CostEstimate {
  chaptersToProcess: number;
  chaptersCached: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedCostUsd: number;
  currentSpendUsd: number;
  hardStopUsd: number;
  withinBudget: boolean;
}

export interface ContinuityReport {
  reportId: string;
  generatedAt: string;
  mode: "mock" | "ember";
  chapterNumber: number;
  chapterTitle: string;
  chapterHash: string;
  cached: boolean;
  contradictions: ContinuityFinding[];
  ambiguous: AmbiguousFact[];
  newFacts: CanonicalFact[];
  supersededFacts: Array<{
    entity: string;
    attribute: string;
    previousValue: string;
    previousChapter: number;
    newValue: string;
    newChapter: number;
  }>;
  appliedExceptions: Array<{
    entity: string;
    attribute: string;
    reason: string;
  }>;
  ungroundedQuotesDropped: number;
  wikiVerification: {
    valid: boolean;
    brokenLinks: string[];
    errors: string[];
  };
  usage: {
    calls: number;
    inputTokens: number;
    outputTokens: number;
    cachedInputTokens: number;
    costUsd: number;
    cumulativeProjectSpendUsd: number;
    hardStopUsd: number;
  };
}

export interface WikiEntityPage {
  entity: string;
  entityType: EntityType;
  relativePath: string;
  aliases: string[];
  firstSeenChapter: number;
  lastUpdatedChapter: number;
  facts: CanonicalFact[];
  backlinks: string[];
}
