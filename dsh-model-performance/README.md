# dsh-model-performance

Cross-session, per-model, and per-turn performance observability plugin for **DeepSeek Harness (DSH)**.

Open **Performance** (`性能分析`) in the left sidebar to inspect TTFT, TPOT, output throughput, turn E2E, token & cache breakdowns, activity trends, and per-model comparisons across all local sessions — without intercepting model traffic or altering session logs.

![Performance overview](assets/screenshot-1.png)

![Config change timeline](assets/screenshot-2.png)

---

## Features (v0.6.1)

- **Key takeaways**: An insight strip at the top of the overview summarises the most important facts for the selected window: TTFT change versus the comparison window, the slowest model by first-token latency, the single slowest request, retry / unfinished / usage-reporting counts, and subagent share.
- **Hero KPI Cards with Period-over-Period Comparison**: Defaults to **Today** (`今日`) and compares **Today / 7d / 30d** against the matching elapsed previous window (e.g. yesterday same period) with directional delta arrows (`↑ / ↓`) and baseline values. Displays total tokens (with stacked cache-read / uncached / output bar), completed requests (with usage-reporting-rate pill), cache hit rate gauge, and average ISL / OSL — with instant floating tooltips on bars, deltas, and badges.
- **Activity & Latency Trend Chart**: Pure-SVG interactive chart supporting **Tokens**, **Requests**, **TTFT**, **TPOT**, **Output rate**, and **Cache hit rate**, automatically bucketed **hourly** (Today), **daily** (7d / 30d), or **weekly** (spans > 60 days) in the browser's local timezone.
- **Token & Execution Time Breakdown**: SVG donut chart (`cacheRead`, `uncachedInput + cacheWrite`, `output`, plus `reasoningTokens` callout when reported) paired with an execution time split bar (**Prefill / TTFT**, **Decode**, **Tool execution**).
- **Activity heatmap**: a 7 × 24 local weekday × hour grid of request starts, with a Requests / Avg TTFT toggle and hover details. Respects the current time range and model filter (use 7d / 30d / all for a meaningful pattern).
- **Data coverage**: per-model usage and TTFT coverage with sample counts, so averages built from a subset of requests are not mistaken for the whole population.
- **Reliability**: a Reliability tab with step completion, retry rate, unfinished/interrupted counts, turn completion, and a per-model reliability table. `completed` means a model step produced a message, not that its answer was correct.
- **Model × reasoning effort**: switch the model comparison between model-only rows and model + reasoning-effort rows to compare settings such as high vs default.
- **Prompt section diffs**: system prompt updates are rebuilt from `source.sections` increments (rather than treating a one-section replacement as a new full prompt); changed sections show added/removed lines, and model names are normalised before comparison.
- **Config change timeline**: fingerprints `request/header` (route, reasoning effort, max tokens, preset, complete tool catalog) and `system/message` (rendered system prompt) from local session logs, then lists what changed. Each change expands into a before/after, equal-length window comparison (TTFT, TPOT, cache hit, ISL, E2E), with sample counts and a small-sample warning. Model names are normalised out of prompt fingerprints so a model switch is not misreported as a prompt change.
- **Analysis tabs**: **Performance & latency** (`P50 / P90 / P95` percentiles with visual P50→P95 spread bars and sample coverage), **Model comparison** (`provider + model` share strip, sorting, and one-click overview filtering), **Slowest requests**, **Projects**, **Prompt size**, **Reliability**, and **Config changes**.
- **Slowest requests**: the 10 slowest completed requests in the window, sorted by total model time (step start to assistant message). Shows session / turn / step, start time, TTFT, model time, output tokens, cache hit, and retries; clicking a row opens that session with its turn expanded.
- **Projects**: groups the current window by session working directory (`cwd`) with session count, requests and share, tokens, cache hit, average TTFT, and average turn E2E.
- **Prompt size**: buckets completed requests with reported prompt tokens into `< 32K`, `32–128K`, `128–256K`, and `≥ 256K`, with request share, average TTFT / TPOT, output rate, and cache hit rate.
- **Sessions Table with Model Tracking & Pagination**: Displays the primary model (plus `+N` badge when a session switched models), folder name, running indicator, subagent badge, tokens, cache hit rate, TTFT, and E2E; supports search (title, directory, or model), model filter, sorting, hiding subagents, and `10 / 20 / 50` rows-per-page pagination.
- **Session Detail Drill-Down**: Per-session KPIs, execution time split, multi-model breakdown card (when a session used multiple models), per-turn metrics (with **Current range / All turns** switch), and expandable per-step table showing the exact model, latency, decode time, tokens, cache hit rate, tool time, and retries for each step.
- **Bilingual & Theme-Native**: Built-in English and Simplified Chinese UI dictionaries (`locale` service) and zero external UI dependencies — styled strictly with DSH's `--dsw-*` CSS variables for seamless light/dark mode support.

---

## Metric Definitions

- **Request**: A completed model step (an `assistant/message` that was not interrupted). Retries inside the step are recorded on that request rather than double-counted.
- **Model attribution**: Determined per step from `request/header` (`header.config.provider`, `header.config.model`, `reasoningEffort`) and `model/selection`. Pre-fork `request/header` / `model/selection` events still seed the active model for child sessions while excluding inherited turns from counts.
- **TTFT**: Step start (`step/start`) to the first streamed token (`assistant/attempt` or `assistant/message`), across retries. Turn-level TTFT starts at `turn/start`.
- **TPOT & Output Speed**: `decodeMs = assistant/message.time - firstTokenTime`. `TPOT = decodeMs / outputTokens` (token-weighted in aggregates); `Output speed = totalOutputTokens / totalDecodeSeconds`.
- **Turn E2E**: `turn/start` → `turn/end` for normally ended turns (`completed` or `max-tokens`). Queue wait before `turn/start` is not logged and is not included.
- **Input Tokens & Cache Hit Rate**: `promptTokens = inputTokens + cacheReadTokens + cacheWriteTokens`. `cacheHitRate = cacheReadTokens / promptTokens`.
- **Usage Reporting & TPOT Coverage**: `usageCoverage = usageRequests / completedRequests` (requests carrying provider-reported usage); `tpotCoverage = tpotCovered / usageRequests`. Only completed requests reporting provider usage enter token totals and ISL/OSL averages.
- **Tool Time**: Union of `tool/call` → `tool/result` intervals within each step so parallel tool calls count once.
- **Window Attribution**: Request metrics use `step/start`; turn E2E uses `turn/start`. Boundary-spanning turns in session detail include only in-window steps and mark turn-level E2E/TTFT as empty when clipped.

---

## Data Source & Privacy

- Registers a host-only, incrementally folded session projection (`perfTurns`, state v2) on DSH's `sessionProjections` service and exposes two authenticated POST routes (`/api/dsh-model-performance/overview` and `/api/dsh-model-performance/session`).
- Derives all statistics strictly from durable local session events (`turn/*`, `step/*`, `request/header`, `model/selection`, `assistant/attempt`, `assistant/message`, `tool/call`, `tool/result`).
- Read-only: never intercepts LLM calls, modifies prompts, appends events, or sends data off the machine.

---

## Installation & Verification

Requires DeepSeek Harness `^0.4.0-rc.1`.

### Install into a DSH profile

From the DSH Plugin Manager, add the plugin's GitHub directory
(`https://github.com/taosyntax/harness-plugins/tree/main/dsh-model-performance`), or
install it from the CLI:

```bash
# Replace `web` with your profile name (e.g. `desktop`)
dsh plugin --profile web add github:taosyntax/harness-plugins#path:/dsh-model-performance
```

For a local checkout, add the `dsh-model-performance` directory as a linked local
plugin in Plugin Manager, or link it into a profile with `dsh plugin add`.

After installing, open **Performance** (`性能分析`) in the left sidebar.

### Run Tests

```bash
node --test test/*.test.js
```

### Project Structure

```text
dsh-model-performance/
├── index.js            # Host Cordis plugin: perfTurns projection & authenticated read routes
├── metrics.js          # Pure projection fold, model tracking, trend bucketing & aggregations
├── client.js           # Web client panel: SVG charts, model comparison, sessions & turn drill-down
├── cordis.patch.yml    # DSH bundle patch entry
├── package.json        # Plugin manifest & DSH capability declarations
├── icon.svg            # Sidebar icon
├── locale/
│   ├── en.json         # Plugin Manager metadata (English)
│   └── zh.json         # Plugin Manager metadata (Simplified Chinese)
└── test/
    └── metrics.test.js # Unit tests for fold, models, fork inheritance, windows & trends
```

---

## Limitations

- Queue wait before `turn/start` and browser render latency are not in session logs, so they are excluded from E2E.
- Providers/adapters that omit `usage` or intermediate stream chunk timestamps leave gaps reflected in `usageCoverage` and `tpotCoverage`.
- Cancelled/interrupted steps are counted separately and excluded from latency percentiles and token totals.
- Both read routes are served only through DSH's authenticated connection (`ctx.connection.fetch`), returning all readable Host sessions without per-session remote-access grant filtering.

---

## Feedback

Found a bug or have an idea? Open an issue at
<https://github.com/taosyntax/harness-plugins/issues> — see the
[contributing guide](../CONTRIBUTING.md) for details.

---

## License

[MIT](LICENSE) © 2026 taosyntax
