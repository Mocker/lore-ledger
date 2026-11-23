import type { ExtractedFact, QuoteVerificationResult } from "../types.js";

function normalizeForQuoteMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[“”„‟]/g, '"')
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[—–]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Deterministic quote-grounding verifier (zero LLM cost).
 * Ensures every extracted fact quote actually appears in the chapter prose
 * before it can enter the Story Bible Wiki or Continuity Report.
 */
export function verifyQuoteInChapter(
  fact: ExtractedFact,
  chapterContent: string,
): QuoteVerificationResult {
  const quote = (fact.quote ?? "").trim();
  if (!quote) {
    return { fact, grounded: false, matchType: "ungrounded" };
  }

  if (chapterContent.includes(quote)) {
    return { fact, grounded: true, matchType: "exact" };
  }

  const normalizedChapter = normalizeForQuoteMatch(chapterContent);
  const normalizedQuote = normalizeForQuoteMatch(quote);

  if (normalizedQuote.length >= 8 && normalizedChapter.includes(normalizedQuote)) {
    return { fact, grounded: true, matchType: "normalized" };
  }

  return { fact, grounded: false, matchType: "ungrounded" };
}

export function verifyExtractedFacts(
  facts: ExtractedFact[],
  chapterContent: string,
): {
  grounded: ExtractedFact[];
  dropped: QuoteVerificationResult[];
} {
  const grounded: ExtractedFact[] = [];
  const dropped: QuoteVerificationResult[] = [];

  for (const fact of facts) {
    const result = verifyQuoteInChapter(fact, chapterContent);
    if (result.grounded) {
      grounded.push(fact);
    } else {
      dropped.push(result);
    }
  }

  return { grounded, dropped };
}
