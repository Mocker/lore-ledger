import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  AdjudicationRequest,
  AdjudicationResult,
  EmberClient,
} from "../src/ember/client.js";
import {
  checkFactsAgainstCanon,
  type CheckerTraceEvent,
} from "../src/engine/checker.js";
import type { ChapterInput, ExtractedFact, SavedException } from "../src/types.js";
import type { WikiState } from "../src/wiki/store.js";

function makeEmptyState(exceptions: SavedException[] = []): WikiState {
  return {
    entities: new Map(),
    chapters: new Map(),
    exceptions,
  };
}

function makeChapter(chapterNumber: number, content = "Sample chapter prose."): ChapterInput {
  return {
    chapterNumber,
    title: `Chapter ${chapterNumber}`,
    content,
    sha256: `hash-ch-${chapterNumber}`,
  };
}

function makeFact(overrides: Partial<ExtractedFact>): ExtractedFact {
  return {
    entity: "Kaelen Vance",
    entityType: "character",
    aliases: [],
    attribute: "location",
    value: "Cinderport",
    mutability: "stateful",
    chapter: 1,
    quote: "Sample verbatim quote.",
    confidence: 0.95,
    ...overrides,
  };
}

function makeStubEmberClient(
  handler?: (req: AdjudicationRequest) => Partial<AdjudicationResult>,
): { client: EmberClient; calls: AdjudicationRequest[] } {
  const calls: AdjudicationRequest[] = [];
  const client: EmberClient = {
    mode: "mock",
    model: "stub-ember",
    async extractChapterFacts() {
      throw new Error("extractChapterFacts should not be called in checker unit tests");
    },
    async adjudicateCollision(req: AdjudicationRequest): Promise<AdjudicationResult> {
      calls.push(req);
      const override = handler?.(req) ?? {};
      return {
        verdict: override.verdict ?? "progression",
        confidence: override.confidence ?? 0.9,
        explanation: override.explanation ?? "Stub adjudication.",
        inputTokens: override.inputTokens ?? 120,
        outputTokens: override.outputTokens ?? 30,
        cachedInputTokens: override.cachedInputTokens ?? 40,
        costUsd: override.costUsd ?? 0.000027,
      };
    },
  };
  return { client, calls };
}

describe("checkFactsAgainstCanon — unit tests & microstep trace inspection", () => {
  it("routes ambiguous and low-confidence facts without mutating canon or calling Ember", async () => {
    const state = makeEmptyState();
    const { client, calls } = makeStubEmberClient();
    const trace: CheckerTraceEvent[] = [];

    const out = await checkFactsAgainstCanon(
      makeChapter(1),
      [
        makeFact({
          entity: "Mira Solis",
          attribute: "allegiance",
          value: "Iron Guild",
          ambiguous: true,
          ambiguityReason: "Unverified tavern rumor",
        }),
        makeFact({
          entity: "Orin",
          attribute: "age",
          value: "42",
          confidence: 0.45,
        }),
      ],
      state,
      client,
      { checkContinuity: true, onTrace: (e) => trace.push(e) },
    );

    assert.equal(out.ambiguous.length, 2);
    assert.equal(out.newFacts.length, 0);
    assert.equal(state.entities.size, 0);
    assert.equal(calls.length, 0);
    assert.deepEqual(
      trace.map((t) => t.outcome),
      ["ambiguous_routed", "ambiguous_routed"],
    );
  });

  it("handles new facts, alias resolution + merging, and case/whitespace-normalized restatements as zero-LLM no-ops", async () => {
    const state = makeEmptyState();
    const { client, calls } = makeStubEmberClient();
    const trace: CheckerTraceEvent[] = [];

    // Ch. 1 establishes canonical entity + alias
    await checkFactsAgainstCanon(
      makeChapter(1),
      [
        makeFact({
          entity: "Kaelen Vance",
          aliases: ["Kael"],
          attribute: "eye_color",
          value: "storm-gray",
          mutability: "immutable",
          chapter: 1,
        }),
      ],
      state,
      client,
      { checkContinuity: false, onTrace: (e) => trace.push(e) },
    );

    // Ch. 2 restates same value via alias with extra whitespace & new alias
    const out = await checkFactsAgainstCanon(
      makeChapter(2),
      [
        makeFact({
          entity: "Kael",
          aliases: ["The Ashblade"],
          attribute: "eye_color",
          value: "  STORM-GRAY  ",
          mutability: "immutable",
          chapter: 2,
        }),
      ],
      state,
      client,
      { checkContinuity: true, onTrace: (e) => trace.push(e) },
    );

    assert.equal(out.contradictions.length, 0);
    assert.equal(out.newFacts.length, 0);
    assert.equal(calls.length, 0);
    assert.deepEqual(
      trace.map((t) => t.outcome),
      ["new_fact_added", "restated_noop"],
    );

    const page = state.entities.get("kaelen vance")!;
    assert.deepEqual(page.aliases, ["Kael", "The Ashblade"]);
    assert.equal(page.facts.length, 1);
  });

  it("applies saved exceptions before conflict rules and marks the candidate fact as exception", async () => {
    const state = makeEmptyState([
      {
        id: "ex-1",
        entity: "Kaelen Vance",
        attribute: "eye_color",
        allowedValue: "emerald-green",
        reason: "Glamour charm active in Ch. 4",
        chapter: 4,
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
    const { client, calls } = makeStubEmberClient();
    const trace: CheckerTraceEvent[] = [];

    await checkFactsAgainstCanon(
      makeChapter(1),
      [
        makeFact({
          attribute: "eye_color",
          value: "storm-gray",
          mutability: "immutable",
          chapter: 1,
        }),
      ],
      state,
      client,
      { checkContinuity: false },
    );

    const out = await checkFactsAgainstCanon(
      makeChapter(4),
      [
        makeFact({
          attribute: "eye_color",
          value: "emerald-green",
          mutability: "immutable",
          chapter: 4,
        }),
      ],
      state,
      client,
      { checkContinuity: true, onTrace: (e) => trace.push(e) },
    );

    assert.equal(out.contradictions.length, 0);
    assert.equal(out.appliedExceptions.length, 1);
    assert.equal(calls.length, 0);
    assert.deepEqual(
      trace.map((t) => t.outcome),
      ["exception_applied"],
    );
    const page = state.entities.get("kaelen vance")!;
    assert.equal(page.facts[1].status, "exception");
  });

  it("supersedes stateful facts cleanly during backfill (checkContinuity: false) without calling Ember", async () => {
    const state = makeEmptyState();
    const { client, calls } = makeStubEmberClient();
    const trace: CheckerTraceEvent[] = [];

    await checkFactsAgainstCanon(
      makeChapter(1),
      [makeFact({ attribute: "location", value: "Cinderport", chapter: 1 })],
      state,
      client,
      { checkContinuity: false },
    );

    const out = await checkFactsAgainstCanon(
      makeChapter(2),
      [makeFact({ attribute: "location", value: "Belltower", chapter: 2 })],
      state,
      client,
      { checkContinuity: false, onTrace: (e) => trace.push(e) },
    );

    assert.equal(out.contradictions.length, 0);
    assert.equal(out.supersededFacts.length, 1);
    assert.equal(calls.length, 0);
    assert.deepEqual(
      trace.map((t) => t.outcome),
      ["backfill_superseded"],
    );
    const [first, second] = state.entities.get("kaelen vance")!.facts;
    assert.equal(first.status, "superseded");
    assert.equal(first.supersededByChapter, 2);
    assert.equal(first.supersededById, second.id);
    assert.equal(second.status, "active");
  });

  it("enforces Rule 1 (immutable conflict) and Rule 2 (impossible regression vs monotonic progression) at zero LLM cost", async () => {
    const state = makeEmptyState();
    const { client, calls } = makeStubEmberClient();
    const trace: CheckerTraceEvent[] = [];

    // Seed canon
    await checkFactsAgainstCanon(
      makeChapter(1),
      [
        makeFact({ attribute: "eye_color", value: "storm-gray", mutability: "immutable", chapter: 1 }),
        makeFact({ entity: "Vex Korran", attribute: "status", value: "dead", chapter: 1 }),
        makeFact({
          entity: "Cinderblade",
          entityType: "item",
          attribute: "condition",
          value: "shattered",
          chapter: 1,
        }),
        makeFact({ attribute: "level", value: "Level 14", chapter: 1 }),
        makeFact({ attribute: "tier", value: "Tier 2", chapter: 1 }),
      ],
      state,
      client,
      { checkContinuity: false },
    );

    // Check Ch. 4 with 1 immutable conflict, 3 impossible regressions, and 1 monotonic progression
    const out = await checkFactsAgainstCanon(
      makeChapter(4),
      [
        makeFact({ attribute: "eye_color", value: "amber", mutability: "immutable", chapter: 4 }),
        makeFact({ entity: "Vex Korran", attribute: "status", value: "alive", chapter: 4 }),
        makeFact({
          entity: "Cinderblade",
          entityType: "item",
          attribute: "condition",
          value: "intact",
          chapter: 4,
        }),
        makeFact({ attribute: "level", value: "Level 11", chapter: 4 }),
        makeFact({ attribute: "tier", value: "Tier 3", chapter: 4 }),
      ],
      state,
      client,
      { checkContinuity: true, onTrace: (e) => trace.push(e) },
    );

    assert.equal(calls.length, 0, "Rules 1 & 2 must be resolved deterministically without LLM calls");
    assert.equal(out.contradictions.length, 4);
    assert.equal(out.supersededFacts.length, 1);
    assert.equal(out.supersededFacts[0].attribute, "tier");
    assert.deepEqual(
      trace.map((t) => t.outcome),
      [
        "immutable_conflict",
        "impossible_regression",
        "impossible_regression",
        "impossible_regression",
        "monotonic_progression",
      ],
    );
  });

  it("handles all three Rule 3 Ember adjudication verdicts (progression, contradiction, ambiguous) and tracks usage", async () => {
    const state = makeEmptyState();

    // Seed three stateful attributes that require judgment calls
    await checkFactsAgainstCanon(
      makeChapter(1),
      [
        makeFact({ attribute: "location", value: "Cinderport", chapter: 1 }),
        makeFact({ attribute: "allegiance", value: "Crown Guard", chapter: 1 }),
        makeFact({ attribute: "weapon", value: "Iron Dagger", chapter: 1 }),
        makeFact({ attribute: "title", value: "Scout", chapter: 1 }),
      ],
      state,
      makeStubEmberClient().client,
      { checkContinuity: false },
    );

    const { client, calls } = makeStubEmberClient((req) => {
      if (req.attribute === "location") {
        return { verdict: "progression", confidence: 0.92, explanation: "Character traveled north." };
      }
      if (req.attribute === "allegiance") {
        return { verdict: "contradiction", confidence: 0.9, explanation: "Abrupt unexplained betrayal." };
      }
      if (req.attribute === "weapon") {
        return { verdict: "contradiction", confidence: 0.72, explanation: "Medium-confidence mismatch." };
      }
      return { verdict: "ambiguous", confidence: 0.65, explanation: "Could be an informal nickname." };
    });

    const trace: CheckerTraceEvent[] = [];
    const out = await checkFactsAgainstCanon(
      makeChapter(3, "Kaelen rode north to the Spire."),
      [
        makeFact({ attribute: "location", value: "Ashbound Spire", chapter: 3 }),
        makeFact({ attribute: "allegiance", value: "Shadow Syndicate", chapter: 3 }),
        makeFact({ attribute: "weapon", value: "Silver Rapier", chapter: 3 }),
        makeFact({ attribute: "title", value: "Warden", chapter: 3 }),
      ],
      state,
      client,
      { checkContinuity: true, onTrace: (e) => trace.push(e) },
    );

    assert.equal(calls.length, 4);
    assert.equal(out.adjudicationUsage.calls, 4);
    assert.equal(out.adjudicationUsage.inputTokens, 480);
    assert.equal(out.adjudicationUsage.outputTokens, 120);
    assert.equal(out.adjudicationUsage.cachedInputTokens, 160);
    assert.ok(out.adjudicationUsage.costUsd > 0);

    // Progression superseded location
    assert.equal(out.supersededFacts.length, 1);
    assert.equal(out.supersededFacts[0].attribute, "location");

    // Two contradictions sorted by confidence descending, with severity mapped (>=0.85 high, <0.85 medium)
    assert.equal(out.contradictions.length, 2);
    assert.equal(out.contradictions[0].attribute, "allegiance");
    assert.equal(out.contradictions[0].severity, "high");
    assert.equal(out.contradictions[0].collisionType, "adjudicated_conflict");
    assert.equal(out.contradictions[1].attribute, "weapon");
    assert.equal(out.contradictions[1].severity, "medium");

    // Ambiguous verdict kept separate without superseding canon
    assert.equal(out.ambiguous.length, 1);
    assert.equal(out.ambiguous[0].attribute, "title");
    const titleFacts = state.entities
      .get("kaelen vance")!
      .facts.filter((f) => f.attribute === "title");
    assert.equal(titleFacts.length, 1);
    assert.equal(titleFacts[0].status, "active");

    assert.deepEqual(
      trace.map((t) => t.outcome),
      [
        "adjudicated_progression",
        "adjudicated_contradiction",
        "adjudicated_contradiction",
        "adjudicated_ambiguous",
      ],
    );
  });
});
