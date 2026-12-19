# Changelog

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
