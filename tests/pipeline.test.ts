import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  BudgetExceededError,
  UsageBudgetLedger,
  calculateEmberCostUsd,
} from "../src/budget/ledger.js";
import { LoreLedgerService } from "../src/engine/pipeline.js";
import { loadBibleSourcesFromPath } from "../src/ingest/bible.js";
import {
  loadChaptersFromPath,
  parseSingleChapter,
  splitManuscriptIntoChapters,
} from "../src/ingest/chapters.js";
import { renderContinuityReportMarkdown } from "../src/report/markdown.js";
import { createWebApp } from "../src/web/server.js";

const FIXTURES_DIR = path.resolve(process.cwd(), "fixtures/sample-series");

function makeTempProject(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "lore-ledger-test-"));
}

describe("UsageBudgetLedger — concurrency-safe $9 hard stop", () => {
  it("calculates Muse Ember pricing accurately and blocks concurrent overspend", () => {
    const tmp = makeTempProject();
    const ledger = new UsageBudgetLedger(path.join(tmp, "usage.jsonl"), 9.0);

    // 1M input ($0.10) + 1M output ($0.50) = $0.60
    assert.equal(calculateEmberCostUsd(1_000_000, 1_000_000), 0.6);

    // Reserve $5.00, then $3.50 -> OK ($8.50 reserved)
    const r1 = ledger.reserve(5.0, "ember");
    const r2 = ledger.reserve(3.5, "ember");
    assert.equal(ledger.getReservedUsd(), 8.5);

    // Third parallel worker asking for $1.00 would reach $9.50 > $9.00 -> blocked
    assert.throws(() => ledger.reserve(1.0, "ember"), BudgetExceededError);

    // Reconcile r1 with actual spend of $0.05 -> frees reservation
    ledger.record(
      {
        timestamp: new Date().toISOString(),
        mode: "ember",
        model: "muse-ember-1.0",
        operation: "extract_chapter",
        chapter: 1,
        promptSummary: "test",
        inputTokens: 100_000,
        outputTokens: 80_000,
        cachedInputTokens: 0,
        costUsd: 0.05,
      },
      r1,
    );
    ledger.release(r2);

    assert.equal(ledger.getReservedUsd(), 0);
    assert.equal(ledger.getCumulativeSpendUsd(), 0.05);

    fs.rmSync(tmp, { recursive: true, force: true });
  });
});

describe("Chapter ingestion & splitting", () => {
  it("splits a single manuscript file on Chapter headings", () => {
    const manuscript = [
      "# Chapter 1: Dawn",
      "The sun rose over Cinderport.",
      "",
      "# Chapter 2: Dusk",
      "Night fell across the Spire.",
    ].join("\n");

    const chapters = splitManuscriptIntoChapters(manuscript);
    assert.equal(chapters.length, 2);
    assert.equal(chapters[0].chapterNumber, 1);
    assert.equal(chapters[0].title, "Chapter 1: Dawn");
    assert.equal(chapters[1].chapterNumber, 2);
    assert.equal(chapters[1].title, "Chapter 2: Dusk");
  });
});

describe("LoreLedger end-to-end mock pipeline", () => {
  it("backfills Ch. 1-3, catches Ch. 4 planted contradictions, applies exceptions, and rebuilds SQLite FTS5 from Obsidian wiki", async () => {
    const tmp = makeTempProject();
    const service = new LoreLedgerService({ projectRoot: tmp, mode: "mock" });

    try {
      // 1. Load Ch. 1-3 for backfill
      const allChapters = loadChaptersFromPath(FIXTURES_DIR).filter(
        (c) => !c.sourcePath?.endsWith("story_bible_notes.md"),
      );
      const canonChapters = allChapters.filter((c) => c.chapterNumber <= 3);
      const draftCh4 = allChapters.find((c) => c.chapterNumber === 4)!;
      assert.equal(canonChapters.length, 3);
      assert.ok(draftCh4);

      // Cost estimate before backfill
      const est = service.estimateBackfill(canonChapters);
      assert.equal(est.chaptersToProcess, 3);
      assert.equal(est.chaptersCached, 0);
      assert.ok(est.estimatedCostUsd > 0 && est.estimatedCostUsd < 0.05);

      // 2. Backfill Ch. 1-3
      const backfillRes = await service.backfill(canonChapters, { concurrency: 2 });
      assert.equal(backfillRes.processedChapters, 3);
      assert.equal(backfillRes.cachedChapters, 0);
      assert.equal(backfillRes.wikiVerification.valid, true);
      assert.equal(backfillRes.wikiVerification.brokenLinks.length, 0);
      assert.equal(backfillRes.cumulativeProjectSpendUsd, 0); // Mock mode spends $0 real

      // Verify Obsidian wiki files exist on disk as source of truth
      assert.ok(fs.existsSync(path.join(service.wikiStore.wikiRoot, "Index.md")));
      assert.ok(fs.existsSync(path.join(service.wikiStore.wikiRoot, "Exceptions.md")));
      assert.ok(fs.existsSync(path.join(service.wikiStore.wikiRoot, "Characters/Kaelen Vance.md")));
      assert.ok(fs.existsSync(path.join(service.wikiStore.wikiRoot, "Items/Cinderblade.md")));
      assert.ok(fs.existsSync(path.join(service.wikiStore.wikiRoot, "World_Rules/Mana Resonance Law.md")));

      // Verify SHA-256 hash caching: second backfill skips all 3 unchanged chapters
      const secondBackfill = await service.backfill(canonChapters);
      assert.equal(secondBackfill.processedChapters, 0);
      assert.equal(secondBackfill.cachedChapters, 3);

      // 3. Check Chapter 4 draft against canon
      const report = await service.checkChapter(draftCh4);
      assert.equal(report.cached, false);
      assert.equal(report.wikiVerification.valid, true);
      assert.equal(report.ungroundedQuotesDropped, 1);

      // Must catch all 4 planted contradictions:
      // - Kael (alias -> Kaelen Vance) eye_color: storm-gray vs emerald-green
      // - Kaelen Vance level: Level 14 vs Level 11
      // - Vex Korran status: dead vs alive
      // - Cinderblade condition: destroyed vs intact
      assert.equal(report.contradictions.length, 4);
      const attrs = new Set(report.contradictions.map((c) => `${c.entity}:${c.attribute}`));
      assert.ok(attrs.has("Kaelen Vance:eye_color"), "Alias resolution should catch Kael -> Kaelen Vance eye_color");
      assert.ok(attrs.has("Kaelen Vance:level"), "Should catch LitRPG level regression 14 -> 11");
      assert.ok(attrs.has("Vex Korran:status"), "Should catch dead character acting alive");
      assert.ok(attrs.has("Cinderblade:condition"), "Should catch destroyed item used intact");

      // Location change (Ashbound Spire -> Sunken Vault) should be normal progression, NOT a contradiction
      assert.ok(
        report.supersededFacts.some(
          (s) => s.entity === "Kaelen Vance" && s.attribute === "location" && s.newValue === "Sunken Vault",
        ),
      );

      // Rumor about Mira should stay in ambiguous section
      assert.equal(report.ambiguous.length, 1);
      assert.equal(report.ambiguous[0].entity, "Mira Solis");

      // Markdown report renders cleanly with both conflicting quotes
      const md = renderContinuityReportMarkdown(report);
      assert.ok(md.includes("storm-gray"));
      assert.ok(md.includes("emerald-green"));
      assert.ok(md.includes("Continuity Report"));

      // 4. Mark eye_color as Intentional -> writes to Exceptions.md -> suppressed on re-check
      const eyeFinding = report.contradictions.find(
        (c) => c.entity === "Kaelen Vance" && c.attribute === "eye_color",
      )!;
      const updatedReport = service.applyFindingAction(
        report.reportId,
        eyeFinding.id,
        "intentional",
        "Illusion glamour charm active in Ch. 4",
      );
      assert.equal(
        updatedReport.contradictions.find((c) => c.id === eyeFinding.id)?.action,
        "intentional",
      );

      const recheck = await service.checkChapter(draftCh4, { force: true });
      assert.equal(recheck.contradictions.length, 3);
      assert.equal(recheck.appliedExceptions.length, 1);
      assert.equal(recheck.appliedExceptions[0].attribute, "eye_color");

      // 5. Verify SQLite companion index is truly rebuildable from Obsidian Markdown wiki
      const dbPath = service.index.dbPath;
      service.close();
      fs.rmSync(dbPath, { force: true });

      const restarted = new LoreLedgerService({ projectRoot: tmp, mode: "mock" });
      try {
        const hits = restarted.searchWiki("Cinderblade");
        assert.ok(hits.length >= 1, "FTS5 search should work immediately after rebuilding from Markdown wiki");
        const ruleHits = restarted.searchWiki("focus crystal");
        assert.ok(ruleHits.some((h) => h.entity === "Mana Resonance Law"));

        // 6. Verify Hono web app endpoints
        const app = createWebApp(restarted);
        const homeRes = await app.request("/");
        assert.equal(homeRes.status, 200);
        assert.ok((await homeRes.text()).includes("LoreLedger"));

        const searchRes = await app.request("/api/wiki/search?q=Cinderblade");
        assert.equal(searchRes.status, 200);
        const searchJson = (await searchRes.json()) as unknown[];
        assert.ok(searchJson.length >= 1);

        const estRes = await app.request("/api/estimate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chapterNumber: 5,
            content: parseSingleChapter("# Chapter 5\nKael entered the forge.").content,
          }),
        });
        assert.equal(estRes.status, 200);
      } finally {
        restarted.close();
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe("Existing Story Bible import, ZIP export, and web demo loader", () => {
  it("imports structured Story Bible notes at $0 cost as ground truth, catches contradictions against them, and exports a valid ZIP", async () => {
    const tmp = makeTempProject();
    const service = new LoreLedgerService({ projectRoot: tmp, mode: "mock" });

    try {
      const bibleFiles = loadBibleSourcesFromPath(
        path.join(FIXTURES_DIR, "story_bible_notes.md"),
      );
      const est = service.estimateBibleImport(bibleFiles);
      assert.ok(est.structuredFactsCount >= 5);
      assert.equal(est.unstructuredFilesCount, 0);
      assert.equal(est.costEstimate.estimatedCostUsd, 0);

      const imported = await service.importBibleSources(bibleFiles);
      assert.ok(imported.structuredFactsAdded >= 5);
      assert.equal(imported.totalCostUsd, 0);
      assert.equal(imported.wikiVerification.valid, true);

      // Search FTS5 for a fact that only exists in the imported Story Bible
      const hits = service.searchWiki("Saltmere");
      assert.equal(hits.length, 1);
      assert.equal(hits[0].entity, "Kaelen Vance");
      assert.equal(hits[0].chapter, 0);

      // Check a draft chapter contradicting the Story Bible eye_color (no Ch. 1-3 needed!)
      const draftCh4 = loadChaptersFromPath(
        path.join(FIXTURES_DIR, "ch04_draft_with_contradictions.md"),
      )[0];
      const report = await service.checkChapter(draftCh4);
      const eyeConflict = report.contradictions.find(
        (c) => c.entity === "Kaelen Vance" && c.attribute === "eye_color",
      );
      assert.ok(eyeConflict, "Should flag contradiction against imported Story Bible ground truth");
      assert.equal(eyeConflict.existingFact.chapter, 0);

      // Verify Hono ZIP export & demo loader endpoints
      const app = createWebApp(service);
      const zipRes = await app.request("/api/wiki/export.zip");
      assert.equal(zipRes.status, 200);
      assert.equal(zipRes.headers.get("content-type"), "application/zip");
      const zipBuf = Buffer.from(await zipRes.arrayBuffer());
      // PKZIP local file header signature 0x50 0x4b 0x03 0x04
      assert.equal(zipBuf[0], 0x50);
      assert.equal(zipBuf[1], 0x4b);
      assert.equal(zipBuf[2], 0x03);
      assert.equal(zipBuf[3], 0x04);
      assert.ok(zipBuf.toString("utf8").includes("Index.md"));

      const demoRes = await app.request("/api/demo/load", { method: "POST" });
      assert.equal(demoRes.status, 200);
      const demoJson = (await demoRes.json()) as { draftChapter?: { chapterNumber: number } };
      assert.equal(demoJson.draftChapter?.chapterNumber, 4);

      // Verify in-browser Markdown editing (GET + PUT /api/wiki/page) + YAML protection + FTS5 re-index
      const pageRes = await app.request("/api/wiki/page?path=Characters/Kaelen%20Vance.md");
      assert.equal(pageRes.status, 200);
      const pageJson = (await pageRes.json()) as { relativePath: string; content: string };
      assert.ok(pageJson.content.includes("Kaelen Vance"));

      // Reject broken YAML frontmatter before touching disk
      const badPut = await app.request("/api/wiki/page", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: "Characters/Kaelen Vance.md", content: "No frontmatter here" }),
      });
      assert.equal(badPut.status, 400);

      // Valid edit persists to disk and updates SQLite FTS5 immediately
      const editedContent = pageJson.content.replace("Saltmere", "Obsidian Harbor");
      const goodPut = await app.request("/api/wiki/page", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: "Characters/Kaelen Vance.md", content: editedContent }),
      });
      assert.equal(goodPut.status, 200);
      const goodJson = (await goodPut.json()) as { saved: boolean; verification: { valid: boolean } };
      assert.equal(goodJson.saved, true);
      assert.equal(goodJson.verification.valid, true);

      const editedHits = service.searchWiki("Obsidian Harbor");
      assert.ok(editedHits.some((h) => h.entity === "Kaelen Vance"));
    } finally {
      service.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

