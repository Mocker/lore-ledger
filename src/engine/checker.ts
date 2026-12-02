import crypto from "node:crypto";
import type { EmberClient } from "../ember/client.js";
import type {
  AmbiguousFact,
  CanonicalFact,
  ChapterInput,
  ContinuityFinding,
  ExtractedFact,
  SavedException,
  WikiEntityPage,
} from "../types.js";
import type { WikiState } from "../wiki/store.js";

function normalizeValue(val: string): string {
  return val.trim().toLowerCase().replace(/\s+/g, " ");
}

function parseLeadingNumber(val: string): number | null {
  const match = val.match(/(\d+(?:\.\d+)?)/);
  return match ? Number.parseFloat(match[1]) : null;
}

function makeFactId(entity: string, attribute: string, chapter: number, value: string): string {
  return crypto
    .createHash("sha1")
    .update(`${entity.toLowerCase()}|${attribute.toLowerCase()}|${chapter}|${value.toLowerCase()}`)
    .digest("hex")
    .slice(0, 12);
}

function makeFindingId(entity: string, attribute: string, newChapter: number): string {
  return crypto
    .createHash("sha1")
    .update(`finding|${entity.toLowerCase()}|${attribute.toLowerCase()}|${newChapter}`)
    .digest("hex")
    .slice(0, 10);
}

/**
 * Resolves an extracted entity name or any of its aliases against existing wiki entities.
 */
export function resolveCanonicalEntity(
  fact: ExtractedFact,
  state: WikiState,
): WikiEntityPage | null {
  const candidates = [fact.entity, ...(fact.aliases ?? [])]
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  for (const page of state.entities.values()) {
    const pageKeys = new Set([
      page.entity.toLowerCase(),
      ...page.aliases.map((a) => a.toLowerCase()),
    ]);
    for (const c of candidates) {
      if (pageKeys.has(c)) {
        return page;
      }
    }
  }
  return null;
}

function findMatchingException(
  exceptions: SavedException[],
  canonicalEntity: string,
  attribute: string,
  newValue: string,
): SavedException | undefined {
  const entLower = canonicalEntity.toLowerCase();
  const attrLower = attribute.toLowerCase();
  const valLower = normalizeValue(newValue);

  return exceptions.find((ex) => {
    if (ex.entity.toLowerCase() !== entLower) return false;
    if (ex.attribute.toLowerCase() !== attrLower) return false;
    if (ex.allowedValue && normalizeValue(ex.allowedValue) !== valLower) return false;
    return true;
  });
}

function checkDeterministicRegression(
  attribute: string,
  existingValue: string,
  newValue: string,
): { kind: "impossible_regression" | "monotonic_progression" | "needs_adjudication"; reason?: string } {
  const attr = attribute.toLowerCase();
  const oldNorm = normalizeValue(existingValue);
  const newNorm = normalizeValue(newValue);

  // 1. Dead character acting alive without explanation
  if (attr === "status" && /\b(dead|deceased|killed|slain)\b/.test(oldNorm) && /\b(alive|living|active)\b/.test(newNorm)) {
    return {
      kind: "impossible_regression",
      reason: `Character was established as "${existingValue}" in an earlier chapter but appears "${newValue}" here without an explained resurrection.`,
    };
  }

  // 2. Destroyed / shattered item reappearing intact
  if (
    attr === "condition" &&
    /\b(destroyed|shattered|broken|melted|vaporized)\b/.test(oldNorm) &&
    /\b(intact|unbroken|pristine|whole|repaired)\b/.test(newNorm)
  ) {
    return {
      kind: "impossible_regression",
      reason: `Item was established as "${existingValue}" earlier but is used "${newValue}" here without being reforged or replaced.`,
    };
  }

  // 3. LitRPG numeric level/rank regression vs normal level-up
  if (attr === "level" || attr === "tier") {
    const oldNum = parseLeadingNumber(oldNorm);
    const newNum = parseLeadingNumber(newNorm);
    if (oldNum !== null && newNum !== null) {
      if (newNum < oldNum) {
        return {
          kind: "impossible_regression",
          reason: `Numeric ${attribute} regressed from "${existingValue}" down to "${newValue}" without an explained level drain or penalty.`,
        };
      }
      if (newNum > oldNum) {
        return { kind: "monotonic_progression" };
      }
    }
  }

  return { kind: "needs_adjudication" };
}

export type CheckerTraceOutcome =
  | "ambiguous_routed"
  | "new_fact_added"
  | "restated_noop"
  | "exception_applied"
  | "backfill_superseded"
  | "immutable_conflict"
  | "impossible_regression"
  | "monotonic_progression"
  | "adjudicated_progression"
  | "adjudicated_contradiction"
  | "adjudicated_ambiguous";

export interface CheckerTraceEvent {
  entity: string;
  attribute: string;
  chapter: number;
  value: string;
  previousValue?: string;
  outcome: CheckerTraceOutcome;
  reason?: string;
}

export interface ContinuityCheckOutput {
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
  appliedExceptions: Array<{ entity: string; attribute: string; reason: string }>;
  adjudicationUsage: {
    calls: number;
    inputTokens: number;
    outputTokens: number;
    cachedInputTokens: number;
    costUsd: number;
  };
}

/**
 * Evaluates grounded extracted facts for a chapter against the current WikiState,
 * mutates WikiState with new/superseded facts, and returns structured findings.
 */
export async function checkFactsAgainstCanon(
  chapter: ChapterInput,
  extractedFacts: ExtractedFact[],
  state: WikiState,
  emberClient: EmberClient,
  options: { checkContinuity: boolean; onTrace?: (event: CheckerTraceEvent) => void },
): Promise<ContinuityCheckOutput> {
  const contradictions: ContinuityFinding[] = [];
  const ambiguous: AmbiguousFact[] = [];
  const newFacts: CanonicalFact[] = [];
  const supersededFacts: ContinuityCheckOutput["supersededFacts"] = [];
  const appliedExceptions: ContinuityCheckOutput["appliedExceptions"] = [];
  const adjudicationUsage = {
    calls: 0,
    inputTokens: 0,
    outputTokens: 0,
    cachedInputTokens: 0,
    costUsd: 0,
  };
  const emitTrace = (event: CheckerTraceEvent): void => {
    options.onTrace?.(event);
  };

  for (const extracted of extractedFacts) {
    // Keep ambiguous/rumor statements separate from hard contradictions
    if (extracted.ambiguous || extracted.confidence < 0.6) {
      const reason =
        extracted.ambiguityReason ??
        "Low-confidence or speculative statement — kept separate from hard contradictions.";
      ambiguous.push({
        entity: extracted.entity,
        entityType: extracted.entityType,
        attribute: extracted.attribute,
        value: extracted.value,
        chapter: chapter.chapterNumber,
        quote: extracted.quote,
        reason,
      });
      emitTrace({
        entity: extracted.entity,
        attribute: extracted.attribute,
        chapter: chapter.chapterNumber,
        value: extracted.value,
        outcome: "ambiguous_routed",
        reason,
      });
      continue;
    }

    // Resolve canonical entity (including aliases)
    let page = resolveCanonicalEntity(extracted, state);
    if (!page) {
      page = {
        entity: extracted.entity.trim(),
        entityType: extracted.entityType,
        relativePath: "",
        aliases: [...new Set(extracted.aliases.map((a) => a.trim()).filter(Boolean))],
        firstSeenChapter: chapter.chapterNumber,
        lastUpdatedChapter: chapter.chapterNumber,
        facts: [],
        backlinks: [],
      };
      state.entities.set(page.entity.toLowerCase(), page);
    } else {
      // Merge newly discovered aliases (including the extracted name if it differs from canonical)
      const aliasSet = new Set(page.aliases);
      if (extracted.entity.toLowerCase() !== page.entity.toLowerCase()) {
        aliasSet.add(extracted.entity.trim());
      }
      for (const a of extracted.aliases ?? []) {
        if (a.trim() && a.trim().toLowerCase() !== page.entity.toLowerCase()) {
          aliasSet.add(a.trim());
        }
      }
      page.aliases = [...aliasSet].sort();
      page.firstSeenChapter = Math.min(page.firstSeenChapter, chapter.chapterNumber);
      page.lastUpdatedChapter = Math.max(page.lastUpdatedChapter, chapter.chapterNumber);
    }

    // Find current active canon fact for same canonical entity + attribute
    const existingActive = page.facts.find(
      (f) =>
        f.status === "active" &&
        f.attribute.toLowerCase() === extracted.attribute.toLowerCase() &&
        f.chapter <= chapter.chapterNumber,
    );

    const candidateFact: CanonicalFact = {
      id: makeFactId(page.entity, extracted.attribute, chapter.chapterNumber, extracted.value),
      entity: page.entity,
      entityType: page.entityType,
      aliases: page.aliases,
      attribute: extracted.attribute,
      value: extracted.value,
      mutability: extracted.mutability,
      chapter: chapter.chapterNumber,
      quote: extracted.quote,
      status: "active",
      confidence: extracted.confidence,
      relatedEntities: extracted.relatedEntities ?? [],
    };

    // No prior fact on this attribute -> clean addition to canon
    if (!existingActive) {
      page.facts.push(candidateFact);
      newFacts.push(candidateFact);
      emitTrace({
        entity: page.entity,
        attribute: extracted.attribute,
        chapter: chapter.chapterNumber,
        value: extracted.value,
        outcome: "new_fact_added",
      });
      continue;
    }

    // Exact same value restated -> no conflict
    if (normalizeValue(existingActive.value) === normalizeValue(extracted.value)) {
      emitTrace({
        entity: page.entity,
        attribute: extracted.attribute,
        chapter: chapter.chapterNumber,
        value: extracted.value,
        previousValue: existingActive.value,
        outcome: "restated_noop",
      });
      continue;
    }

    // Check saved exceptions first (Mark Intentional)
    const exception = findMatchingException(
      state.exceptions,
      page.entity,
      extracted.attribute,
      extracted.value,
    );
    if (exception) {
      appliedExceptions.push({
        entity: page.entity,
        attribute: extracted.attribute,
        reason: exception.reason,
      });
      candidateFact.status = "exception";
      page.facts.push(candidateFact);
      emitTrace({
        entity: page.entity,
        attribute: extracted.attribute,
        chapter: chapter.chapterNumber,
        value: extracted.value,
        previousValue: existingActive.value,
        outcome: "exception_applied",
        reason: exception.reason,
      });
      continue;
    }

    // During backfill, stateful changes supersede cleanly unless we're checking continuity
    if (!options.checkContinuity && extracted.mutability === "stateful") {
      existingActive.status = "superseded";
      existingActive.supersededByChapter = chapter.chapterNumber;
      existingActive.supersededById = candidateFact.id;
      page.facts.push(candidateFact);
      newFacts.push(candidateFact);
      supersededFacts.push({
        entity: page.entity,
        attribute: extracted.attribute,
        previousValue: existingActive.value,
        previousChapter: existingActive.chapter,
        newValue: candidateFact.value,
        newChapter: chapter.chapterNumber,
      });
      emitTrace({
        entity: page.entity,
        attribute: extracted.attribute,
        chapter: chapter.chapterNumber,
        value: candidateFact.value,
        previousValue: existingActive.value,
        outcome: "backfill_superseded",
      });
      continue;
    }

    // Rule 1: Deterministic immutable trait conflict (zero LLM cost)
    if (existingActive.mutability === "immutable" || extracted.mutability === "immutable") {
      const reason = `Immutable attribute "${extracted.attribute}" for ${page.entity} changed from "${existingActive.value}" (Ch. ${existingActive.chapter}) to "${extracted.value}" (Ch. ${chapter.chapterNumber}).`;
      contradictions.push({
        id: makeFindingId(page.entity, extracted.attribute, chapter.chapterNumber),
        entity: page.entity,
        entityType: page.entityType,
        attribute: extracted.attribute,
        severity: "high",
        confidence: Math.min(existingActive.confidence, extracted.confidence),
        collisionType: "immutable_conflict",
        reason,
        existingFact: {
          chapter: existingActive.chapter,
          value: existingActive.value,
          quote: existingActive.quote,
        },
        newFact: {
          chapter: chapter.chapterNumber,
          value: extracted.value,
          quote: extracted.quote,
        },
        action: "pending",
      });
      candidateFact.status = "disputed";
      page.facts.push(candidateFact);
      emitTrace({
        entity: page.entity,
        attribute: extracted.attribute,
        chapter: chapter.chapterNumber,
        value: extracted.value,
        previousValue: existingActive.value,
        outcome: "immutable_conflict",
        reason,
      });
      continue;
    }

    // Rule 2: Deterministic stateful regression vs monotonic progression
    const det = checkDeterministicRegression(
      extracted.attribute,
      existingActive.value,
      extracted.value,
    );

    if (det.kind === "impossible_regression") {
      const reason = det.reason ?? "Impossible stateful regression detected.";
      contradictions.push({
        id: makeFindingId(page.entity, extracted.attribute, chapter.chapterNumber),
        entity: page.entity,
        entityType: page.entityType,
        attribute: extracted.attribute,
        severity: "high",
        confidence: Math.min(existingActive.confidence, extracted.confidence),
        collisionType: "impossible_regression",
        reason,
        existingFact: {
          chapter: existingActive.chapter,
          value: existingActive.value,
          quote: existingActive.quote,
        },
        newFact: {
          chapter: chapter.chapterNumber,
          value: extracted.value,
          quote: extracted.quote,
        },
        action: "pending",
      });
      candidateFact.status = "disputed";
      page.facts.push(candidateFact);
      emitTrace({
        entity: page.entity,
        attribute: extracted.attribute,
        chapter: chapter.chapterNumber,
        value: extracted.value,
        previousValue: existingActive.value,
        outcome: "impossible_regression",
        reason,
      });
      continue;
    }

    if (det.kind === "monotonic_progression") {
      existingActive.status = "superseded";
      existingActive.supersededByChapter = chapter.chapterNumber;
      existingActive.supersededById = candidateFact.id;
      page.facts.push(candidateFact);
      newFacts.push(candidateFact);
      supersededFacts.push({
        entity: page.entity,
        attribute: extracted.attribute,
        previousValue: existingActive.value,
        previousChapter: existingActive.chapter,
        newValue: candidateFact.value,
        newChapter: chapter.chapterNumber,
      });
      emitTrace({
        entity: page.entity,
        attribute: extracted.attribute,
        chapter: chapter.chapterNumber,
        value: candidateFact.value,
        previousValue: existingActive.value,
        outcome: "monotonic_progression",
      });
      continue;
    }

    // Rule 3: Genuine judgment call -> Ember adjudication
    const verdict = await emberClient.adjudicateCollision({
      entity: page.entity,
      attribute: extracted.attribute,
      existingChapter: existingActive.chapter,
      existingValue: existingActive.value,
      existingQuote: existingActive.quote,
      newChapter: chapter.chapterNumber,
      newValue: extracted.value,
      newQuote: extracted.quote,
      chapterContext: chapter.content.slice(0, 1200),
    });

    adjudicationUsage.calls += 1;
    adjudicationUsage.inputTokens += verdict.inputTokens;
    adjudicationUsage.outputTokens += verdict.outputTokens;
    adjudicationUsage.cachedInputTokens += verdict.cachedInputTokens;
    adjudicationUsage.costUsd = Number((adjudicationUsage.costUsd + verdict.costUsd).toFixed(8));

    if (verdict.verdict === "progression") {
      existingActive.status = "superseded";
      existingActive.supersededByChapter = chapter.chapterNumber;
      existingActive.supersededById = candidateFact.id;
      page.facts.push(candidateFact);
      newFacts.push(candidateFact);
      supersededFacts.push({
        entity: page.entity,
        attribute: extracted.attribute,
        previousValue: existingActive.value,
        previousChapter: existingActive.chapter,
        newValue: candidateFact.value,
        newChapter: chapter.chapterNumber,
      });
      emitTrace({
        entity: page.entity,
        attribute: extracted.attribute,
        chapter: chapter.chapterNumber,
        value: candidateFact.value,
        previousValue: existingActive.value,
        outcome: "adjudicated_progression",
        reason: verdict.explanation,
      });
    } else if (verdict.verdict === "contradiction") {
      contradictions.push({
        id: makeFindingId(page.entity, extracted.attribute, chapter.chapterNumber),
        entity: page.entity,
        entityType: page.entityType,
        attribute: extracted.attribute,
        severity: verdict.confidence >= 0.85 ? "high" : "medium",
        confidence: verdict.confidence,
        collisionType: "adjudicated_conflict",
        reason: verdict.explanation,
        existingFact: {
          chapter: existingActive.chapter,
          value: existingActive.value,
          quote: existingActive.quote,
        },
        newFact: {
          chapter: chapter.chapterNumber,
          value: extracted.value,
          quote: extracted.quote,
        },
        action: "pending",
      });
      candidateFact.status = "disputed";
      page.facts.push(candidateFact);
      emitTrace({
        entity: page.entity,
        attribute: extracted.attribute,
        chapter: chapter.chapterNumber,
        value: extracted.value,
        previousValue: existingActive.value,
        outcome: "adjudicated_contradiction",
        reason: verdict.explanation,
      });
    } else {
      ambiguous.push({
        entity: page.entity,
        entityType: page.entityType,
        attribute: extracted.attribute,
        value: extracted.value,
        chapter: chapter.chapterNumber,
        quote: extracted.quote,
        reason: verdict.explanation,
      });
      emitTrace({
        entity: page.entity,
        attribute: extracted.attribute,
        chapter: chapter.chapterNumber,
        value: extracted.value,
        previousValue: existingActive.value,
        outcome: "adjudicated_ambiguous",
        reason: verdict.explanation,
      });
    }
  }

  // Sort contradictions by confidence descending
  contradictions.sort((a, b) => b.confidence - a.confidence);

  return {
    contradictions,
    ambiguous,
    newFacts,
    supersededFacts,
    appliedExceptions,
    adjudicationUsage,
  };
}
