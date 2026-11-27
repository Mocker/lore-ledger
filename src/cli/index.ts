#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { formatCalibrationScorecard, runCalibration } from "../engine/calibrate.js";
import { LoreLedgerService } from "../engine/pipeline.js";
import { loadBibleSourcesFromPath } from "../ingest/bible.js";
import { loadChaptersFromPath, parseSingleChapter } from "../ingest/chapters.js";
import { renderContinuityReportMarkdown } from "../report/markdown.js";
import { startLocalServer } from "../web/server.js";

function parseArgs(argv: string[]): {
  command: string;
  positional: string[];
  flags: Record<string, string | boolean>;
} {
  const [command = "help", ...rest] = argv;
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};

  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = rest[i + 1];
      if (next && !next.startsWith("--")) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(arg);
    }
  }

  return { command, positional, flags };
}

function printHelp(): void {
  console.log(`LoreLedger — Fiction Continuity Checker & Linked Story Bible Wiki

Usage:
  lore-ledger calibrate                  [--live] [--cap 0.25] [--fixtures <dir>]
  lore-ledger import-bible <file-or-dir> [--yes] [--live] [--project <dir>] [--wiki <dir>]
  lore-ledger backfill <folder-or-file>  [--yes] [--live] [--project <dir>] [--wiki <dir>]
  lore-ledger check <chapter-file>       [--live] [--force] [--project <dir>] [--wiki <dir>]
  lore-ledger search <query>             [--project <dir>] [--wiki <dir>]
  lore-ledger verify                     [--project <dir>] [--wiki <dir>]
  lore-ledger sync                       [--project <dir>] [--wiki <dir>]
  lore-ledger usage                      [--project <dir>]
  lore-ledger serve                      [--port 3131] [--live] [--no-open] [--project <dir>] [--wiki <dir>]

Flags:
  --live     Use real Muse Ember API (requires MODEL_API_KEY; default is --mock fixtures)
  --yes      Auto-approve the cost estimate screen for non-interactive runs
  --force    Re-check even if the chapter SHA-256 hash is already cached
  --cap      Budget cap in USD for calibrate (default: 0.25)
  --no-open  Do not automatically open the browser when starting the local web app
`);
}

async function main(): Promise<void> {
  const { command, positional, flags } = parseArgs(process.argv.slice(2));

  if (command === "help" || command === "--help" || command === "-h") {
    printHelp();
    return;
  }

  const projectRoot = typeof flags.project === "string" ? flags.project : process.cwd();
  const wikiDir = typeof flags.wiki === "string" ? flags.wiki : undefined;
  const mode: "mock" | "ember" = flags.live ? "ember" : "mock";

  if (command === "calibrate") {
    const fixturesDir =
      typeof flags.fixtures === "string"
        ? path.resolve(flags.fixtures)
        : path.resolve(process.cwd(), "fixtures/sample-series");
    const cap =
      typeof flags.cap === "string" ? Number.parseFloat(flags.cap) : 0.25;
    const scorecard = await runCalibration({
      mode,
      fixturesDir,
      budgetCapUsd: Number.isFinite(cap) && cap > 0 ? cap : 0.25,
    });
    console.log(formatCalibrationScorecard(scorecard));
    return;
  }

  const service = new LoreLedgerService({ projectRoot, wikiDir, mode });

  try {
    if (command === "import-bible") {
      const target = positional[0];
      if (!target) {
        console.error("Error: specify an existing story bible file or folder.");
        process.exitCode = 1;
        return;
      }
      const files = loadBibleSourcesFromPath(target);
      const est = service.estimateBibleImport(files);

      console.log(`\nStory Bible Import Estimate (${mode.toUpperCase()} mode):`);
      console.log(`  Files scanned         : ${files.length}`);
      console.log(`  Structured facts ($0) : ${est.structuredFactsCount}`);
      console.log(`  Prose files (Ember)   : ${est.unstructuredFilesCount}`);
      console.log(`  Projected cost        : $${est.costEstimate.estimatedCostUsd.toFixed(6)}\n`);

      if (!flags.yes && est.unstructuredFilesCount > 0) {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        const answer = await rl.question("Approve and import Story Bible? [y/N] ");
        rl.close();
        if (!/^y(es)?$/i.test(answer.trim())) {
          console.log("Cancelled.");
          return;
        }
      }

      const result = await service.importBibleSources(files);
      console.log(`Story Bible imported as Ground Truth Canon:`);
      console.log(`  Structured facts added : ${result.structuredFactsAdded}`);
      console.log(`  Prose facts added      : ${result.proseFactsAdded}`);
      console.log(`  Wiki verification      : ${result.wikiVerification.valid ? "PASS (0 broken links)" : "FAIL"}`);
      console.log(`  Run cost               : $${result.totalCostUsd.toFixed(6)}`);
      return;
    }

    if (command === "backfill") {
      const target = positional[0];
      if (!target) {
        console.error("Error: specify a chapters folder or manuscript file.");
        process.exitCode = 1;
        return;
      }
      const chapters = loadChaptersFromPath(target);
      const est = service.estimateBackfill(chapters);

      console.log(`\nCost Estimate (${mode.toUpperCase()} mode):`);
      console.log(`  Chapters to extract : ${est.chaptersToProcess} (${est.chaptersCached} already cached)`);
      console.log(`  Est. input tokens   : ${est.estimatedInputTokens.toLocaleString()}`);
      console.log(`  Est. output tokens  : ${est.estimatedOutputTokens.toLocaleString()}`);
      console.log(`  Projected cost      : $${est.estimatedCostUsd.toFixed(6)}`);
      console.log(`  Cumulative real spend: $${est.currentSpendUsd.toFixed(6)} / $${est.hardStopUsd.toFixed(2)} hard stop\n`);

      if (!est.withinBudget && mode === "ember") {
        console.error("Aborted: projected run exceeds the $9.00 hard stop.");
        process.exitCode = 1;
        return;
      }

      if (!flags.yes && est.chaptersToProcess > 0) {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        const answer = await rl.question("Approve and run backfill? [y/N] ");
        rl.close();
        if (!/^y(es)?$/i.test(answer.trim())) {
          console.log("Cancelled.");
          return;
        }
      }

      const result = await service.backfill(chapters);
      console.log(`Backfill complete:`);
      console.log(`  Processed chapters   : ${result.processedChapters} (${result.cachedChapters} cached)`);
      console.log(`  Canon facts added    : ${result.totalFactsAdded}`);
      console.log(`  Ungrounded dropped   : ${result.ungroundedQuotesDropped}`);
      console.log(`  Wiki verification    : ${result.wikiVerification.valid ? "PASS (0 broken links)" : "FAIL"}`);
      console.log(`  Story Bible Wiki     : ${service.wikiStore.wikiRoot}`);
      console.log(`  Run cost             : $${result.totalCostUsd.toFixed(6)}${mode === "mock" ? " (simulated)" : ""}`);
      return;
    }

    if (command === "check") {
      const target = positional[0];
      if (!target) {
        console.error("Error: specify a chapter file (.md or .txt).");
        process.exitCode = 1;
        return;
      }
      const raw = fs.readFileSync(path.resolve(target), "utf8");
      const chapter = parseSingleChapter(raw, undefined, undefined, path.resolve(target));
      const report = await service.checkChapter(chapter, { force: Boolean(flags.force) });
      console.log(renderContinuityReportMarkdown(report));
      return;
    }

    if (command === "search") {
      const query = positional.join(" ").trim();
      if (!query) {
        console.error("Error: provide a search query.");
        process.exitCode = 1;
        return;
      }
      const hits = service.searchWiki(query);
      if (hits.length === 0) {
        console.log(`No canon facts matching "${query}".`);
        return;
      }
      for (const h of hits) {
        const src = h.chapter === 0 ? "Story Bible" : `Ch.${h.chapter}`;
        console.log(`[${src}] ${h.entity} (${h.entityType}) · ${h.attribute} = ${h.value}`);
        console.log(`   "${h.quote}"  (${h.relativePath})`);
      }
      return;
    }

    if (command === "verify" || command === "sync") {
      const v = service.rebuildIndex();
      console.log(`Wiki Root      : ${service.wikiStore.wikiRoot}`);
      console.log(`Files Checked  : ${v.filesChecked}`);
      console.log(`Broken Links   : ${v.brokenLinks.length}`);
      console.log(`YAML Errors    : ${v.errors.length}`);
      console.log(`Status         : ${v.valid ? "PASS" : "FAIL"}`);
      if (!v.valid) {
        for (const err of [...v.errors, ...v.brokenLinks]) {
          console.log(`  - ${err}`);
        }
        process.exitCode = 1;
      }
      return;
    }

    if (command === "usage") {
      const u = service.getUsageSummary();
      console.log(`Real Muse Ember Spend : $${u.realSpendUsd.toFixed(6)} / $${u.hardStopUsd.toFixed(2)} hard stop`);
      console.log(`Mock Simulated Spend  : $${u.mockSimulatedSpendUsd.toFixed(6)}`);
      console.log(`Total Calls           : ${u.entries.length}`);
      console.log(`Tokens (in / out)     : ${u.totalInputTokens.toLocaleString()} / ${u.totalOutputTokens.toLocaleString()} (${u.totalCachedInputTokens.toLocaleString()} cached)`);
      return;
    }

    if (command === "serve") {
      const port = typeof flags.port === "string" ? Number.parseInt(flags.port, 10) : 3131;
      startLocalServer(service, Number.isNaN(port) ? 3131 : port, {
        openBrowser: !flags["no-open"],
      });
      await new Promise(() => {});
    }

    console.error(`Unknown command: ${command}`);
    printHelp();
    process.exitCode = 1;
  } finally {
    if (command !== "serve") {
      service.close();
    }
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
