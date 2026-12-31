/**
 * dsh-opencode-lead — Cordis host plugin.
 *
 * Model-agnostic Design & Acceptance Lead orchestrator for DeepSeek Harness:
 * - Auto-detects and auto-starts `opencode serve` (direct HTTP, optional Basic auth).
 * - Exposes `oc_*` native tools (including `oc_wait`) and `/lead` command to any DSH model.
 * - Injects concise Lead orchestration rules on `agent/pre-step` when Lead mode is active.
 * - Maintains a single in-process poller + OpenCode SSE subscription and serves cheap,
 *   memory-backed HTTP/SSE snapshot routes for the DSH GUI.
 */

import path from 'node:path';
import { createOpencodeRuntime } from './opencode-runtime.js';
import {
  DEFAULT_CONFIG,
  MAX_OUTER_REWORKS,
  TASK_KINDS,
  buildLeadProtocolReminder,
  defaultConfigPath,
  getBlockingDependencies,
  loadConfig,
  loadWorkspaceState,
  nextTaskId,
  normalizeConfig,
  sanitizeConfigForClient,
  saveConfig,
  saveWorkspaceState,
  slugify,
} from './store.js';
import { createTracker } from './tracker.js';

export const name = 'opencode-lead';
export const inject = ['tools', 'commands', 'sessionQuery', 'sessionController', 'connection'];

const ROUTE_PREFIX = '/api/dsh-opencode-lead';
const ACTIVE_STATUSES = new Set(['running', 'settling']);
const LIVE_STATUSES = new Set(['running', 'settling', 'input_required']);
const WAIT_DONE_STATUSES = new Set(['input_required', 'completed', 'failed', 'cancelled', 'closed']);
const PREFLIGHT_TTL_MS = 30_000;

function ok(value, status = 200) {
  return Response.json({ ok: true, value }, { status, headers: { 'cache-control': 'no-store' } });
}

function fail(status, code, message) {
  return Response.json({ ok: false, error: { code, message } }, { status, headers: { 'cache-control': 'no-store' } });
}

async function readJsonBody(request) {
  const text = await request.text();
  if (text.trim() === '') return {};
  const parsed = JSON.parse(text);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Request body must be a JSON object');
  }
  return parsed;
}

function textToolResult(value) {
  return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
}

function toolOutputSpec() {
  return {
    schema: { type: 'string' },
    render: (_args, value) => [{ type: 'text', text: String(value) }],
  };
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error('Aborted'));
      return;
    }
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason ?? new Error('Aborted'));
    };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
  });
}

function buildDispatchPrompt({ task, useDeepwork }) {
  const parts = [];
  if (useDeepwork && task.kind === 'dev') {
    parts.push('Please load and follow the `deepwork` skill for this implementation task.');
  }
  parts.push(
    `Task ${task.id} [${task.kind}]: ${task.title}`,
    `Working directory: ${task.directory}`,
    task.branch ? `Branch: ${task.branch}` : null,
    task.issueRef ? `Issue reference: ${task.issueRef}` : null,
    '',
    'Instructions:',
    task.prompt,
    '',
    'Execution discipline:',
    '- Verify assumptions against the codebase first; pause and report if the spec or premise is contradicted.',
    '- Stay within the assigned working directory and scope.',
    '- Circuit breaker: if the same build/test failure occurs twice without progress, stop and summarize the blocker clearly.',
    '- For dev work, deliver a PR/CI-ready branch, regression tests, and real (non-mock) screenshots when UI or cross-layer behavior changes.',
  );
  return parts.filter((line) => line !== null).join('\n');
}

function truncate(text, max = 240) {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim();
  return value.length > max ? `${value.slice(0, max)}...` : value;
}

function summarizeToolInput(input) {
  if (input === undefined || input === null) return '';
  if (typeof input === 'string') return truncate(input, 200);
  if (typeof input !== 'object' || Array.isArray(input)) return truncate(JSON.stringify(input), 200);
  const keys = ['command', 'cmd', 'filePath', 'path', 'file', 'pattern', 'query', 'description', 'url', 'title', 'session_id'];
  const picked = [];
  for (const key of keys) {
    if (input[key] !== undefined && input[key] !== null) picked.push(`${key}=${truncate(input[key], 140)}`);
  }
  if (picked.length > 0) return picked.join(' ');
  return truncate(JSON.stringify(input), 200);
}

function deriveTimeline(rows) {
  const sorted = [...(Array.isArray(rows) ? rows : [])]
    .sort((a, b) => Number(a?.time?.created ?? 0) - Number(b?.time?.created ?? 0));
  const events = [];
  for (const msg of sorted) {
    if (!msg) continue;
    const agent = msg.agent ?? null;
    const at = msg.time?.created ?? null;
    if (!Array.isArray(msg.content)) continue;
    for (const block of msg.content) {
      if (!block || typeof block !== 'object') continue;
      if (block.type === 'text' && typeof block.text === 'string' && block.text.trim() !== '') {
        events.push({
          id: `${msg.id ?? 'msg'}:text:${events.length}`,
          kind: 'text',
          agent,
          at,
          text: truncate(block.text, 600),
        });
      } else if (block.type === 'tool' && block.name) {
        events.push({
          id: block.id || `${msg.id ?? 'msg'}:tool:${events.length}`,
          kind: 'tool',
          agent,
          at,
          name: block.name,
          status: block.state?.status ?? (block.executed ? 'completed' : 'pending'),
          input: summarizeToolInput(block.state?.input),
        });
      }
    }
  }
  return events.slice(-24);
}

function summarizeChildren(sessions) {
  return (Array.isArray(sessions) ? sessions : []).slice(0, 16).map((s) => ({
    id: s.id,
    parentID: s.parentID ?? null,
    agent: s.agent ?? null,
    model: s.model?.id ?? null,
    provider: s.model?.providerID ?? null,
    title: s.title ?? null,
    outcome: s.outcome ?? null,
    updatedAt: s.time?.updated ?? null,
  }));
}

function summarizeDiff(raw) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : [];
  return list.slice(0, 40).map((item) => {
    if (typeof item === 'string') return { path: item };
    return {
      path: item?.path ?? item?.file ?? item?.filename ?? item?.filePath ?? 'unknown',
      status: item?.status ?? null,
      additions: item?.additions ?? item?.added ?? null,
      deletions: item?.deletions ?? item?.deleted ?? null,
    };
  });
}

function summarizeDiffStats(diffFiles) {
  const list = Array.isArray(diffFiles) ? diffFiles : [];
  let additions = 0;
  let deletions = 0;
  for (const item of list) {
    if (Number.isFinite(Number(item?.additions))) additions += Number(item.additions);
    if (Number.isFinite(Number(item?.deletions))) deletions += Number(item.deletions);
  }
  return { files: list.length, additions, deletions };
}

export function apply(ctx, deps = {}) {
  const runtime = deps.runtime ?? createOpencodeRuntime();
  const tracker = deps.tracker ?? createTracker();
  const configPath = deps.configPath ?? defaultConfigPath();

  const cwdByAgent = new Map();
  const knownWorkspaces = new Set();
  const stateCache = new Map();
  const preflightCache = new Map();
  const locks = new Map();
  const refreshInFlight = new Map();
  const injectedReminderKey = new Map();
  const sseClients = new Map();
  const broadcastTimers = new Map();
  const waitWakeups = new Map();
  let currentConfig = null;
  let pollTimer = null;
  let polling = false;
  let disposed = false;
  let eventController = null;
  let eventLoopPromise = null;
  let eventStatus = 'disconnected';
  let eventRefreshTimer = null;
  let serverKnownRunning = false;

  function hasLiveTasks(state) {
    return Object.values(state?.tasks ?? {}).some((task) => task?.sessionId && LIVE_STATUSES.has(task.status));
  }

  function anyLiveTasks() {
    for (const state of stateCache.values()) {
      if (hasLiveTasks(state)) return true;
    }
    return false;
  }

  function shouldKeepEventSubscription() {
    return !disposed && (anyLiveTasks() || (sseClients.size > 0 && serverKnownRunning));
  }

  function wakeWaiters(cwd) {
    const waiters = waitWakeups.get(cwd);
    if (!waiters || waiters.size === 0) return;
    for (const wake of [...waiters]) wake();
  }

  function waitForWorkspaceWake(cwd, ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(signal.reason ?? new Error('Aborted'));
        return;
      }
      let waiters = waitWakeups.get(cwd);
      if (!waiters) {
        waiters = new Set();
        waitWakeups.set(cwd, waiters);
      }
      let done = false;
      const cleanup = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        waiters.delete(onWake);
        if (waiters.size === 0) waitWakeups.delete(cwd);
        if (signal) signal.removeEventListener('abort', onAbort);
      };
      const onWake = () => {
        cleanup();
        resolve();
      };
      const onAbort = () => {
        cleanup();
        reject(signal.reason ?? new Error('Aborted'));
      };
      const timer = setTimeout(onWake, ms);
      timer.unref?.();
      waiters.add(onWake);
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  async function getConfig() {
    if (currentConfig === null) currentConfig = await loadConfig(configPath);
    return currentConfig;
  }

  async function withWorkspaceLock(cwd, fn) {
    const previous = locks.get(cwd) ?? Promise.resolve();
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const tail = previous.then(() => gate);
    locks.set(cwd, tail);
    await previous;
    try {
      return await fn();
    } finally {
      release();
      if (locks.get(cwd) === tail) locks.delete(cwd);
    }
  }

  async function getState(cwd) {
    if (cwd) knownWorkspaces.add(cwd);
    if (stateCache.has(cwd)) return stateCache.get(cwd);
    const state = await loadWorkspaceState(cwd);
    stateCache.set(cwd, state);
    if (hasLiveTasks(state)) void ensureRuntimeLoops();
    return state;
  }

  async function persistState(cwd, state) {
    const saved = await saveWorkspaceState(cwd, state);
    stateCache.set(cwd, saved);
    return saved;
  }

  async function mutateState(cwd, mutator) {
    return withWorkspaceLock(cwd, async () => {
      const state = await getState(cwd);
      const result = await mutator(state);
      await persistState(cwd, state);
      return result;
    });
  }

  async function resolveCwd(agent) {
    const agentId = agent?.id;
    if (typeof agentId !== 'string' || agentId === '') return null;
    if (cwdByAgent.has(agentId)) {
      const cached = cwdByAgent.get(agentId);
      if (cached) knownWorkspaces.add(cached);
      return cached;
    }
    const observation = await ctx.sessionQuery.observeSession(agentId, { projectionMode: 'none' });
    try {
      const cwd = typeof observation?.header?.cwd === 'string' && observation.header.cwd !== ''
        ? observation.header.cwd
        : null;
      if (cwd) {
        cwdByAgent.set(agentId, cwd);
        knownWorkspaces.add(cwd);
      }
      return cwd;
    } finally {
      if (typeof observation?.[Symbol.dispose] === 'function') observation[Symbol.dispose]();
    }
  }

  async function resolveRequestCwd({ cwd = null, sessionId = null, signal } = {}) {
    let resolved = typeof cwd === 'string' && cwd.trim() !== '' ? cwd.trim() : null;
    if (!resolved && sessionId) {
      try {
        resolved = await resolveCwd({ id: sessionId });
      } catch {
        // ignore transient session lookup errors
      }
    }
    if (!resolved && knownWorkspaces.size > 0) resolved = [...knownWorkspaces][0];
    if (!resolved && typeof ctx.sessionController?.list === 'function') {
      try {
        const listed = await ctx.sessionController.list({}, signal);
        const items = Array.isArray(listed?.items) ? listed.items : [];
        for (const item of items) {
          if (!item || item.blank === true || item.formatStatus === 'migration-required') continue;
          if (typeof item.cwd === 'string' && item.cwd.trim() !== '') {
            resolved = item.cwd.trim();
            break;
          }
          if (item.sessionId) {
            try {
              const candidate = await resolveCwd({ id: item.sessionId });
              if (candidate) {
                resolved = candidate;
                break;
              }
            } catch {
              // skip unreadable session and keep scanning
            }
          }
        }
      } catch {
        // Best-effort fallback only
      }
    }
    if (resolved) knownWorkspaces.add(resolved);
    return resolved;
  }

  async function requireCwd(execOrInvocation) {
    const cwd = await resolveCwd(execOrInvocation?.agent);
    if (cwd) return cwd;
    throw new Error('No workspace directory (cwd) is associated with this session.');
  }

  function buildSnapshot(cwd, state, sessionId = null) {
    const preflight = preflightCache.get(cwd)?.value ?? null;
    const tasks = state ? Object.values(state.tasks) : [];
    const taskServerUrl = tasks.find((task) => typeof task.serverUrl === 'string' && task.serverUrl !== '')?.serverUrl ?? null;
    const serverUrl = preflight?.server?.url ?? taskServerUrl;
    return {
      cwd,
      leadActive: Boolean(sessionId && state?.leadSessions?.[sessionId]),
      preflight,
      serverUrl,
      webUrl: serverUrl,
      eventStatus,
      workspaces: [...knownWorkspaces],
      tasks,
      defaultConfig: sanitizeConfigForClient(DEFAULT_CONFIG),
      updatedAt: state?.updatedAt ?? null,
    };
  }

  const OVERVIEW_CHANNEL = '__all__';
  const gitDiscoveryCache = new Map();
  let lastServerSnapshot = null;

  async function discoverWorkspaceGit(cwd, { force = false } = {}) {
    if (!cwd) {
      return { ok: false, mode: 'none', root: null, branch: null, repos: [], error: 'no workspace' };
    }
    const cached = gitDiscoveryCache.get(cwd);
    if (!force && cached && Date.now() - cached.at < PREFLIGHT_TTL_MS) {
      return cached.value;
    }
    let value;
    if (typeof tracker.discoverGitRepos === 'function') {
      value = await tracker.discoverGitRepos(cwd);
    } else {
      const single = await tracker.checkGitRepo(cwd);
      value = single.ok
        ? {
            ok: true,
            mode: 'single',
            root: single.root,
            branch: single.branch,
            repos: [{
              root: single.root,
              branch: single.branch,
              name: path.basename(single.root) || single.root,
              relativePath: '.',
            }],
            error: null,
          }
        : { ok: false, mode: 'none', root: null, branch: null, repos: [], error: single.error };
    }
    gitDiscoveryCache.set(cwd, { at: Date.now(), value });
    return value;
  }

  async function resolveTaskRepoDir(cwd, requestedRepoDir = null) {
    const raw = typeof requestedRepoDir === 'string' ? requestedRepoDir.trim() : '';
    if (raw !== '') {
      const resolvedPath = path.isAbsolute(raw) ? raw : path.resolve(cwd, raw);
      const checked = await tracker.checkGitRepo(resolvedPath);
      if (!checked.ok) {
        throw new Error(`Selected repoDir "${raw}" is not a Git repository.`);
      }
      return {
        root: checked.root,
        branch: checked.branch,
        name: path.basename(checked.root) || checked.root,
        relativePath: path.relative(cwd, checked.root) || '.',
      };
    }
    const git = await discoverWorkspaceGit(cwd, { force: true });
    if (git.repos.length === 1) return git.repos[0];
    if (git.repos.length > 1) {
      const list = git.repos.map((r) => r.relativePath || r.name).join(', ');
      throw new Error(`Multiple Git repositories detected under ${cwd} (${list}). Specify repoDir when creating or dispatching dev/test/ops tasks.`);
    }
    throw new Error(`Workspace ${cwd} contains no Git repository; switch to a Git repository for coding tasks, or create a read-only "verify" task.`);
  }

  async function discoverAllWorkspaces(signal) {
    if (typeof ctx.sessionController?.list === 'function') {
      try {
        const listed = await ctx.sessionController.list({}, signal);
        const items = Array.isArray(listed?.items) ? listed.items : [];
        for (const item of items) {
          if (!item || item.blank === true || item.formatStatus === 'migration-required') continue;
          if (typeof item.cwd === 'string' && item.cwd.trim() !== '') {
            knownWorkspaces.add(item.cwd.trim());
            continue;
          }
          if (item.sessionId) {
            try {
              await resolveCwd({ id: item.sessionId });
            } catch {
              // Skip unreadable/corrupted sessions so other workspaces are still discovered
            }
          }
        }
      } catch {
        // Best-effort discovery only
      }
    }
    return [...knownWorkspaces];
  }

  async function buildOverview({ signal, includeGit = true } = {}) {
    const cwds = await discoverAllWorkspaces(signal);
    const workspaceEntries = await Promise.all(cwds.map(async (cwd) => {
      const state = await getState(cwd);
      const pre = preflightCache.get(cwd)?.value ?? null;
      const git = pre?.git ?? (includeGit ? await discoverWorkspaceGit(cwd) : null);
      const tasks = Object.values(state.tasks);
      return {
        cwd,
        name: path.basename(cwd) || cwd,
        git,
        updatedAt: state.updatedAt ?? null,
        tasks,
      };
    }));

    const summary = {
      totalWorkspaces: workspaceEntries.length,
      totalTasks: 0,
      activeTasks: 0,
      waitingInput: 0,
      pendingTasks: 0,
      completedTasks: 0,
      failedTasks: 0,
      closedTasks: 0,
      activeAgents: 0,
      diffFiles: 0,
      diffAdditions: 0,
      diffDeletions: 0,
    };

    for (const ws of workspaceEntries) {
      for (const task of ws.tasks) {
        summary.totalTasks += 1;
        if (task.status === 'running' || task.status === 'settling') {
          summary.activeTasks += 1;
          summary.activeAgents += Math.max(1, (task.children?.filter((c) => !c.outcome).length ?? 0));
        } else if (task.status === 'input_required') {
          summary.waitingInput += 1;
        } else if (task.status === 'pending') {
          summary.pendingTasks += 1;
        } else if (task.status === 'completed') {
          summary.completedTasks += 1;
        } else if (task.status === 'failed') {
          summary.failedTasks += 1;
        } else if (task.status === 'closed' || task.status === 'cancelled') {
          summary.closedTasks += 1;
        }
        if (task.status !== 'closed' && task.status !== 'cancelled') {
          const stats = task.diffSummary ?? summarizeDiffStats(task.diffFiles);
          summary.diffFiles += stats.files;
          summary.diffAdditions += stats.additions;
          summary.diffDeletions += stats.deletions;
        }
      }
    }

    const config = await getConfig();
    const server = lastServerSnapshot ?? {
      running: serverKnownRunning,
      managed: false,
      url: `http://${config.serverHost}:${config.serverPort}`,
      error: null,
      info: null,
    };

    return {
      workspaces: workspaceEntries,
      summary,
      server,
      webUrl: server?.url ?? null,
      eventStatus,
      updatedAt: Date.now(),
    };
  }

  async function broadcastOverview() {
    const clients = sseClients.get(OVERVIEW_CHANNEL);
    if (!clients || clients.size === 0) return;
    const overview = await buildOverview({ includeGit: true });
    const encoder = new TextEncoder();
    const payload = `event: overview\ndata: ${JSON.stringify(overview)}\n\n`;
    for (const client of [...clients]) {
      try {
        client.controller.enqueue(encoder.encode(payload));
      } catch {
        clients.delete(client);
        clearInterval(client.heartbeat);
      }
    }
    if (clients.size === 0) {
      sseClients.delete(OVERVIEW_CHANNEL);
      if (!shouldKeepEventSubscription()) eventController?.abort();
    }
  }

  async function broadcastWorkspace(cwd) {
    const clients = sseClients.get(cwd);
    if (clients && clients.size > 0) {
      const state = await getState(cwd);
      const encoder = new TextEncoder();
      for (const client of [...clients]) {
        try {
          const payload = `event: snapshot\ndata: ${JSON.stringify(buildSnapshot(cwd, state, client.sessionId))}\n\n`;
          client.controller.enqueue(encoder.encode(payload));
        } catch {
          clients.delete(client);
          clearInterval(client.heartbeat);
        }
      }
      if (clients.size === 0) {
        sseClients.delete(cwd);
        if (!shouldKeepEventSubscription()) eventController?.abort();
      }
    }
    if (sseClients.has(OVERVIEW_CHANNEL)) {
      await broadcastOverview();
    }
  }

  function scheduleBroadcast(cwd) {
    if (!cwd) return;
    if (broadcastTimers.has(cwd)) return;
    const timer = setTimeout(() => {
      broadcastTimers.delete(cwd);
      void broadcastWorkspace(cwd);
    }, 120);
    timer.unref?.();
    broadcastTimers.set(cwd, timer);
  }

  function scheduleEventRefresh() {
    if (disposed || eventRefreshTimer !== null) return;
    eventRefreshTimer = setTimeout(() => {
      eventRefreshTimer = null;
      void refreshAllWorkspaces().then(() => {
        for (const cwd of knownWorkspaces) {
          wakeWaiters(cwd);
          scheduleBroadcast(cwd);
        }
      });
    }, 350);
    eventRefreshTimer.unref?.();
  }

  async function runPreflight({ cwd, ensureServer = false, force = false }) {
    const cached = cwd ? preflightCache.get(cwd) : null;
    if (!force && !ensureServer && cached && Date.now() - cached.at < PREFLIGHT_TTL_MS) {
      return cached.value;
    }

    const config = await getConfig();
    let bin = await runtime.findBinary(config.opencodeBin);
    let server = { running: false, managed: false, url: `http://${config.serverHost}:${config.serverPort}`, error: null };
    if (ensureServer) {
      const srv = await runtime.ensureServer(config);
      if (srv.binary && !bin.ok) bin = srv.binary;
      server = {
        running: srv.running,
        managed: srv.managed,
        url: srv.url ?? server.url,
        error: srv.error ?? null,
        info: srv.info ?? null,
      };
      serverKnownRunning = Boolean(srv.running);
      if (srv.running && shouldKeepEventSubscription()) void ensureEventSubscription();
      else if (!srv.running && !anyLiveTasks()) eventController?.abort();
    } else {
      const probe = await runtime.probeServer(config);
      server = {
        running: probe.running,
        managed: false,
        url: server.url,
        error: probe.error ?? null,
        info: probe.info ?? null,
      };
      serverKnownRunning = Boolean(probe.running);
      if (probe.running && shouldKeepEventSubscription()) void ensureEventSubscription();
      else if (!probe.running && !anyLiveTasks()) eventController?.abort();
    }

    const [git, gh] = cwd
      ? await Promise.all([discoverWorkspaceGit(cwd, { force }), tracker.checkGhAuth(cwd)])
      : [{ ok: false, mode: 'none', root: null, branch: null, repos: [], error: 'no workspace' }, { ok: false, available: false, authenticated: false, error: 'no workspace' }];

    const prevServerRunning = lastServerSnapshot?.running ?? null;
    lastServerSnapshot = server;
    const value = {
      config: sanitizeConfigForClient(config),
      binary: bin,
      server,
      git,
      gh,
      checkedAt: Date.now(),
    };
    if (cwd) preflightCache.set(cwd, { at: Date.now(), value });
    if (prevServerRunning !== server.running && sseClients.has(OVERVIEW_CHANNEL)) {
      void broadcastOverview();
    }
    return value;
  }

  const lastDetailsAt = new Map();

  function taskContentFingerprint(task) {
    return JSON.stringify({
      status: task.status ?? null,
      outcome: task.outcome ?? null,
      error: task.error ?? null,
      lastAssistantPreview: task.lastAssistantPreview ?? null,
      pendingPermissions: task.pendingPermissions ?? [],
      pendingForms: task.pendingForms ?? [],
      agent: task.agent ?? null,
      model: task.model ?? null,
      timeline: task.timeline ?? [],
      children: task.children ?? [],
      diffFiles: task.diffFiles ?? [],
      lastPollError: task.lastPollError ?? null,
    });
  }

  async function inspectTaskDetails(config, task, activeMap, { forceDetails = false } = {}) {
    const inspected = await runtime.inspectSession(config, {
      sessionId: task.sessionId,
      directory: task.directory,
      settleMs: config.idleSettleMs,
      activeMap,
    });
    const statusChanged = inspected.status !== task.status;
    const prevDetailAt = lastDetailsAt.get(task.sessionId) ?? 0;
    const detailIntervalMs = Math.max(config.pollIntervalMs, 5000);
    const shouldFetchDetails = forceDetails
      || statusChanged
      || WAIT_DONE_STATUSES.has(inspected.status)
      || (Date.now() - prevDetailAt >= detailIntervalMs);

    const patch = {
      status: inspected.status,
      outcome: inspected.outcome ?? null,
      error: inspected.error ?? null,
      lastAssistantPreview: inspected.lastAssistantPreview ?? task.lastAssistantPreview ?? null,
      pendingPermissions: inspected.permissions ?? [],
      pendingForms: inspected.forms ?? [],
      agent: inspected.agent ?? task.agent ?? null,
      model: inspected.model ?? task.model ?? null,
      lastPollError: null,
    };
    if (statusChanged && (inspected.status === 'completed' || inspected.status === 'failed' || inspected.status === 'cancelled')) {
      patch.finishedAt = Date.now();
    }

    if (shouldFetchDetails) {
      const directory = task.directory;
      const [messages, children, diff, heartbeat] = await Promise.all([
        runtime.getSessionMessages(config, { sessionId: task.sessionId, directory, limit: 24, order: 'desc' }).catch(() => []),
        runtime.listSessions(config, { directory, parentID: task.sessionId, limit: 20, order: 'desc' }).catch(() => []),
        runtime.getSessionDiff(config, { sessionId: task.sessionId, directory }).catch(() => null),
        directory && typeof tracker.getHeartbeat === 'function'
          ? tracker.getHeartbeat(directory).catch(() => null)
          : Promise.resolve(null),
      ]);
      lastDetailsAt.set(task.sessionId, Date.now());
      patch.timeline = deriveTimeline(messages);
      patch.children = summarizeChildren(children);
      patch.diffFiles = summarizeDiff(diff);
      patch.diffSummary = summarizeDiffStats(patch.diffFiles);
      if (heartbeat?.deepworkProgress) {
        patch.deepworkProgress = heartbeat.deepworkProgress;
      }
    }
    return patch;
  }

  async function refreshWorkspaceTasks(cwd, { taskIds = null, forceDetails = false } = {}) {
    if (!cwd) return null;
    if (refreshInFlight.has(cwd)) return refreshInFlight.get(cwd);

    const promise = (async () => {
      const config = await getConfig();
      const state = await getState(cwd);
      const targets = Object.values(state.tasks).filter((task) => (
        task.sessionId
        && LIVE_STATUSES.has(task.status)
        && (!Array.isArray(taskIds) || taskIds.includes(task.id))
      ));
      if (targets.length === 0) return state;

      let activeMap = {};
      try {
        activeMap = await runtime.getActiveMap(config);
      } catch {
        // inspectSession will still work via session clocks; errors are reported per task.
      }

      const patches = [];
      for (const task of targets) {
        try {
          const patch = await inspectTaskDetails(config, task, activeMap, { forceDetails });
          patches.push({ id: task.id, sessionId: task.sessionId, patch });
        } catch (error) {
          patches.push({
            id: task.id,
            sessionId: task.sessionId,
            patch: { lastPollError: error instanceof Error ? error.message : String(error), lastPollAt: Date.now() },
          });
        }
      }

      let changed = false;
      const updated = await withWorkspaceLock(cwd, async () => {
        const current = await getState(cwd);
        for (const item of patches) {
          const task = current.tasks[item.id];
          if (!task || task.sessionId !== item.sessionId) continue;
          if (task.status === 'closed' || task.status === 'cancelled') continue;
          const nextTask = { ...task, ...item.patch };
          if (taskContentFingerprint(task) === taskContentFingerprint(nextTask)
            && (item.patch.lastPollError ?? null) === (task.lastPollError ?? null)) {
            continue;
          }
          current.tasks[item.id] = {
            ...nextTask,
            updatedAt: Date.now(),
          };
          changed = true;
        }
        if (changed) return persistState(cwd, current);
        return current;
      });
      if (changed) {
        wakeWaiters(cwd);
        scheduleBroadcast(cwd);
      }
      return updated;
    })();

    refreshInFlight.set(cwd, promise);
    try {
      return await promise;
    } finally {
      if (refreshInFlight.get(cwd) === promise) refreshInFlight.delete(cwd);
    }
  }

  async function refreshAllWorkspaces() {
    for (const cwd of knownWorkspaces) {
      try {
        await refreshWorkspaceTasks(cwd);
      } catch (error) {
        ctx.logger?.warn?.(`dsh-opencode-lead: refresh failed for ${cwd}:`, error);
      }
    }
  }

  async function runPollTick() {
    if (polling || disposed) return;
    polling = true;
    try {
      await refreshAllWorkspaces();
      if (!anyLiveTasks()) {
        stopPoller();
        if (!shouldKeepEventSubscription()) eventController?.abort();
      }
    } finally {
      polling = false;
    }
  }

  function stopPoller() {
    if (pollTimer !== null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  async function ensurePoller() {
    if (pollTimer !== null || disposed) return;
    const config = await getConfig();
    pollTimer = setInterval(() => { void runPollTick(); }, config.pollIntervalMs);
    pollTimer.unref?.();
  }

  async function ensureEventSubscription() {
    if (eventLoopPromise !== null || !shouldKeepEventSubscription()) return;
    eventLoopPromise = (async () => {
      let retryDelayMs = 3000;
      try {
        while (shouldKeepEventSubscription()) {
          const config = await getConfig();
          const controller = new AbortController();
          eventController = controller;
          try {
            eventStatus = 'connecting';
            await runtime.subscribeEvents(config, {
              signal: controller.signal,
              onEvent: () => scheduleEventRefresh(),
              onStatus: (status) => {
                eventStatus = status;
                if (status === 'connected') {
                  serverKnownRunning = true;
                  retryDelayMs = 3000;
                }
                for (const cwd of knownWorkspaces) scheduleBroadcast(cwd);
              },
            });
          } catch (error) {
            if (!disposed && !controller.signal.aborted) {
              eventStatus = 'error';
              for (const cwd of knownWorkspaces) scheduleBroadcast(cwd);
              ctx.logger?.debug?.('dsh-opencode-lead: event stream disconnected:', error);
              if (!anyLiveTasks()) {
                serverKnownRunning = false;
                break;
              }
            }
          } finally {
            eventController = null;
          }
          if (!shouldKeepEventSubscription()) break;
          await sleep(retryDelayMs);
          retryDelayMs = Math.min(retryDelayMs * 2, 10_000);
        }
      } finally {
        eventStatus = 'disconnected';
        eventLoopPromise = null;
      }
    })();
  }

  async function ensureRuntimeLoops() {
    await ensurePoller();
    void ensureEventSubscription();
  }

  async function createTask(cwd, args) {
    const kind = String(args?.kind ?? 'dev').toLowerCase();
    if (!TASK_KINDS.has(kind)) {
      throw new Error(`Invalid task kind "${kind}". Expected one of: verify, dev, test, ops.`);
    }
    const title = String(args?.title ?? '').trim();
    if (!title) throw new Error('title is required');
    const prompt = String(args?.prompt ?? '').trim();
    if (!prompt) throw new Error('prompt is required');

    return mutateState(cwd, (state) => {
      const id = nextTaskId(state);
      const blockedBy = Array.isArray(args?.blockedBy)
        ? args.blockedBy.map((item) => String(item).trim()).filter(Boolean)
        : [];
      const now = Date.now();
      const rawRepoDir = typeof args?.repoDir === 'string' && args.repoDir.trim() !== ''
        ? (path.isAbsolute(args.repoDir.trim()) ? args.repoDir.trim() : path.resolve(cwd, args.repoDir.trim()))
        : null;
      const task = {
        id,
        kind,
        title,
        slug: slugify(args?.slug || title),
        prompt,
        blockedBy,
        issueRef: typeof args?.issueRef === 'string' && args.issueRef.trim() !== '' ? args.issueRef.trim() : null,
        prRef: null,
        status: 'pending',
        repoDir: rawRepoDir,
        repoName: rawRepoDir ? path.basename(rawRepoDir) : null,
        directory: null,
        branch: null,
        sessionId: null,
        messageId: null,
        reworkCount: 0,
        pendingPermissions: [],
        pendingForms: [],
        lastAssistantPreview: null,
        timeline: [],
        children: [],
        diffFiles: [],
        diffSummary: { files: 0, additions: 0, deletions: 0 },
        deepworkProgress: null,
        agent: null,
        model: null,
        lastPollError: null,
        dispatchedAt: null,
        finishedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      state.tasks[id] = task;
      return { task, blockers: getBlockingDependencies(state, task) };
    }).then((result) => {
      scheduleBroadcast(cwd);
      return result;
    });
  }

  async function updateTask(cwd, args) {
    const taskId = String(args?.taskId ?? '').trim();
    if (!taskId) throw new Error('taskId is required');
    return mutateState(cwd, (state) => {
      const task = state.tasks[taskId];
      if (!task) throw new Error(`Task not found: ${taskId}`);
      const activeOrWaiting = LIVE_STATUSES.has(task.status);
      if (args?.prompt !== undefined || args?.blockedBy !== undefined || args?.kind !== undefined || args?.repoDir !== undefined) {
        if (task.status !== 'pending') {
          throw new Error(`Task ${taskId} is ${task.status}; prompt/blockedBy/kind/repoDir can only be edited while pending.`);
        }
      }
      const next = { ...task };
      if (args?.title !== undefined) {
        const title = String(args.title).trim();
        if (!title) throw new Error('title must not be empty');
        next.title = title;
      }
      if (args?.prompt !== undefined) {
        const prompt = String(args.prompt).trim();
        if (!prompt) throw new Error('prompt must not be empty');
        next.prompt = prompt;
      }
      if (args?.kind !== undefined) {
        const kind = String(args.kind).toLowerCase();
        if (!TASK_KINDS.has(kind)) throw new Error(`Invalid task kind "${kind}".`);
        next.kind = kind;
      }
      if (args?.blockedBy !== undefined) {
        if (!Array.isArray(args.blockedBy)) throw new Error('blockedBy must be an array of task ids');
        next.blockedBy = args.blockedBy.map((item) => String(item).trim()).filter(Boolean);
      }
      if (args?.prRef !== undefined) {
        next.prRef = args.prRef === null ? null : String(args.prRef).trim() || null;
      }
      if (args?.issueRef !== undefined) {
        next.issueRef = args.issueRef === null ? null : String(args.issueRef).trim() || null;
      }
      if (args?.repoDir !== undefined) {
        const raw = args.repoDir === null ? '' : String(args.repoDir).trim();
        next.repoDir = raw ? (path.isAbsolute(raw) ? raw : path.resolve(cwd, raw)) : null;
        next.repoName = next.repoDir ? path.basename(next.repoDir) : null;
      }
      if (activeOrWaiting && args?.prRef === undefined && args?.title === undefined && args?.issueRef === undefined) {
        throw new Error(`Task ${taskId} is ${task.status}; only title/prRef/issueRef can be updated while active.`);
      }
      next.updatedAt = Date.now();
      state.tasks[taskId] = next;
      return { task: next, blockers: getBlockingDependencies(state, next) };
    }).then((result) => {
      scheduleBroadcast(cwd);
      return result;
    });
  }

  async function dispatchTask(cwd, args) {
    const taskId = String(args?.taskId ?? '').trim();
    if (!taskId) throw new Error('taskId is required');
    knownWorkspaces.add(cwd);
    const config = await getConfig();

    let updated;
    let createdWorktree = false;
    updated = await withWorkspaceLock(cwd, async () => {
      const state = await getState(cwd);
      const task = state.tasks[taskId];
      if (!task) throw new Error(`Task not found: ${taskId}`);
      if (ACTIVE_STATUSES.has(task.status) || task.status === 'input_required') {
        throw new Error(`Task ${taskId} is already ${task.status} (session ${task.sessionId}).`);
      }

      const blockers = getBlockingDependencies(state, task);
      if (blockers.length > 0 && args?.ignoreBlockers !== true) {
        throw new Error(`Task ${taskId} is blocked by: ${blockers.map((b) => `${b.id}(${b.status})`).join(', ')}`);
      }

      let directory = task.directory;
      let branch = task.branch;
      let repoDir = task.repoDir ?? null;
      let repoName = task.repoName ?? null;
      if (!directory || task.worktreeRemoved) {
        if (task.kind === 'verify') {
          if (args?.repoDir || task.repoDir) {
            const raw = String(args?.repoDir ?? task.repoDir).trim();
            directory = path.isAbsolute(raw) ? raw : path.resolve(cwd, raw);
            repoDir = directory;
            repoName = path.basename(directory);
          } else {
            directory = cwd;
          }
          branch = null;
        } else {
          const targetRepo = await resolveTaskRepoDir(cwd, args?.repoDir ?? task.repoDir);
          repoDir = targetRepo.root;
          repoName = targetRepo.name;
          const wt = await tracker.createWorktree({
            repoDir: targetRepo.root,
            slug: `${task.id.toLowerCase()}-${task.slug}`,
          });
          directory = wt.worktreeDir;
          branch = wt.branch;
          createdWorktree = true;
        }
        state.tasks[taskId] = { ...task, directory, branch, repoDir, repoName, worktreeRemoved: false, updatedAt: Date.now() };
        await persistState(cwd, state);
      }

      const useDeepwork = typeof args?.deepwork === 'boolean' ? args.deepwork : config.defaultDeepwork;
      const fullPrompt = buildDispatchPrompt({
        task: { ...task, directory, branch },
        useDeepwork,
      });

      let dispatched;
      try {
        dispatched = await runtime.createAndPrompt(config, {
          directory,
          title: `${task.id} ${task.title}`,
          agent: typeof args?.agent === 'string' && args.agent.trim() !== '' ? args.agent.trim() : config.defaultAgent,
          prompt: fullPrompt,
        });
      } catch (error) {
        state.tasks[taskId] = {
          ...state.tasks[taskId],
          lastError: error instanceof Error ? error.message : String(error),
          updatedAt: Date.now(),
        };
        await persistState(cwd, state);
        throw error;
      }

      const next = {
        ...state.tasks[taskId],
        directory,
        branch,
        repoDir,
        repoName,
        sessionId: dispatched.sessionId,
        messageId: dispatched.messageId,
        status: 'running',
        pendingPermissions: [],
        pendingForms: [],
        timeline: [],
        children: [],
        diffFiles: [],
        diffSummary: { files: 0, additions: 0, deletions: 0 },
        error: null,
        lastPollError: null,
        serverUrl: dispatched.serverUrl ?? null,
        dispatchedAt: Date.now(),
        finishedAt: null,
        updatedAt: Date.now(),
      };
      state.tasks[taskId] = next;
      await persistState(cwd, state);
      return next;
    });

    serverKnownRunning = true;
    await ensureRuntimeLoops();
    scheduleBroadcast(cwd);
    return { ...updated, createdWorktree };
  }

  async function refreshTaskStatuses(cwd, taskId = null) {
    knownWorkspaces.add(cwd);
    if (taskId) {
      const state = await getState(cwd);
      if (!state.tasks[taskId]) throw new Error(`Task not found: ${taskId}`);
    }
    const state = await refreshWorkspaceTasks(cwd, { taskIds: taskId ? [taskId] : null, forceDetails: true });
    if (hasLiveTasks(state)) await ensureRuntimeLoops();
    return state;
  }

  async function resolveInput(cwd, args) {
    const taskId = String(args?.taskId ?? '').trim();
    if (!taskId) throw new Error('taskId is required');
    const config = await getConfig();

    const updated = await withWorkspaceLock(cwd, async () => {
      const state = await getState(cwd);
      const task = state.tasks[taskId];
      if (!task || !task.sessionId) throw new Error(`Task ${taskId} has no active OpenCode session.`);

      const kind = String(args?.kind ?? '').toLowerCase();
      if (kind === 'permission') {
        const requestId = String(args?.requestId ?? task.pendingPermissions?.[0]?.id ?? '').trim();
        const decision = String(args?.decision ?? '').trim();
        if (!requestId) throw new Error('No pending permission requestId found.');
        if (!['once', 'always', 'reject'].includes(decision)) {
          throw new Error('decision must be one of: once, always, reject');
        }
        await runtime.replyPermission(config, {
          sessionId: task.sessionId,
          requestId,
          decision,
          message: typeof args?.message === 'string' ? args.message : undefined,
          directory: task.directory,
        });
      } else if (kind === 'form') {
        const formId = String(args?.formId ?? task.pendingForms?.[0]?.id ?? '').trim();
        if (!formId) throw new Error('No pending formId found.');
        if (!args?.answer || typeof args.answer !== 'object' || Array.isArray(args.answer)) {
          throw new Error('answer must be an object mapping form field keys to answers.');
        }
        await runtime.replyForm(config, {
          sessionId: task.sessionId,
          formId,
          answer: args.answer,
          directory: task.directory,
        });
      } else {
        throw new Error('kind must be "permission" or "form"');
      }

      const next = {
        ...task,
        status: 'running',
        pendingPermissions: [],
        pendingForms: [],
        updatedAt: Date.now(),
      };
      state.tasks[taskId] = next;
      await persistState(cwd, state);
      return next;
    });

    await ensureRuntimeLoops();
    scheduleBroadcast(cwd);
    return updated;
  }

  async function replyRework(cwd, args) {
    const taskId = String(args?.taskId ?? '').trim();
    const feedback = String(args?.feedback ?? '').trim();
    if (!taskId || !feedback) throw new Error('taskId and feedback are required.');
    const config = await getConfig();

    const updated = await withWorkspaceLock(cwd, async () => {
      const state = await getState(cwd);
      const task = state.tasks[taskId];
      if (!task || !task.sessionId) throw new Error(`Task ${taskId} has no OpenCode session.`);
      if ((task.reworkCount ?? 0) >= MAX_OUTER_REWORKS && args?.force !== true) {
        throw new Error(`Circuit breaker: task ${taskId} reached max ${MAX_OUTER_REWORKS} outer reworks. Escalate to user.`);
      }

      await runtime.sendReply(config, {
        sessionId: task.sessionId,
        directory: task.directory,
        text: `Targeted rework request from Design & Acceptance Lead:\n\n${feedback}`,
      });

      const next = {
        ...task,
        status: 'running',
        reworkCount: (task.reworkCount ?? 0) + 1,
        updatedAt: Date.now(),
      };
      state.tasks[taskId] = next;
      await persistState(cwd, state);
      return next;
    });

    await ensureRuntimeLoops();
    scheduleBroadcast(cwd);
    return updated;
  }

  async function steerTask(cwd, args) {
    const taskId = String(args?.taskId ?? '').trim();
    const text = String(args?.text ?? '').trim();
    if (!taskId || !text) throw new Error('taskId and text are required.');
    const config = await getConfig();

    const updated = await withWorkspaceLock(cwd, async () => {
      const state = await getState(cwd);
      const task = state.tasks[taskId];
      if (!task || !task.sessionId) throw new Error(`Task ${taskId} has no OpenCode session.`);
      await runtime.sendReply(config, {
        sessionId: task.sessionId,
        directory: task.directory,
        text,
        delivery: 'steer',
      });
      const next = { ...task, status: 'running', updatedAt: Date.now() };
      state.tasks[taskId] = next;
      await persistState(cwd, state);
      return next;
    });

    await ensureRuntimeLoops();
    scheduleBroadcast(cwd);
    return updated;
  }

  async function waitForTasks(cwd, args = {}, signal) {
    const config = await getConfig();
    const timeoutSec = Number.isFinite(Number(args.timeoutSec)) && Number(args.timeoutSec) > 0
      ? Math.min(Math.trunc(Number(args.timeoutSec)), 3600)
      : config.waitTimeoutSec;
    const requestedIds = Array.isArray(args.taskIds)
      ? args.taskIds.map((item) => String(item).trim()).filter(Boolean)
      : null;
    const startedAt = Date.now();
    const deadline = startedAt + timeoutSec * 1000;

    let watchedIds = requestedIds;
    const initialState = await getState(cwd);
    if (watchedIds) {
      for (const id of watchedIds) {
        if (!initialState.tasks[id]) throw new Error(`Task not found: ${id}`);
      }
    } else {
      watchedIds = Object.values(initialState.tasks)
        .filter((task) => task.sessionId && LIVE_STATUSES.has(task.status))
        .map((task) => task.id);
      if (watchedIds.length === 0) {
        return {
          event: 'no_active_tasks',
          elapsedSec: 0,
          tasks: Object.values(initialState.tasks),
        };
      }
    }

    await ensureRuntimeLoops();

    for (;;) {
      await refreshWorkspaceTasks(cwd, { taskIds: watchedIds });
      const state = await getState(cwd);
      const targets = watchedIds.map((id) => state.tasks[id]).filter(Boolean);

      const triggered = targets.filter((task) => WAIT_DONE_STATUSES.has(task.status));
      if (triggered.length > 0) {
        const hasInput = triggered.some((task) => task.status === 'input_required');
        return {
          event: hasInput ? 'input_required' : 'task_finished',
          elapsedSec: Math.round((Date.now() - startedAt) / 1000),
          triggered: triggered.map((task) => ({ id: task.id, status: task.status, title: task.title })),
          tasks: targets,
        };
      }

      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        return {
          event: 'watchdog_timeout',
          elapsedSec: Math.round((Date.now() - startedAt) / 1000),
          timeoutSec,
          tasks: targets,
        };
      }
      try {
        await waitForWorkspaceWake(cwd, Math.min(config.pollIntervalMs, remaining), signal);
      } catch {
        return {
          event: 'cancelled',
          elapsedSec: Math.round((Date.now() - startedAt) / 1000),
          tasks: targets,
        };
      }
    }
  }

  async function reviewTask(cwd, args) {
    const taskId = String(args?.taskId ?? '').trim();
    if (!taskId) throw new Error('taskId is required');
    const state = await getState(cwd);
    const task = state.tasks[taskId];
    if (!task) throw new Error(`Task not found: ${taskId}`);

    const config = await getConfig();
    const targetDir = task.directory || cwd;
    const prRef = args?.pr || task.prRef;
    const [heartbeat, diff, pr] = await Promise.all([
      tracker.getHeartbeat(targetDir),
      task.sessionId
        ? runtime.getSessionDiff(config, { sessionId: task.sessionId, directory: targetDir }).catch(() => null)
        : Promise.resolve(null),
      prRef
        ? tracker.getPrStatus({ cwd: targetDir, pr: prRef }).catch((error) => ({ error: error.message }))
        : Promise.resolve(null),
    ]);

    let finalTask = task;
    if (args?.pr !== undefined) {
      finalTask = await mutateState(cwd, (current) => {
        const existing = current.tasks[taskId];
        if (!existing) return task;
        const next = { ...existing, prRef: args.pr === null ? null : String(args.pr), updatedAt: Date.now() };
        current.tasks[taskId] = next;
        return next;
      });
      scheduleBroadcast(cwd);
    }

    const diffFiles = summarizeDiff(diff);
    const deepworkInStatus = Boolean(heartbeat.statusShort?.includes('.slim/deepwork'));
    const deepworkTracked = Array.isArray(heartbeat.deepworkTracked) && heartbeat.deepworkTracked.length > 0;
    const deepworkInDiff = diffFiles.some((item) => String(item.path || '').includes('.slim/deepwork'));
    const deepworkCommitted = deepworkInStatus || deepworkTracked || deepworkInDiff;
    const gate = [
      {
        key: 'task_type_gate',
        ok: task.kind === 'verify' ? true : Boolean(task.prRef || args?.pr || task.status === 'completed'),
        note: task.kind === 'verify'
          ? 'verify task: reproduce commands/results must be attached in the session reply.'
          : 'dev/test/ops task: PR or terminal evidence should be attached before acceptance.',
      },
      {
        key: 'deepwork_not_committed',
        ok: !deepworkCommitted,
        note: deepworkCommitted
          ? '.slim/deepwork appears in git status, tracked files, or session diff; do not commit it into the business diff.'
          : '.slim/deepwork is not in git status, tracked files, or diff.',
      },
      {
        key: 'ci',
        ok: pr && !pr.error ? pr.checks?.state === 'passing' : false,
        note: !pr ? 'No PR ref; verify CI externally or set prRef via oc_task_update.' : pr.error ?? `checks=${pr.checks?.state}`,
      },
    ];

    return { task: finalTask, heartbeat, diff, diffFiles, pr, gate };
  }

  async function cleanupTask(cwd, args) {
    const taskId = String(args?.taskId ?? '').trim();
    if (!taskId) throw new Error('taskId is required');
    const config = await getConfig();

    const updated = await withWorkspaceLock(cwd, async () => {
      const state = await getState(cwd);
      const task = state.tasks[taskId];
      if (!task) throw new Error(`Task not found: ${taskId}`);
      const active = ACTIVE_STATUSES.has(task.status) || task.status === 'input_required';
      const wantsRemove = args?.removeWorktree !== false && task.directory && task.directory !== cwd && !task.worktreeRemoved;
      if (active && wantsRemove && args?.interrupt !== true) {
        throw new Error(`Task ${taskId} is ${task.status}; pass interrupt:true before removing its worktree.`);
      }

      if (args?.interrupt && task.sessionId && active) {
        await runtime.interruptSession(config, { sessionId: task.sessionId, directory: task.directory || cwd });
      }

      let worktreeRemoved = Boolean(task.worktreeRemoved);
      if (wantsRemove) {
        let repoRoot = task.repoDir || null;
        if (!repoRoot) {
          const git = await tracker.checkGitRepo(cwd);
          repoRoot = git.ok ? git.root : cwd;
        }
        await tracker.removeWorktree({
          repoDir: repoRoot,
          worktreeDir: task.directory,
          branch: task.branch,
          force: args?.force === true,
        });
        worktreeRemoved = true;
      }

      const nextStatus = args?.abort ? 'cancelled' : 'closed';
      const next = {
        ...task,
        status: nextStatus,
        worktreeRemoved,
        pendingPermissions: args?.abort ? [] : task.pendingPermissions,
        pendingForms: args?.abort ? [] : task.pendingForms,
        updatedAt: Date.now(),
      };
      state.tasks[taskId] = next;
      await persistState(cwd, state);
      return next;
    });

    scheduleBroadcast(cwd);
    return updated;
  }

  async function setLeadMode(cwd, agentId, enabled) {
    const state = await mutateState(cwd, (current) => {
      current.leadSessions[agentId] = Boolean(enabled);
      return current;
    });
    scheduleBroadcast(cwd);
    return state;
  }

  async function actionCleanup(cwd, body) {
    return cleanupTask(cwd, body);
  }

  async function deleteTask(cwd, args) {
    const taskId = String(args?.taskId ?? '').trim();
    if (!taskId) throw new Error('taskId is required');
    const result = await mutateState(cwd, (state) => {
      const task = state.tasks[taskId];
      if (!task) throw new Error(`Task not found: ${taskId}`);
      if (LIVE_STATUSES.has(task.status)) {
        throw new Error(`Task ${taskId} is ${task.status}; abort or wait for it to finish before deleting.`);
      }
      const dependents = Object.values(state.tasks).filter(
        (other) => other.id !== taskId && Array.isArray(other.blockedBy) && other.blockedBy.includes(taskId),
      );
      if (task.status !== 'closed' && dependents.length > 0 && args?.force !== true) {
        throw new Error(`Task ${taskId} is referenced in blockedBy of: ${dependents.map((d) => d.id).join(', ')}`);
      }
      for (const other of dependents) {
        state.tasks[other.id] = {
          ...other,
          blockedBy: other.blockedBy.filter((id) => id !== taskId),
          updatedAt: Date.now(),
        };
      }
      delete state.tasks[taskId];
      return { deleted: taskId };
    });
    scheduleBroadcast(cwd);
    return result;
  }

  async function clearClosedTasks(cwd) {
    const result = await mutateState(cwd, (state) => {
      const removable = Object.values(state.tasks)
        .filter((task) => task.status === 'closed' || task.status === 'cancelled')
        .map((task) => task.id);
      const removed = [];
      for (const id of removable) {
        const task = state.tasks[id];
        const dependents = Object.values(state.tasks).filter(
          (other) => other.id !== id && !removable.includes(other.id) && Array.isArray(other.blockedBy) && other.blockedBy.includes(id),
        );
        if (task.status === 'cancelled' && dependents.length > 0) continue;
        for (const other of dependents) {
          state.tasks[other.id] = {
            ...other,
            blockedBy: other.blockedBy.filter((depId) => depId !== id),
            updatedAt: Date.now(),
          };
        }
        delete state.tasks[id];
        removed.push(id);
      }
      return { removed };
    });
    scheduleBroadcast(cwd);
    return result;
  }

  // ---- Tools ----
  const registeredTools = [
    {
      name: 'oc_preflight',
      description: 'Check OpenCode binary, auto-start/verify `opencode serve`, and inspect git & gh CLI readiness for this workspace.',
      parameters: {
        type: 'object',
        properties: {
          ensureServer: { type: 'boolean', description: 'If true, auto-start `opencode serve` if it is not running. Defaults to true.' },
          force: { type: 'boolean', description: 'Ignore the short-lived preflight cache.' },
        },
        additionalProperties: false,
      },
      output: toolOutputSpec(),
      async execute(args, exec) {
        const cwd = await requireCwd(exec);
        return textToolResult(await runPreflight({ cwd, ensureServer: args?.ensureServer !== false, force: args?.force === true }));
      },
    },
    {
      name: 'oc_task_create',
      description: 'Register a task node in the workspace DAG (`verify`, `dev`, `test`, or `ops`) with optional `blockedBy` dependencies before dispatching to OpenCode.',
      parameters: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: ['verify', 'dev', 'test', 'ops'] },
          title: { type: 'string' },
          prompt: { type: 'string' },
          slug: { type: 'string' },
          blockedBy: { type: 'array', items: { type: 'string' } },
          issueRef: { type: 'string' },
          repoDir: { type: 'string', description: 'Optional target Git repository path (absolute or relative to workspace) when a workspace contains multiple Git repos.' },
        },
        required: ['kind', 'title', 'prompt'],
        additionalProperties: false,
      },
      output: toolOutputSpec(),
      async execute(args, exec) {
        const cwd = await requireCwd(exec);
        return textToolResult(await createTask(cwd, args));
      },
    },
    {
      name: 'oc_task_update',
      description: 'Update a task node in the workspace DAG (title/prompt/kind/blockedBy/issueRef/prRef). Prompt/kind/blockedBy can only be changed while the task is pending; allows upstream contract propagation.',
      parameters: {
        type: 'object',
        properties: {
          taskId: { type: 'string' },
          title: { type: 'string' },
          prompt: { type: 'string' },
          kind: { type: 'string', enum: ['verify', 'dev', 'test', 'ops'] },
          blockedBy: { type: 'array', items: { type: 'string' } },
          issueRef: { type: 'string' },
          prRef: { type: 'string' },
          repoDir: { type: 'string' },
        },
        required: ['taskId'],
        additionalProperties: false,
      },
      output: toolOutputSpec(),
      async execute(args, exec) {
        const cwd = await requireCwd(exec);
        return textToolResult(await updateTask(cwd, args));
      },
    },
    {
      name: 'oc_dispatch',
      description: 'Dispatch an unblocked task to an isolated OpenCode session (auto-creates a git worktree for dev/test/ops and auto-starts `opencode serve`).',
      parameters: {
        type: 'object',
        properties: {
          taskId: { type: 'string' },
          agent: { type: 'string' },
          deepwork: { type: 'boolean' },
          ignoreBlockers: { type: 'boolean' },
          repoDir: { type: 'string', description: 'Optional target Git repository override for dev/test/ops tasks.' },
        },
        required: ['taskId'],
        additionalProperties: false,
      },
      output: toolOutputSpec(),
      async execute(args, exec) {
        const cwd = await requireCwd(exec);
        return textToolResult(await dispatchTask(cwd, args));
      },
    },
    {
      name: 'oc_status',
      description: 'Refresh and inspect status of OpenCode tasks, including pending permission/form requests (`input_required`).',
      parameters: {
        type: 'object',
        properties: {
          taskId: { type: 'string', description: 'Optional specific taskId; omit to check all workspace tasks.' },
        },
        additionalProperties: false,
      },
      output: toolOutputSpec(),
      async execute(args, exec) {
        const cwd = await requireCwd(exec);
        const state = await refreshTaskStatuses(cwd, args?.taskId || null);
        return textToolResult(args?.taskId ? state.tasks[args.taskId] : Object.values(state.tasks));
      },
    },
    {
      name: 'oc_wait',
      description: 'Wait (in-process, zero LLM token polling) until any task reaches a terminal state or input_required, or until the watchdog timeout. Prefer this over repeatedly calling oc_status.',
      parameters: {
        type: 'object',
        properties: {
          taskIds: { type: 'array', items: { type: 'string' }, description: 'Task ids to wait for. Omit to wait for all currently live tasks (running / settling / input_required). Pending tasks that have not been dispatched are not observed.' },
          timeoutSec: { type: 'number', description: 'Watchdog timeout in seconds (default 600, max 3600).' },
        },
        additionalProperties: false,
      },
      output: toolOutputSpec(),
      async execute(args, exec) {
        const cwd = await requireCwd(exec);
        const signal = exec?.signal ?? args?.signal;
        return textToolResult(await waitForTasks(cwd, args, signal));
      },
    },
    {
      name: 'oc_input',
      description: 'Approve/reject a pending permission or reply to a form question for a task in `input_required` status.',
      parameters: {
        type: 'object',
        properties: {
          taskId: { type: 'string' },
          kind: { type: 'string', enum: ['permission', 'form'] },
          requestId: { type: 'string' },
          decision: { type: 'string', enum: ['once', 'always', 'reject'] },
          message: { type: 'string' },
          formId: { type: 'string' },
          answer: { type: 'object' },
        },
        required: ['taskId', 'kind'],
        additionalProperties: false,
      },
      output: toolOutputSpec(),
      async execute(args, exec) {
        const cwd = await requireCwd(exec);
        return textToolResult(await resolveInput(cwd, args));
      },
    },
    {
      name: 'oc_reply',
      description: 'Send targeted rework instructions back to an existing OpenCode task session (enforces max 2 outer reworks).',
      parameters: {
        type: 'object',
        properties: {
          taskId: { type: 'string' },
          feedback: { type: 'string' },
          force: { type: 'boolean' },
        },
        required: ['taskId', 'feedback'],
        additionalProperties: false,
      },
      output: toolOutputSpec(),
      async execute(args, exec) {
        const cwd = await requireCwd(exec);
        return textToolResult(await replyRework(cwd, args));
      },
    },
    {
      name: 'oc_review',
      description: 'Collect git commits, working tree status, `.slim/deepwork/progress.md`, OpenCode session diff, and optional GitHub PR CI checks for acceptance review.',
      parameters: {
        type: 'object',
        properties: {
          taskId: { type: 'string' },
          pr: { type: 'string', description: 'Optional PR number or URL; recorded into task.prRef.' },
        },
        required: ['taskId'],
        additionalProperties: false,
      },
      output: toolOutputSpec(),
      async execute(args, exec) {
        const cwd = await requireCwd(exec);
        return textToolResult(await reviewTask(cwd, args));
      },
    },
    {
      name: 'oc_cleanup',
      description: 'Close or abort a task, optionally interrupting the OpenCode session and removing its isolated git worktree/branch. Active tasks require interrupt:true before worktree removal.',
      parameters: {
        type: 'object',
        properties: {
          taskId: { type: 'string' },
          interrupt: { type: 'boolean' },
          removeWorktree: { type: 'boolean' },
          abort: { type: 'boolean' },
          force: { type: 'boolean' },
        },
        required: ['taskId'],
        additionalProperties: false,
      },
      output: toolOutputSpec(),
      async execute(args, exec) {
        const cwd = await requireCwd(exec);
        return textToolResult(await cleanupTask(cwd, args));
      },
    },
  ];

  for (const tool of registeredTools) {
    ctx.effect(() => ctx.tools.register(tool), `dsh-opencode-lead: ${tool.name}`);
  }

  // ---- /lead command ----
  const leadCommand = {
    name: 'lead',
    description: 'Control OpenCode Lead orchestration mode (on | off | status | doctor | abort <taskId>).',
    input: { hint: 'on | off | status | doctor | abort <taskId>' },
    async handler(invocation) {
      try {
        const cwd = await resolveCwd(invocation?.agent);
        if (!cwd) return { kind: 'error', text: 'lead: no workspace directory is associated with this session.' };
        const raw = String(invocation?.rawInput ?? '').trim();
        const [sub = 'status', arg = ''] = raw.split(/\s+/);
        const cmd = sub.toLowerCase();

        if (cmd === 'on') {
          await setLeadMode(cwd, invocation.agent.id, true);
          const preflight = await runPreflight({ cwd, ensureServer: true, force: true });
          const serverLine = preflight.server.running
            ? `opencode serve: running at ${preflight.server.url}`
            : `opencode serve: NOT running (${preflight.server.error})`;
          return { kind: 'success', text: `OpenCode Lead mode ENABLED for this session.\n${serverLine}` };
        }
        if (cmd === 'off') {
          await setLeadMode(cwd, invocation.agent.id, false);
          return { kind: 'success', text: 'OpenCode Lead mode DISABLED for this session.' };
        }
        if (cmd === 'doctor') {
          const preflight = await runPreflight({ cwd, ensureServer: true, force: true });
          return { kind: 'success', text: JSON.stringify(preflight, null, 2) };
        }
        if (cmd === 'abort') {
          if (!arg) return { kind: 'error', text: 'Usage: /lead abort <taskId>' };
          const closed = await cleanupTask(cwd, { taskId: arg, interrupt: true, abort: true, removeWorktree: false });
          return { kind: 'success', text: `Aborted ${closed.id} (${closed.status}).` };
        }
        if (cmd === 'status') {
          const state = await refreshTaskStatuses(cwd);
          const tasks = Object.values(state.tasks);
          const active = Boolean(state.leadSessions?.[invocation?.agent?.id]);
          if (tasks.length === 0) {
            return { kind: 'success', text: `Lead mode: ${active ? 'ON' : 'OFF'}\nNo tasks recorded in ${cwd}.` };
          }
          const lines = tasks.map((t) => `- ${t.id} [${t.kind}] ${t.status}: ${t.title}${t.sessionId ? ` (${t.sessionId})` : ''}`);
          return { kind: 'success', text: `Lead mode: ${active ? 'ON' : 'OFF'}\n${lines.join('\n')}` };
        }
        return { kind: 'error', text: 'Usage: /lead on | off | status | doctor | abort <taskId>' };
      } catch (error) {
        return { kind: 'error', text: `lead: ${error instanceof Error ? error.message : String(error)}` };
      }
    },
  };
  ctx.effect(() => ctx.commands.register(leadCommand), 'dsh-opencode-lead: command');

  // ---- pre-step Lead Protocol Injection ----
  ctx.effect(() => ctx.on('agent/pre-step', async (payload, next) => {
    const decision = await next();
    if (decision?.kind !== 'enter' || !Array.isArray(decision.messages)) return decision;
    try {
      const agentId = payload?.agent?.id;
      if (!agentId) return decision;
      const cwd = await resolveCwd(payload.agent);
      if (!cwd) return decision;
      const state = await getState(cwd);
      if (state.leadSessions?.[agentId] !== true) return decision;

      const latestUser = [...decision.messages].reverse().find((m) => m?.role === 'user' && m?.source?.kind === 'user');
      if (!latestUser) return decision;
      const turnKey = latestUser.id ?? `idx:${decision.messages.lastIndexOf(latestUser)}:${truncate(latestUser.content?.[0]?.text ?? '', 80)}`;
      if (injectedReminderKey.get(agentId) === turnKey) return decision;
      injectedReminderKey.set(agentId, turnKey);

      const cachedRepos = preflightCache.get(cwd)?.value?.git?.repos ?? gitDiscoveryCache.get(cwd)?.value?.repos ?? [];
      const reminder = {
        id: `lead-protocol-${Date.now()}`,
        role: 'user',
        content: [{ type: 'text', text: buildLeadProtocolReminder(cwd, state, { repos: cachedRepos }) }],
        source: { kind: 'opencode-lead' },
      };
      return { ...decision, messages: [...decision.messages, reminder] };
    } catch (error) {
      ctx.logger?.warn?.('dsh-opencode-lead: pre-step failed:', error);
      return decision;
    }
  }), 'dsh-opencode-lead: pre-step');

  // ---- HTTP routes for client.js ----
  ctx.effect(() => ctx.connection.fetch.register({
    path: `${ROUTE_PREFIX}/state`,
    methods: ['GET', 'POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      try {
        const body = request.method === 'POST' ? await readJsonBody(request) : {};
        const url = new URL(request.url, 'http://localhost');
        const sessionId = body.sessionId ?? url.searchParams.get('sessionId') ?? null;
        const cwd = await resolveRequestCwd({
          cwd: body.cwd ?? url.searchParams.get('cwd') ?? null,
          sessionId,
          signal: request.signal,
        });
        const state = cwd ? await getState(cwd) : null;
        return ok(buildSnapshot(cwd, state, sessionId));
      } catch (error) {
        return fail(400, 'bad-request', error instanceof Error ? error.message : String(error));
      }
    },
  }), 'dsh-opencode-lead: state route');

  ctx.effect(() => ctx.connection.fetch.register({
    path: `${ROUTE_PREFIX}/preflight`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      try {
        const body = await readJsonBody(request);
        const sessionId = body.sessionId ?? null;
        const cwd = await resolveRequestCwd({ cwd: body.cwd ?? null, sessionId, signal: request.signal });
        const config = await getConfig();
        const ensureServer = body.ensureServer === true
          || (body.autoStartIfEnabled === true && Boolean(config.autoStartServer));
        const preflight = await runPreflight({
          cwd,
          ensureServer,
          force: body.force === true,
        });
        const state = cwd ? await getState(cwd) : null;
        return ok({ ...buildSnapshot(cwd, state, sessionId), preflight });
      } catch (error) {
        return fail(400, 'preflight-failed', error instanceof Error ? error.message : String(error));
      }
    },
  }), 'dsh-opencode-lead: preflight route');

  ctx.effect(() => ctx.connection.fetch.register({
    path: `${ROUTE_PREFIX}/config`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      try {
        const body = await readJsonBody(request);
        const patch = { ...body };
        const clearServerPassword = patch.clearServerPassword === true;
        delete patch.clearServerPassword;
        delete patch.hasServerPassword;
        if (clearServerPassword) {
          patch.serverPassword = '';
        } else if (typeof patch.serverPassword === 'string' && patch.serverPassword === '') {
          delete patch.serverPassword;
        }
        const previous = await getConfig();
        const candidate = normalizeConfig({ ...previous, ...patch });
        const serverFields = ['serverHost', 'serverPort', 'serverPassword', 'opencodeBin', 'opencodeConfigDir'];
        const serverChanged = serverFields.some((key) => previous[key] !== candidate[key]);
        if (serverChanged && anyLiveTasks()) {
          throw new Error('Cannot change OpenCode server settings while tasks are active. Wait for active tasks to finish or abort them first.');
        }

        const saved = await saveConfig(patch, configPath);
        currentConfig = saved;
        preflightCache.clear();
        stopPoller();
        if (serverChanged) {
          serverKnownRunning = false;
          if (eventController) eventController.abort();
          runtime.dispose({ force: true });
        } else if (anyLiveTasks()) {
          void ensureRuntimeLoops();
        } else if (shouldKeepEventSubscription()) {
          void ensureEventSubscription();
        }
        return ok(sanitizeConfigForClient(saved));
      } catch (error) {
        return fail(400, 'bad-request', error instanceof Error ? error.message : String(error));
      }
    },
  }), 'dsh-opencode-lead: config route');

  ctx.effect(() => ctx.connection.fetch.register({
    path: `${ROUTE_PREFIX}/overview`,
    methods: ['GET', 'POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      try {
        const body = request.method === 'POST' ? await readJsonBody(request) : {};
        if (body.ensureServer === true || body.autoStartIfEnabled === true || body.refreshServer === true) {
          const config = await getConfig();
          const shouldEnsure = body.ensureServer === true || (body.autoStartIfEnabled === true && Boolean(config.autoStartServer));
          const cwds = await discoverAllWorkspaces(request.signal);
          await runPreflight({
            cwd: cwds[0] ?? null,
            ensureServer: shouldEnsure,
            force: body.force === true,
          });
        }
        return ok(await buildOverview({ signal: request.signal, includeGit: true }));
      } catch (error) {
        return fail(400, 'overview-failed', error instanceof Error ? error.message : String(error));
      }
    },
  }), 'dsh-opencode-lead: overview route');

  ctx.effect(() => ctx.connection.fetch.register({
    path: `${ROUTE_PREFIX}/events`,
    methods: ['GET'],
    fetch: async (request) => {
      const url = new URL(request.url, 'http://localhost');
      const scope = url.searchParams.get('scope') ?? '';
      const sessionId = url.searchParams.get('sessionId') ?? null;

      if (scope === 'all') {
        const encoder = new TextEncoder();
        let cleanup = () => {};
        const stream = new ReadableStream({
          start(controller) {
            const client = { controller, heartbeat: null, sessionId: null };
            let closed = false;
            const finish = () => {
              if (closed) return;
              closed = true;
              clearInterval(client.heartbeat);
              const set = sseClients.get(OVERVIEW_CHANNEL);
              if (set) {
                set.delete(client);
                if (set.size === 0) sseClients.delete(OVERVIEW_CHANNEL);
              }
              if (!shouldKeepEventSubscription()) eventController?.abort();
              try { controller.close(); } catch { /* ignore */ }
            };
            cleanup = finish;
            if (!sseClients.has(OVERVIEW_CHANNEL)) sseClients.set(OVERVIEW_CHANNEL, new Set());
            sseClients.get(OVERVIEW_CHANNEL).add(client);
            if (shouldKeepEventSubscription()) void ensureEventSubscription();
            client.heartbeat = setInterval(() => {
              try {
                controller.enqueue(encoder.encode(': keepalive\n\n'));
              } catch {
                finish();
              }
            }, 15_000);
            client.heartbeat.unref?.();
            request.signal?.addEventListener('abort', finish, { once: true });
            void buildOverview({ signal: request.signal, includeGit: true }).then((overview) => {
              if (closed) return;
              controller.enqueue(encoder.encode(`event: overview\ndata: ${JSON.stringify(overview)}\n\n`));
            }).catch(finish);
          },
          cancel() {
            cleanup();
          },
        });

        return new Response(stream, {
          status: 200,
          headers: {
            'content-type': 'text/event-stream; charset=utf-8',
            'cache-control': 'no-cache, no-transform',
            connection: 'keep-alive',
          },
        });
      }

      const cwd = await resolveRequestCwd({
        cwd: url.searchParams.get('cwd') ?? null,
        sessionId,
        signal: request.signal,
      });
      if (!cwd) return fail(400, 'no-cwd', 'Workspace directory could not be resolved.');

      const encoder = new TextEncoder();
      let cleanup = () => {};
      const stream = new ReadableStream({
        start(controller) {
          const client = { controller, heartbeat: null, sessionId };
          let closed = false;
          const finish = () => {
            if (closed) return;
            closed = true;
            clearInterval(client.heartbeat);
            const set = sseClients.get(cwd);
            if (set) {
              set.delete(client);
              if (set.size === 0) sseClients.delete(cwd);
            }
            if (!shouldKeepEventSubscription()) eventController?.abort();
            try { controller.close(); } catch { /* ignore */ }
          };
          cleanup = finish;
          if (!sseClients.has(cwd)) sseClients.set(cwd, new Set());
          sseClients.get(cwd).add(client);
          if (shouldKeepEventSubscription()) void ensureEventSubscription();
          client.heartbeat = setInterval(() => {
            try {
              controller.enqueue(encoder.encode(': keepalive\n\n'));
            } catch {
              finish();
            }
          }, 15_000);
          client.heartbeat.unref?.();
          request.signal?.addEventListener('abort', finish, { once: true });
          void getState(cwd).then((state) => {
            if (closed) return;
            controller.enqueue(encoder.encode(`event: snapshot\ndata: ${JSON.stringify(buildSnapshot(cwd, state, sessionId))}\n\n`));
          }).catch(finish);
        },
        cancel() {
          cleanup();
        },
      });

      return new Response(stream, {
        status: 200,
        headers: {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
        },
      });
    },
  }), 'dsh-opencode-lead: events route');

  ctx.effect(() => ctx.connection.fetch.register({
    path: `${ROUTE_PREFIX}/action`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      try {
        const body = await readJsonBody(request);
        const action = String(body.action ?? '').trim();
        const sessionId = body.sessionId ?? null;
        const cwd = await resolveRequestCwd({ cwd: body.cwd ?? null, sessionId, signal: request.signal });

        if (action === 'startServer') {
          const preflight = await runPreflight({ cwd, ensureServer: true, force: true });
          const state = cwd ? await getState(cwd) : null;
          if (sseClients.has(OVERVIEW_CHANNEL)) void broadcastOverview();
          return ok({ ...buildSnapshot(cwd, state, sessionId), preflight });
        }
        if (action === 'clearAllClosed') {
          const cwds = await discoverAllWorkspaces(request.signal);
          const removedByWorkspace = {};
          for (const wsCwd of cwds) {
            const res = await clearClosedTasks(wsCwd);
            if (res.removed.length > 0) removedByWorkspace[wsCwd] = res.removed;
          }
          return ok({ removedByWorkspace });
        }
        if (action === 'getWebAuth') {
          const config = await getConfig();
          if (typeof runtime.getWebAuth === 'function') {
            return ok(await runtime.getWebAuth(config));
          }
          return ok({
            url: `http://${config.serverHost}:${config.serverPort}`,
            username: 'opencode',
            password: config.serverPassword || '',
            source: config.serverPassword ? 'config' : 'none',
          });
        }
        if (!cwd) return fail(400, 'no-cwd', 'Workspace directory could not be resolved.');

        if (action === 'refreshPreflight') {
          const preflight = await runPreflight({ cwd, ensureServer: false, force: true });
          return ok(preflight);
        }
        if (action === 'createTask') {
          const created = await createTask(cwd, body);
          if (body.dispatchNow === true) {
            const dispatched = await dispatchTask(cwd, {
              taskId: created.task.id,
              agent: body.agent,
              deepwork: body.deepwork,
              repoDir: body.repoDir,
              ignoreBlockers: body.ignoreBlockers === true,
            });
            return ok({ ...created, task: dispatched, dispatched: true });
          }
          return ok({ ...created, dispatched: false });
        }
        if (action === 'dispatch') {
          return ok(await dispatchTask(cwd, body));
        }
        if (action === 'deleteTask') {
          return ok(await deleteTask(cwd, body));
        }
        if (action === 'clearClosed') {
          return ok(await clearClosedTasks(cwd));
        }
        if (action === 'toggleLead') {
          if (!sessionId) return fail(400, 'no-session', 'sessionId is required to toggle Lead mode.');
          const state = await setLeadMode(cwd, sessionId, Boolean(body.enabled));
          let preflight = null;
          if (body.enabled) preflight = await runPreflight({ cwd, ensureServer: true, force: true });
          return ok({ leadActive: Boolean(state.leadSessions?.[sessionId]), preflight });
        }
        if (action === 'approvePermission') {
          return ok(await resolveInput(cwd, {
            taskId: body.taskId,
            kind: 'permission',
            requestId: body.requestId,
            decision: body.decision,
            message: body.message,
          }));
        }
        if (action === 'replyForm') {
          return ok(await resolveInput(cwd, {
            taskId: body.taskId,
            kind: 'form',
            formId: body.formId,
            answer: body.answer,
          }));
        }
        if (action === 'rework') {
          return ok(await replyRework(cwd, body));
        }
        if (action === 'steer') {
          return ok(await steerTask(cwd, body));
        }
        if (action === 'review') {
          return ok(await reviewTask(cwd, body));
        }
        if (action === 'cleanup') {
          return ok(await actionCleanup(cwd, body));
        }

        return fail(400, 'unknown-action', `Unsupported action: ${action}`);
      } catch (error) {
        return fail(400, 'action-failed', error instanceof Error ? error.message : String(error));
      }
    },
  }), 'dsh-opencode-lead: action route');

  ctx.effect(() => () => {
    disposed = true;
    stopPoller();
    if (eventRefreshTimer !== null) {
      clearTimeout(eventRefreshTimer);
      eventRefreshTimer = null;
    }
    for (const timer of broadcastTimers.values()) clearTimeout(timer);
    broadcastTimers.clear();
    eventController?.abort();
    for (const clients of sseClients.values()) {
      for (const client of clients) {
        clearInterval(client.heartbeat);
        try { client.controller.close(); } catch { /* ignore */ }
      }
    }
    sseClients.clear();
    const active = [...stateCache.values()].some((state) => (
      Object.values(state.tasks).some((task) => task.sessionId && LIVE_STATUSES.has(task.status))
    ));
    const forceKill = (currentConfig?.stopServerOnUnload ?? DEFAULT_CONFIG.stopServerOnUnload) || !active;
    runtime.dispose({ force: forceKill });
  }, 'dsh-opencode-lead: runtime cleanup');
}
