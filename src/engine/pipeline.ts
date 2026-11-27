import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { UsageBudgetLedger, DEFAULT_HARD_STOP_USD } from "../budget/ledger.js";
import { LocalConfigStore, type SafeLocalConfigView } from "../config/local.js";
import type { EmberClient, ExtractionResult } from "../ember/client.js";
import { FakeEmberClient } from "../ember/fake-client.js";
import { MetaEmberClient } from "../ember/meta-client.js";
import { SqliteCompanionIndex, type SearchHit } from "../index/sqlite.js";
import { renderContinuityReportMarkdown } from "../report/markdown.js";
import type {
  ChapterInput,
  ContinuityReport,
  CostEstimate,
  FindingAction,
  SavedException,
  UsageEntry,
  WikiEntityPage,
} from "../types.js";
import {
  parseStructuredBibleFiles,
  type BibleSourceFile,
} from "../ingest/bible.js";
import { verifyExtractedFacts } from "../verify/quotes.js";
import {
  parseFrontmatter,
  verifyWikiDirectory,
  type WikiVerificationReport,
} from "../verify/wiki.js";
import { WikiStore } from "../wiki/store.js";
import { buildZipBufferFromDirectory } from "../wiki/zip.js";
import { checkFactsAgainstCanon } from "./checker.js";

export interface LoreLedgerOptions {
  projectRoot: string;
  wikiDir?: string;
  mode?: "mock" | "ember";
  hardStopUsd?: number;
  emberClient?: EmberClient;
}

export interface BackfillResult {
  processedChapters: number;
  cachedChapters: number;
  totalFactsAdded: number;
  ungroundedQuotesDropped: number;
  wikiVerification: WikiVerificationReport;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCostUsd: number;
  cumulativeProjectSpendUsd: number;
}

async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker(): Promise<void> {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      results[idx] = await worker(items[idx]);
    }
  }

  const poolSize = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(Array.from({ length: poolSize }, () => runWorker()));
  return results;
}

export class LoreLedgerService {
  readonly projectRoot: string;
  readonly wikiStore: WikiStore;
  readonly index: SqliteCompanionIndex;
  readonly budget: UsageBudgetLedger;
  readonly configStore: LocalConfigStore;
  ember: EmberClient;
  readonly reportsDir: string;

  constructor(options: LoreLedgerOptions) {
    this.projectRoot = path.resolve(options.projectRoot);
    const wikiPath = options.wikiDir
      ? path.resolve(options.wikiDir)
      : path.join(this.projectRoot, "lore-wiki");
    const metaDir = path.join(this.projectRoot, ".lore-ledger");
    this.reportsDir = path.join(metaDir, "reports");
    fs.mkdirSync(this.reportsDir, { recursive: true });

    this.configStore = new LocalConfigStore(metaDir);
    const savedCfg = this.configStore.load();
    const resolvedKey = this.configStore.resolveApiKey().key;
    const effectiveMode = options.mode ?? savedCfg.mode;

    this.wikiStore = new WikiStore(wikiPath);
    this.index = new SqliteCompanionIndex(path.join(metaDir, "index.db"));
    this.budget = new UsageBudgetLedger(
      path.join(metaDir, "usage-ledger.jsonl"),
      options.hardStopUsd ?? savedCfg.hardStopUsd ?? DEFAULT_HARD_STOP_USD,
    );

    if (options.emberClient) {
      this.ember = options.emberClient;
    } else if (effectiveMode === "ember") {
      this.ember = new MetaEmberClient(this.budget, { apiKey: resolvedKey });
    } else {
      this.ember = new FakeEmberClient(this.budget);
    }

    // Ensure SQLite companion index starts in sync with the Markdown wiki on disk
    this.rebuildIndex();
  }

  getSettings(): SafeLocalConfigView {
    return this.configStore.getSafeView(this.ember.mode, this.budget.hardStopUsd);
  }

  updateSettings(patch: {
    mode?: "mock" | "ember";
    apiKey?: string;
    concurrency?: number;
  }): SafeLocalConfigView {
    const saved = this.configStore.save({
      mode: patch.mode,
      apiKey: patch.apiKey,
      concurrency: patch.concurrency,
    });

    const targetMode = patch.mode ?? this.ember.mode;
    if (targetMode === "ember") {
      const resolvedKey = this.configStore.resolveApiKey().key;
      if (!resolvedKey) {
        // Revert mode back to mock if no key is configured
        this.configStore.save({ mode: "mock" });
        throw new Error("Please enter a Meta Model API key before switching to Live Muse Ember mode.");
      }
      this.ember = new MetaEmberClient(this.budget, { apiKey: resolvedKey });
    } else {
      this.ember = new FakeEmberClient(this.budget);
    }

    return this.configStore.getSafeView(this.ember.mode, saved.hardStopUsd);
  }

  rebuildIndex(): WikiVerificationReport {
    const state = this.wikiStore.loadState();
    this.index.rebuildFromWiki(state);
    return verifyWikiDirectory(this.wikiStore.wikiRoot);
  }

  exportWikiZip(): Buffer {
    return buildZipBufferFromDirectory(this.wikiStore.wikiRoot);
  }

  estimateBibleImport(files: BibleSourceFile[]): {
    structuredFactsCount: number;
    unstructuredFilesCount: number;
    costEstimate: CostEstimate;
  } {
    const parsed = parseStructuredBibleFiles(files);
    const costEstimate = this.budget.estimateChaptersCost(
      parsed.unstructuredFiles.map((f) => ({ content: f.content })),
      files.length - parsed.unstructuredFiles.length,
    );
    return {
      structuredFactsCount: parsed.structuredFacts.length,
      unstructuredFilesCount: parsed.unstructuredFiles.length,
      costEstimate,
    };
  }

  /**
   * Imports existing Story Bible / worldbuilding notes as Chapter 0 ground-truth canon.
   * Structured Markdown/YAML notes are parsed deterministically at $0.00 cost;
   * unstructured prose notes are extracted via Ember with quote grounding.
   */
  async importBibleSources(files: BibleSourceFile[]): Promise<{
    filesProcessed: number;
    structuredFactsAdded: number;
    proseFactsAdded: number;
    ungroundedQuotesDropped: number;
    wikiVerification: WikiVerificationReport;
    totalCostUsd: number;
  }> {
    const parsed = parseStructuredBibleFiles(files);
    const state = this.wikiStore.loadState();
    let structuredFactsAdded = 0;
    let proseFactsAdded = 0;
    let ungroundedQuotesDropped = 0;
    let totalCostUsd = 0;

    // 1. Merge zero-cost structured bible facts as Chapter 0 ground truth
    if (parsed.structuredFacts.length > 0) {
      const syntheticBibleChapter: ChapterInput = {
        chapterNumber: 0,
        title: "Story Bible (Ground Truth)",
        content: files.map((f) => f.content).join("\n\n"),
        sha256: files[0]?.sha256 ?? "bible",
      };
      const out = await checkFactsAgainstCanon(
        syntheticBibleChapter,
        parsed.structuredFacts,
        state,
        this.ember,
        { checkContinuity: false },
      );
      structuredFactsAdded = out.newFacts.length;
    }

    // 2. Extract any unstructured prose bible files via Ember
    for (const file of parsed.unstructuredFiles) {
      const pseudoChapter: ChapterInput = {
        chapterNumber: 0,
        title: `Story Bible: ${file.filename}`,
        content: file.content,
        sourcePath: file.filename,
        sha256: file.sha256,
      };
      const extraction = await this.ember.extractChapterFacts(pseudoChapter);
      totalCostUsd = Number((totalCostUsd + extraction.costUsd).toFixed(8));
      const verified = verifyExtractedFacts(extraction.facts, file.content);
      ungroundedQuotesDropped += verified.dropped.length;

      const out = await checkFactsAgainstCanon(
        pseudoChapter,
        verified.grounded.map((f) => ({ ...f, chapter: 0 })),
        state,
        this.ember,
        { checkContinuity: false },
      );
      proseFactsAdded += out.newFacts.length;
    }

    this.wikiStore.saveState(state);
    this.index.rebuildFromWiki(state);
    const wikiVerification = verifyWikiDirectory(this.wikiStore.wikiRoot);

    return {
      filesProcessed: files.length,
      structuredFactsAdded,
      proseFactsAdded,
      ungroundedQuotesDropped,
      wikiVerification,
      totalCostUsd,
    };
  }

  estimateBackfill(chapters: ChapterInput[]): CostEstimate {
    const toProcess: ChapterInput[] = [];
    let cachedCount = 0;

    for (const ch of chapters) {
      if (this.index.isChapterCached(ch.chapterNumber, ch.sha256)) {
        cachedCount += 1;
      } else {
        toProcess.push(ch);
      }
    }

    return this.budget.estimateChaptersCost(toProcess, cachedCount);
  }

  /**
   * Backfills prior chapters in bounded parallel batches, merges facts in chapter order
   * into the Obsidian-style Markdown Wiki, verifies integrity, and refreshes SQLite FTS5.
   */
  async backfill(
    chapters: ChapterInput[],
    options: { concurrency?: number } = {},
  ): Promise<BackfillResult> {
    const ordered = [...chapters].sort((a, b) => a.chapterNumber - b.chapterNumber);
    const uncached: ChapterInput[] = [];
    let cachedChapters = 0;

    for (const ch of ordered) {
      if (this.index.isChapterCached(ch.chapterNumber, ch.sha256)) {
        cachedChapters += 1;
      } else {
        uncached.push(ch);
      }
    }

    // Parallel extraction (Ember's signature strength) with atomic $9 budget guard inside MetaEmberClient
    const extractions = await runWithConcurrency<
      ChapterInput,
      { chapter: ChapterInput; result: ExtractionResult }
    >(uncached, options.concurrency ?? 4, async (chapter) => {
      const result = await this.ember.extractChapterFacts(chapter);
      return { chapter, result };
    });

    const state = this.wikiStore.loadState();
    let totalFactsAdded = 0;
    let ungroundedQuotesDropped = 0;
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let totalCostUsd = 0;

    // Apply in strict chapter order so temporal state transitions are deterministic
    for (const { chapter, result } of extractions) {
      totalInputTokens += result.inputTokens;
      totalOutputTokens += result.outputTokens;
      totalCostUsd = Number((totalCostUsd + result.costUsd).toFixed(8));

      const verified = verifyExtractedFacts(result.facts, chapter.content);
      ungroundedQuotesDropped += verified.dropped.length;

      const checkOut = await checkFactsAgainstCanon(
        chapter,
        verified.grounded,
        state,
        this.ember,
        { checkContinuity: false },
      );

      totalFactsAdded += checkOut.newFacts.length;
      this.wikiStore.saveState(state, chapter, checkOut.newFacts);
    }

    this.index.rebuildFromWiki(state);
    const wikiVerification = verifyWikiDirectory(this.wikiStore.wikiRoot);

    return {
      processedChapters: uncached.length,
      cachedChapters,
      totalFactsAdded,
      ungroundedQuotesDropped,
      wikiVerification,
      totalInputTokens,
      totalOutputTokens,
      totalCostUsd,
      cumulativeProjectSpendUsd: this.budget.getCumulativeSpendUsd(),
    };
  }

  /**
   * Core product moment: checks a newly drafted chapter against the existing Story Bible Wiki.
   */
  async checkChapter(
    chapter: ChapterInput,
    options: { force?: boolean; commitToWiki?: boolean } = {},
  ): Promise<ContinuityReport> {
    const isCached = !options.force && this.index.isChapterCached(chapter.chapterNumber, chapter.sha256);
    const state = this.wikiStore.loadState();

    const reportId = `ch${String(chapter.chapterNumber).padStart(3, "0")}-${crypto
      .randomBytes(3)
      .toString("hex")}`;

    if (isCached) {
      const wikiVerification = verifyWikiDirectory(this.wikiStore.wikiRoot);
      const cachedReport: ContinuityReport = {
        reportId,
        generatedAt: new Date().toISOString(),
        mode: this.ember.mode,
        chapterNumber: chapter.chapterNumber,
        chapterTitle: chapter.title,
        chapterHash: chapter.sha256,
        cached: true,
        contradictions: [],
        ambiguous: [],
        newFacts: [],
        supersededFacts: [],
        appliedExceptions: [],
        ungroundedQuotesDropped: 0,
        wikiVerification: {
          valid: wikiVerification.valid,
          brokenLinks: wikiVerification.brokenLinks,
          errors: wikiVerification.errors,
        },
        usage: {
          calls: 0,
          inputTokens: 0,
          outputTokens: 0,
          cachedInputTokens: 0,
          costUsd: 0,
          cumulativeProjectSpendUsd: this.budget.getCumulativeSpendUsd(),
          hardStopUsd: this.budget.hardStopUsd,
        },
      };
      this.saveReport(cachedReport);
      return cachedReport;
    }

    const extraction = await this.ember.extractChapterFacts(chapter);
    const verified = verifyExtractedFacts(extraction.facts, chapter.content);

    const checkOut = await checkFactsAgainstCanon(
      chapter,
      verified.grounded,
      state,
      this.ember,
      { checkContinuity: true },
    );

    if (options.commitToWiki !== false) {
      this.wikiStore.saveState(state, chapter, checkOut.newFacts);
      this.index.rebuildFromWiki(state);
    }

    const wikiVerification = verifyWikiDirectory(this.wikiStore.wikiRoot);

    const report: ContinuityReport = {
      reportId,
      generatedAt: new Date().toISOString(),
      mode: this.ember.mode,
      chapterNumber: chapter.chapterNumber,
      chapterTitle: chapter.title,
      chapterHash: chapter.sha256,
      cached: false,
      contradictions: checkOut.contradictions,
      ambiguous: checkOut.ambiguous,
      newFacts: checkOut.newFacts,
      supersededFacts: checkOut.supersededFacts,
      appliedExceptions: checkOut.appliedExceptions,
      ungroundedQuotesDropped: verified.dropped.length,
      wikiVerification: {
        valid: wikiVerification.valid,
        brokenLinks: wikiVerification.brokenLinks,
        errors: wikiVerification.errors,
      },
      usage: {
        calls: 1 + checkOut.adjudicationUsage.calls,
        inputTokens: extraction.inputTokens + checkOut.adjudicationUsage.inputTokens,
        outputTokens: extraction.outputTokens + checkOut.adjudicationUsage.outputTokens,
        cachedInputTokens:
          extraction.cachedInputTokens + checkOut.adjudicationUsage.cachedInputTokens,
        costUsd: Number((extraction.costUsd + checkOut.adjudicationUsage.costUsd).toFixed(8)),
        cumulativeProjectSpendUsd: this.budget.getCumulativeSpendUsd(),
        hardStopUsd: this.budget.hardStopUsd,
      },
    };

    this.saveReport(report);
    return report;
  }

  /**
   * Author action on a continuity finding: Confirm / Mark Intentional (saved exception) / Dismiss.
   */
  applyFindingAction(
    reportId: string,
    findingId: string,
    action: FindingAction,
    note?: string,
  ): ContinuityReport {
    const report = this.getReport(reportId);
    if (!report) {
      throw new Error(`Report not found: ${reportId}`);
    }

    const finding = report.contradictions.find((c) => c.id === findingId);
    if (!finding) {
      throw new Error(`Finding not found: ${findingId} in report ${reportId}`);
    }

    finding.action = action;
    if (note) finding.actionNote = note;

    if (action === "intentional") {
      const state = this.wikiStore.loadState();
      const exists = state.exceptions.some(
        (ex) =>
          ex.entity.toLowerCase() === finding.entity.toLowerCase() &&
          ex.attribute.toLowerCase() === finding.attribute.toLowerCase() &&
          ex.allowedValue?.toLowerCase() === finding.newFact.value.toLowerCase(),
      );

      if (!exists) {
        const newException: SavedException = {
          id: `ex-${finding.id}`,
          entity: finding.entity,
          attribute: finding.attribute,
          allowedValue: finding.newFact.value,
          reason: note?.trim() || "Marked intentional by author",
          chapter: finding.newFact.chapter,
          createdAt: new Date().toISOString(),
        };
        state.exceptions.push(newException);
      }

      // Promote disputed fact on that entity to exception status
      const page = state.entities.get(finding.entity.toLowerCase());
      if (page) {
        for (const f of page.facts) {
          if (
            f.status === "disputed" &&
            f.attribute.toLowerCase() === finding.attribute.toLowerCase() &&
            f.chapter === finding.newFact.chapter
          ) {
            f.status = "exception";
          }
        }
      }

      this.wikiStore.saveState(state);
      this.index.rebuildFromWiki(state);
    }

    this.saveReport(report);
    return report;
  }

  private saveReport(report: ContinuityReport): void {
    const jsonPath = path.join(this.reportsDir, `${report.reportId}.json`);
    const mdPath = path.join(this.reportsDir, `${report.reportId}.md`);
    fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2), "utf8");
    fs.writeFileSync(mdPath, renderContinuityReportMarkdown(report), "utf8");
  }

  getReport(reportId: string): ContinuityReport | null {
    const safeId = path.basename(reportId);
    const jsonPath = path.join(this.reportsDir, `${safeId}.json`);
    if (!fs.existsSync(jsonPath)) return null;
    return JSON.parse(fs.readFileSync(jsonPath, "utf8")) as ContinuityReport;
  }

  listReports(): ContinuityReport[] {
    if (!fs.existsSync(this.reportsDir)) return [];
    const files = fs
      .readdirSync(this.reportsDir)
      .filter((f) => f.endsWith(".json"));
    const reports = files.map(
      (f) => JSON.parse(fs.readFileSync(path.join(this.reportsDir, f), "utf8")) as ContinuityReport,
    );
    return reports.sort((a, b) => b.generatedAt.localeCompare(a.generatedAt));
  }

  listEntities(): WikiEntityPage[] {
    const state = this.wikiStore.loadState();
    return [...state.entities.values()].sort((a, b) => a.entity.localeCompare(b.entity));
  }

  readWikiPage(relativePath: string): { relativePath: string; content: string } | null {
    const resolved = path.resolve(this.wikiStore.wikiRoot, relativePath);
    if (!resolved.startsWith(this.wikiStore.wikiRoot) || !fs.existsSync(resolved)) {
      return null;
    }
    return {
      relativePath: path.relative(this.wikiStore.wikiRoot, resolved).replace(/\\/g, "/"),
      content: fs.readFileSync(resolved, "utf8"),
    };
  }

  /**
   * Saves manual Markdown edits directly to the Obsidian-style Story Bible Wiki
   * (validating YAML frontmatter first) and immediately rebuilds the SQLite FTS5 index.
   */
  writeWikiPage(
    relativePath: string,
    content: string,
  ): { relativePath: string; verification: WikiVerificationReport } {
    if (!relativePath.endsWith(".md")) {
      throw new Error("Only Markdown (.md) wiki files can be edited.");
    }
    const resolved = path.resolve(this.wikiStore.wikiRoot, relativePath);
    const rootWithSep = this.wikiStore.wikiRoot.endsWith(path.sep)
      ? this.wikiStore.wikiRoot
      : `${this.wikiStore.wikiRoot}${path.sep}`;
    if (!resolved.startsWith(rootWithSep)) {
      throw new Error("Invalid wiki path.");
    }

    const parsed = parseFrontmatter(content);
    if (parsed.error) {
      throw new Error(`Frontmatter validation failed: ${parsed.error}`);
    }

    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    fs.writeFileSync(resolved, content, "utf8");
    const verification = this.rebuildIndex();

    return {
      relativePath: path.relative(this.wikiStore.wikiRoot, resolved).replace(/\\/g, "/"),
      verification,
    };
  }

  searchWiki(query: string, limit = 20): SearchHit[] {
    return this.index.search(query, limit);
  }

  getUsageSummary(): {
    entries: UsageEntry[];
    realSpendUsd: number;
    mockSimulatedSpendUsd: number;
    hardStopUsd: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalCachedInputTokens: number;
  } {
    const entries = this.budget.readEntries();
    let realSpendUsd = 0;
    let mockSimulatedSpendUsd = 0;
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let totalCachedInputTokens = 0;

    for (const e of entries) {
      totalInputTokens += e.inputTokens;
      totalOutputTokens += e.outputTokens;
      totalCachedInputTokens += e.cachedInputTokens;
      if (e.mode === "ember") realSpendUsd += e.costUsd;
      else mockSimulatedSpendUsd += e.costUsd;
    }

    return {
      entries,
      realSpendUsd: Number(realSpendUsd.toFixed(8)),
      mockSimulatedSpendUsd: Number(mockSimulatedSpendUsd.toFixed(8)),
      hardStopUsd: this.budget.hardStopUsd,
      totalInputTokens,
      totalOutputTokens,
      totalCachedInputTokens,
    };
  }

  getSeriesSummary(): {
    entitiesCount: number;
    chaptersIndexed: number;
    exceptionsCount: number;
    reportsCount: number;
    openContradictions: number;
    confirmedContradictions: number;
    intentionalExceptions: number;
    dismissedFindings: number;
  } {
    const state = this.wikiStore.loadState();
    const reports = this.listReports();
    let openContradictions = 0;
    let confirmedContradictions = 0;
    let intentionalExceptions = 0;
    let dismissedFindings = 0;

    // Deduplicate by chapterNumber using most recent report per chapter
    const latestByChapter = new Map<number, ContinuityReport>();
    for (const r of reports) {
      if (!latestByChapter.has(r.chapterNumber)) {
        latestByChapter.set(r.chapterNumber, r);
      }
    }

    for (const r of latestByChapter.values()) {
      for (const c of r.contradictions) {
        if (c.action === "pending") openContradictions += 1;
        else if (c.action === "confirmed") confirmedContradictions += 1;
        else if (c.action === "intentional") intentionalExceptions += 1;
        else if (c.action === "dismissed") dismissedFindings += 1;
      }
    }

    return {
      entitiesCount: state.entities.size,
      chaptersIndexed: state.chapters.size,
      exceptionsCount: state.exceptions.length,
      reportsCount: reports.length,
      openContradictions,
      confirmedContradictions,
      intentionalExceptions,
      dismissedFindings,
    };
  }

  exportUsageCsv(): string {
    const entries = this.budget.readEntries();
    const header =
      "timestamp,mode,model,operation,chapter,input_tokens,cached_input_tokens,output_tokens,cost_usd,prompt_summary";
    const rows = entries.map((e) => {
      const summary = `"${e.promptSummary.replace(/"/g, '""')}"`;
      return [
        e.timestamp,
        e.mode,
        e.model,
        e.operation,
        e.chapter ?? "",
        e.inputTokens,
        e.cachedInputTokens,
        e.outputTokens,
        e.costUsd.toFixed(8),
        summary,
      ].join(",");
    });
    return [header, ...rows].join("\n") + "\n";
  }

  close(): void {
    this.index.close();
  }
}
