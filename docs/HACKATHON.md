# Muse Ember Hackathon — event facts

Source: Cerebral Valley event page + official Participant Guide (read Nov 23, 2026). Organizers: Cerebral Valley Enterprises, Inc. and Meta Platforms, Inc.

## The event
- Virtual, solo-only, free if selected. US legal residents 18+. Cap 1,000 accepted applicants, rolling review.
- **Build window: Nov 23, 2026, 9:00 AM ET – Dec 2, 2026, 9:00 PM ET (6:00 PM PT)** — 10 days.
- Submissions due Dec 2, 9:00 PM ET. Judging Dec 3–6 (async, one round). Winners Dec 7.
- Our entry: **LoreLedger** — application submitted Nov 20, **approved Nov 23**.

## Money
- Every approved participant gets **$10 in Meta Model API credits** — that is the entire project budget.
- Credits are **not automatic**: claim via the Google Form in Participant Guide §07 **by Wed Nov 25, 2026, 12:00 PM ET (9:00 AM PT)**, individually only. Requires a Meta Model API account (developer.meta.com/ai/products/meta-model-api) with a card on file for a refundable holding charge. Credits land in batches ~10 AM / ~3 PM ET after approval.
- **Going over $10 total project spend = disqualification** (FAQ). The Billing-page spend-limit alert only sends an email; it does not stop usage.
- Muse Ember list price: **$0.10 / 1M input tokens, $0.50 / 1M output tokens**, 1M context. Model id `muse-ember-1.0`; API is OpenAI-compatible (`https://api.meta.ai/v1`).

## Prizes (one project can win both)
- **Best Frontier Build: $2,500** — most impressive, technically ambitious or unexpected Ember project.
- **Scale the Real World: $2,500** — solving a real, messy problem at a scale/speed/unit cost that only works because of Ember.

## Problem statements (Guide §01)
1. **Cheap Enough to Run on Everything** — run the same task over thousands of items on real data, solving a problem in your own world. ← LoreLedger's frame.
2. **Beyond Text, Under Budget** — Ember reads text, images, audio, video and PDFs natively; messy input → actions/structured output.

## Judging (Guide §09)
- **Impact 30%** — real-world potential, who benefits, could people actually use it, fit to problem statements.
- **Use of Meta AI Tooling 25%** — creative use beyond basic integration; surprising capabilities.
- **Demo 25%** — working, impressive, holds up live, genuinely good to watch.
- **Technical Depth 20%** — sound, refined engineering, craft.

## Hard rules
- Repo **must be public** at submission.
- **New work only.** Demo must only highlight features/code built during the window; original contributions must be clearly identifiable; failure = immediate disqualification. Do not present an existing project as new work.
- Project's AI functionality must run on **Muse Ember via the Meta Model API only** — other AI models in the submitted project = ineligible/disqualified.
- **Proof of usage**: prompt/token trace with every submission — a screenshot from dev.meta.ai/usage with dates set Nov 23 – Dec 2, filtered to Muse Ember, showing total tokens and spend; or, if built with Muse Code, the `/export` Trajectory JSON.
- Projects to avoid (Guide §06): AI mental health advisor, basic RAG apps, Streamlit apps, image analyzers, "AI for Education" chatbots, AI job screeners, AI nutrition coaches, personality analyzers, medical-advice projects, dashboard-as-main-feature, sports analyzers/coaches. LoreLedger clears all of these — keep the UI a report/ledger document, not a dashboard.

## Submission checklist (due Dec 2, 6:00 PM PT)
Submit at cerebralvalley.ai/e/muse-ember-hackathon/hackathon/submit
- [ ] 3-minute demo video (only hackathon-built features highlighted; pre-existing test fiction clearly identified as data)
- [ ] Public GitHub repository (this repo — flip from private before submitting)
- [ ] Project description
- [ ] Prompt/token trace (usage screenshot as above)

## Resources
- Muse Ember cookbook: https://dev.meta.ai/docs/cookbook/muse-ember (2 recipes, both planner/worker with 16 parallel Ember subagents — note the hackathon's Ember-only rule means no Wonder planner in the submission itself)
- Cookbook repo: https://github.com/meta-models/meta-model-cookbook (`08_muse_ember/`)
- About Muse Ember: https://dev.meta.ai/docs/muse-ember · Quickstart: https://dev.meta.ai/docs/quickstart · Usage: https://dev.meta.ai/usage
- Discord via the Cerebral Valley event page (#intros; ping @Cerebral Valley for help)
