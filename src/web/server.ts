import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { LoreLedgerService } from "../engine/pipeline.js";
import { loadBibleSourcesFromPath, type BibleSourceFile } from "../ingest/bible.js";
import {
  loadChaptersFromPath,
  normalizeChapterText,
  parseSingleChapter,
  sha256Text,
  splitManuscriptIntoChapters,
} from "../ingest/chapters.js";
import type { ChapterInput, FindingAction } from "../types.js";
import { renderAppHtml } from "./views.js";

function chaptersFromUploadedFiles(
  files: Array<{ filename: string; content: string }>,
): ChapterInput[] {
  if (files.length === 1) {
    const f = files[0];
    const split = splitManuscriptIntoChapters(f.content, f.filename);
    if (split.length > 1) return split;
    const numMatch = f.filename.match(/(\d+)/);
    const ch = parseSingleChapter(
      f.content,
      undefined,
      undefined,
      f.filename,
    );
    if (ch.chapterNumber === 1 && numMatch) {
      ch.chapterNumber = Number.parseInt(numMatch[1], 10);
    }
    return [ch];
  }

  const sorted = [...files].sort((a, b) =>
    a.filename.localeCompare(b.filename, undefined, { numeric: true, sensitivity: "base" }),
  );

  return sorted
    .map((f, idx) => {
      const ch = parseSingleChapter(f.content, undefined, undefined, f.filename);
      if (ch.chapterNumber === 1 && idx > 0) {
        const m = f.filename.match(/(\d+)/);
        ch.chapterNumber = m ? Number.parseInt(m[1], 10) : idx + 1;
      }
      return ch;
    })
    .sort((a, b) => a.chapterNumber - b.chapterNumber);
}

function openUrlInBrowser(url: string): void {
  try {
    if (process.platform === "darwin") {
      execFile("open", [url]);
    } else if (process.platform === "win32") {
      execFile("cmd", ["/c", "start", "", url]);
    } else {
      execFile("xdg-open", [url]);
    }
  } catch {
    // Non-fatal in headless environments
  }
}

/**
 * Builds the portable Hono app (runs locally on Node via @hono/node-server
 * and stays route-compatible with Cloudflare Workers).
 */
export function createWebApp(service: LoreLedgerService): Hono {
  const app = new Hono();

  app.get("/", (c) => {
    return c.html(
      renderAppHtml({
        mode: service.ember.mode,
        wikiRoot: service.wikiStore.wikiRoot,
        hardStopUsd: service.budget.hardStopUsd,
      }),
    );
  });

  app.post("/api/estimate", async (c) => {
    const body = (await c.req.json()) as {
      chapterNumber?: number;
      title?: string;
      content?: string;
    };
    const chapter = parseSingleChapter(
      body.content ?? "",
      body.chapterNumber,
      body.title,
    );
    return c.json(service.estimateBackfill([chapter]));
  });

  app.post("/api/check", async (c) => {
    const body = (await c.req.json()) as {
      chapterNumber?: number;
      title?: string;
      content?: string;
      force?: boolean;
    };
    if (!body.content || !body.content.trim()) {
      return c.json({ error: "Chapter content is required." }, 400);
    }
    const chapter = parseSingleChapter(
      body.content,
      body.chapterNumber,
      body.title,
    );
    const report = await service.checkChapter(chapter, { force: Boolean(body.force) });
    return c.json(report);
  });

  app.post("/api/backfill/estimate", async (c) => {
    const body = (await c.req.json()) as {
      files?: Array<{ filename: string; content: string }>;
    };
    const files = body.files ?? [];
    if (files.length === 0) {
      return c.json({ error: "Upload at least one .md or .txt file." }, 400);
    }
    const chapters = chaptersFromUploadedFiles(files);
    return c.json({
      chapterCount: chapters.length,
      estimate: service.estimateBackfill(chapters),
    });
  });

  app.post("/api/backfill/run", async (c) => {
    const body = (await c.req.json()) as {
      files?: Array<{ filename: string; content: string }>;
    };
    const files = body.files ?? [];
    if (files.length === 0) {
      return c.json({ error: "Upload at least one .md or .txt file." }, 400);
    }
    const chapters = chaptersFromUploadedFiles(files);
    const result = await service.backfill(chapters);
    return c.json(result);
  });

  app.post("/api/bible/estimate", async (c) => {
    const body = (await c.req.json()) as {
      files?: Array<{ filename: string; content: string }>;
    };
    const files: BibleSourceFile[] = (body.files ?? []).map((f) => {
      const normalized = normalizeChapterText(f.content);
      return {
        filename: f.filename || "story-bible.md",
        content: normalized,
        sha256: sha256Text(normalized),
      };
    });
    if (files.length === 0) {
      return c.json({ error: "Provide at least one story bible note or file." }, 400);
    }
    return c.json(service.estimateBibleImport(files));
  });

  app.post("/api/bible/import", async (c) => {
    const body = (await c.req.json()) as {
      files?: Array<{ filename: string; content: string }>;
    };
    const files: BibleSourceFile[] = (body.files ?? []).map((f) => {
      const normalized = normalizeChapterText(f.content);
      return {
        filename: f.filename || "story-bible.md",
        content: normalized,
        sha256: sha256Text(normalized),
      };
    });
    if (files.length === 0) {
      return c.json({ error: "Provide at least one story bible note or file." }, 400);
    }
    const result = await service.importBibleSources(files);
    return c.json(result);
  });

  app.post("/api/demo/load", async (c) => {
    const fixturesDir = path.resolve(process.cwd(), "fixtures/sample-series");
    if (!fs.existsSync(fixturesDir)) {
      return c.json({ error: "Sample series fixtures not found." }, 404);
    }
    const bibleFile = path.join(fixturesDir, "story_bible_notes.md");
    let bibleResult = null;
    if (fs.existsSync(bibleFile)) {
      bibleResult = await service.importBibleSources(loadBibleSourcesFromPath(bibleFile));
    }

    const allChapters = loadChaptersFromPath(fixturesDir).filter(
      (ch) => !ch.sourcePath?.endsWith("story_bible_notes.md"),
    );
    const canonChapters = allChapters.filter((ch) => ch.chapterNumber <= 3);
    const draftCh4 = allChapters.find((ch) => ch.chapterNumber === 4);
    const backfillResult = await service.backfill(canonChapters);

    return c.json({
      bibleResult,
      backfillResult,
      draftChapter: draftCh4
        ? {
            chapterNumber: draftCh4.chapterNumber,
            title: draftCh4.title,
            content: draftCh4.content,
          }
        : null,
    });
  });

  app.get("/api/reports", (c) => {
    return c.json(service.listReports());
  });

  app.get("/api/reports/:reportId", (c) => {
    const report = service.getReport(c.req.param("reportId"));
    if (!report) return c.json({ error: "Report not found" }, 404);
    return c.json(report);
  });

  app.post("/api/reports/:reportId/findings/:findingId", async (c) => {
    const body = (await c.req.json()) as { action?: FindingAction; note?: string };
    const action = body.action;
    if (!action || !["confirmed", "intentional", "dismissed", "pending"].includes(action)) {
      return c.json({ error: "Invalid action" }, 400);
    }
    const updated = service.applyFindingAction(
      c.req.param("reportId"),
      c.req.param("findingId"),
      action,
      body.note,
    );
    return c.json(updated);
  });

  app.get("/api/wiki/entities", (c) => {
    return c.json(service.listEntities());
  });

  app.get("/api/wiki/search", (c) => {
    const q = c.req.query("q") ?? "";
    return c.json(service.searchWiki(q));
  });

  app.post("/api/wiki/sync", (c) => {
    const report = service.rebuildIndex();
    return c.json(report);
  });

  app.get("/api/wiki/page", (c) => {
    const relPath = c.req.query("path") ?? "";
    if (!relPath) return c.json({ error: "Missing path parameter." }, 400);
    const page = service.readWikiPage(relPath);
    if (!page) return c.json({ error: "Wiki page not found." }, 404);
    return c.json(page);
  });

  app.put("/api/wiki/page", async (c) => {
    const body = (await c.req.json()) as { path?: string; content?: string };
    if (!body.path || typeof body.content !== "string") {
      return c.json({ error: "path and content are required." }, 400);
    }
    try {
      const result = service.writeWikiPage(body.path, body.content);
      return c.json({ saved: true, ...result });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.get("/api/wiki/export.zip", (c) => {
    const zipBuf = service.exportWikiZip();
    return new Response(new Uint8Array(zipBuf), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="lore-ledger-story-bible.zip"',
      },
    });
  });

  app.get("/api/usage", (c) => {
    return c.json(service.getUsageSummary());
  });

  app.get("/api/usage/export.json", (c) => {
    const payload = JSON.stringify(service.getUsageSummary(), null, 2);
    return new Response(payload, {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": 'attachment; filename="lore-ledger-usage-trace.json"',
      },
    });
  });

  app.get("/api/usage/export.csv", (c) => {
    const csv = service.exportUsageCsv();
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="lore-ledger-usage-trace.csv"',
      },
    });
  });

  app.get("/api/summary", (c) => {
    return c.json(service.getSeriesSummary());
  });

  app.get("/api/settings", (c) => {
    return c.json(service.getSettings());
  });

  app.post("/api/settings", async (c) => {
    const body = (await c.req.json()) as {
      mode?: "mock" | "ember";
      apiKey?: string;
      concurrency?: number;
    };
    try {
      const updated = service.updateSettings(body);
      return c.json(updated);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  return app;
}

export function startLocalServer(
  service: LoreLedgerService,
  port = 3131,
  options: { openBrowser?: boolean } = {},
): { close: () => void } {
  const app = createWebApp(service);
  const server = serve({
    fetch: app.fetch,
    port,
  });
  const url = `http://localhost:${port}`;
  console.log(`LoreLedger local web app running at ${url}`);
  console.log(`Story Bible Wiki (source of truth): ${service.wikiStore.wikiRoot}`);
  console.log(`Mode: ${service.ember.mode} (hard stop $${service.budget.hardStopUsd.toFixed(2)})`);
  if (options.openBrowser) {
    openUrlInBrowser(url);
  }
  return {
    close: () => server.close(),
  };
}
