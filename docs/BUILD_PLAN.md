# LoreLedger — build plan

Decided Nov 23, 2026 (build window day 1). Product/UX detail lives in `DESIGN.md`; rules in `HACKATHON.md`.

## Strategy: mock-first, Ember last

Develop and test the entire system **without touching the Ember credits**, then spend Ember only where it counts:

1. **Mock phase** — a `FakeEmberClient` returns hand-written JSON fixtures (sample chapters with planted contradictions). All pipeline logic — ingest, ledger, collision detection, report, bible export, cost estimator — is built and unit-tested against fixtures. Zero API spend.
2. **Calibration** — once the owner confirms the claimed credits have landed, ONE small real-Ember run, budget-capped at ~$0.25, to validate: real model id, structured-output schema compliance, actual extraction prompts.
3. **Build phase** — mock for iteration; occasional small Ember checks if needed; cumulative-spend hard stop enforced in code at $9.
4. **Final** — reserve ~$2–3 for the official submission run, the demo run, and retakes. The usage screenshot should show a clean, deliberate total well under $10.

**Why not prototype on another LLM?** The shipped project must be Ember-only, and prompt behaviour doesn't transfer between models — tuning on a different model buys rework and risks non-Ember output leaking into demo artifacts. Mocks validate everything except prompt quality, which the calibration run covers cheaply.

## Budget math (Ember: $0.10/M in, $0.50/M out)

| Unit | Estimate |
|---|---|
| One chapter extraction (~5K in / ~500 out) | ≈ $0.0008 |
| Full novel backfill (~400K in / ~40K out) | ≈ $0.06 |
| 20 full test runs | ≈ $1.20 |

The burn risks are not extraction runs — they are runaway loops and long agentic coding sessions against the real API. Hence: mock-first + hard stop.

## Architecture

```
chapter text (.txt/.md paste or upload; folder or single file for backfill)
  → ingest / normalize / split on chapter headings
  → extraction (Ember, cached system prompt, structured JSON schema)
      facts: {entity, attribute, value, chapter, quote}
  → fact ledger (local JSON/SQLite; per-chapter cache keyed by file hash —
      unchanged chapters are never re-extracted or re-billed)
  → check (new chapter's facts vs ledger)
      1. deterministic collisions in code: same entity+attribute, different value
      2. Ember adjudication ONLY for judgment calls (real contradiction vs
         change-over-time vs intentional), exceptions list applied first
  → outputs
      - Continuity Report (document): contradictions w/ both quotes + citations,
        ambiguous/unverifiable section, new facts; actions per finding:
        Confirm / Mark intentional / Dismiss
      - Story bible export (markdown, searchable)
      - Usage ledger (every API call: prompt summary, tokens, cost) — exportable,
        doubles as submission trace evidence
```

Provider seam: an `EmberClient` interface; `FakeEmberClient` (fixtures) and `MetaEmberClient` (real API, OpenAI-compatible, `https://api.meta.ai/v1`, key from `MODEL_API_KEY`) are the only implementations. Nothing else in the codebase touches the network.

Cost estimator runs BEFORE any paid run: token estimate → projected price → user approves → run executes. This screen is a product feature (the budget story), not just a safety rail.

## Scope

**In (v1):** .txt/.md intake (paste + upload), backfill flow, per-chapter check, fact ledger with hash caching, exceptions, continuity report, markdown bible export, cost estimator + usage ledger + $9 hard stop, fixture-based test suite with planted contradictions.

**Bonus (only after core works):** Obsidian watch-folder plugin (simple: watch a vault folder, trigger a check on new/changed chapter files). Other plugin hosts only if trivial.

**Out:** manuscript editing, auto-rewriting prose, accounts/cloud sync, .docx/Scrivener import (stretch only), team features, any non-Ember model, a dashboard-style UI.

## Milestones

- **Nov 23–25** — core pipeline against mock: ingest → fixture extraction → ledger → collision check → report. Demo sample: a short synthetic series + one chapter with planted contradictions.
- **Nov 25 (9:00 AM PT)** — owner's credit-claim deadline; calibration run after credits confirmed.
- **Nov 26–29** — real-Ember integration, backfill with cost-estimate gate, exceptions flow, bible export.
- **Nov 30–Dec 1** — polish, owner's own fiction as a second test corpus, demo script + video (VHS for terminal segments is the owner's house style), usage-ledger export.
- **Dec 2** — final submission run, flip repo public, submit before 6:00 PM PT.
