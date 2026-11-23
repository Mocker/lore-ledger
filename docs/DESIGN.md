# LoreLedger — design notes
Started 2026-11-23 (build window day 1). Status: UX under discussion with Ryan; nothing built yet.

## Build / budget strategy — LOCKED 2026-11-23 (Ryan approved)
Mock-first development so Ember credit stays untouched until it has to be spent:
1. Build everything against a FakeEmber client returning hand-written JSON fixtures (sample chapters with planted contradictions). Zero Ember spend; covers the credit-claim wait.
2. Once credits land: ONE tiny calibration run, capped ~$0.25 — validates real model ID, structured-output schema, actual prompts.
3. Build phase: mock for iteration, occasional small Ember checks, hard stop in code at $9 (Billing alert does NOT stop usage; over $10 = disqualification).
4. Final: reserve ~$2–3 for the official submission run + demo retakes; usage screenshot shows a clean total well under $10.
Guardrails: shipped runtime is Ember-ONLY (no other provider in the repo, no fallback); never present another model's output as Ember's in demo/submission artifacts. Coding assistance (Muse etc.) is tooling, not project runtime.
Cost math (Ember $0.10/M in, $0.50/M out): one chapter ~5K in / 500 out ≈ $0.0008; a full novel pass ~400K in / 40K out ≈ $0.06; ~20 full runs ≈ $1.20. Real burn risks are loops and agentic coding sessions, not extraction runs.

## The user (draft, 2026-11-23)
Serial fiction / litRPG / web-novel author, several books in, hundreds of chapters, publishing episodically. Maintains canon today in a manual story bible (Scrivener / Notion / Obsidian) that drifts out of date. Readers catch contradictions after publication that the author and beta readers missed.

## User journey (draft v0, for Ryan's review)
1. **Drop in the manuscript.** Author adds a folder of chapter files (.md/.txt for v1) or one manuscript file split on chapter headings. Optional: their existing story bible / notes, which LoreLedger treats as ground truth.
2. **Cost estimate before anything runs.** LoreLedger counts chapters/tokens and shows a projected price ("214 chapters, est. $0.47"). Author approves the run. This estimate screen IS the budget story, user-facing.
3. **Run with visible progress.** Chapters extract in parallel; per-chapter progress ("Ch. 12 — 34 facts") and a live cost ticker. Extraction per chapter is cached by file hash, so re-runs only pay for changed chapters.
4. **The Continuity Report (the product — a document, not a dashboard).**
   - **Contradictions**, sorted by confidence: each is a plain-language issue with the two conflicting quotes side by side, chapter citations for both, and why they conflict. No auto-rewrites.
   - Per finding, author picks: **Confirm problem** / **Mark intentional** (unreliable narrator, shapeshifter, planned retcon — saved as an exception, stops re-flagging) / **Dismiss** (false positive).
   - **Ambiguous** section: facts stated vaguely or only once — flagged as unverifiable, kept separate from contradictions.
   - **Updated story bible export**: the full extracted fact ledger as searchable markdown the author can drop into Obsidian/Scrivener — the lasting artifact, canon that maintains itself.
5. **Pre-publish re-check.** Author edits, re-runs; only changed chapters re-extract, so the pre-flight check for a new installment costs cents and shows blockers vs warnings.

## Scope cuts (v1)
No manuscript editing in-app, no auto-rewriting, no accounts/cloud — local tool, one series at a time, .md/.txt only. Report + ledger export are the outputs; prompts/tokens are invisible to the author except the final cost receipt (which doubles as the judges' trace appendix).

## Primary user moment — DECIDED 2026-11-23: C, chapter-by-chapter while drafting
LoreLedger is a drafting companion, not a batch pre-publish tool. Consequences for design:
- **Onboarding = backfill.** First use ingests all previous chapters/books once (cost-estimate + approve screen) to build the fact ledger. That batch run is setup, not the product moment.
- **The loop:** author finishes a chapter → LoreLedger extracts its facts and checks ONLY that chapter against the existing ledger → report scoped to the new chapter: contradictions vs earlier canon (with citations to both), new facts added to the bible, exceptions applied, ambiguities. Per-check cost is tiny (one chapter ≈ $0.001–0.01) — "check every chapter for under a cent" is the headline.
- **Home screen** = latest chapter check + current ledger/bible state, not a batch report. The full-series report still exists as a roll-up of chapter checks (pre-publish view A becomes a secondary summary).
- **Incremental is core, not a nice-to-have:** per-chapter extraction cached by file hash; ledger persists and grows; exceptions (Mark intentional) are a first-class, frequently-used action.
- **Demo framing:** author drafts a new chapter for an existing series (backfill shown as a 20-second cost-estimate beat), the new chapter contains planted contradictions against 40 prior chapters, LoreLedger catches them in one check for <1 cent, author marks one intentional, bible export updates.

## How a chapter reaches LoreLedger — researched 2026-11-23, recommendation: HYBRID
Findings (see chat 2026-11-23 for sources):
- Serial workflow is a years-long loop of draft → check → publish in 1,500–5,000-word chapters, on a fixed posting schedule, usually with a 10–20 chapter backlog. QA naturally sits between "chapter done" and "chapter posted" (competitors PlotWrite/GrimoireDesk both place their canon check exactly there).
- Drafting tools are fragmented and most do NOT produce a tidy chapter folder: Word/Google Docs = one big document (chapters are headings or separate docs, cloud for Docs); Scrivener = desktop project (.scriv folder of RTFs — not watchable in any simple way; authors Compile/export when sharing or posting); Obsidian/novelWriter = a folder of markdown chapter files (watch-folder ideal, but a minority); AI platforms (NovelCrafter/Sudowrite) = in-app codex, no files at all.
- The one universal moment: every author, whatever they draft in, handles the finished chapter as a standalone unit at posting time — copy-paste into Royal Road/Patreon, or an exported docx/txt.
Recommendation: **v1 primary = manual "Check this chapter" — paste the chapter text or upload the exported file, at the pre-post moment the author is already handling it standalone. Zero workflow change, works for every drafting tool, and much smaller build (no watcher daemon).** Backfill/onboarding stays folder-or-single-file based. Watch folder = stretch feature for markdown-folder authors (Obsidian/novelWriter — includes Ryan's own demo setup), only if time remains after the core loop works.
- **Refined by Ryan 2026-11-23:** the watch-folder idea should ship as a simple PLUGIN for tools that support plugins (Obsidian first) — still explicitly a BONUS on top of the core manual check, not the core itself. Other plugin hosts to consider later: VS Code / novelWriter ecosystem, Scrivener has no real plugin API (skip).
Competitor note: PlotWrite already markets per-chapter canon checks and GrimoireDesk a continuity audit — the workflow position is validated, so LoreLedger's differentiation must be price/transparency (published per-check cost + token trace, Ember-only) and the exportable self-maintaining bible, not the check's existence.

## Competitor + audience research (deep research, 2026-11-23 — full report in research_notes + goal artifact)
- Only TWO competitors claim genuine automated contradiction checking: **PlotWrite** (LLM Canon Check against a chapter-timed Story Brain; both quotes side-by-side; import-friendly — paste/.txt/.md/.docx, auto-split; $14/mo Storyteller, $24/mo Architect; BYO AI only — Claude/ChatGPT subscription connector, OpenRouter/API keys, or local LM Studio; check runs only inside PlotWrite; story-brain export paid-only and vendor pages conflict on which tier) and **GrimoireDesk** (deterministic check over STRUCTURED STATE ONLY — vendor explicitly says it does not read untagged prose or catch open-ended plot holes; author must tag @entities and log event markers; check only on $19/mo Chronicler tier and up; plain-Markdown, low exit lock-in, but check locked in its studio).
- **NovelCrafter Codex and Sudowrite Story Bible are NOT checkers** — manual wikis consulted at generation time; an independent review of NovelCrafter: "It does not audit what the manuscript says." Sudowrite's Story Bible is excluded from its exports (high lock-in). AutoCrit Story Analyzer+ and Marlowe (per-report) are the closest other external-manuscript claimants, depth unverified.
- **Market share: no reliable current data exists — do not cite any.** Best real surveys are old/skewed: SmartEdit 2017 (n=740, vendor's own users, multi-select): Word 58%, Google Docs 11% (Scrivener % not extractable from its chart). Bernoff 2019–22 (n=242, NONFICTION): Word 61% primary. Written Word Media 2024 (>1,500 indies) and 2025 (1,346) publish NO drafting-tool breakdown; Authors Guild 2023 / ALLi 2025 are income surveys. Blog figures (Scrivener 30%, "68% use Word", etc.) are untraceable — rejected.
- **Audience sizing:** Royal Road publishes NO official totals (forum-user estimates conflict wildly). Scrykeeper's sampled data: 6,407 active author identities / 9,286 stories (sample, not population). Largest counted pool is WebNovel/Yuewen: ~400,000 authors / ~610,000 novels (Oct 2023, platform-published). Web-novel market-size estimates conflict ~5× ($1.9B–$8.95B for 2025) by definition — never average. No reliable LitRPG-only market figure exists.
- **Differentiation decision (from this research):** LoreLedger's lane = (1) reads UNTAGGED PROSE (vs GrimoireDesk's tagging burden), (2) tool-agnostic — no editor migration required (vs PlotWrite's in-platform check and NovelCrafter/Sudowrite editor lock-in), (3) transparent published per-check cost + token trace (nobody else shows unit cost), (4) bible export is free and first-class (vs PlotWrite paid/conflicted, Sudowrite excluded). Audience argument rests on the serial-author pool + the fragmented-tools finding, NOT on invented tool market share.
