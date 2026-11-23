# Agent Handoff — read this first

You are picking up **LoreLedger**, a solo hackathon project with a hard deadline and a hard budget. Everything you need is in this repo. Read in this order: this file → `docs/BUILD_PLAN.md` → `docs/DESIGN.md` → `docs/HACKATHON.md`.

## Locked decisions (do not relitigate)

1. **Product**: fiction continuity checker. Primary moment = **check each chapter as the author drafts it** (decided over pre-publication batch and return-after-a-break). Backfill of prior chapters is one-time onboarding.
2. **Chapter intake (core)**: manual "Check this chapter" — author pastes chapter text or uploads an exported file (.txt/.md first; .docx if time) at the pre-post moment. **Bonus only, if core is done**: a simple watch-folder plugin for Obsidian (plugin-host tools only; Scrivener has no plugin API).
3. **Runtime model**: Muse Ember ONLY, via the Meta Model API (OpenAI-compatible). Base URL `https://api.meta.ai/v1`, model id `muse-ember-1.0`, API key in env var `MODEL_API_KEY`. No other model calls anywhere in the shipped code. No fallback provider.
4. **Build strategy — MOCK FIRST**: all development runs against a FakeEmber client returning hand-written JSON fixtures. Do NOT call the real Ember API during development except: (a) one calibration run capped at ~$0.25 once the owner confirms credits have landed, and (b) the final submission run. Never loop-call the real API in tests.
5. **Budget enforcement in code**: every real API call is logged to a local usage ledger (prompt, tokens in/out, cost at $0.10/M in + $0.50/M out). The client must refuse to run when cumulative project spend reaches **$9.00**. Total spend over $10 = disqualification.
6. **Outputs**: (a) a Continuity Report per checked chapter — contradictions with both quotes + chapter citations, an "ambiguous/unverifiable" section, new facts added; per-finding actions Confirm / Mark intentional (saved exception) / Dismiss; (b) the full fact ledger exported as searchable markdown (the self-maintaining story bible). The report is a document, not a dashboard UI.
7. **Differentiation** (from `docs/COMPETITOR_RESEARCH.md`): reads untagged prose; tool-agnostic (no editor migration); per-check cost published in the UI/report; bible export free and first-class.

## Architecture sketch (from docs/BUILD_PLAN.md — adapt if you find better, keep the seams)

- Ingest: chapter text in → split/normalize → per-chapter extraction prompt (cached system prompt + schema) → Ember structured JSON output: facts `{entity, attribute, value, chapter, quote}`.
- Ledger: facts stored locally (JSON/SQLite), keyed by entity+attribute, with chapter provenance and file-hash cache so unchanged chapters are never re-extracted.
- Check: new chapter's facts vs ledger — deterministic collision detection in code first (same entity+attribute, different value), Ember adjudication only for collisions that need judgment (is this a real contradiction or a change over time / intentional?). Exceptions list suppresses known-intentional flags.
- Cost estimator: token estimate + projected price shown BEFORE any run; user approves.
- Provider seam: `EmberClient` interface with `FakeEmberClient` (fixtures) and `MetaEmberClient` (real API) — the ONLY place the API is touched.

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
