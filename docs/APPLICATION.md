# Muse Ember Hackathon — application draft

Prepared 2026-11-20. Verified against https://cerebralvalley.ai/e/muse-ember-hackathon

## Key facts
- Virtual, solo only, US developers 18+. Free if selected.
- Applications open Nov 19, rolling review, cap 1,000 — portal can close early once cap met.
- **Application deadline: Nov 25, 2026, 12:00 PM ET (9:00 AM PT) — apply ASAP, rolling is the real deadline.**
- Build window: Nov 23, 9:00 AM ET – Dec 2, 9:00 PM ET (submissions due Dec 2, 9pm ET / 6pm PT)
- Judging Dec 3–6, winners Dec 7. $5,000 prize pool (categories TBA before kickoff).
- Every selected participant: $10 in Meta Model API credits — that is the ENTIRE budget. HARD CAP (per waiver): total Meta Model API spend including experimentation + testing + submitted project may not exceed $10; may not add funds or use additional accounts. A credit card may be required for a holding charge that will be reimbursed.
- All projects run on Muse Ember via Meta Model API — OTHER AI MODELS MAY NOT BE USED; submissions exceeding $10 or using other models are ineligible for prizes. Ember: smallest/most efficient Muse model, built for low-cost coding tasks, tool calls and document summarization. List price ~$0.10 / $0.50 per 1M input/output tokens, 1M context.
- Prizes (per waiver, despite page saying TBA): $5,000 total = Best Frontier Build $2,500 + Scale the Real World $2,500; one submission can win both.
- Judging: Technicality (tie-breaker), Creativity, Demo, Potential (new uses of Ember's coding / tool-calling / agentic capabilities).
- Submission requires: public GitHub repo link, 3-minute demo video, and a prompt/token trace as proof of Ember usage and amount spent — so the cost ledger / trace must be built in from day 1.
- Application form itself is behind Cerebral Valley login (Google / Email) — fields not publicly visible.
- Start point: Muse Ember cookbook https://dev.meta.ai/docs/cookbook/muse-ember — only 2 recipes, both planner/worker: (1) Port Python to Rust (Wonder plans, 16 Ember workers port lexers in parallel, verified token-for-token), (2) Organize photos with subagents (Wonder writes pipeline from one prompt, 16 Ember subagents caption/rename/sort 10,000 photos, 8/request, 512px, minimal reasoning). NOTE: hackathon page says "All in on Muse Ember — every project runs on Muse Ember" — so for the application, frame planning as deterministic code / a single cached Ember prompt, not Wonder calls, to stay all-Ember and under budget.
- Reviewed on 2 criteria only, from the form answers:
  1. Technical skill — skill shown in the AI project you describe (what you built, techniques used). GitHub / LinkedIn / shipped product links help verify, not required.
  2. Project idea — clear, feasible, and fits building with Muse Ember for under $10.

## Recommended idea — Repo Librarian (paste-ready, ~4 sentences)

An entire codebase, documented for dollars. Repo Librarian fans Muse Ember out file-by-file over a large repo — batched requests, minimal reasoning effort, a cached system prompt, and schema-guaranteed structured output — to produce a searchable wiki for the repo: a one-paragraph summary, key exports, dependencies, and risks for every file, plus a deduplicated TODO / dead-code index. A live cost ledger tracks every call against the $10 budget in real time, so the demo ends with a receipt: e.g. 600 files indexed for under $3. It's the job Ember was built for — one expensive judgment made once (what a good file summary looks like), then a high-volume repeated decision made 600 times, cheaply and in parallel.

Why it fits: clear budget story, uses Ember's strengths (summarization + structured output + tool calls), feasible solo in 10 days (OpenAI-compatible API, single pipeline + static wiki UI), useful to any developer inheriting a repo. Builds on Ryan's MintWiki / Tributary work without reusing that code as the submission.

## Alt idea — Inbox Triage at Scale

Same engine, different surface: Ember classifies, deduplicates, summarizes and routes 1,000+ messy items (support tickets, GitHub issues, or notes) in parallel batches, with a human-review queue only for low-confidence items and a live $10 budget ledger. Closer to Anna / IncidentPulse; slightly broader scope than Repo Librarian.

## Draft answer — technical skill (paste-ready)

Senior software engineer / systems architect specializing in distributed systems and agent infrastructure. Shipped work: Anna — an autonomous, MCP-native AI assistant with an Obsidian-vault memory layer that I run 24/7 as my own cognitive co-pilot; Tributary — multi-agent change coordination on Cloudflare Workers + Artifacts, built for Cloudflare's "Build the next GitHub" challenge; IncidentPulse — a deployed incident-command platform (Serverpod/Dart, real-time war rooms, webhook engine); MintWiki — a portable scoped-token wiki (single Go binary + SQLite, live on Cloudflare Workers). I build daily with agentic workflows across TypeScript, Go, Rust, Dart and Python, with a focus on cost-bounded agent design: batching, prompt caching, structured output, and per-call cost accounting.

Links: https://github.com/Mocker · https://www.linkedin.com/in/ryanguthrie/ · https://ryanguthrie.com

## Actual form answers (fields seen 2026-11-20, paste-ready)

**Q1 — What do you want to build? 1–2 sentences (who is it for, what problem does it solve?) — FINAL DECISION 2026-11-20: LoreLedger. ClaimTrace was the runner-up; Ryan decided ClaimTrace gets built as his personal tool either way, and LoreLedger stays on the application.**
ClaimTrace swap-in version (kept for the record / only if a post-acceptance pivot is allowed and Ryan calls it): ClaimTrace is for anyone flooded with AI-generated research and reports they can't trust at face value: using Muse Ember alone, it splits a long report into atomic claims, pairs each claim with its cited sources, and verdicts every pair — supported, unsupported, or contradicted, with the exact quote — producing an auditable ledger for cents. It solves the verification gap: checking a report with a frontier model costs as much as writing it, so almost nobody checks, and hallucinations pass as facts.
LoreLedger is for serial fiction and litRPG authors who can't hold an entire series in their heads: using Muse Ember alone, it extracts a structured fact ledger from every chapter — characters, timelines, places, object states and world rules — then flags continuity contradictions, like a character's eye colour changing or a destroyed item reappearing, each flagged with chapter citations. It solves the continuity errors readers catch instantly but authors and beta readers miss across hundreds of thousands of words — at cents per novel, where a frontier-model pass would cost more than the book earns.

**Q2 — Tell us about an AI project you recently built that showcases your technical skills.**
Anna, an autonomous AI assistant I built and run 24/7 as my own cognitive co-pilot. Anna is MCP-native — any MCP client can connect to her brain via a Cloudflare-hosted portal — with a local-first Obsidian-vault memory layer (project memory, decisions and learned preferences, with superseded facts automatically retired), a scoped-token auth gateway (PRISM: per-task, per-tool, per-path tokens with short TTLs, revocation and deny-by-default egress), and human-in-the-loop approval tiers for consequential actions. Techniques used: multi-agent orchestration and background task queues, tool/function calling over MCP, structured memory retrieval (hybrid lexical + associative search), cost- and rate-bounded agent loops, and staged approvals with a full audit log. Stack: TypeScript / Hono on Cloudflare Workers, Go, KV / R2 / Queues. GitHub: https://github.com/Mocker

**Q3 — Have you used Meta's Muse models and Muse Code before?**
Honest answer: Muse models — yes, daily: I use Muse (powered by Muse Spark) as my personal agent, and I follow / have evaluated Muse Wonder and Muse Ember via the Meta Model API docs and cookbook. Muse Code — not yet logged in: on Nov 18 I built and dry-run-tested a safeguarded Muse Code setup pack for my laptop + remote VM (tmux persistence, capped headless exec wrapper, kill switch), but the two `muse login`s are still pending — this hackathon would be my first hands-on Muse Code build. If the field is a single Yes/No, answer **Yes** for Muse models and add the Muse Code nuance if there's a text box; do NOT claim Muse Code use you haven't done.

## Open decision for Ryan
1. Repo Librarian (recommended) vs Inbox Triage vs your own idea — pick one before submitting, idea clarity is scored.
2. Submit today (Nov 20) — rolling review + 1,000 cap + early-close clause.
