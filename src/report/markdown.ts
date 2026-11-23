import type { ContinuityReport } from "../types.js";

/**
 * Renders a ContinuityReport as a clean, publication-grade Markdown document
 * with side-by-side conflicting quotes, citations, ambiguous facts, and a cost receipt.
 */
export function renderContinuityReportMarkdown(report: ContinuityReport): string {
  const lines: string[] = [
    `# Continuity Report — ${report.chapterTitle}`,
    "",
    `- **Report ID:** \`${report.reportId}\``,
    `- **Mode:** ${report.mode === "ember" ? "Muse Ember (`muse-ember-1.0`)" : "Mock Fixtures (`FakeEmberClient`)"}`,
    `- **Chapter Hash:** \`${report.chapterHash.slice(0, 12)}\`${report.cached ? " _(cached — $0.00)_" : ""}`,
    `- **Generated:** ${report.generatedAt}`,
    "",
    "---",
    "",
    `## Contradictions (${report.contradictions.length})`,
    "",
  ];

  if (report.contradictions.length === 0) {
    lines.push("No canon contradictions detected in this chapter.");
  } else {
    for (const c of report.contradictions) {
      const pct = Math.round(c.confidence * 100);
      const earlierLabel =
        c.existingFact.chapter === 0
          ? "Story Bible — Ground Truth"
          : `Chapter ${c.existingFact.chapter}`;
      lines.push(
        `### [${c.severity.toUpperCase()} · ${pct}%] [[${c.entity}]] — \`${c.attribute}\``,
        "",
        `> ${c.reason}`,
        "",
        `| Earlier Canon (${earlierLabel}) | New Draft (Chapter ${c.newFact.chapter}) |`,
        "|---|---|",
        `| **Value:** ${c.existingFact.value} | **Value:** ${c.newFact.value} |`,
        `| "${c.existingFact.quote}" | "${c.newFact.quote}" |`,
        "",
        `- **Status:** \`${c.action}\`${c.actionNote ? ` — ${c.actionNote}` : ""}`,
        `- **Finding ID:** \`${c.id}\``,
        "",
      );
    }
  }

  lines.push("---", "", `## Ambiguous / Unverifiable (${report.ambiguous.length})`, "");
  if (report.ambiguous.length === 0) {
    lines.push("_None._");
  } else {
    for (const a of report.ambiguous) {
      lines.push(
        `- **${a.entity}** (\`${a.attribute}\` = ${a.value}, Ch. ${a.chapter}): ${a.reason}`,
        `  - Quote: "${a.quote}"`,
      );
    }
  }

  lines.push("", "---", "", `## New & Progressed Canon Facts (${report.newFacts.length})`, "");
  if (report.newFacts.length === 0) {
    lines.push("_No new canon facts added._");
  } else {
    for (const f of report.newFacts) {
      lines.push(`- [[${f.entity}]] · \`${f.attribute}\` = **${f.value}** (Ch. ${f.chapter})`);
    }
  }

  if (report.supersededFacts.length > 0) {
    lines.push("", "### Superseded States (Normal Progression)", "");
    for (const s of report.supersededFacts) {
      lines.push(
        `- [[${s.entity}]] · \`${s.attribute}\`: ~~${s.previousValue}~~ (Ch. ${s.previousChapter}) → **${s.newValue}** (Ch. ${s.newChapter})`,
      );
    }
  }

  if (report.appliedExceptions.length > 0) {
    lines.push("", "### Saved Exceptions Applied", "");
    for (const ex of report.appliedExceptions) {
      lines.push(`- [[${ex.entity}]] · \`${ex.attribute}\` suppressed: _${ex.reason}_`);
    }
  }

  lines.push(
    "",
    "---",
    "",
    "## Deterministic Verification & Cost Receipt",
    "",
    `- **Quote Grounding:** ${report.ungroundedQuotesDropped} ungrounded quote(s) dropped before canon write`,
    `- **Wiki Integrity:** ${report.wikiVerification.valid ? "PASS (valid YAML frontmatter, 0 broken [[wikilinks]])" : `FAIL (${report.wikiVerification.brokenLinks.length} broken links, ${report.wikiVerification.errors.length} errors)`}`,
    `- **Run Usage:** ${report.usage.calls} call(s) · ${report.usage.inputTokens.toLocaleString()} input tokens (${report.usage.cachedInputTokens.toLocaleString()} cached) · ${report.usage.outputTokens.toLocaleString()} output tokens`,
    `- **Run Cost:** $${report.usage.costUsd.toFixed(6)}${report.mode === "mock" ? " _(simulated mock cost — $0.00 real spend)_" : ""}`,
    `- **Cumulative Real Project Spend:** $${report.usage.cumulativeProjectSpendUsd.toFixed(6)} / $${report.usage.hardStopUsd.toFixed(2)} hard stop`,
    "",
  );

  return lines.join("\n");
}
