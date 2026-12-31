# Changelog

## 0.4.0

- **DSH-native A+B fusion UI redesign**: adopt DSH native `--dsw-alias-*` CSS tokens for light/dark theme harmony and live style updates; replace chunky header buttons with a single sleek segmented ghost pill (`Lead` toggle + live drawer counter); shorten right-drawer tab title to `OpenCode`; add slim KPI telemetry bar, DAG task rail with elapsed duration, pinned amber permission callouts, segmented underline inspector tabs (`Timeline` / `Roles` / `Diff` / `Review`), `oh-my-opencode-slim` agent swarm topology cards, and sticky bottom steer/rework bar.
- **Cross-workspace global monitor (`OverviewBoard`)**: add `/api/dsh-opencode-lead/overview` and global SSE (`/events?scope=all`) powering the left-sidebar monitor with cross-workspace KPIs, workspace/status filter pills, grouped task rails, and unified approval/review controls.
- **Multi-repo workspace auto-discovery & task-level `repoDir`**: automatically discover Git repositories inside multi-repo parent directories (`discoverGitRepos`), let `oc_task_create`/`oc_dispatch` and the GUI task composer target any sub-repository independently, and remove single-workspace Git status from the global Settings page.

## 0.3.1

- **In-conversation right-sidebar drawer** (modeled after `dsh-context`): register an `OpenCode Tasks` tab in DSH's native right sidebar (`sidebarRightTabs`, `sidebar.right.pane.tab`, `sidebar.right.pane.tab.title`, plus `Alt+Cmd/Ctrl+O` shortcut) so users can watch live OpenCode subtasks, roles, tool timelines, permissions, forms, changed files, and acceptance review right alongside their chat without leaving the conversation.
- **Session panel summary card**: register a compact `conversation.session.panel.section` card showing Lead status and prioritized live/pending subtasks; clicking any subtask jumps straight to it in the right drawer.
- **One-click header drawer trigger**: add a live subtask counter button (`Subtasks` / `N running` / `N input`) next to the conversation header Lead toggle to open the right drawer in one click.

## 0.3.0

- **Direct GUI task creation & lifecycle controls**: create and dispatch tasks (`dev` / `verify` / `test` / `ops`) with optional `blockedBy` dependencies directly from the OpenCode Lead board; dispatch/re-dispatch queued or failed tasks, mark `verify` or completed tasks closed, remove individual records, hide/clear closed tasks, and copy a ready-to-use chat starter prompt.
- **Structured review & permission cards**: replace raw JSON dumps in acceptance review with structured gate badges, PR/CI check summaries, Git commits, working-tree cleanliness, and Deepwork progress cards (raw JSON remains available under a collapsible details block).
- **Managed server auth recovery & concurrency lock**: deduplicate concurrent `ensureServer` startups, persist managed random `OPENCODE_PASSWORD` to `0o600` `~/.dsh/opencode-lead/runtime-auth.json` so restarts reconnect seamlessly, and add an on-demand "Copy Web Password" action for OpenCode Web access.
- **Eliminate idle SSE retry noise & mount double-fetching**: only subscribe to OpenCode `/api/event` when live tasks exist or the server is known to be running; stop double SSE/preflight calls on board mount; respect `autoStartServer: false` via `autoStartIfEnabled`; auto-collapse onboarding guide when tasks exist.
- **Open-source hygiene**: remove hardcoded local workspace examples from `client.js`, sync `locale/*.json`, and surface clear errors when dispatching non-`verify` tasks outside a Git repository.

## 0.2.4

- Auto-start the managed OpenCode service when the orchestration panel or settings page opens (existing configuration `autoStartServer` remains honored by the runtime).
- Show clearer workspace diagnostics: distinguish "not a Git repository" from generic missing status, explain how to switch to a Git repository for dev/test tasks, and mark GitHub CLI as optional for local tasks.
- Surface OpenCode service startup errors in the settings status card.
## 0.2.3

- Redesign the OpenCode Lead panel as an onboarding-first interface: visible service status, one-click service start, four-step usage guide, and collapsible help.
- Translate task statuses and key actions into plain Chinese/English labels; make permission/form prompts more explicit.
- Add current role/model display for tasks and move advanced runtime settings behind a collapsed details section.
## 0.2.2

- Fix managed `opencode serve` authentication: when no configured/env password is present, the plugin generates an `OPENCODE_PASSWORD`, passes it to the spawned server, and uses the same password for Basic Auth. This prevents 401 `/api/info` and `/api/event` retry loops.
## 0.2.1

- Fix `oc_wait` with omitted `taskIds` so completed tasks are still reported as `task_finished` instead of `no_active_tasks`.
- Reduce refresh traffic and avoid rewriting `state.json` / broadcasting when no task content changed.
- Stop OpenCode SSE reconnect loop when there are no live tasks and no subscribed GUI client.
- Use `EventSource` in the GUI for live snapshots, with slow polling fallback.
- Add password redaction and preserve/clear-password semantics for settings.
- Detect `.slim/deepwork` files both in git status and tracked/session diff during review.
- Allow connecting to an already-running external OpenCode server without a local binary.
- Reject OpenCode server configuration changes while tasks are active to keep in-flight sessions consistent.
- Clarify `oc_wait` semantics: omitted `taskIds` waits for all currently live tasks.

## 0.2.0

- Direct HTTP runtime (`fetch`) with Basic auth and optional `OPENCODE_PASSWORD`.
- Add `oc_wait`, `oc_task_update`, task timeline/child roles, SSE events and GUI board.
- Add workspace locking, time-based idle settle, per-package LICENSE, and package metadata.
