import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { BudgetExceededError, UsageBudgetLedger } from "../src/budget/ledger.js";
import { LoreLedgerService } from "../src/engine/pipeline.js";
import { loadChaptersFromPath } from "../src/ingest/chapters.js";

const FIXTURES_DIR = path.resolve(process.cwd(), "fixtures/sample-series");

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe("FindingAction & FactStatus lifecycle transitions", () => {
  it("transitions findings across confirmed, dismissed, and intentional paths and updates summary & re-check behavior", async () => {
    const tmp = makeTempDir("lore-finding-lifecycle-");
    const service = new LoreLedgerService({ projectRoot: tmp, mode: "mock" });

    try {
      const allChapters = loadChaptersFromPath(FIXTURES_DIR).filter(
        (c) => !c.sourcePath?.endsWith("story_bible_notes.md"),
      );
      const canonChapters = allChapters.filter((c) => c.chapterNumber <= 3);
      const draftCh4 = allChapters.find((c) => c.chapterNumber === 4)!;

      await service.backfill(canonChapters);
      const report = await service.checkChapter(draftCh4);
      assert.equal(report.contradictions.length, 4);

      // Initial state: all 4 findings are pending
      let summary = service.getSeriesSummary();
      assert.equal(summary.openContradictions, 4);
      assert.equal(summary.confirmedContradictions, 0);
      assert.equal(summary.intentionalExceptions, 0);
      assert.equal(summary.dismissedFindings, 0);
      assert.equal(summary.exceptionsCount, 0);

      const eyeFinding = report.contradictions.find((c) => c.attribute === "eye_color")!;
      const levelFinding = report.contradictions.find((c) => c.attribute === "level")!;
      const statusFinding = report.contradictions.find((c) => c.attribute === "status")!;

      // Guard checks for invalid IDs
      assert.throws(
        () => service.applyFindingAction("nonexistent-report", eyeFinding.id, "confirmed"),
        /Report not found/,
      );
      assert.throws(
        () => service.applyFindingAction(report.reportId, "nonexistent-finding", "confirmed"),
        /Finding not found/,
      );

      // 1. pending -> confirmed (does NOT add an exception)
      service.applyFindingAction(report.reportId, levelFinding.id, "confirmed", "Will fix level in edit");
      summary = service.getSeriesSummary();
      assert.equal(summary.openContradictions, 3);
      assert.equal(summary.confirmedContradictions, 1);
      assert.equal(summary.exceptionsCount, 0);

      // 2. pending -> dismissed (does NOT add an exception)
      service.applyFindingAction(report.reportId, statusFinding.id, "dismissed", "False positive for now");
      summary = service.getSeriesSummary();
      assert.equal(summary.openContradictions, 2);
      assert.equal(summary.dismissedFindings, 1);
      assert.equal(summary.exceptionsCount, 0);

      // 3. pending -> intentional (writes Exceptions.md, promotes disputed fact -> exception, idempotent on repeat)
      service.applyFindingAction(report.reportId, eyeFinding.id, "intentional", "Glamour spell");
      service.applyFindingAction(report.reportId, eyeFinding.id, "intentional", "Glamour spell");
      summary = service.getSeriesSummary();
      assert.equal(summary.openContradictions, 1);
      assert.equal(summary.intentionalExceptions, 1);
      assert.equal(summary.exceptionsCount, 1, "Applying intentional twice must not duplicate exception");

      // Re-checking Ch. 4 suppresses ONLY the intentional exception; confirmed/dismissed contradictions still flag
      const recheck = await service.checkChapter(draftCh4, { force: true });
      assert.equal(recheck.appliedExceptions.length, 1);
      assert.equal(recheck.appliedExceptions[0].attribute, "eye_color");
      assert.equal(recheck.contradictions.length, 3);
      const recheckAttrs = new Set(recheck.contradictions.map((c) => c.attribute));
      assert.ok(recheckAttrs.has("level"));
      assert.ok(recheckAttrs.has("status"));
      assert.ok(recheckAttrs.has("condition"));
    } finally {
      service.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe("Settings & Mode guarded actor transitions (AAA)", () => {
  it("enforces mock <-> ember transitions guarded by API key presence", () => {
    const tmp = makeTempDir("lore-settings-actor-");
    const service = new LoreLedgerService({ projectRoot: tmp, mode: "mock" });

    try {
      // Initial snapshot
      assert.equal(service.getSettings().mode, "mock");
      assert.equal(service.ember.mode, "mock");
      assert.equal(service.getSettings().hasApiKey, false);

      // Guarded transition: mock -> ember without key throws and stays in mock
      assert.throws(() => service.updateSettings({ mode: "ember" }), /API key/);
      assert.equal(service.getSettings().mode, "mock");
      assert.equal(service.ember.mode, "mock");

      // Save key while staying in mock
      const withKey = service.updateSettings({ apiKey: "meta-live-key-4242" });
      assert.equal(withKey.mode, "mock");
      assert.equal(withKey.hasApiKey, true);
      assert.equal(service.ember.mode, "mock");

      // Transition: mock -> ember now succeeds
      const liveView = service.updateSettings({ mode: "ember" });
      assert.equal(liveView.mode, "ember");
      assert.equal(service.ember.mode, "ember");

      // Transition: ember -> mock
      const backToMock = service.updateSettings({ mode: "mock" });
      assert.equal(backToMock.mode, "mock");
      assert.equal(service.ember.mode, "mock");
    } finally {
      service.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe("UsageBudgetLedger reservation state machine invariants", () => {
  it("preserves non-negative and hard-stop invariants across interleaved reserve/record/release/reject sequences", () => {
    const tmp = makeTempDir("lore-budget-fsm-");
    const ledgerPath = path.join(tmp, "usage.jsonl");
    const hardStopUsd = 1.0;

    try {
      const ledger = new UsageBudgetLedger(ledgerPath, hardStopUsd);

      const assertInvariants = () => {
        const spent = ledger.getCumulativeSpendUsd();
        const reserved = ledger.getReservedUsd();
        assert.ok(spent >= 0, `spent must be >= 0 (got ${spent})`);
        assert.ok(reserved >= 0, `reserved must be >= 0 (got ${reserved})`);
        assert.ok(
          spent + reserved <= hardStopUsd + 1e-9,
          `spent (${spent}) + reserved (${reserved}) exceeded hardStopUsd (${hardStopUsd})`,
        );
      };

      assertInvariants();

      // Mock reservations are zero-cost no-ops
      const mockRes = ledger.reserve(50.0, "mock");
      assert.equal(mockRes.id, 0);
      assert.equal(ledger.getReservedUsd(), 0);
      assertInvariants();

      // Reserve two concurrent ember slots
      const r1 = ledger.reserve(0.4, "ember");
      const r2 = ledger.reserve(0.5, "ember");
      assert.equal(ledger.getReservedUsd(), 0.9);
      assertInvariants();

      // Third reservation exceeding $1.00 is rejected without mutating reservedUsd
      assert.throws(() => ledger.reserve(0.11, "ember"), BudgetExceededError);
      assert.equal(ledger.getReservedUsd(), 0.9);
      assertInvariants();

      // Reconcile r1 with smaller actual spend ($0.25)
      ledger.record(
        {
          timestamp: new Date().toISOString(),
          mode: "ember",
          model: "muse-ember-1.0",
          operation: "extract_chapter",
          chapter: 1,
          promptSummary: "ch1",
          inputTokens: 500_000,
          outputTokens: 400_000,
          cachedInputTokens: 0,
          costUsd: 0.25,
        },
        r1,
      );
      assert.equal(ledger.getReservedUsd(), 0.5);
      assert.equal(ledger.getCumulativeSpendUsd(), 0.25);
      assertInvariants();

      // Release r2 twice (idempotent)
      ledger.release(r2);
      ledger.release(r2);
      assert.equal(ledger.getReservedUsd(), 0);
      assertInvariants();

      // Mock record does not count toward real spend
      ledger.record({
        timestamp: new Date().toISOString(),
        mode: "mock",
        model: "fake-ember",
        operation: "extract_chapter",
        chapter: 2,
        promptSummary: "mock ch2",
        inputTokens: 1000,
        outputTokens: 500,
        cachedInputTokens: 0,
        costUsd: 0.99,
      });
      assert.equal(ledger.getCumulativeSpendUsd(), 0.25);
      assertInvariants();

      // Reloading ledger from disk restores exact spend and clears reservations
      const reloaded = new UsageBudgetLedger(ledgerPath, hardStopUsd);
      assert.equal(reloaded.getCumulativeSpendUsd(), 0.25);
      assert.equal(reloaded.getReservedUsd(), 0);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
