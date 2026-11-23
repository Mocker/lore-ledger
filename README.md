# LoreLedger

**A fiction continuity checker for serial fiction and litRPG authors — check every new chapter against your entire series for under a cent.**

LoreLedger is being built for the **Meta Muse Ember Hackathon** (Cerebral Valley): solo, virtual, Nov 23 – Dec 2, 2026, entirely on Muse Ember via the Meta Model API, with a **$10 total API budget** for the whole project — experimentation, testing, and the final submission run included.

## What it does

An author drafting a long serial can't hold hundreds of chapters of canon in their head. LoreLedger:

1. **Backfills once**: ingests all previously published chapters and extracts a structured fact ledger (characters, timelines, places, object states, world rules) — with a cost estimate shown and approved *before* anything runs.
2. **Checks each new chapter as it's drafted**: the author pastes or uploads the chapter they're about to post; LoreLedger extracts its facts and checks them against the ledger, flagging contradictions with chapter citations and both conflicting quotes side by side.
3. **Respects intent**: the author can mark a flag as intentional (unreliable narrator, shapeshifter, planned retcon) — it becomes a saved exception and is never flagged again — or dismiss it as a false positive.
4. **Maintains a linked story bible wiki as the source of truth**: every entity, fact, quote, and superseded state lives in plain, Obsidian-compatible Markdown (`[[Wikilinks]]`, YAML frontmatter, backlinks) with a rebuildable SQLite FTS5 companion index for instant search. Runs locally via CLI or a writer-friendly web app — zero platform lock-in.

Per-chapter cost target: **under $0.01**. A full novel backfill is on the order of $0.06 at Muse Ember list prices ($0.10 / 1M input tokens, $0.50 / 1M output).

## Status

- Application submitted Nov 20, 2026 — **APPROVED Nov 23, 2026**
- Design phase complete (see `docs/DESIGN.md`); **no code yet** — build follows the mock-first plan in `docs/BUILD_PLAN.md`
- Submissions due **Dec 2, 2026, 9:00 PM ET (6:00 PM PT)**

## Documentation

| Doc | Contents |
|---|---|
| [AGENT_HANDOFF.md](AGENT_HANDOFF.md) | **Start here if you are a coding agent.** Locked decisions, guardrails, build order. |
| [docs/HACKATHON.md](docs/HACKATHON.md) | Event facts, hard rules, judging criteria, submission checklist |
| [docs/DESIGN.md](docs/DESIGN.md) | Product design: user, journey, scope cuts, competitor differentiation |
| [docs/BUILD_PLAN.md](docs/BUILD_PLAN.md) | Mock-first build strategy, budget plan, architecture, milestones |
| [docs/APPLICATION.md](docs/APPLICATION.md) | The submitted hackathon application (as approved) |
| [docs/PARTICIPANT_GUIDE_NOTES.md](docs/PARTICIPANT_GUIDE_NOTES.md) | Notes from the official Participant Guide |
| [docs/COMPETITOR_RESEARCH.md](docs/COMPETITOR_RESEARCH.md) | Full competitor + audience research report (2026-11-23) |
| [docs/IDEA_ALTERNATIVES.md](docs/IDEA_ALTERNATIVES.md) | Other ideas considered, and why LoreLedger won |
| [docs/CLAIMTRACE_PERSONAL.md](docs/CLAIMTRACE_PERSONAL.md) | ⚠️ Separate personal project (NOT the hackathon entry — do not build this here) |

## Hard rules (summary — full text in docs/HACKATHON.md)

- **Ember only.** The shipped project's AI functionality runs exclusively on Muse Ember via the Meta Model API. No other AI models at runtime, no fallback provider.
- **$10 hard cap.** Total Meta Model API spend for this project, including all testing, must stay under $10. Going over = disqualification. The app must enforce its own hard stop (~$9) — the billing alert does not stop usage.
- **New work only.** All code in this repo is written during the Nov 23 – Dec 2 build window. Pre-existing fiction manuscripts used as test data are the author's own work and are data, not code.
- **Proof of usage required.** Submission includes a prompt/token trace (usage screenshot, Nov 23 – Dec 2, filtered to Muse Ember).
