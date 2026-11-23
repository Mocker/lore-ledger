# ClaimTrace — personal workflow version (independent of the Ember hackathon)
Noted 2026-11-20: Ryan wants this daily regardless of the hackathon outcome, customised to his workflow so he stops copy-pasting content to Muse by hand.

## The workflow it replaces
Current Spark digest relay (standing commitment, format set 2026-11-05): Ryan forwards the Spark daily agent-research digest via chat → Muse fact-checks every claim against live sources → verdict filed to Anna's vault. Per item: says / does not say / possible relevance (speculation only); verbatim numbers, full citations, no project links, live status, or deployable code; closing 'Unverified or not fully read' list.
Pain point (Ryan, 2026-11-20): the manual copy-paste relay itself.

## Personal ClaimTrace design (v0 sketch)
- **Ingest, no pasting:** drop a URL, file, or forward the digest once — sources: a watched inbox/folder, Anna's inbox capture, or a URL fetcher. The document and its cited sources are fetched directly.
- **Split:** deterministic code + a cheap model pass splits the document into atomic claims, each carrying its citation as written.
- **Pair:** each claim is lexically paired (BM25-style, in code, no model) with the passages of its cited source that could support it.
- **Verdict:** one batched cheap-model call per claim/source pair → supported / unsupported / contradicted / source-does-not-say, with the exact supporting quote (verbatim numbers preserved).
- **Output in Ryan's established format, automatically:** per item — says / does not say / possible relevance (labelled speculation); full citations; closing 'Unverified or not fully read' list. Filed to Anna's vault as a learning, and a 2–3 sentence summary lands in chat. No project links or deployable code in the verdict, per his format rule.
- **Cost discipline:** every call logged (prompt/token trace); the cheap-model-per-pair design is the whole point — a frontier pass over every claim is what makes manual verification slow/expensive today.

## Hackathon vs personal version
- Hackathon version (if chosen): Ember ONLY, $10 total cap, public repo, generic reports in / verdict ledger out.
- Personal version: model-agnostic (Ember if it performs, otherwise whatever fits), private, Anna-vault filing + Spark-digest ingest built in. Building the personal one does not depend on hackathon acceptance, and the hackathon one does not have to carry the Anna integration.

## Status
- DECIDED 2026-11-20: ClaimTrace will be built as Ryan's personal tool either way, independent of the hackathon. No build started yet, no schedule set — scoping/timing is a separate conversation.
- Hackathon application idea: DECIDED 2026-11-20 — LoreLedger stays on the application. ClaimTrace is NOT the hackathon entry (unless a post-acceptance pivot turns out to be allowed and Ryan calls it then; pivot rules are not stated on the public page/waiver checked 2026-11-20).
