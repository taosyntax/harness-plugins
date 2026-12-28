# Changelog

## 0.1.0 — 2026-12-28

- Add the first host-only release of `dsh-decision-guard`.
- Import Markdown decision bullets with source line numbers and stable ids.
- Add local BM25 search over active decisions, with superseded filtering.
- Add `decision_search`, `decision_record`, and `decision_supersede` tools.
- Add the `/decision import | list | search | check | record | supersede` command.
- Add an `agent/pre-step` recall hook that injects at most three relevant
  decisions into the current step and stays silent for unrelated messages.
- Add conservative conflict hints for threshold mismatches and direction
  contradictions.
