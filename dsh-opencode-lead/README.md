# dsh-opencode-lead

Model-agnostic **Design & Acceptance Lead** orchestrator plugin for **DeepSeek Harness (DSH)**.

Use **any model configured in DSH** (DeepSeek, Claude, GPT, or AGY via `dsh-agy-link`) to design, decompose task DAGs, and review deliverables, while **OpenCode + oh-my-opencode-slim** executes asynchronously in isolated `git worktree`s — with no manual `opencode serve`, no MCP setup, and no manual `SKILL.md` installation.

## How it works

- **DSH host plugin**: registers native `oc_*` tools, `/lead`, an `agent/pre-step` protocol reminder, and GUI HTTP/SSE routes.
- **Direct OpenCode HTTP runtime**: talks to `opencode serve` via Node `fetch` (no per-poll CLI subprocesses). Optional Basic auth uses `serverPassword` or `OPENCODE_PASSWORD`, and auto-generated managed passwords are persisted (`0600`) in `~/.dsh/opencode-lead/runtime-auth.json` so restarts reconnect seamlessly.
- **Auto-managed server**: detects `opencode` in PATH, nvm, Homebrew and local bin dirs; augments `PATH`/config env when spawning `opencode serve` (important for Electron-launched DSH). Concurrent start requests are deduplicated, and non-loopback hosts require a password before auto-start.
- **Single poller + SSE**: one in-process poller refreshes live tasks; `/api/event` SSE triggers debounced refreshes only while tasks are active or the server is known to be running. Idle completion uses a time-based settle window, not per-call tick counts.
- **Cheap GUI snapshots**: `/state` reads memory/state only; `/preflight` is explicit and TTL-cached. DSH's sidebar/header polling no longer spawns subprocess storms.
- **Concurrency safety**: per-workspace async locks serialize state mutations; atomic writes use random temp names; stale poll results cannot overwrite closed/cancelled tasks.

## Features

- **Model-agnostic Lead**: Works with any DSH model via native tools (`oc_*`), `/lead` command, and `agent/pre-step` protocol injection — or create and dispatch tasks directly from the GUI board.
- **Isolated Execution & Multi-Repo Workspaces**: Automatically discovers single or multiple Git repositories inside a workspace (1–2 levels deep), lets each task target its own `repoDir`, creates/cleans `.slim/worktrees/<task>` + `lead/<task>` branches for `dev`/`test`/`ops` tasks, and keeps `verify` tasks read-only. `.slim/worktrees/` is added to `.git/info/exclude` automatically.
- **Three-surface native DSH UI**:
  - **Session header & right-sidebar drawer (`OpenCode`, `Alt+Cmd/Ctrl+O`)**: unified header toggle switch + drawer trigger pill, compact KPI bar, DAG task rail, pinned amber permission/form approval cards, `oh-my-opencode-slim` role topology, diff stats, live timeline, structured review gates, and sticky steer/rework bar.
  - **Cross-workspace monitor (`OpenCode Monitor`)**: left-sidebar full page aggregating live tasks, active roles, pending approvals, and diff telemetry across all workspaces via `/overview` and `scope=all` SSE.
  - **Global Settings (`Settings → OpenCode Lead`)**: global OpenCode CLI, managed service status, optional `gh` status, and collapsible advanced runtime options.
- **Acceptance & safety**: `oc_review` collects git/Deepwork heartbeat, session diff, optional `gh pr view` CI, and structured acceptance gate cards; active tasks require `interrupt:true` before worktree removal; plugin unload keeps a running server when tasks are still active unless `stopServerOnUnload` is enabled.

## Tools Registered

- `oc_preflight` — Check/auto-start `opencode serve` and verify `git` / `gh` readiness.
- `oc_task_create` — Add a task node (`verify` | `dev` | `test` | `ops`) with optional `blockedBy` DAG edges and `repoDir` (for multi-repo workspaces).
- `oc_task_update` — Update downstream task title/prompt/kind/blockedBy/issueRef/prRef/repoDir (prompt/kind/blockedBy/repoDir only while pending).
- `oc_dispatch` — Dispatch an unblocked task into an isolated `git worktree` + OpenCode session (accepts optional `repoDir` override).
- `oc_status` — Refresh and inspect task states, pending permissions/forms, roles, timeline and diff files.
- `oc_wait` — Blocking zero-LLM-token wait for any live task (`running` / `settling` / `input_required`) to reach a terminal state / `input_required`, or watchdog timeout (default 600s, max 3600s). Omit `taskIds` to wait for all currently live tasks; pending tasks are not observed.
- `oc_input` — Approve/reject permissions (`once` / `always` / `reject`) or answer form questions.
- `oc_reply` — Send targeted rework instructions to an existing OpenCode session (max 2 outer reworks circuit breaker).
- `oc_review` — Inspect git log/status, `.slim/deepwork/progress.md`, OpenCode diff, optional `gh pr view` CI checks and acceptance gates; records `prRef`.
- `oc_cleanup` — Interrupt/abort or close a task and remove its temporary `git worktree` and branch.

## Commands

- `/lead on` — Enable Lead orchestration mode for the current DSH session and ensure `opencode serve` is running.
- `/lead off` — Disable Lead orchestration mode for the current session.
- `/lead status` — Show current workspace task DAG status.
- `/lead doctor` — Run environment preflight diagnostics.
- `/lead abort <taskId>` — Interrupt and mark a task cancelled.

## Configuration

Settings page: **设置 → OpenCode Lead** (or the plugin row). Key options:

| Key | Default | Purpose |
| --- | --- | --- |
| `opencodeBin` | auto-detect | Explicit `opencode` binary path |
| `opencodeConfigDir` | empty | E.g. `~/.config/opencode`; sets `OPENCODE_CONFIG_DIR`/`XDG_CONFIG_HOME` for managed server |
| `serverHost` / `serverPort` | `127.0.0.1` / `4096` | Target OpenCode HTTP server |
| `serverPassword` | empty (fallback `OPENCODE_PASSWORD`) | Basic auth password (`opencode:<password>`) for existing authenticated server |
| `autoStartServer` | `true` | Auto-start managed `opencode serve` on dispatch |
| `defaultAgent` | `orchestrator` | OpenCode agent used for dispatched sessions |
| `defaultDeepwork` | `true` | Prefix `dev` dispatch prompt with `deepwork` skill instruction |
| `pollIntervalMs` | `5000` | Background poller interval |
| `idleSettleMs` | `8000` | Time-based idle settle window before marking a task completed |
| `waitTimeoutSec` | `600` | Default `oc_wait` watchdog timeout |
| `stopServerOnUnload` | `false` | Force-stop managed server on plugin unload even if tasks are active |

## Local Development & Tests

```bash
cd dsh-opencode-lead
npm run check
npm test
```

To test in a local DSH profile (e.g. `desktop` or `web`):

```bash
dsh plugin --profile desktop add /path/to/dsh-plugins/dsh-opencode-lead
```
