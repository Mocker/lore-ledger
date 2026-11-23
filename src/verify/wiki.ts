import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";

const FRONTMATTER_REGEX = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;
const WIKILINK_REGEX = /\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g;

export interface WikiVerificationReport {
  valid: boolean;
  filesChecked: number;
  brokenLinks: string[];
  errors: string[];
}

function listMarkdownFiles(rootDir: string): string[] {
  if (!fs.existsSync(rootDir)) return [];
  const out: string[] = [];

  function walk(dir: string): void {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && entry.name.endsWith(".md")) {
        out.push(full);
      }
    }
  }

  walk(rootDir);
  return out;
}

export function extractWikilinks(markdown: string): string[] {
  const links = new Set<string>();
  for (const match of markdown.matchAll(WIKILINK_REGEX)) {
    const target = match[1]?.trim();
    if (target) links.add(target);
  }
  return [...links];
}

export function parseFrontmatter(markdown: string): {
  frontmatter: Record<string, unknown> | null;
  body: string;
  error?: string;
} {
  const match = markdown.match(FRONTMATTER_REGEX);
  if (!match) {
    return { frontmatter: null, body: markdown, error: "Missing YAML frontmatter delimiters (---)." };
  }
  try {
    const parsed = YAML.parse(match[1]);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { frontmatter: null, body: markdown, error: "YAML frontmatter must be a key-value map." };
    }
    return {
      frontmatter: parsed as Record<string, unknown>,
      body: markdown.slice(match[0].length),
    };
  } catch (err) {
    return {
      frontmatter: null,
      body: markdown,
      error: `Invalid YAML frontmatter: ${(err as Error).message}`,
    };
  }
}

/**
 * Deterministic wiki integrity verifier (zero LLM cost).
 * Validates YAML frontmatter syntax and ensures zero broken [[wikilinks]] across the wiki.
 */
export function verifyWikiDirectory(wikiRoot: string): WikiVerificationReport {
  const files = listMarkdownFiles(wikiRoot);
  const knownTargets = new Set<string>();
  const errors: string[] = [];
  const brokenLinks: string[] = [];

  // Pass 1: collect all valid link targets (stem, title, aliases, relative path without .md)
  const fileContents = new Map<string, string>();
  for (const file of files) {
    const rel = path.relative(wikiRoot, file).replace(/\\/g, "/");
    const relNoExt = rel.replace(/\.md$/i, "");
    const stem = path.basename(file, ".md");
    knownTargets.add(stem.toLowerCase());
    knownTargets.add(relNoExt.toLowerCase());

    const content = fs.readFileSync(file, "utf8");
    fileContents.set(rel, content);

    const parsed = parseFrontmatter(content);
    if (parsed.error) {
      errors.push(`${rel}: ${parsed.error}`);
    } else if (parsed.frontmatter) {
      const title = parsed.frontmatter.title;
      if (typeof title === "string" && title.trim()) {
        knownTargets.add(title.trim().toLowerCase());
      }
      const aliases = parsed.frontmatter.aliases;
      if (Array.isArray(aliases)) {
        for (const a of aliases) {
          if (typeof a === "string" && a.trim()) {
            knownTargets.add(a.trim().toLowerCase());
          }
        }
      }
    }
  }

  // Pass 2: verify every [[wikilink]] resolves to a known target
  for (const [rel, content] of fileContents.entries()) {
    const links = extractWikilinks(content);
    for (const link of links) {
      if (!knownTargets.has(link.toLowerCase())) {
        brokenLinks.push(`${rel} -> [[${link}]]`);
      }
    }
  }

  return {
    valid: errors.length === 0 && brokenLinks.length === 0,
    filesChecked: files.length,
    brokenLinks,
    errors,
  };
}
