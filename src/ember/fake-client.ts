import {
  calculateEmberCostUsd,
  estimateTokens,
  type UsageBudgetLedger,
} from "../budget/ledger.js";
import type { ChapterInput, ExtractedFact } from "../types.js";
import {
  EMBER_MODEL_ID,
  EXTRACTION_SYSTEM_PROMPT,
  type AdjudicationRequest,
  type AdjudicationResult,
  type EmberClient,
  type ExtractionResult,
} from "./client.js";

/**
 * Hand-written mock fixtures for "The Ashbound Spire" synthetic demo series.
 * Clearly marked as mock test data — NEVER presented as real Muse Ember output.
 */
const HANDWRITTEN_FIXTURES: Record<number, ExtractedFact[]> = {
  1: [
    {
      entity: "Kaelen Vance",
      entityType: "character",
      aliases: ["Kael", "the Ashwarden"],
      attribute: "eye_color",
      value: "storm-gray",
      mutability: "immutable",
      chapter: 1,
      quote: "Kaelen Vance lifted his hood, storm-gray eyes fixed on the obsidian gate.",
      confidence: 0.98,
      relatedEntities: ["Ashbound Spire"],
    },
    {
      entity: "Kaelen Vance",
      entityType: "character",
      aliases: ["Kael", "the Ashwarden"],
      attribute: "level",
      value: "Level 12",
      mutability: "stateful",
      chapter: 1,
      quote: "[System Notification: Kaelen Vance — Ashwarden, Level 12.]",
      confidence: 0.99,
      relatedEntities: [],
    },
    {
      entity: "Kaelen Vance",
      entityType: "character",
      aliases: ["Kael", "the Ashwarden"],
      attribute: "location",
      value: "Cinderport",
      mutability: "stateful",
      chapter: 1,
      quote: "Behind him, the harbor lanterns of Cinderport flickered through the salt fog.",
      confidence: 0.94,
      relatedEntities: ["Cinderport"],
    },
    {
      entity: "Cinderblade",
      entityType: "item",
      aliases: ["the Cinderblade"],
      attribute: "owner",
      value: "Kaelen Vance",
      mutability: "stateful",
      chapter: 1,
      quote: "Kael strapped the Cinderblade across his back, its blackened fuller still warm from the forge's residual ember.",
      confidence: 0.96,
      relatedEntities: ["Kaelen Vance"],
    },
    {
      entity: "Cinderblade",
      entityType: "item",
      aliases: ["the Cinderblade"],
      attribute: "condition",
      value: "intact",
      mutability: "stateful",
      chapter: 1,
      quote: "Kael strapped the Cinderblade across his back, its blackened fuller still warm from the forge's residual ember.",
      confidence: 0.92,
      relatedEntities: ["Kaelen Vance"],
    },
    {
      entity: "Mana Resonance Law",
      entityType: "rule",
      aliases: ["First Law of Resonance"],
      attribute: "cost",
      value: "Silver-tier spells require an unbroken focus crystal",
      mutability: "immutable",
      chapter: 1,
      quote: "Every apprentice knew the First Law of Resonance: Silver-tier spells require an unbroken focus crystal.",
      confidence: 0.97,
      relatedEntities: [],
    },
  ],
  2: [
    {
      entity: "Mira Solis",
      entityType: "character",
      aliases: ["Mira", "Archivist Solis"],
      attribute: "status",
      value: "alive",
      mutability: "stateful",
      chapter: 2,
      quote: "Archivist Solis unrolled the brass-edged map across the tavern table.",
      confidence: 0.95,
      relatedEntities: ["Cinderport"],
    },
    {
      entity: "Vex Korran",
      entityType: "character",
      aliases: ["Vex", "the Iron Broker"],
      attribute: "status",
      value: "dead",
      mutability: "stateful",
      chapter: 2,
      quote: "Vex Korran fell from the Belltower parapet and struck the cobbles dead before Kael reached the stairs.",
      confidence: 0.99,
      relatedEntities: ["Kaelen Vance", "Cinderport"],
    },
    {
      entity: "Kaelen Vance",
      entityType: "character",
      aliases: ["Kael"],
      attribute: "level",
      value: "Level 14",
      mutability: "stateful",
      chapter: 2,
      quote: "[Level Up! Kaelen Vance has reached Level 14.]",
      confidence: 0.99,
      relatedEntities: [],
    },
    {
      entity: "Ashbound Spire",
      entityType: "place",
      aliases: ["the Spire"],
      attribute: "floors",
      value: "nine tiers",
      mutability: "immutable",
      chapter: 2,
      quote: "According to the guild survey, the Ashbound Spire rises nine tiers above the basalt shelf.",
      confidence: 0.96,
      relatedEntities: [],
    },
  ],
  3: [
    {
      entity: "Cinderblade",
      entityType: "item",
      aliases: ["the Cinderblade"],
      attribute: "condition",
      value: "destroyed",
      mutability: "stateful",
      chapter: 3,
      quote: "The warden's hammer caught the Cinderblade flat-on, shattering the steel into worthless grey shards.",
      confidence: 0.99,
      relatedEntities: ["Kaelen Vance", "Ashbound Spire"],
    },
    {
      entity: "Kaelen Vance",
      entityType: "character",
      aliases: ["Kael", "the Ashwarden"],
      attribute: "location",
      value: "Ashbound Spire",
      mutability: "stateful",
      chapter: 3,
      quote: "Kael stepped across the threshold of the Ashbound Spire's third tier, breathing ash.",
      confidence: 0.96,
      relatedEntities: ["Ashbound Spire"],
    },
    {
      entity: "Lyra Thorne",
      entityType: "character",
      aliases: ["Lyra"],
      attribute: "allegiance",
      value: "possibly working for the Glass Syndicate",
      mutability: "stateful",
      chapter: 3,
      quote: "Mira whispered that Lyra might be trading secrets with the Glass Syndicate, though she had no proof.",
      confidence: 0.45,
      ambiguous: true,
      ambiguityReason: "Stated as unverified rumor ('might be', 'no proof').",
      relatedEntities: ["Mira Solis"],
    },
  ],
  4: [
    {
      entity: "Kael",
      entityType: "character",
      aliases: ["Kaelen Vance"],
      attribute: "eye_color",
      value: "emerald-green",
      mutability: "immutable",
      chapter: 4,
      quote: "Kael blinked his emerald-green eyes against the torchlight.",
      confidence: 0.97,
      relatedEntities: ["Ashbound Spire"],
    },
    {
      entity: "Kaelen Vance",
      entityType: "character",
      aliases: ["Kael"],
      attribute: "level",
      value: "Level 11",
      mutability: "stateful",
      chapter: 4,
      quote: "[System Status: Kaelen Vance — Level 11 Ashwarden.]",
      confidence: 0.98,
      relatedEntities: [],
    },
    {
      entity: "Vex Korran",
      entityType: "character",
      aliases: ["the Iron Broker"],
      attribute: "status",
      value: "alive",
      mutability: "stateful",
      chapter: 4,
      quote: "At the corner booth, Vex Korran poured himself a cup of spiced wine and grinned at Mira.",
      confidence: 0.97,
      relatedEntities: ["Mira Solis"],
    },
    {
      entity: "Cinderblade",
      entityType: "item",
      aliases: ["the Cinderblade"],
      attribute: "condition",
      value: "intact",
      mutability: "stateful",
      chapter: 4,
      quote: "Kael drew the Cinderblade cleanly from its sheath, sparks dancing along its unbroken edge.",
      confidence: 0.98,
      relatedEntities: ["Kaelen Vance"],
    },
    {
      entity: "Kaelen Vance",
      entityType: "character",
      aliases: ["Kael"],
      attribute: "location",
      value: "Sunken Vault",
      mutability: "stateful",
      chapter: 4,
      quote: "By midnight, Kaelen Vance had descended into the Sunken Vault beneath the Spire.",
      confidence: 0.95,
      relatedEntities: ["Ashbound Spire"],
    },
    {
      entity: "Mira Solis",
      entityType: "character",
      aliases: ["Mira"],
      attribute: "rank",
      value: "rumored to be Gold-tier",
      mutability: "stateful",
      chapter: 4,
      quote: "Someone in the corridor muttered that Mira might secretly be Gold-tier.",
      confidence: 0.4,
      ambiguous: true,
      ambiguityReason: "Unverified corridor rumor ('muttered', 'might secretly be').",
      relatedEntities: [],
    },
    {
      // Intentionally ungrounded quote to test deterministic quote-grounding verifier
      entity: "Ashbound Spire",
      entityType: "place",
      aliases: [],
      attribute: "builder",
      value: "the Clockwork Kings",
      mutability: "immutable",
      chapter: 4,
      quote: "This sentence does not exist anywhere in chapter four.",
      confidence: 0.9,
      relatedEntities: [],
    },
  ],
};

export class FakeEmberClient implements EmberClient {
  readonly mode = "mock" as const;
  readonly model = `${EMBER_MODEL_ID} (mock-fixture)`;
  private readonly budget: UsageBudgetLedger;
  private readonly customFixtures: Map<number, ExtractedFact[]>;

  constructor(budget: UsageBudgetLedger, customFixtures?: Record<number, ExtractedFact[]>) {
    this.budget = budget;
    this.customFixtures = new Map<number, ExtractedFact[]>();
    const source = customFixtures ?? HANDWRITTEN_FIXTURES;
    for (const [k, v] of Object.entries(source)) {
      this.customFixtures.set(Number(k), v);
    }
  }

  async extractChapterFacts(chapter: ChapterInput): Promise<ExtractionResult> {
    const inputTokens = estimateTokens(EXTRACTION_SYSTEM_PROMPT) + estimateTokens(chapter.content);
    const fixtureFacts = this.customFixtures.get(chapter.chapterNumber);

    const facts: ExtractedFact[] = fixtureFacts
      ? fixtureFacts.map((f) => ({ ...f, chapter: chapter.chapterNumber }))
      : this.extractFallbackFromProse(chapter);

    const outputTokens = Math.max(120, estimateTokens(JSON.stringify(facts)));
    const simulatedCost = calculateEmberCostUsd(inputTokens, outputTokens);

    this.budget.record({
      timestamp: new Date().toISOString(),
      mode: "mock",
      model: this.model,
      operation: "extract_chapter",
      chapter: chapter.chapterNumber,
      promptSummary: `[MOCK] extract_chapter ch.${chapter.chapterNumber} (${facts.length} facts)`,
      inputTokens,
      outputTokens,
      cachedInputTokens: Math.floor(estimateTokens(EXTRACTION_SYSTEM_PROMPT) * 0.8),
      costUsd: simulatedCost,
    });

    return {
      facts,
      inputTokens,
      outputTokens,
      cachedInputTokens: Math.floor(estimateTokens(EXTRACTION_SYSTEM_PROMPT) * 0.8),
      costUsd: simulatedCost,
    };
  }

  async adjudicateCollision(request: AdjudicationRequest): Promise<AdjudicationResult> {
    const inputTokens = estimateTokens(JSON.stringify(request)) + 200;
    const outputTokens = 85;
    const simulatedCost = calculateEmberCostUsd(inputTokens, outputTokens);

    // Deterministic mock adjudication: location changes are normal progression; others flag as contradiction
    const attr = request.attribute.toLowerCase();
    const isNormalTravel = attr === "location";

    const verdict: AdjudicationResult["verdict"] = isNormalTravel
      ? "progression"
      : "contradiction";
    const explanation = isNormalTravel
      ? `${request.entity} moved from ${request.existingValue} (Ch. ${request.existingChapter}) to ${request.newValue} (Ch. ${request.newChapter}) — normal narrative progression.`
      : `${request.entity}'s ${request.attribute} changed from "${request.existingValue}" (Ch. ${request.existingChapter}) to "${request.newValue}" (Ch. ${request.newChapter}) without an in-text explanation.`;

    this.budget.record({
      timestamp: new Date().toISOString(),
      mode: "mock",
      model: this.model,
      operation: "adjudicate_collision",
      chapter: request.newChapter,
      promptSummary: `[MOCK] adjudicate ${request.entity}.${request.attribute} -> ${verdict}`,
      inputTokens,
      outputTokens,
      cachedInputTokens: 150,
      costUsd: simulatedCost,
    });

    return {
      verdict,
      confidence: isNormalTravel ? 0.92 : 0.88,
      explanation,
      inputTokens,
      outputTokens,
      cachedInputTokens: 150,
      costUsd: simulatedCost,
    };
  }

  /**
   * Minimal heuristic fallback for ad-hoc test chapters not in HANDWRITTEN_FIXTURES.
   */
  private extractFallbackFromProse(chapter: ChapterInput): ExtractedFact[] {
    const facts: ExtractedFact[] = [];
    const sentences = chapter.content.split(/(?<=[.!?])\s+/).filter(Boolean);

    for (const sentence of sentences) {
      const eyeMatch = sentence.match(
        /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b[^.?!]*?\b(blue|green|brown|amber|gray|storm-gray|emerald-green|crimson|gold)\s+eyes\b/i,
      );
      if (eyeMatch) {
        facts.push({
          entity: eyeMatch[1],
          entityType: "character",
          aliases: [],
          attribute: "eye_color",
          value: eyeMatch[2].toLowerCase(),
          mutability: "immutable",
          chapter: chapter.chapterNumber,
          quote: sentence.trim(),
          confidence: 0.85,
          relatedEntities: [],
        });
      }

      const levelMatch = sentence.match(
        /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b[^.?!]*?\bLevel\s+(\d+)\b/i,
      );
      if (levelMatch) {
        facts.push({
          entity: levelMatch[1],
          entityType: "character",
          aliases: [],
          attribute: "level",
          value: `Level ${levelMatch[2]}`,
          mutability: "stateful",
          chapter: chapter.chapterNumber,
          quote: sentence.trim(),
          confidence: 0.9,
          relatedEntities: [],
        });
      }
    }

    return facts;
  }
}
