import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadBibleSourcesFromPath } from "../ingest/bible.js";
import { loadChaptersFromPath } from "../ingest/chapters.js";
import { LoreLedgerService } from "./pipeline.js";

export interface CalibrationScorecard {
  mode: "mock" | "ember";
  model: string;
  budgetCapUsd: number;
  durationMs: number;
  chaptersProcessed: number;
  totalFactsExtracted: number;
  ungroundedQuotesDropped: number;
  quoteGroundingRatePct: number;
  wikiIntegrityPass: boolean;
  plantedContradictionsExpected: number;
  plantedContradictionsCaught: number;
  caughtDetails: string[];
  missedDetails: string[];
  totalCalls: number;
  totalInputTokens: number;
  totalCachedInputTokens: number;
  cacheHitRatePct: number;
  totalOutputTokens: number;
  totalCostUsd: number;
  projected50ChapterNovelUsd: number;
}

const EXPECTED_CONTRADICTIONS: Array<{ label: string; entityMatch: RegExp; attrMatch: RegExp }> = [
  {
    label: "Kaelen Vance eye_color (alias Kael: storm-gray -> emerald-green)",
    entityMatch: /kael/i,
    attrMatch: /eye/i,
  },
  {
    label: "Kaelen Vance level regression (Level 14 -> Level 11)",
    entityMatch: /kael/i,
    attrMatch: /level/i,
  },
  {
    label: "Vex Korran status (dead -> alive)",
    entityMatch: /vex/i,
    attrMatch: /status|alive|dead|state/i,
  },
  {
    label: "Cinderblade condition (destroyed -> intact)",
    entityMatch: /cinderblade/i,
    attrMatch: /condition|state|status|integrity/i,
  },
];

/**
 * Runs a strict budget-capped (~$0.25) calibration check against the 4-chapter
 * synthetic "Ashbound Spire" corpus in an isolated temp directory.
 */
export async function runCalibration(options: {
  mode: "mock" | "ember";
  fixturesDir: string;
  budgetCapUsd?: number;
  apiKey?: string;
}): Promise<CalibrationScorecard> {
  const budgetCapUsd = options.budgetCapUsd ?? 0.25;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lore-ledger-calibrate-"));
  const startedAt = Date.now();

  if (options.apiKey) {
    process.env.MODEL_API_KEY = options.apiKey;
  }

  const service = new LoreLedgerService({
    projectRoot: tmpDir,
    mode: options.mode,
    hardStopUsd: budgetCapUsd,
  });

  try {
    const biblePath = path.join(options.fixturesDir, "story_bible_notes.md");
    if (fs.existsSync(biblePath)) {
      await service.importBibleSources(loadBibleSourcesFromPath(biblePath));
    }

    const allChapters = loadChaptersFromPath(options.fixturesDir).filter(
      (c) => !c.sourcePath?.endsWith("story_bible_notes.md"),
    );
    const canonChapters = allChapters.filter((c) => c.chapterNumber <= 3);
    const draftCh4 = allChapters.find((c) => c.chapterNumber === 4);
    if (!draftCh4) {
      throw new Error(`Missing Chapter 4 draft fixture in ${options.fixturesDir}`);
    }

    const backfill = await service.backfill(canonChapters, { concurrency: 2 });
    const report = await service.checkChapter(draftCh4);
    const usage = service.getUsageSummary();

    const caughtDetails: string[] = [];
    const missedDetails: string[] = [];

    for (const exp of EXPECTED_CONTRADICTIONS) {
      const hit = report.contradictions.find(
        (c) => exp.entityMatch.test(c.entity) && exp.attrMatch.test(c.attribute),
      );
      if (hit) caughtDetails.push(`${exp.label} [caught as ${hit.entity}.${hit.attribute}]`);
      else missedDetails.push(exp.label);
    }

    const groundedTotal = backfill.totalFactsAdded + report.newFacts.length + report.contradictions.length;
    const droppedTotal = backfill.ungroundedQuotesDropped + report.ungroundedQuotesDropped;
    const quoteGroundingRatePct =
      groundedTotal + droppedTotal > 0
        ? Number(((groundedTotal / (groundedTotal + droppedTotal)) * 100).toFixed(1))
        : 100;

    const totalCostUsd =
      options.mode === "ember" ? usage.realSpendUsd : usage.mockSimulatedSpendUsd;
    const avgChapterCost = totalCostUsd / Math.max(1, canonChapters.length + 1);
    const cacheHitRatePct =
      usage.totalInputTokens > 0
        ? Number(((usage.totalCachedInputTokens / usage.totalInputTokens) * 100).toFixed(1))
        : 0;

    return {
      mode: options.mode,
      model: service.ember.model,
      budgetCapUsd,
      durationMs: Date.now() - startedAt,
      chaptersProcessed: canonChapters.length + 1,
      totalFactsExtracted: groundedTotal,
      ungroundedQuotesDropped: droppedTotal,
      quoteGroundingRatePct,
      wikiIntegrityPass: report.wikiVerification.valid,
      plantedContradictionsExpected: EXPECTED_CONTRADICTIONS.length,
      plantedContradictionsCaught: caughtDetails.length,
      caughtDetails,
      missedDetails,
      totalCalls: usage.entries.length,
      totalInputTokens: usage.totalInputTokens,
      totalCachedInputTokens: usage.totalCachedInputTokens,
      cacheHitRatePct,
      totalOutputTokens: usage.totalOutputTokens,
      totalCostUsd,
      projected50ChapterNovelUsd: Number((avgChapterCost * 50).toFixed(4)),
    };
  } finally {
    service.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export function formatCalibrationScorecard(card: CalibrationScorecard): string {
  const lines = [
    `=== LoreLedger Calibration Scorecard (${card.mode.toUpperCase()}) ===`,
    `Model                      : ${card.model}`,
    `Calibration Cap            : $${card.budgetCapUsd.toFixed(2)}`,
    `Duration                   : ${(card.durationMs / 1000).toFixed(2)}s`,
    `Chapters Processed         : ${card.chaptersProcessed}`,
    `Quote Grounding Rate       : ${card.quoteGroundingRatePct}% (${card.totalFactsExtracted} grounded, ${card.ungroundedQuotesDropped} dropped)`,
    `Wiki Integrity             : ${card.wikiIntegrityPass ? "PASS (0 broken [[wikilinks]])" : "FAIL"}`,
    `Planted Contradictions     : ${card.plantedContradictionsCaught} / ${card.plantedContradictionsExpected} caught`,
  ];

  for (const c of card.caughtDetails) lines.push(`  [PASS] ${c}`);
  for (const m of card.missedDetails) lines.push(`  [MISS] ${m}`);

  lines.push(
    `API Calls                  : ${card.totalCalls}`,
    `Tokens (in / cached / out) : ${card.totalInputTokens.toLocaleString()} / ${card.totalCachedInputTokens.toLocaleString()} (${card.cacheHitRatePct}%) / ${card.totalOutputTokens.toLocaleString()}`,
    `Calibration Cost           : $${card.totalCostUsd.toFixed(6)}${card.mode === "mock" ? " (simulated)" : ""}`,
    `Projected 50-Ch Novel Cost : ~$${card.projected50ChapterNovelUsd.toFixed(4)}`,
  );

  return lines.join("\n");
}
