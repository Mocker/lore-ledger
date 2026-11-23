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

## Tech stack & surface

- **Language & runtime:** TypeScript on Node 22 (zero native C++ build steps via built-in `node:sqlite` + FTS5).
- **HTTP / Web surface:** Hono (`lore-ledger serve`) serving a clean, writer-friendly document web app (plain HTML/CSS/TS — **not** a dashboard, **not** Streamlit) alongside the local **CLI** (`lore-ledger`). Hono keeps routes portable to Cloudflare Workers in the future without platform lock-in, and TypeScript is shared with the bonus Obsidian plugin.
- **Canonical storage (source of truth):** An **Obsidian-style interlinked Markdown Wiki folder** (plain `.md` files with YAML frontmatter and `[[Wikilinks]]`). Authors can open, search, and edit their Story Bible directly in Obsidian, VS Code, or any text editor — LoreLedger re-syncs from disk.
- **Companion index:** `.lore-ledger/index.db` (SQLite + FTS5) — a rebuildable helper index for instant full-text search, entity alias resolution, temporal fact lookups, backlink graph, and SHA-256 chapter hash caching.

## Architecture

```
chapter text (.txt/.md paste or upload; folder or single file for backfill)
  → ingest / normalize / split on chapter headings + SHA-256 hash check
  → extraction (Ember, cached system prompt, structured JSON schema; bounded parallel pool)
      facts: {entity, entity_type, aliases[], attribute, value, mutability, chapter, quote}
  → deterministic verification gate (zero LLM cost)
      1. quote grounding: verify every quote exists in source chapter (exact/normalized match)
      2. alias resolution: map entity mentions/aliases to canonical wiki entity
  → temporal continuity check (new chapter's facts vs active wiki canon)
      1. apply saved exceptions (from Exceptions.md)
      2. deterministic collisions in code:
         - immutable trait mismatch (e.g., eye color, birthplace, world rule)
         - impossible stateful regression (e.g., dead character acting, destroyed item used,
           LitRPG level/rank dropping without explanation)
      3. Ember adjudication ONLY for genuine judgment calls (contradiction vs progression/retcon)
  → wiki-first write + companion index sync
      - Update Obsidian-style markdown wiki (source of truth):
          Characters/, Places/, Items/, World_Rules/, Chapters/, Exceptions.md, Index.md
          (YAML frontmatter, [[Wikilinks]], backlinks, active canon + superseded history)
      - Verify YAML frontmatter + zero broken [[wikilinks]]
      - Refresh SQLite companion index (.lore-ledger/index.db) + FTS5
  → outputs
      - Continuity Report (document, CLI + local web view): contradictions w/ both quotes +
        chapter citations, ambiguous/unverifiable section, new facts; actions per finding:
        Confirm / Mark intentional (writes to Exceptions.md) / Dismiss
      - Linked Story Bible Wiki (always live on disk — no separate lock-in export step)
      - Usage ledger (append-only JSONL + SQLite mirror: prompt summary, tokens, cached
        tokens, cost) — exportable, doubles as submission trace evidence
```

- **Provider seam:** `EmberClient` interface; `FakeEmberClient` (fixtures) and `MetaEmberClient` (real API, OpenAI-compatible, `https://api.meta.ai/v1`, key from `MODEL_API_KEY`) are the only implementations. Nothing else in the codebase touches the network.
- **Cost estimator & concurrency-safe hard stop:** Token estimate + projected price shown BEFORE any paid run; user approves. `MetaEmberClient` guards parallel workers with an atomic budget reservation (reserves worst-case cost before dispatch, reconciles actual `usage` after response) and refuses any call that could cross **$9.00**.
- **Calibration checklist (~$0.25 cap once credits land):** Confirm (1) exact `muse-ember-1.0` support for `response_format` (`json_schema` vs `json_object`), (2) how cached prompt tokens appear in `usage`, and (3) safe concurrency / rate limits for parallel backfill.

## Scope

**In (v1):** .txt/.md intake (paste + upload + folder/single-file backfill), local CLI + writer-friendly local web app (Hono), Obsidian-style interlinked Markdown wiki as source of truth, SQLite + FTS5 companion index with SHA-256 hash caching, temporal fact lifecycle (`active` / `superseded` / `disputed` / `exception`), entity alias resolution, deterministic quote-grounding & zero-broken-link verification, Continuity Report with Confirm / Mark intentional / Dismiss, cost estimator + usage ledger + concurrency-safe $9 hard stop, fixture-based test suite with planted contradictions.

**Bonus (only after core works):** Obsidian watch-folder plugin (TypeScript — watch a vault folder, trigger a check on new/changed chapter files). Other plugin hosts only if trivial.

**Out:** manuscript editing, auto-rewriting prose, accounts/cloud sync (v1 is local-first), .docx/Scrivener import (stretch only), team features, any non-Ember model, a dashboard-style UI.

## Milestones

- **Nov 23–25** — core pipeline against mock: TypeScript/Hono scaffold → ingest → fixture extraction → quote verification → alias + temporal collision check → Obsidian-style wiki writer + SQLite FTS5 companion index → Continuity Report (CLI + local web view). Demo sample: a short synthetic series + one chapter with planted contradictions.
- **Nov 25 (9:00 AM PT)** — owner's credit-claim deadline; calibration run (~$0.25) after credits confirmed.
- **Nov 26–29** — real-Ember integration (`MetaEmberClient` + parallel backfill pool + concurrency-safe $9 hard stop), cost-estimate approval gate, exceptions flow, live wiki search & navigation.
- **Nov 30–Dec 1** — polish, owner's own fiction as a second test corpus, demo script + video (VHS for terminal segments + local web walkthrough), usage-ledger export.
- **Dec 2** — final submission run, flip repo public, submit before 6:00 PM PT.
