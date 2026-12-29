# Changelog

## 0.6.1 — 2026-12-29

- Declare compatibility with DeepSeek Harness 0.4.0-rc.1 (`engines.dsh: ^0.4.0-rc.1`), fixing the incompatible-plugin refusal. No runtime code changes.

## 0.6.0 — 2026-12-28

- Add per-model **data coverage**: usage coverage, TTFT coverage, TTFT/TPOT sample counts, and low-coverage highlighting in the model table.
- Add the **Reliability** tab: step completion, retry rate, unfinished/interrupted steps, turn completion, and a per-model reliability table.
- Add **model × reasoning effort** grouping in the model comparison.
- Fix **Config changes** for section-based system prompts: rebuild the prompt from `system/message.source.sections`, avoid false whole-prompt changes caused by a single-section replacement (including model-name-only changes), and show section-level added/removed line diffs.

## 0.5.1 — 2026-12-22

- Fix the “View slowest requests” insight link: it now switches to the Slowest requests tab and scrolls the analysis card into view.

## 0.5.0 — 2026-12-21

- Add the **Config changes** tab: automatically detects model / reasoning / max-token / preset / tool-catalog / system-prompt changes from session headers, `request/header`, and `system/message`.
- Each change expands into a before/after, equal-length window comparison (TTFT, TPOT, cache hit, ISL, E2E) with sample counts and a small-sample warning.
- Add a dedicated `perfConfig` host-only Session projection; existing `perfTurns` state and its cache are untouched.

## 0.4.0 — 2026-12-19

- Add the **Activity heatmap** card: local weekday × hour grid of request starts, with a Requests / Avg TTFT toggle.
- Add the **Prompt size** tab: completed requests bucketed into `< 32K`, `32–128K`, `128–256K`, and `≥ 256K` prompt tokens.
- Add **TPOT** and **Output rate** to the trend chart.
- Add subagent share to the Key takeaways strip (subagent sessions · request share · token share).

## 0.3.0 — 2026-12-18

- Add the **Key takeaways** insight strip: TTFT change vs the comparison window, slowest model, slowest request, retries / unfinished / usage reporting.
- Add the **Slowest requests** tab: top 10 completed requests by model time, with session / turn / step link to the detail view.
- Add the **Projects** tab: session working directory (`cwd`) breakdown with requests, tokens, cache hit, average TTFT and average turn E2E.
- Faster first open: prefilter sessions by the requested time window, read only the `perfTurns` projection instead of all projections, raise scan concurrency from 4 to 8.
- Show the scan timing in the footer (`Read X of Y sessions in …`).
