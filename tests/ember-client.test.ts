import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { BudgetExceededError, UsageBudgetLedger } from "../src/budget/ledger.js";
import { MetaEmberClient, parseEmberJson } from "../src/ember/meta-client.js";
import { formatCalibrationScorecard, runCalibration } from "../src/engine/calibrate.js";
import { LoreLedgerService } from "../src/engine/pipeline.js";
import { parseSingleChapter } from "../src/ingest/chapters.js";
import { createWebApp } from "../src/web/server.js";

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe("MetaEmberClient resilience, JSON recovery, and atomic hard stop", () => {
  it("parses raw, fenced, and prose-wrapped JSON cleanly", () => {
    assert.deepEqual(parseEmberJson<{ ok: boolean }>('{"ok":true}'), { ok: true });
    assert.deepEqual(
      parseEmberJson<{ ok: boolean }>("```json\n{\"ok\": true}\n```"),
      { ok: true },
    );
    assert.deepEqual(
      parseEmberJson<{ ok: boolean }>("Sure! Here is the JSON:\n{\"ok\": true}\nHope that helps."),
      { ok: true },
    );
  });

  it("retries HTTP 429 with backoff, reconciles cached_tokens, and falls back if response_format is rejected", async () => {
    const tmp = makeTempDir("lore-meta-test-");
    const ledger = new UsageBudgetLedger(path.join(tmp, "usage.jsonl"), 9.0);
    let callCount = 0;
    const sleepDelays: number[] = [];

    const mockFetch: typeof fetch = (async (_url: unknown, init?: RequestInit) => {
      callCount += 1;
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      assert.equal(body.reasoning_effort, "minimal");

      // Attempt 1: simulate 400 rejecting response_format
      if (callCount === 1 && body.response_format) {
        return new Response("Unsupported parameter: response_format", { status: 400 });
      }
      // Attempt 2: simulate 429 rate limit
      if (callCount === 2) {
        return new Response("Rate limit exceeded", {
          status: 429,
          headers: { "retry-after": "0.01" },
        });
      }
      // Attempt 3: success with fenced JSON + cached_tokens
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content:
                  '```json\n{"facts":[{"entity":"Kaelen Vance","entityType":"character","aliases":["Kael"],"attribute":"eye_color","value":"storm-gray","mutability":"immutable","quote":"Kaelen lifted his hood, storm-gray eyes gleaming.","confidence":0.95}]}\n```',
              },
            },
          ],
          usage: {
            prompt_tokens: 1000,
            completion_tokens: 200,
            prompt_tokens_details: { cached_tokens: 600 },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    try {
      const client = new MetaEmberClient(ledger, {
        apiKey: "test-key-123456",
        maxRetries: 3,
        baseBackoffMs: 5,
        fetchFn: mockFetch,
        sleepFn: async (ms) => {
          sleepDelays.push(ms);
        },
      });
      const ch = parseSingleChapter(
        "# Chapter 1\nKaelen lifted his hood, storm-gray eyes gleaming.",
        1,
      );
      const res = await client.extractChapterFacts(ch);

      assert.equal(callCount, 3);
      assert.deepEqual(sleepDelays, [10]);
      assert.equal(res.facts.length, 1);
      assert.equal(res.facts[0].entity, "Kaelen Vance");
      assert.equal(res.cachedInputTokens, 600);
      assert.equal(ledger.getReservedUsd(), 0);
      assert.ok(ledger.getCumulativeSpendUsd() > 0);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("releases budget reservation and applies exponential backoff when retries are exhausted", async () => {
    const tmp = makeTempDir("lore-retry-exhaust-");
    const ledger = new UsageBudgetLedger(path.join(tmp, "usage.jsonl"), 9.0);
    const sleepDelays: number[] = [];
    let attempts = 0;

    const failingFetch: typeof fetch = (async () => {
      attempts += 1;
      throw new Error("ECONNRESET");
    }) as typeof fetch;

    try {
      const client = new MetaEmberClient(ledger, {
        apiKey: "test-key-123456",
        maxRetries: 2,
        baseBackoffMs: 25,
        fetchFn: failingFetch,
        sleepFn: async (ms) => {
          sleepDelays.push(ms);
        },
      });
      const ch = parseSingleChapter("# Chapter 1\nStorm clouds gathered.", 1);
      await assert.rejects(() => client.extractChapterFacts(ch), /ECONNRESET/);

      assert.equal(attempts, 3);
      assert.deepEqual(sleepDelays, [25, 50]);
      assert.equal(ledger.getReservedUsd(), 0, "Failed request must release its reservation");
      assert.equal(ledger.getCumulativeSpendUsd(), 0, "Failed request must not record spend");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("blocks concurrent requests before network dispatch when hardStopUsd would be exceeded", async () => {
    const tmp = makeTempDir("lore-cap-test-");
    // Tiny $0.0005 hard stop so even one worst-case 2048-output-token call ($0.001024+) is blocked
    const ledger = new UsageBudgetLedger(path.join(tmp, "usage.jsonl"), 0.0005);
    let networkTouched = false;

    const spyFetch: typeof fetch = (async () => {
      networkTouched = true;
      return new Response("{}", { status: 200 });
    }) as typeof fetch;

    try {
      const client = new MetaEmberClient(ledger, {
        apiKey: "test-key-123456",
        fetchFn: spyFetch,
      });
      const ch = parseSingleChapter("# Chapter 1\nSome prose.", 1);
      await assert.rejects(() => client.extractChapterFacts(ch), BudgetExceededError);
      assert.equal(networkTouched, false, "Hard stop must trigger BEFORE touching the network");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe("Settings, Usage Trace Exports, Series Summary, and Calibration", () => {
  it("masks API keys in /api/settings, exports CSV/JSON traces, and runs mock calibration 4/4", async () => {
    const tmp = makeTempDir("lore-settings-test-");
    const service = new LoreLedgerService({ projectRoot: tmp, mode: "mock" });

    try {
      const app = createWebApp(service);

      // Switching to live ember without an API key must fail cleanly
      const noKeyRes = await app.request("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "ember" }),
      });
      assert.equal(noKeyRes.status, 400);

      // Saving an API key masks it and never echoes raw value back
      const saveRes = await app.request("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "mock", apiKey: "meta-super-secret-9876" }),
      });
      assert.equal(saveRes.status, 200);
      const saveJson = (await saveRes.json()) as {
        hasApiKey: boolean;
        maskedApiKey: string;
        apiKeySource: string;
      };
      assert.equal(saveJson.hasApiKey, true);
      assert.equal(saveJson.apiKeySource, "config");
      assert.equal(saveJson.maskedApiKey, "meta••••9876");
      assert.ok(!JSON.stringify(saveJson).includes("super-secret"));

      // Series summary & CSV/JSON trace exports
      const sumRes = await app.request("/api/summary");
      assert.equal(sumRes.status, 200);

      const csvRes = await app.request("/api/usage/export.csv");
      assert.equal(csvRes.status, 200);
      assert.ok((await csvRes.text()).startsWith("timestamp,mode,model,operation"));

      const jsonRes = await app.request("/api/usage/export.json");
      assert.equal(jsonRes.status, 200);

      // Mock calibration scorecard must catch all 4 planted contradictions
      const card = await runCalibration({
        mode: "mock",
        fixturesDir: path.resolve(process.cwd(), "fixtures/sample-series"),
        budgetCapUsd: 0.25,
      });
      assert.equal(card.plantedContradictionsCaught, 4);
      assert.equal(card.plantedContradictionsExpected, 4);
      assert.equal(card.wikiIntegrityPass, true);
      assert.ok(formatCalibrationScorecard(card).includes("4 / 4 caught"));
    } finally {
      service.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
