import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { LoreLedgerService } from "../engine/pipeline.js";
import { parseSingleChapter } from "../ingest/chapters.js";
import type { FindingAction } from "../types.js";
import { renderAppHtml } from "./views.js";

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

  app.get("/api/usage", (c) => {
    return c.json(service.getUsageSummary());
  });

  return app;
}

export function startLocalServer(
  service: LoreLedgerService,
  port = 3131,
): { close: () => void } {
  const app = createWebApp(service);
  const server = serve({
    fetch: app.fetch,
    port,
  });
  console.log(`LoreLedger local web app running at http://localhost:${port}`);
  console.log(`Story Bible Wiki (source of truth): ${service.wikiStore.wikiRoot}`);
  console.log(`Mode: ${service.ember.mode} (hard stop $${service.budget.hardStopUsd.toFixed(2)})`);
  return {
    close: () => server.close(),
  };
}
