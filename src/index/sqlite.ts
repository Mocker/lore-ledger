import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { WikiState } from "../wiki/store.js";

export interface SearchHit {
  entity: string;
  entityType: string;
  attribute: string;
  value: string;
  chapter: number;
  status: string;
  quote: string;
  relativePath: string;
}

/**
 * Rebuildable SQLite + FTS5 companion index (.lore-ledger/index.db).
 * The Obsidian-style Markdown wiki is ALWAYS the source of truth; this index
 * accelerates FTS5 search, alias resolution, backlinks, and SHA-256 hash caching.
 */
export class SqliteCompanionIndex {
  private readonly db: DatabaseSync;
  readonly dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = path.resolve(dbPath);
    fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    this.db = new DatabaseSync(this.dbPath);
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;

      CREATE TABLE IF NOT EXISTS entities (
        entity TEXT PRIMARY KEY,
        entity_type TEXT NOT NULL,
        relative_path TEXT NOT NULL,
        first_seen_chapter INTEGER NOT NULL,
        last_updated_chapter INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS entity_aliases (
        alias_lower TEXT PRIMARY KEY,
        canonical_entity TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS facts (
        id TEXT PRIMARY KEY,
        entity TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        attribute TEXT NOT NULL,
        value TEXT NOT NULL,
        mutability TEXT NOT NULL,
        chapter INTEGER NOT NULL,
        quote TEXT NOT NULL,
        status TEXT NOT NULL,
        superseded_by_chapter INTEGER
      );

      CREATE TABLE IF NOT EXISTS chapter_cache (
        chapter_number INTEGER PRIMARY KEY,
        title TEXT NOT NULL,
        sha256 TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS wiki_links (
        source_entity TEXT NOT NULL,
        target_entity TEXT NOT NULL,
        PRIMARY KEY (source_entity, target_entity)
      );

      CREATE VIRTUAL TABLE IF NOT EXISTS facts_fts USING fts5(
        fact_id UNINDEXED,
        entity,
        attribute,
        value,
        quote
      );
    `);
  }

  /**
   * Completely rebuilds the SQLite companion index from the Markdown wiki state.
   */
  rebuildFromWiki(state: WikiState): void {
    this.db.exec(`
      DELETE FROM entities;
      DELETE FROM entity_aliases;
      DELETE FROM facts;
      DELETE FROM chapter_cache;
      DELETE FROM wiki_links;
      DELETE FROM facts_fts;
    `);

    const insertEntity = this.db.prepare(
      `INSERT OR REPLACE INTO entities (entity, entity_type, relative_path, first_seen_chapter, last_updated_chapter)
       VALUES (?, ?, ?, ?, ?)`,
    );
    const insertAlias = this.db.prepare(
      `INSERT OR REPLACE INTO entity_aliases (alias_lower, canonical_entity) VALUES (?, ?)`,
    );
    const insertFact = this.db.prepare(
      `INSERT OR REPLACE INTO facts (id, entity, entity_type, attribute, value, mutability, chapter, quote, status, superseded_by_chapter)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertFts = this.db.prepare(
      `INSERT INTO facts_fts (fact_id, entity, attribute, value, quote) VALUES (?, ?, ?, ?, ?)`,
    );
    const insertChapter = this.db.prepare(
      `INSERT OR REPLACE INTO chapter_cache (chapter_number, title, sha256) VALUES (?, ?, ?)`,
    );
    const insertLink = this.db.prepare(
      `INSERT OR IGNORE INTO wiki_links (source_entity, target_entity) VALUES (?, ?)`,
    );

    for (const page of state.entities.values()) {
      insertEntity.run(
        page.entity,
        page.entityType,
        page.relativePath,
        page.firstSeenChapter,
        page.lastUpdatedChapter,
      );
      insertAlias.run(page.entity.toLowerCase(), page.entity);
      for (const alias of page.aliases) {
        insertAlias.run(alias.toLowerCase(), page.entity);
      }

      for (const fact of page.facts) {
        insertFact.run(
          fact.id,
          page.entity,
          page.entityType,
          fact.attribute,
          fact.value,
          fact.mutability,
          fact.chapter,
          fact.quote,
          fact.status,
          fact.supersededByChapter ?? null,
        );
        insertFts.run(fact.id, page.entity, fact.attribute, fact.value, fact.quote);

        for (const rel of fact.relatedEntities ?? []) {
          insertLink.run(page.entity, rel);
        }
      }
    }

    for (const ch of state.chapters.values()) {
      insertChapter.run(ch.chapterNumber, ch.title, ch.sha256);
    }
  }

  resolveAlias(name: string): string | null {
    const row = this.db
      .prepare("SELECT canonical_entity FROM entity_aliases WHERE alias_lower = ?")
      .get(name.trim().toLowerCase()) as { canonical_entity?: string } | undefined;
    return row?.canonical_entity ?? null;
  }

  isChapterCached(chapterNumber: number, sha256: string): boolean {
    const row = this.db
      .prepare("SELECT sha256 FROM chapter_cache WHERE chapter_number = ?")
      .get(chapterNumber) as { sha256?: string } | undefined;
    return row?.sha256 === sha256;
  }

  search(query: string, limit = 20): SearchHit[] {
    const cleaned = query
      .trim()
      .replace(/["'*:]/g, " ")
      .split(/\s+/)
      .filter(Boolean)
      .map((term) => `${term}*`)
      .join(" ");

    if (!cleaned) return [];

    const rows = this.db
      .prepare(
        `SELECT f.entity, f.entity_type, f.attribute, f.value, f.chapter, f.status, f.quote, e.relative_path
         FROM facts_fts fts
         JOIN facts f ON f.id = fts.fact_id
         JOIN entities e ON e.entity = f.entity
         WHERE facts_fts MATCH ?
         ORDER BY bm25(facts_fts)
         LIMIT ?`,
      )
      .all(cleaned, limit) as Array<{
      entity: string;
      entity_type: string;
      attribute: string;
      value: string;
      chapter: number;
      status: string;
      quote: string;
      relative_path: string;
    }>;

    return rows.map((r) => ({
      entity: r.entity,
      entityType: r.entity_type,
      attribute: r.attribute,
      value: r.value,
      chapter: r.chapter,
      status: r.status,
      quote: r.quote,
      relativePath: r.relative_path,
    }));
  }

  close(): void {
    this.db.close();
  }
}
