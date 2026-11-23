import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { ChapterInput } from "../types.js";

const CHAPTER_HEADING_REGEX =
  /^(?:#{1,3}\s*)?(?:chapter|ch\.?)\s+(\d+)(?:\s*[:\-–—]\s*(.*))?$/im;

const CHAPTER_SPLIT_REGEX =
  /^(?=(?:#{1,3}\s*)?(?:chapter|ch\.?)\s+\d+(?:\s*[:\-–—].*)?$)/gim;

export function normalizeChapterText(text: string): string {
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
}

export function sha256Text(text: string): string {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

export function extractChapterMeta(
  rawText: string,
  fallbackNumber: number,
  fallbackTitle?: string,
): { chapterNumber: number; title: string } {
  const firstLines = rawText.split("\n").slice(0, 5).join("\n");
  const match = firstLines.match(CHAPTER_HEADING_REGEX);
  if (match) {
    const num = Number.parseInt(match[1], 10);
    const subtitle = match[2]?.trim();
    const title = subtitle ? `Chapter ${num}: ${subtitle}` : `Chapter ${num}`;
    return { chapterNumber: Number.isNaN(num) ? fallbackNumber : num, title };
  }
  return {
    chapterNumber: fallbackNumber,
    title: fallbackTitle ?? `Chapter ${fallbackNumber}`,
  };
}

export function parseSingleChapter(
  rawText: string,
  chapterNumber?: number,
  title?: string,
  sourcePath?: string,
): ChapterInput {
  const normalized = normalizeChapterText(rawText);
  const inferred = extractChapterMeta(normalized, chapterNumber ?? 1, title);
  return {
    chapterNumber: chapterNumber ?? inferred.chapterNumber,
    title: title ?? inferred.title,
    content: normalized,
    sourcePath,
    sha256: sha256Text(normalized),
  };
}

/**
 * Splits a single manuscript file containing multiple "Chapter N" headings
 * into ordered ChapterInput records.
 */
export function splitManuscriptIntoChapters(
  rawText: string,
  sourcePath?: string,
): ChapterInput[] {
  const normalized = normalizeChapterText(rawText);
  const parts = normalized
    .split(CHAPTER_SPLIT_REGEX)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  if (parts.length <= 1) {
    return [parseSingleChapter(normalized, undefined, undefined, sourcePath)];
  }

  return parts.map((part, idx) => {
    const meta = extractChapterMeta(part, idx + 1);
    return {
      chapterNumber: meta.chapterNumber,
      title: meta.title,
      content: part,
      sourcePath,
      sha256: sha256Text(part),
    };
  });
}

/**
 * Loads chapters from either a directory of .md/.txt files or a single manuscript file.
 */
export function loadChaptersFromPath(inputPath: string): ChapterInput[] {
  const resolved = path.resolve(inputPath);
  const stat = fs.statSync(resolved);

  if (stat.isFile()) {
    const raw = fs.readFileSync(resolved, "utf8");
    return splitManuscriptIntoChapters(raw, resolved);
  }

  const files = fs
    .readdirSync(resolved)
    .filter((f) => /\.(md|txt)$/i.test(f) && !f.startsWith("."))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));

  const chapters: ChapterInput[] = [];
  for (let i = 0; i < files.length; i++) {
    const fullPath = path.join(resolved, files[i]);
    const raw = fs.readFileSync(fullPath, "utf8");
    const stem = path.basename(files[i], path.extname(files[i]));
    chapters.push(parseSingleChapter(raw, undefined, undefined, fullPath));
    // Fallback if filename has a number and heading didn't
    const last = chapters[chapters.length - 1];
    if (last.chapterNumber === 1 && i > 0) {
      const fileNum = stem.match(/(\d+)/);
      last.chapterNumber = fileNum ? Number.parseInt(fileNum[1], 10) : i + 1;
      if (last.title === "Chapter 1") {
        last.title = `Chapter ${last.chapterNumber}: ${stem}`;
      }
    }
  }

  return chapters.sort((a, b) => a.chapterNumber - b.chapterNumber);
}
