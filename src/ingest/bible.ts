import fs from "node:fs";
import path from "node:path";
import type { EntityType, ExtractedFact } from "../types.js";
import { parseFrontmatter } from "../verify/wiki.js";
import { normalizeChapterText, sha256Text } from "./chapters.js";

export interface BibleSourceFile {
  filename: string;
  content: string;
  sha256: string;
}

export interface ParsedBibleResult {
  structuredFacts: ExtractedFact[];
  unstructuredFiles: BibleSourceFile[];
}

const TYPE_MAP: Record<string, EntityType> = {
  character: "character",
  characters: "character",
  npc: "character",
  person: "character",
  place: "place",
  places: "place",
  location: "place",
  locations: "place",
  world: "place",
  item: "item",
  items: "item",
  artifact: "item",
  weapon: "item",
  faction: "faction",
  factions: "faction",
  guild: "faction",
  rule: "rule",
  rules: "rule",
  magic: "rule",
  system: "rule",
  world_rule: "rule",
  event: "event",
  events: "event",
  timeline: "event",
};

const IMMUTABLE_ATTRIBUTES = new Set([
  "eye_color",
  "eyes",
  "hair_color",
  "birthplace",
  "species",
  "race",
  "parentage",
  "cost",
  "rule",
  "law",
  "floors",
  "tiers",
  "founding_date",
  "origin",
  "weakness",
]);

function inferEntityType(hint?: string, folderHint?: string): EntityType {
  for (const raw of [hint, folderHint]) {
    if (!raw) continue;
    const key = raw.trim().toLowerCase().replace(/\s+/g, "_");
    if (TYPE_MAP[key]) return TYPE_MAP[key];
  }
  return "character";
}

function normalizeAttributeName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * Deterministically parses structured Markdown/YAML story bible notes at $0.00 cost.
 * Recognizes:
 *   - YAML frontmatter (`title`, `type`, `aliases`)
 *   - Section headings (`# Character: Kaelen Vance` or `## Cinderblade`)
 *   - Bullet or colon key-value lines (`- **Eye Color:** storm-gray`, `Aliases: Kael, Ashwarden`)
 * Any file with no structured key-value lines is returned in `unstructuredFiles` so it
 * can optionally be extracted via Muse Ember.
 */
export function parseStructuredBibleFiles(files: BibleSourceFile[]): ParsedBibleResult {
  const structuredFacts: ExtractedFact[] = [];
  const unstructuredFiles: BibleSourceFile[] = [];

  for (const file of files) {
    const normalized = normalizeChapterText(file.content);
    const { frontmatter, body } = parseFrontmatter(normalized);
    const folderHint = path.basename(path.dirname(file.filename));
    const fileStem = path.basename(file.filename, path.extname(file.filename));

    let currentEntity =
      typeof frontmatter?.title === "string" && frontmatter.title.trim()
        ? frontmatter.title.trim()
        : fileStem.replace(/[_-]+/g, " ").trim();
    let currentType: EntityType = inferEntityType(
      typeof frontmatter?.type === "string" ? frontmatter.type : undefined,
      folderHint,
    );
    let currentAliases: string[] = Array.isArray(frontmatter?.aliases)
      ? frontmatter.aliases.map(String).map((s) => s.trim()).filter(Boolean)
      : [];

    const extractedForFile: ExtractedFact[] = [];
    const lines = body.split("\n");

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      // Heading starts a new entity section: "# Character: Kaelen Vance" or "## Ashbound Spire"
      const headingMatch = line.match(/^#{1,3}\s+(?:([A-Za-z_ ]+?)\s*:\s*)?(.+)$/);
      if (headingMatch) {
        const prefixType = headingMatch[1]?.trim();
        const headingName = headingMatch[2]?.trim();
        if (prefixType && TYPE_MAP[prefixType.toLowerCase().replace(/\s+/g, "_")]) {
          currentType = inferEntityType(prefixType, folderHint);
          currentEntity = headingName;
          currentAliases = [];
        } else if (headingName && !/^(notes|summary|overview|canon|facts|history)$/i.test(headingName)) {
          currentEntity = headingName;
          currentAliases = [];
        }
        continue;
      }

      // Key-value bullet or line: "- **Eye Color:** storm-gray" or "Weakness: iron"
      const kvMatch = line.match(/^(?:[-*•]\s*)?(?:\*\*)?([A-Za-z][A-Za-z0-9 _-]{1,32})(?:\*\*)?\s*:\s*(.+)$/);
      if (!kvMatch) continue;

      const attrRaw = kvMatch[1].trim();
      const valRaw = kvMatch[2].trim().replace(/^\*\*|\*\*$/g, "").trim();
      if (!valRaw) continue;

      const attr = normalizeAttributeName(attrRaw);

      if (attr === "type" || attr === "category") {
        currentType = inferEntityType(valRaw, folderHint);
        continue;
      }
      if (attr === "alias" || attr === "aliases" || attr === "aka") {
        const parsedAliases = valRaw
          .split(/[,;]/)
          .map((s) => s.trim())
          .filter(Boolean);
        currentAliases = [...new Set([...currentAliases, ...parsedAliases])];
        continue;
      }

      extractedForFile.push({
        entity: currentEntity,
        entityType: currentType,
        aliases: [...currentAliases],
        attribute: attr,
        value: valRaw,
        mutability: IMMUTABLE_ATTRIBUTES.has(attr) ? "immutable" : "stateful",
        chapter: 0, // Chapter 0 = Ground Truth Story Bible
        quote: line,
        confidence: 1.0,
        relatedEntities: [],
      });
    }

    // Back-propagate aliases collected within the same entity section
    if (extractedForFile.length > 0) {
      const entityAliases = new Map<string, Set<string>>();
      for (const f of extractedForFile) {
        const key = f.entity.toLowerCase();
        if (!entityAliases.has(key)) entityAliases.set(key, new Set());
        for (const a of f.aliases) entityAliases.get(key)!.add(a);
      }
      for (const f of extractedForFile) {
        f.aliases = [...(entityAliases.get(f.entity.toLowerCase()) ?? [])];
      }
      structuredFacts.push(...extractedForFile);
    } else if (normalized.length > 0) {
      unstructuredFiles.push(file);
    }
  }

  return { structuredFacts, unstructuredFiles };
}

export function loadBibleSourcesFromPath(inputPath: string): BibleSourceFile[] {
  const resolved = path.resolve(inputPath);
  const stat = fs.statSync(resolved);

  if (stat.isFile()) {
    const content = normalizeChapterText(fs.readFileSync(resolved, "utf8"));
    return [
      {
        filename: path.basename(resolved),
        content,
        sha256: sha256Text(content),
      },
    ];
  }

  const out: BibleSourceFile[] = [];
  function walk(dir: string): void {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && /\.(md|txt)$/i.test(entry.name)) {
        const content = normalizeChapterText(fs.readFileSync(full, "utf8"));
        out.push({
          filename: path.relative(resolved, full).replace(/\\/g, "/"),
          content,
          sha256: sha256Text(content),
        });
      }
    }
  }

  walk(resolved);
  return out.sort((a, b) => a.filename.localeCompare(b.filename));
}
