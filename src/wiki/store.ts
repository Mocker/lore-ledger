import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";
import type {
  CanonicalFact,
  ChapterInput,
  EntityType,
  SavedException,
  WikiEntityPage,
} from "../types.js";
import { parseFrontmatter } from "../verify/wiki.js";

const ENTITY_FOLDERS: Record<EntityType, string> = {
  character: "Characters",
  place: "Places",
  item: "Items",
  faction: "Factions",
  rule: "World_Rules",
  event: "Events",
};

export function sanitizeWikiFilename(name: string): string {
  return name
    .trim()
    .replace(/[<>:"/\\|?*]/g, "")
    .replace(/\s+/g, " ");
}

export function chapterNoteStem(chapterNumber: number): string {
  return `Chapter_${String(chapterNumber).padStart(3, "0")}`;
}

export function entityRelativePath(entity: string, entityType: EntityType): string {
  const folder = ENTITY_FOLDERS[entityType] ?? "Characters";
  return `${folder}/${sanitizeWikiFilename(entity)}.md`;
}

function escapeTableCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\n/g, " ");
}

export interface WikiState {
  entities: Map<string, WikiEntityPage>;
  chapters: Map<number, { chapterNumber: number; title: string; sha256: string }>;
  exceptions: SavedException[];
}

/**
 * Obsidian-style interlinked Markdown Wiki store.
 * This folder IS the canonical source of truth; the SQLite companion index
 * is rebuilt directly from these Markdown files.
 */
export class WikiStore {
  readonly wikiRoot: string;

  constructor(wikiRoot: string) {
    this.wikiRoot = path.resolve(wikiRoot);
    fs.mkdirSync(this.wikiRoot, { recursive: true });
  }

  ensureFolders(): void {
    for (const folder of Object.values(ENTITY_FOLDERS)) {
      fs.mkdirSync(path.join(this.wikiRoot, folder), { recursive: true });
    }
    fs.mkdirSync(path.join(this.wikiRoot, "Chapters"), { recursive: true });
  }

  /**
   * Loads the entire canonical state directly from the Markdown wiki on disk.
   */
  loadState(): WikiState {
    const entities = new Map<string, WikiEntityPage>();
    const chapters = new Map<number, { chapterNumber: number; title: string; sha256: string }>();
    let exceptions: SavedException[] = [];

    if (!fs.existsSync(this.wikiRoot)) {
      return { entities, chapters, exceptions };
    }

    // 1. Load entity pages from category folders
    for (const [typeKey, folderName] of Object.entries(ENTITY_FOLDERS)) {
      const folderPath = path.join(this.wikiRoot, folderName);
      if (!fs.existsSync(folderPath)) continue;

      for (const file of fs.readdirSync(folderPath)) {
        if (!file.endsWith(".md")) continue;
        const fullPath = path.join(folderPath, file);
        const raw = fs.readFileSync(fullPath, "utf8");
        const { frontmatter } = parseFrontmatter(raw);
        if (!frontmatter) continue;

        const entity =
          typeof frontmatter.title === "string"
            ? frontmatter.title
            : path.basename(file, ".md");
        const entityType = (frontmatter.type as EntityType) ?? (typeKey as EntityType);
        const aliases = Array.isArray(frontmatter.aliases)
          ? frontmatter.aliases.map(String)
          : [];
        const rawFacts = Array.isArray(frontmatter.facts)
          ? (frontmatter.facts as CanonicalFact[])
          : [];

        entities.set(entity.toLowerCase(), {
          entity,
          entityType,
          relativePath: `${folderName}/${file}`,
          aliases,
          firstSeenChapter: Number(frontmatter.first_seen_chapter ?? 1),
          lastUpdatedChapter: Number(frontmatter.last_updated_chapter ?? 1),
          facts: rawFacts,
          backlinks: Array.isArray(frontmatter.backlinks)
            ? frontmatter.backlinks.map(String)
            : [],
        });
      }
    }

    // 2. Load chapter summary notes
    const chaptersDir = path.join(this.wikiRoot, "Chapters");
    if (fs.existsSync(chaptersDir)) {
      for (const file of fs.readdirSync(chaptersDir)) {
        if (!file.endsWith(".md")) continue;
        const raw = fs.readFileSync(path.join(chaptersDir, file), "utf8");
        const { frontmatter } = parseFrontmatter(raw);
        if (!frontmatter) continue;
        const chapterNumber = Number(frontmatter.chapter_number ?? 0);
        if (chapterNumber > 0) {
          chapters.set(chapterNumber, {
            chapterNumber,
            title: String(frontmatter.title ?? `Chapter ${chapterNumber}`),
            sha256: String(frontmatter.sha256 ?? ""),
          });
        }
      }
    }

    // 3. Load Exceptions.md
    const exceptionsPath = path.join(this.wikiRoot, "Exceptions.md");
    if (fs.existsSync(exceptionsPath)) {
      const raw = fs.readFileSync(exceptionsPath, "utf8");
      const { frontmatter } = parseFrontmatter(raw);
      if (frontmatter && Array.isArray(frontmatter.exceptions)) {
        exceptions = frontmatter.exceptions as SavedException[];
      }
    }

    return { entities, chapters, exceptions };
  }

  /**
   * Persists the full canonical state back to Obsidian-compatible Markdown files
   * with YAML frontmatter, [[Wikilinks]], backlinks, superseded history, Exceptions.md, and Index.md.
   */
  saveState(
    state: WikiState,
    latestChapter?: ChapterInput,
    chapterFacts?: CanonicalFact[],
  ): void {
    this.ensureFolders();

    // Build set of known entity names so we only emit valid [[wikilinks]]
    const knownEntityNames = new Map<string, string>();
    for (const page of state.entities.values()) {
      knownEntityNames.set(page.entity.toLowerCase(), page.entity);
      for (const alias of page.aliases) {
        knownEntityNames.set(alias.toLowerCase(), page.entity);
      }
    }

    // Compute bidirectional backlinks across entities
    const backlinksMap = new Map<string, Set<string>>();
    for (const page of state.entities.values()) {
      backlinksMap.set(page.entity.toLowerCase(), new Set<string>());
    }

    for (const page of state.entities.values()) {
      for (const fact of page.facts) {
        for (const rel of fact.relatedEntities ?? []) {
          const canonicalTarget = knownEntityNames.get(rel.toLowerCase());
          if (canonicalTarget && canonicalTarget.toLowerCase() !== page.entity.toLowerCase()) {
            backlinksMap.get(canonicalTarget.toLowerCase())?.add(page.entity);
          }
        }
        // Also link if value matches another known entity (e.g. owner: Kaelen Vance, location: Cinderport)
        const valTarget = knownEntityNames.get(fact.value.toLowerCase());
        if (valTarget && valTarget.toLowerCase() !== page.entity.toLowerCase()) {
          backlinksMap.get(valTarget.toLowerCase())?.add(page.entity);
        }
      }
    }

    // 1. Write Chapter note if provided
    if (latestChapter) {
      state.chapters.set(latestChapter.chapterNumber, {
        chapterNumber: latestChapter.chapterNumber,
        title: latestChapter.title,
        sha256: latestChapter.sha256,
      });

      const chStem = chapterNoteStem(latestChapter.chapterNumber);
      const chFrontmatter = {
        title: latestChapter.title,
        type: "chapter",
        chapter_number: latestChapter.chapterNumber,
        sha256: latestChapter.sha256,
        indexed_at: new Date().toISOString(),
      };
      const factBullets = (chapterFacts ?? [])
        .map((f) => {
          const target = knownEntityNames.get(f.entity.toLowerCase()) ?? f.entity;
          return `- [[${target}]] — **${f.attribute}**: ${f.value} _("${f.quote}")_`;
        })
        .join("\n");

      const chMarkdown = [
        "---",
        YAML.stringify(chFrontmatter).trim(),
        "---",
        "",
        `# ${latestChapter.title}`,
        "",
        "## Extracted Canon Facts",
        factBullets || "_No new canon facts recorded._",
        "",
        "[[Index|← Back to Story Bible Index]]",
        "",
      ].join("\n");

      fs.writeFileSync(path.join(this.wikiRoot, "Chapters", `${chStem}.md`), chMarkdown, "utf8");
    }

    // 2. Write every entity wiki page
    for (const page of state.entities.values()) {
      const backlinks = [...(backlinksMap.get(page.entity.toLowerCase()) ?? [])].sort();
      page.backlinks = backlinks;
      const relPath = entityRelativePath(page.entity, page.entityType);
      page.relativePath = relPath;

      const activeFacts = page.facts
        .filter((f) => f.status === "active" || f.status === "exception")
        .sort((a, b) => a.attribute.localeCompare(b.attribute));
      const supersededFacts = page.facts
        .filter((f) => f.status === "superseded")
        .sort((a, b) => a.chapter - b.chapter);
      const disputedFacts = page.facts.filter((f) => f.status === "disputed");

      const frontmatter = {
        title: page.entity,
        type: page.entityType,
        aliases: page.aliases,
        first_seen_chapter: page.firstSeenChapter,
        last_updated_chapter: page.lastUpdatedChapter,
        backlinks,
        facts: page.facts,
      };

      const renderValueWithLink = (val: string): string => {
        const linked = knownEntityNames.get(val.toLowerCase());
        if (linked && linked.toLowerCase() !== page.entity.toLowerCase()) {
          return `[[${linked}]]`;
        }
        return escapeTableCell(val);
      };

      const renderChapterLink = (chNum: number): string => {
        if (chNum === 0) {
          return "Story Bible (Ground Truth)";
        }
        if (state.chapters.has(chNum)) {
          return `[[${chapterNoteStem(chNum)}|Ch. ${chNum}]]`;
        }
        return `Ch. ${chNum}`;
      };

      const lines: string[] = [
        "---",
        YAML.stringify(frontmatter).trim(),
        "---",
        "",
        `# ${page.entity}`,
        "",
        `- **Type:** ${page.entityType}`,
        `- **Aliases:** ${page.aliases.length > 0 ? page.aliases.join(", ") : "_None_"}`,
        `- **First Seen:** ${renderChapterLink(page.firstSeenChapter)} · **Last Updated:** ${renderChapterLink(page.lastUpdatedChapter)}`,
        "",
        "## Active Canon",
        "",
        "| Attribute | Value | Mutability | Source | Exact Quote |",
        "|---|---|---|---|---|",
      ];

      if (activeFacts.length === 0) {
        lines.push("| _None_ | — | — | — | — |");
      } else {
        for (const f of activeFacts) {
          lines.push(
            `| \`${escapeTableCell(f.attribute)}\` | ${renderValueWithLink(f.value)} | ${f.mutability} | ${renderChapterLink(f.chapter)} | "${escapeTableCell(f.quote)}" |`,
          );
        }
      }

      if (supersededFacts.length > 0) {
        lines.push(
          "",
          "## Progression & Superseded History",
          "",
          "| Attribute | Previous Value | Established | Superseded In | Quote |",
          "|---|---|---|---|---|",
        );
        for (const f of supersededFacts) {
          lines.push(
            `| \`${escapeTableCell(f.attribute)}\` | ${renderValueWithLink(f.value)} | ${renderChapterLink(f.chapter)} | ${f.supersededByChapter ? renderChapterLink(f.supersededByChapter) : "—"} | "${escapeTableCell(f.quote)}" |`,
          );
        }
      }

      if (disputedFacts.length > 0) {
        lines.push("", "## Open Disputed Facts", "");
        for (const f of disputedFacts) {
          lines.push(
            `- **${f.attribute}** = ${renderValueWithLink(f.value)} (${renderChapterLink(f.chapter)}): "${f.quote}"`,
          );
        }
      }

      // Related entities + Backlinks
      const relatedLinks = new Set<string>();
      for (const f of page.facts) {
        for (const rel of f.relatedEntities ?? []) {
          const target = knownEntityNames.get(rel.toLowerCase());
          if (target && target.toLowerCase() !== page.entity.toLowerCase()) {
            relatedLinks.add(target);
          }
        }
      }

      if (relatedLinks.size > 0 || backlinks.length > 0) {
        lines.push("", "## Connections");
        if (relatedLinks.size > 0) {
          lines.push(`- **Related:** ${[...relatedLinks].sort().map((r) => `[[${r}]]`).join(", ")}`);
        }
        if (backlinks.length > 0) {
          lines.push(`- **Referenced In:** ${backlinks.map((b) => `[[${b}]]`).join(", ")}`);
        }
      }

      lines.push("", "[[Index|← Back to Story Bible Index]]", "");

      const fullOutPath = path.join(this.wikiRoot, relPath);
      fs.mkdirSync(path.dirname(fullOutPath), { recursive: true });
      fs.writeFileSync(fullOutPath, lines.join("\n"), "utf8");
    }

    // 3. Write Exceptions.md
    this.writeExceptionsFile(state.exceptions);

    // 4. Write Index.md
    this.writeIndexFile(state);
  }

  writeExceptionsFile(exceptions: SavedException[]): void {
    const frontmatter = {
      title: "Exceptions",
      type: "exceptions",
      updated_at: new Date().toISOString(),
      exceptions,
    };

    const lines = [
      "---",
      YAML.stringify(frontmatter).trim(),
      "---",
      "",
      "# Intentional Continuity Exceptions",
      "",
      "Findings marked as **Intentional** (unreliable narrator, shapeshifter, planned retcon) are saved here and will not be flagged again.",
      "",
    ];

    if (exceptions.length === 0) {
      lines.push("_No exceptions saved yet._");
    } else {
      lines.push("| Entity | Attribute | Chapter | Reason |", "|---|---|---|---|");
      for (const ex of exceptions) {
        lines.push(
          `| ${escapeTableCell(ex.entity)} | \`${escapeTableCell(ex.attribute)}\` | Ch. ${ex.chapter} | ${escapeTableCell(ex.reason)} |`,
        );
      }
    }

    lines.push("", "[[Index|← Back to Story Bible Index]]", "");
    fs.writeFileSync(path.join(this.wikiRoot, "Exceptions.md"), lines.join("\n"), "utf8");
  }

  private writeIndexFile(state: WikiState): void {
    const byType = new Map<EntityType, WikiEntityPage[]>();
    for (const page of state.entities.values()) {
      const list = byType.get(page.entityType) ?? [];
      list.push(page);
      byType.set(page.entityType, list);
    }

    const frontmatter = {
      title: "Index",
      type: "index",
      updated_at: new Date().toISOString(),
      entity_count: state.entities.size,
      chapter_count: state.chapters.size,
    };

    const lines = [
      "---",
      YAML.stringify(frontmatter).trim(),
      "---",
      "",
      "# Story Bible Wiki",
      "",
      `Canonical source of truth maintained by **LoreLedger** (${state.entities.size} entities across ${state.chapters.size} chapters).`,
      "",
      "- [[Exceptions|Intentional Continuity Exceptions]]",
      "",
    ];

    const sectionOrder: Array<[EntityType, string]> = [
      ["character", "Characters"],
      ["place", "Places"],
      ["item", "Items"],
      ["faction", "Factions"],
      ["rule", "World Rules"],
      ["event", "Events"],
    ];

    for (const [typeKey, heading] of sectionOrder) {
      const items = (byType.get(typeKey) ?? []).sort((a, b) =>
        a.entity.localeCompare(b.entity),
      );
      if (items.length === 0) continue;
      lines.push(`## ${heading}`, "");
      for (const item of items) {
        const aliasSuffix =
          item.aliases.length > 0 ? ` _(aka ${item.aliases.join(", ")})_` : "";
        lines.push(`- [[${item.entity}]]${aliasSuffix}`);
      }
      lines.push("");
    }

    const chaptersSorted = [...state.chapters.values()].sort(
      (a, b) => a.chapterNumber - b.chapterNumber,
    );
    if (chaptersSorted.length > 0) {
      lines.push("## Chapters", "");
      for (const ch of chaptersSorted) {
        lines.push(`- [[${chapterNoteStem(ch.chapterNumber)}|${ch.title}]]`);
      }
      lines.push("");
    }

    fs.writeFileSync(path.join(this.wikiRoot, "Index.md"), lines.join("\n"), "utf8");
  }
}
