# Agent Handoff — read this first

You are picking up **LoreLedger**, a solo hackathon project with a hard deadline and a hard budget. Everything you need is in this repo. Read in this order: this file → `docs/BUILD_PLAN.md` → `docs/DESIGN.md` → `docs/HACKATHON.md`.

## Locked decisions (do not relitigate)

1. **Product**: fiction continuity checker. Primary moment = **check each chapter as the author drafts it** (decided over pre-publication batch and return-after-a-break). Backfill of prior chapters is one-time onboarding.
2. **Chapter intake (core)**: manual "Check this chapter" — author pastes chapter text or uploads an exported file (.txt/.md first; .docx if time) at the pre-post moment. **Bonus only, if core is done**: a simple watch-folder plugin for Obsidian (plugin-host tools only; Scrivener has no plugin API).
3. **Runtime model**: Muse Ember ONLY, via the Meta Model API (OpenAI-compatible). Base URL `https://api.meta.ai/v1`, model id `muse-ember-1.0`, API key in env var `MODEL_API_KEY`. No other model calls anywhere in the shipped code. No fallback provider.
4. **Build strategy — MOCK FIRST**: all development runs against a FakeEmber client returning hand-written JSON fixtures. Do NOT call the real Ember API during development except: (a) one calibration run capped at ~$0.25 once the owner confirms credits have landed, and (b) the final submission run. Never loop-call the real API in tests.
5. **Budget enforcement in code**: every real API call is logged to a local usage ledger (prompt, tokens in/out, cost at $0.10/M in + $0.50/M out). The client must refuse to run when cumulative project spend reaches **$9.00**. Total spend over $10 = disqualification.
6. **Outputs**: (a) a Continuity Report per checked chapter — contradictions with both quotes + chapter citations, an "ambiguous/unverifiable" section, new facts added; per-finding actions Confirm / Mark intentional (saved exception) / Dismiss; (b) an **Obsidian-style interlinked Markdown Story Bible Wiki** as the **canonical source of truth** (human-editable `.md` files with YAML frontmatter, `[[Wikilinks]]`, backlinks, active facts + superseded history, `Exceptions.md`, `Index.md`). The report is a document, not a dashboard UI.
7. **Differentiation** (from `docs/COMPETITOR_RESEARCH.md`): reads untagged prose; tool-agnostic (no editor migration, no platform lock-in); per-check cost published in the UI/report; wiki folder IS the source of truth (zero lock-in by construction).
8. **Stack & Surface**: **TypeScript (Node 22 + Hono)** running both as a **local CLI** (`lore-ledger`) and a **local web app** (`lore-ledger serve`) designed for non-technical writers. Hono keeps HTTP routes portable to Cloudflare Workers later; shared TypeScript also fits the bonus Obsidian plugin.

## Architecture sketch (from docs/BUILD_PLAN.md — adapt if you find better, keep the seams)

- **Wiki-first storage**: the Obsidian-style markdown wiki folder (`Characters/`, `Places/`, `Items/`, `World_Rules/`, `Chapters/`, `Exceptions.md`, `Index.md`) is the canonical source of truth.
- **SQLite companion index** (`.lore-ledger/index.db`, using Node 22 built-in `node:sqlite` + FTS5): rebuildable cache/index for fast full-text search, entity alias resolution, temporal fact queries, wikilink graph/backlinks, and SHA-256 chapter hash caching so unchanged chapters are never re-extracted.
- **Ingest**: chapter text in (.txt/.md paste, upload, or folder/single-file backfill) → normalize/split on chapter headings → per-chapter extraction prompt (cached system prompt + schema) → Ember structured JSON output: facts `{entity, entity_type, aliases, attribute, value, mutability, chapter, quote}`.
- **Deterministic verification gate (zero LLM cost)**: verifies every extracted `quote` exists in the source chapter (exact/normalized match — prevents quote hallucination) and validates YAML frontmatter + zero broken `[[wikilinks]]` on wiki writes.
- **Temporal fact lifecycle & check**: resolves entity aliases → applies saved exceptions → checks new chapter facts against active canon (`immutable` conflicts + impossible `stateful` regressions like dead characters acting or LitRPG levels dropping) → Ember adjudication ONLY for genuine judgment calls (contradiction vs legitimate progression/retcon). Superseded facts are retained as chapter-dated history.
- **Cost estimator & concurrency-safe budget**: token estimate + projected price shown BEFORE any paid run; user approves. Parallel backfill uses atomic budget reservation (reserve estimated max before dispatch, reconcile actual tokens after) so concurrent workers can never cross the $9.00 hard stop.
- **Provider seam**: `EmberClient` interface with `FakeEmberClient` (fixtures) and `MetaEmberClient` (real API) — the ONLY place the API is touched.

## Guardrails

- Do not generate demo/test outputs with any other AI model and present them as Ember outputs. Fixtures must be clearly hand-written test data.
- Test manuscripts: use only fiction the owner wrote (his Rust Shelf / Spark material) or synthetic chapters written for this project during the window. The fiction is DATA; all code is new.
- The repo must be **public** at submission time (it may be private during development — owner flips it).
- Submission needs: 3-minute demo video, public repo, project description, prompt/token trace (usage screenshot Nov 23–Dec 2 filtered to Muse Ember). Keep the usage ledger exportable from day one — it doubles as trace evidence.
- Do NOT build ClaimTrace (in `docs/CLAIMTRACE_PERSONAL.md`) — that is a separate personal project, stored here only for context.

## Timeline

- Nov 23–25: core pipeline against mock (ingest → extract-fixtures → ledger → collision check → report).
- Nov 25: owner's Ember credit-claim deadline (9:00 AM PT) — calibration run only after he confirms credits landed.
- Nov 26–29: real-Ember integration, backfill flow, bible export, exceptions.
- Nov 30–Dec 1: end-to-end polish, demo manuscript with planted contradictions, usage-ledger export.
- Dec 2: final submission run + demo video + submit before 6:00 PM PT.
