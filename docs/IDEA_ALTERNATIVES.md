# Muse Ember — idea alternatives to Repo Librarian
Brainstormed 2026-11-20 at Ryan's request (Repo Librarian judged crowded).
Constraints applied: solo, Nov 23–Dec 2, $10 TOTAL hard cap incl. testing, Ember ONLY (no other AI models), judging = Technicality / Creativity / Demo / Potential, prizes = Best Frontier Build $2,500 + Scale the Real World $2,500 (can win both), submission = public repo + 3-min demo + prompt/token trace.

## 1. ClaimTrace — claim-by-claim verifier for long AI reports (FRONTIER lean)
Pitch: For anyone flooded with AI-generated research/reports: split a long report into atomic claims, pair each claim with its cited source snippets (deterministic lexical matching, no other model), and fan Ember out to verdict every pair — supported / unsupported / contradicted — producing an auditable ledger for cents, where a frontier-model check would cost as much as writing the report.
Demo moment: seed a report with planted false claims, watch them get caught live, cost ticker stays under $1.
Why not crowded: most "fact checkers" are a single frontier call on a short text; this is a high-volume verification *pipeline* with a trace — it IS Ryan's actual Spark-digest verifier workflow, productized.
Build risk: medium-low. Claim split = Ember structured output; pairing = BM25/lexical in code; verdict = batched Ember calls.

## 2. LoreLedger — continuity checker for serial fiction (FRONTIER / CREATIVITY lean)
Pitch: For litRPG / serial / web-novel authors: Ember extracts a structured fact ledger chapter-by-chapter (names, places, timelines, object states, injuries, rules of the magic system), then deterministic code + Ember cross-checks flag continuity contradictions — a character's eyes change colour, a dead item reappears, dates collide.
Demo moment: a sample manuscript with planted contradictions, caught and quoted with chapter citations.
Why not crowded: writing tools generate text; almost none audit a whole series cheaply. Ember's price is the enabler — a whole novel is ~400K input tokens ≈ $0.04 of input.
Build risk: medium. Extraction schema is the work; cross-check can start with exact-key collisions in code (cheap, reliable demo).

## 3. School Paper Chase — newsletters to a family action calendar (SCALE lean, firsthand)
Pitch: For bilingual parents drowning in school paper: feed a semester of school newsletters / notices (English/Spanish) to Ember, which extracts every date, deadline, permission slip and action-required item, deduplicates repeats, and emits one family calendar (.ics) + a plain-language weekly checklist in both languages.
Demo moment: 40 messy newsletters in, one clean calendar out, duplicates and buried deadlines surfaced.
Why not crowded: generic "PDF summarizers" stop at a summary; this ends in a calendar artifact families actually use. Ryan lives this (Yujin Gakuen).
Build risk: low. Text in, structured extraction, .ics generation is deterministic code.

## 4. Packet Tamer — bureaucratic packets to a paced checklist (SCALE lean, firsthand)
Pitch: For anyone handed a 200-page benefits / insurance / school-enrollment packet: Ember reads the whole packet in chunks and produces a one-page paced plan — every form, what it needs, its deadline, and a plain-language (optionally Spanish) glossary — with page citations for every item, so nothing is invented.
Demo moment: a real public packet (e.g. a state benefits application packet) → checklist, total cost < $1.
Why not crowded: form-fillers are crowded and risky; an *organizer with citations, no advice given* is a different, safer product.
Build risk: low-medium. PDF text extraction + chunked structured output; must keep it organizational, not advisory.

## 5. Back-Catalog Librarian — transcripts to a searchable catalog (SCALE lean)
Pitch: For podcasters / streamers with 50+ episodes of transcripts nobody can search: Ember processes the whole back catalog in parallel — topics, entities, quotable moments, clip candidates, sponsor-sensitive segments — into one searchable index, for a few dollars total.
Demo moment: ask the catalog a question it can only answer across 20 episodes.
Why not crowded: per-episode show-notes generators are crowded; whole-catalog, cross-episode indexing at a published total cost is not.
Build risk: low. Transcripts are clean text; extraction + a static search UI.

## 6. Nightly Janitor — Ember as the always-on bulk checker (FRONTIER lean, closest to Repo Librarian)
Pitch: For maintainers: instead of one expensive frontier review, Ember runs hundreds of tiny checks on every commit — license headers, leaked-secret patterns, missing i18n strings, broken doc links, inconsistent naming — each check a few fractions of a cent, with a nightly cost receipt.
Why not crowded: still code-adjacent (Ryan's original objection applies, weaker form).
Build risk: low, but differentiation is weakest of the six — listed for completeness, not recommended.

## Recommendation (2026-11-20)
- Win-differentiation: ClaimTrace (1) or LoreLedger (2).
- Easiest build + strongest firsthand story: School Paper Chase (3).
- Straddles both prize categories best: Packet Tamer (4) — real-world scale, and the citation/trace discipline is the frontier part.
