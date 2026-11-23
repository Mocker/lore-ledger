import fs from "node:fs";
import path from "node:path";
import type { CostEstimate, UsageEntry } from "../types.js";

/** Muse Ember official hackathon pricing: $0.10 / 1M input, $0.50 / 1M output */
export const EMBER_INPUT_PRICE_PER_MILLION = 0.1;
export const EMBER_OUTPUT_PRICE_PER_MILLION = 0.5;
export const DEFAULT_HARD_STOP_USD = 9.0;

export class BudgetExceededError extends Error {
  readonly currentSpendUsd: number;
  readonly reservedUsd: number;
  readonly requestedUsd: number;
  readonly hardStopUsd: number;

  constructor(
    currentSpendUsd: number,
    reservedUsd: number,
    requestedUsd: number,
    hardStopUsd: number,
  ) {
    super(
      `Budget hard stop triggered: spent=$${currentSpendUsd.toFixed(6)} + reserved=$${reservedUsd.toFixed(6)} + requested=$${requestedUsd.toFixed(6)} exceeds hard stop $${hardStopUsd.toFixed(2)}.`,
    );
    this.name = "BudgetExceededError";
    this.currentSpendUsd = currentSpendUsd;
    this.reservedUsd = reservedUsd;
    this.requestedUsd = requestedUsd;
    this.hardStopUsd = hardStopUsd;
  }
}

export function calculateEmberCostUsd(inputTokens: number, outputTokens: number): number {
  const inputCost = (Math.max(0, inputTokens) / 1_000_000) * EMBER_INPUT_PRICE_PER_MILLION;
  const outputCost = (Math.max(0, outputTokens) / 1_000_000) * EMBER_OUTPUT_PRICE_PER_MILLION;
  return Number((inputCost + outputCost).toFixed(8));
}

export function estimateTokens(text: string): number {
  // Conservative prose approximation (~4 chars per token)
  return Math.max(1, Math.ceil(text.length / 4));
}

export interface BudgetReservation {
  id: number;
  reservedUsd: number;
}

/**
 * Tracks all API usage in an append-only JSONL ledger and enforces a
 * concurrency-safe hard stop at $9.00 (below the $10.00 hackathon DQ threshold).
 */
export class UsageBudgetLedger {
  private readonly ledgerPath: string;
  readonly hardStopUsd: number;
  private activeReservations = new Map<number, number>();
  private nextReservationId = 1;
  private cumulativeRealSpendUsd = 0;

  constructor(ledgerPath: string, hardStopUsd = DEFAULT_HARD_STOP_USD) {
    this.ledgerPath = ledgerPath;
    this.hardStopUsd = hardStopUsd;
    fs.mkdirSync(path.dirname(ledgerPath), { recursive: true });
    this.cumulativeRealSpendUsd = this.computeRealSpendFromDisk();
  }

  private computeRealSpendFromDisk(): number {
    if (!fs.existsSync(this.ledgerPath)) return 0;
    const raw = fs.readFileSync(this.ledgerPath, "utf8");
    let total = 0;
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const entry = JSON.parse(trimmed) as UsageEntry;
        if (entry.mode === "ember") {
          total += entry.costUsd;
        }
      } catch {
        // Ignore malformed trailing lines
      }
    }
    return Number(total.toFixed(8));
  }

  getCumulativeSpendUsd(): number {
    return this.cumulativeRealSpendUsd;
  }

  getReservedUsd(): number {
    let total = 0;
    for (const amount of this.activeReservations.values()) {
      total += amount;
    }
    return Number(total.toFixed(8));
  }

  /**
   * Synchronously reserves worst-case estimated cost before an async network call
   * so parallel workers can never race past the $9.00 hard stop.
   */
  reserve(estimatedMaxCostUsd: number, mode: "mock" | "ember"): BudgetReservation {
    if (mode === "mock") {
      return { id: 0, reservedUsd: 0 };
    }
    const reserved = this.getReservedUsd();
    if (this.cumulativeRealSpendUsd + reserved + estimatedMaxCostUsd > this.hardStopUsd) {
      throw new BudgetExceededError(
        this.cumulativeRealSpendUsd,
        reserved,
        estimatedMaxCostUsd,
        this.hardStopUsd,
      );
    }
    const id = this.nextReservationId++;
    this.activeReservations.set(id, estimatedMaxCostUsd);
    return { id, reservedUsd: estimatedMaxCostUsd };
  }

  release(reservation: BudgetReservation): void {
    if (reservation.id > 0) {
      this.activeReservations.delete(reservation.id);
    }
  }

  record(entry: UsageEntry, reservation?: BudgetReservation): UsageEntry {
    if (reservation) {
      this.release(reservation);
    }
    if (entry.mode === "ember") {
      this.cumulativeRealSpendUsd = Number(
        (this.cumulativeRealSpendUsd + entry.costUsd).toFixed(8),
      );
    }
    fs.appendFileSync(this.ledgerPath, `${JSON.stringify(entry)}\n`, "utf8");
    return entry;
  }

  readEntries(): UsageEntry[] {
    if (!fs.existsSync(this.ledgerPath)) return [];
    const raw = fs.readFileSync(this.ledgerPath, "utf8");
    const entries: UsageEntry[] = [];
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        entries.push(JSON.parse(trimmed) as UsageEntry);
      } catch {
        // Skip corrupt lines
      }
    }
    return entries;
  }

  estimateChaptersCost(
    chaptersToProcess: Array<{ content: string }>,
    chaptersCachedCount: number,
  ): CostEstimate {
    const SYSTEM_PROMPT_OVERHEAD_TOKENS = 650;
    const AVG_OUTPUT_TOKENS_PER_CHAPTER = 700;

    let inputTokens = 0;
    for (const ch of chaptersToProcess) {
      inputTokens += estimateTokens(ch.content) + SYSTEM_PROMPT_OVERHEAD_TOKENS;
    }
    const outputTokens = chaptersToProcess.length * AVG_OUTPUT_TOKENS_PER_CHAPTER;
    const estimatedCostUsd = calculateEmberCostUsd(inputTokens, outputTokens);
    const currentSpendUsd = this.getCumulativeSpendUsd();

    return {
      chaptersToProcess: chaptersToProcess.length,
      chaptersCached: chaptersCachedCount,
      estimatedInputTokens: inputTokens,
      estimatedOutputTokens: outputTokens,
      estimatedCostUsd,
      currentSpendUsd,
      hardStopUsd: this.hardStopUsd,
      withinBudget: currentSpendUsd + estimatedCostUsd <= this.hardStopUsd,
    };
  }
}
