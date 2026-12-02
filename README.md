# LoreLedger

**A fiction continuity checker and Obsidian-style story bible wiki for serial fiction and LitRPG authors — check every new chapter against your entire series for under a cent.**

Built for the **Meta Muse Ember Hackathon** (Nov 23 – Dec 2, 2026), running exclusively on **Muse Ember** (`muse-ember-1.0`) via the Meta Model API, with an atomic **\$9.00 hard stop** in code (staying safely under the \$10 total hackathon budget).

## What It Does

1. **Imports your existing Story Bible (optional):** Drop in existing Obsidian, Notion, or Scrivener `.md`/`.txt` worldbuilding notes as **Ground Truth Canon** (structured notes parse locally for **\$0.00**).
2. **Backfills published chapters once:** Ingests prior chapters in parallel batches — with a **cost estimate shown and approved before anything runs** and SHA-256 hash caching so unchanged chapters are never re-billed.
3. **Checks each new chapter as you draft:** Paste or upload your draft; LoreLedger resolves entity aliases (`Kael` → `Kaelen Vance`), applies deterministic checks (immutable trait conflicts, dead characters acting, destroyed items reappearing, LitRPG level regressions), and calls Muse Ember only for genuine judgment calls.
4. **Respects author intent:** Mark any finding as **Confirm**, **Mark Intentional** (saved to `Exceptions.md` — never flagged again), or **Dismiss**.
5. **Maintains a linked Obsidian-style Story Bible Wiki as the source of truth:** Plain `.md` files (`Characters/`, `Places/`, `Items/`, `World_Rules/`, `Chapters/`, `Exceptions.md`, `Index.md`) with YAML frontmatter, `[[Wikilinks]]`, backlinks, and superseded progression history — paired with a rebuildable SQLite FTS5 companion index for instant search, in-browser Markdown editing, and 1-click `.zip` export.

Per-chapter cost target: **under \$0.01** (at Muse Ember list prices: \$0.10 / 1M input tokens, \$0.50 / 1M output tokens).

---

## Quickstart (Writers — Zero Terminal)

Requires **Node.js 22+**.

- **macOS:** Double-click `Start-LoreLedger.command`
- **Windows:** Double-click `Start-LoreLedger.bat`

LoreLedger builds automatically, starts locally at `http://localhost:3131`, and opens your browser. Click **Load Sample Series (The Ashbound Spire)** to try the full workflow immediately with zero API spend, or open the **Settings** tab to paste your `MODEL_API_KEY` and switch to **Live Muse Ember**.

---

## CLI Quickstart (Developers)

```bash
npm install
npm test

# 1. Run the $0.25-capped calibration scorecard (mock by default; add --live with MODEL_API_KEY)
npm run dev -- calibrate
MODEL_API_KEY=... npm run dev -- calibrate --live --cap 0.25

# 2. Import an existing Story Bible & backfill prior chapters
npm run dev -- import-bible fixtures/sample-series/story_bible_notes.md --yes
npm run dev -- backfill fixtures/sample-series/ch01_cinderport.md --yes

# 3. Check a new drafted chapter against canon
npm run dev -- check fixtures/sample-series/ch04_draft_with_contradictions.md

# 4. Search the Story Bible Wiki (SQLite FTS5) or verify zero broken [[wikilinks]]
npm run dev -- search "Cinderblade"
npm run dev -- verify

# 5. Launch the local writer web app
npm run serve
```

---

## Architecture & Guardrails

- **Ember-only runtime & reasoning control:** [`MetaEmberClient`](src/ember/meta-client.ts) targets `https://api.meta.ai/v1` with `muse-ember-1.0` exclusively, setting `reasoning_effort: "minimal"` for high-volume chapter extraction and `"low"` for continuity adjudication (keeping real 4-chapter calibration under **\$0.003**, projecting **~\$0.03 per 50-chapter novel**). No other AI models or fallback providers exist anywhere in the codebase.
- **Concurrency-safe \$9.00 hard stop:** [`UsageBudgetLedger`](src/budget/ledger.ts) synchronously reserves worst-case cost *before* dispatching parallel requests and reconciles actual `usage` tokens afterward.
- **Deterministic verification gates (zero LLM cost):**
  - [`verifyExtractedFacts`](src/verify/quotes.ts) verifies every extracted quote exists verbatim in the source chapter before entering canon.
  - [`verifyWikiDirectory`](src/verify/wiki.ts) validates YAML frontmatter and zero broken `[[wikilinks]]` on every wiki write.
- **Portable stack:** TypeScript + Node 22 (`node:sqlite` + FTS5) + Hono — runs locally today with zero native C++ build steps and keeps HTTP routes portable to Cloudflare Workers.

---

## Documentation

| Doc | Contents |
|---|---|
| [AGENT_HANDOFF.md](AGENT_HANDOFF.md) | Locked decisions, guardrails, and build order |
| [docs/BUILD_PLAN.md](docs/BUILD_PLAN.md) | Mock-first build strategy, budget plan, architecture, milestones |
| [docs/DESIGN.md](docs/DESIGN.md) | Product design, user journey, scope, competitor differentiation |
| [docs/HACKATHON.md](docs/HACKATHON.md) | Event rules, judging criteria, submission checklist |
| [docs/COMPETITOR_RESEARCH.md](docs/COMPETITOR_RESEARCH.md) | Competitor + serial-fiction audience research |

---

## License

Copyright (c) 2026 Ryan Guthrie. Licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE) (`PolyForm-Noncommercial-1.0.0`). Personal and non-commercial use is permitted; commercial use requires a separate license from the author.
