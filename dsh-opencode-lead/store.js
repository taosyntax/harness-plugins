/**
 * Local-first configuration and workspace DAG/task state persistence for dsh-opencode-lead.
 */

import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const MAX_OUTER_REWORKS = 2;
export const TASK_KINDS = new Set(['verify', 'dev', 'test', 'ops']);
export const TERMINAL_TASK_STATUSES = new Set(['completed', 'failed', 'cancelled', 'closed']);

export const DEFAULT_CONFIG = Object.freeze({
  opencodeBin: '',
  opencodeConfigDir: '',
  serverHost: '127.0.0.1',
  serverPort: 4096,
  serverPassword: '',
  autoStartServer: true,
  defaultAgent: 'orchestrator',
  defaultDeepwork: true,
  pollIntervalMs: 5000,
  idleSettleMs: 8000,
  waitTimeoutSec: 600,
  stopServerOnUnload: false,
});

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function defaultConfigPath(homeDir = os.homedir()) {
  return path.join(homeDir, '.dsh', 'opencode-lead', 'config.json');
}

export function workspaceStatePath(cwd) {
  return path.join(cwd, '.dsh', 'opencode-lead', 'state.json');
}

export function createEmptyWorkspaceState() {
  return {
    version: 1,
    updatedAt: null,
    leadSessions: {},
    tasks: {},
  };
}

export function normalizeConfig(raw) {
  const input = isObject(raw) ? raw : {};
  const portNum = Number(input.serverPort);
  const pollNum = Number(input.pollIntervalMs);
  const idleNum = Number(input.idleSettleMs);
  const waitNum = Number(input.waitTimeoutSec);
  return {
    opencodeBin: typeof input.opencodeBin === 'string' ? input.opencodeBin.trim() : DEFAULT_CONFIG.opencodeBin,
    opencodeConfigDir: typeof input.opencodeConfigDir === 'string' ? input.opencodeConfigDir.trim() : DEFAULT_CONFIG.opencodeConfigDir,
    serverHost: typeof input.serverHost === 'string' && input.serverHost.trim() !== ''
      ? input.serverHost.trim()
      : DEFAULT_CONFIG.serverHost,
    serverPort: Number.isInteger(portNum) && portNum > 0 && portNum <= 65535
      ? portNum
      : DEFAULT_CONFIG.serverPort,
    serverPassword: typeof input.serverPassword === 'string' ? input.serverPassword : DEFAULT_CONFIG.serverPassword,
    autoStartServer: typeof input.autoStartServer === 'boolean'
      ? input.autoStartServer
      : DEFAULT_CONFIG.autoStartServer,
    defaultAgent: typeof input.defaultAgent === 'string' && input.defaultAgent.trim() !== ''
      ? input.defaultAgent.trim()
      : DEFAULT_CONFIG.defaultAgent,
    defaultDeepwork: typeof input.defaultDeepwork === 'boolean'
      ? input.defaultDeepwork
      : DEFAULT_CONFIG.defaultDeepwork,
    pollIntervalMs: Number.isFinite(pollNum) && pollNum >= 1000
      ? Math.trunc(pollNum)
      : DEFAULT_CONFIG.pollIntervalMs,
    idleSettleMs: Number.isFinite(idleNum) && idleNum >= 1000
      ? Math.trunc(idleNum)
      : DEFAULT_CONFIG.idleSettleMs,
    waitTimeoutSec: Number.isFinite(waitNum) && waitNum >= 5
      ? Math.trunc(waitNum)
      : DEFAULT_CONFIG.waitTimeoutSec,
    stopServerOnUnload: typeof input.stopServerOnUnload === 'boolean'
      ? input.stopServerOnUnload
      : DEFAULT_CONFIG.stopServerOnUnload,
  };
}

export function normalizeWorkspaceState(raw) {
  if (!isObject(raw)) return createEmptyWorkspaceState();
  const leadSessions = isObject(raw.leadSessions) ? { ...raw.leadSessions } : {};
  const tasks = isObject(raw.tasks) ? { ...raw.tasks } : {};
  return {
    version: 1,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : null,
    leadSessions,
    tasks,
  };
}

async function readJsonFile(filePath, fallback) {
  try {
    const text = await readFile(filePath, 'utf8');
    return JSON.parse(text);
  } catch (error) {
    if (error?.code === 'ENOENT') return fallback;
    throw error;
  }
}

async function writeJsonAtomic(filePath, data, mode) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${randomUUID().slice(0, 8)}.tmp`;
  const content = `${JSON.stringify(data, null, 2)}\n`;
  if (mode) {
    await writeFile(tmpPath, content, { encoding: 'utf8', mode });
  } else {
    await writeFile(tmpPath, content, 'utf8');
  }
  await rename(tmpPath, filePath);
}

export function sanitizeConfigForClient(config) {
  const normalized = normalizeConfig(config);
  const { serverPassword, ...rest } = normalized;
  return {
    ...rest,
    serverPassword: '',
    hasServerPassword: Boolean(serverPassword),
  };
}

export async function loadConfig(configPath = defaultConfigPath()) {
  const raw = await readJsonFile(configPath, {});
  return normalizeConfig(raw);
}

export async function saveConfig(nextPartial, configPath = defaultConfigPath()) {
  const current = await loadConfig(configPath);
  const merged = normalizeConfig({ ...current, ...(isObject(nextPartial) ? nextPartial : {}) });
  await writeJsonAtomic(configPath, merged, 0o600);
  return merged;
}

export async function loadWorkspaceState(cwd) {
  const raw = await readJsonFile(workspaceStatePath(cwd), null);
  return normalizeWorkspaceState(raw);
}

export async function saveWorkspaceState(cwd, state) {
  const normalized = normalizeWorkspaceState({ ...state, updatedAt: Date.now() });
  await writeJsonAtomic(workspaceStatePath(cwd), normalized);
  return normalized;
}

export function slugify(text, maxLen = 40) {
  const clean = String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen);
  return clean || 'task';
}

export function nextTaskId(state) {
  let max = 0;
  for (const key of Object.keys(state.tasks || {})) {
    const m = /^T-(\d+)$/i.exec(key);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `T-${String(max + 1).padStart(3, '0')}`;
}

export function getBlockingDependencies(state, task) {
  const deps = Array.isArray(task?.blockedBy) ? task.blockedBy : [];
  const blockers = [];
  for (const depId of deps) {
    const dep = state.tasks?.[depId];
    if (!dep || dep.status !== 'closed') {
      blockers.push({ id: depId, status: dep?.status ?? 'missing' });
    }
  }
  return blockers;
}

export function buildLeadProtocolReminder(workspaceCwd, state, options = {}) {
  const tasks = Object.values(state?.tasks ?? {});
  const running = tasks.filter((t) => t.status === 'running' || t.status === 'settling');
  const waitingInput = tasks.filter((t) => t.status === 'input_required');
  const ready = tasks.filter((t) => t.status === 'pending' && getBlockingDependencies(state, t).length === 0);
  const repos = Array.isArray(options?.repos) ? options.repos : [];

  const lines = [
    '[dsh-opencode-lead] Lead Orchestrator mode is ACTIVE for this session.',
    `Workspace: ${workspaceCwd}`,
    ...(repos.length > 1
      ? [`Git repositories detected under workspace (${repos.length}): ${repos.map((r) => `${r.relativePath || r.name}(${r.branch || 'HEAD'})`).join(', ')}. Pass \`repoDir\` in \`oc_task_create\` for dev/test/ops tasks.`]
      : []),
    'Role boundary:',
    '- You are the Design & Acceptance Lead. Do NOT directly edit application source files when a coding/verification task should be executed by OpenCode in an isolated worktree.',
    '- Tools: `oc_preflight`, `oc_task_create`, `oc_task_update`, `oc_dispatch`, `oc_status`, `oc_wait`, `oc_input`, `oc_reply`, `oc_review`, `oc_cleanup`.',
    '',
    'Delivery protocol (from lead-agy-oc):',
    '- Decompose work into self-contained DAG nodes (`verify` / `dev` / `test` / `ops`) with explicit `blockedBy` edges. Only dispatch unblocked frontier tasks. Tasks that edit the same core files or shared contracts must be serialized.',
    '- After dispatch, call `oc_wait` (zero-token wait; no repeated `oc_status` polling). `oc_wait` returns on any terminal state, `input_required`, or watchdog timeout.',
    '- `input_required` triage: (1) permission requests must be escalated to the user; (2) questions already answered by the design/task truth source may be answered directly; (3) questions that change contracts, premises, or downstream scope must be escalated to the user, recorded into the affected task via `oc_task_update`, and propagated to downstream tasks before replying with `oc_input`.',
    '- Task gates: `verify` returns reproducible commands, raw data and conclusions (no business PR); `dev` returns a PR and green CI, plus non-mock real screenshots for UI/cross-layer changes; `test` returns a PR or coverage report and reports new defects as new `dev` nodes; `ops` returns execution logs and verified final state.',
    '- Acceptance: check the task diff/PR/CI and `progress.md` known-issues; ensure `.slim/deepwork/` is not committed into the business diff. For UI changes, inspect real screenshots for default, core interaction and edge/empty/error states.',
    '- Trust `deepwork` internal passes and `@oracle` gates; do not redo line-by-line code review in the lead. If acceptance fails, send targeted feedback via `oc_reply` to the original session. Max 2 outer reworks per task, then escalate to the user.',
    '- Upstream changes to premises or contracts must be written to affected downstream tasks (`oc_task_update`) before unlocking/dispatching them.',
    '- After acceptance, record the PR ref (`oc_task_update prRef`) if needed, close the node via `oc_cleanup` (merge, remove temporary worktree/branches, clean local side effects). Independent verification of final git/Issue/PR state is required.',
  ];

  if (waitingInput.length > 0) {
    lines.push(
      '',
      `ATTENTION - input required (${waitingInput.length}): ${waitingInput.map((t) => `${t.id}(${t.title})`).join(', ')}. Inspect with oc_status and resolve with oc_input (escalate permissions/contract changes to the user first).`,
    );
  }
  if (running.length > 0) {
    lines.push(`Currently running (${running.length}): ${running.map((t) => `${t.id}[${t.status}]`).join(', ')}.`);
  }
  if (ready.length > 0) {
    lines.push(`Unblocked frontier tasks ready to dispatch (${ready.length}): ${ready.map((t) => `${t.id}(${t.title})`).join(', ')}.`);
  }
  return lines.join('\n');
}
