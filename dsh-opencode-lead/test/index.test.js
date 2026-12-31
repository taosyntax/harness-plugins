import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { apply } from '../index.js';

function createMockHost(cwd, deps = {}) {
  const tools = new Map();
  const commands = new Map();
  const routes = new Map();
  const preSteps = [];
  const cleanups = [];

  const ctx = {
    logger: { warn() {}, debug() {} },
    effect(cb) {
      const dispose = cb();
      if (typeof dispose === 'function') cleanups.push(dispose);
    },
    tools: {
      register(tool) {
        tools.set(tool.name, tool);
        return () => tools.delete(tool.name);
      },
    },
    commands: {
      register(command) {
        commands.set(command.name, command);
        return () => commands.delete(command.name);
      },
    },
    on(event, handler) {
      if (event === 'agent/pre-step') preSteps.push(handler);
      return () => {};
    },
    sessionController: {
      async list() {
        return { items: [{ sessionId: 'agent-1' }] };
      },
    },
    sessionQuery: {
      async observeSession() {
        return { header: { cwd }, [Symbol.dispose]() {} };
      },
    },
    connection: {
      fetch: {
        register(route) {
          routes.set(route.path, route);
          return () => routes.delete(route.path);
        },
      },
    },
  };

  apply(ctx, deps);
  return { tools, commands, routes, preSteps, cleanups };
}

function createFakeDeps(cwd) {
  const calls = [];
  let sessionSeq = 0;
  let inspectStatus = 'completed';

  const runtime = {
    setInspectStatus(value) { inspectStatus = value; },
    async findBinary() {
      return { ok: true, path: '/usr/local/bin/opencode', version: 'opencode v2.1.4', error: null };
    },
    async probeServer() {
      return { running: true, info: { version: '2.1.4' } };
    },
    async ensureServer() {
      calls.push(['ensureServer']);
      return { ok: true, running: true, managed: true, url: 'http://127.0.0.1:4096', binary: { path: '/bin/opencode' } };
    },
    async createAndPrompt(_cfg, payload) {
      calls.push(['createAndPrompt', payload]);
      sessionSeq += 1;
      return { serverUrl: 'http://127.0.0.1:4096', sessionId: `ses-${sessionSeq}`, messageId: `msg-${sessionSeq}` };
    },
    async sendReply(_cfg, payload) {
      calls.push(['sendReply', payload]);
      return { id: 'msg-reply' };
    },
    async getActiveMap() { return {}; },
    async listSessions() {
      return [{ id: 'ses-child', parentID: 'ses-1', agent: 'oracle', model: { id: 'deepseek', providerID: 'volc' }, outcome: 'succeeded' }];
    },
    async getSessionMessages() {
      return [
        { id: 'm2', type: 'assistant', agent: 'fixer', time: { created: 2 }, content: [{ type: 'text', text: 'All checks passed.' }] },
        { id: 'm1', type: 'assistant', agent: 'fixer', time: { created: 1 }, content: [{ type: 'tool', id: 'tool-1', name: 'bash', state: { status: 'completed', input: { command: 'pnpm test' } } }] },
      ];
    },
    async inspectSession() {
      if (inspectStatus === 'input_required') {
        return {
          status: 'input_required',
          outcome: null,
          permissions: [{ id: 'perm-1', action: 'bash', resources: ['pnpm test'], sessionID: 'ses-1' }],
          forms: [],
        };
      }
      return {
        status: inspectStatus,
        outcome: 'succeeded',
        lastAssistantPreview: 'Done',
        permissions: [],
        forms: [],
        agent: 'orchestrator',
        model: { id: 'k3', providerID: 'kimi' },
      };
    },
    async replyPermission(_cfg, payload) { calls.push(['replyPermission', payload]); return { ok: true }; },
    async replyForm(_cfg, payload) { calls.push(['replyForm', payload]); return { ok: true }; },
    async interruptSession(_cfg, payload) { calls.push(['interruptSession', payload]); return { ok: true }; },
    async getSessionDiff() { return { data: [{ path: 'src/app.js', status: 'modified', additions: 3, deletions: 1 }] }; },
    async subscribeEvents({ signal, onStatus }) {
      onStatus?.('connected');
      await new Promise((resolve) => {
        if (signal?.aborted) resolve();
        else signal?.addEventListener('abort', resolve, { once: true });
      });
    },
    dispose(options = {}) {
      calls.push(['dispose', options]);
    },
  };

  const tracker = {
    async checkGitRepo() { return { ok: true, root: cwd, branch: 'main', error: null }; },
    async checkGhAuth() { return { ok: true, available: true, authenticated: true, error: null }; },
    async createWorktree({ slug }) {
      const worktreeDir = path.join(cwd, '.slim', 'worktrees', slug);
      calls.push(['createWorktree', worktreeDir]);
      return { worktreeDir, branch: `lead/${slug}`, created: true };
    },
    async removeWorktree(payload) { calls.push(['removeWorktree', payload]); },
    async getHeartbeat() {
      return { commits: ['abc1234 feat: initial'], statusShort: '', deepworkProgress: null };
    },
    async getPrStatus() { return { number: 7, checks: { state: 'passing' } }; },
  };

  return { runtime, tracker, calls };
}

test('apply registers oc_* tools, /lead command, pre-step hook, and HTTP routes', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-oc-lead-idx-'));
  try {
    const deps = createFakeDeps(dir);
    const host = createMockHost(dir, { ...deps, configPath: path.join(dir, 'config.json') });

    assert.deepEqual([...host.tools.keys()].sort(), [
      'oc_cleanup',
      'oc_dispatch',
      'oc_input',
      'oc_preflight',
      'oc_reply',
      'oc_review',
      'oc_status',
      'oc_task_create',
      'oc_task_update',
      'oc_wait',
    ]);
    assert.equal(host.commands.has('lead'), true);
    assert.equal(host.preSteps.length, 1);
    assert.deepEqual([...host.routes.keys()].sort(), [
      '/api/dsh-opencode-lead/action',
      '/api/dsh-opencode-lead/config',
      '/api/dsh-opencode-lead/events',
      '/api/dsh-opencode-lead/overview',
      '/api/dsh-opencode-lead/preflight',
      '/api/dsh-opencode-lead/state',
    ]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('DAG blocking, dispatch, protocol injection, rework circuit breaker, and snapshot route work end-to-end', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-oc-lead-e2e-'));
  try {
    const deps = createFakeDeps(dir);
    const host = createMockHost(dir, { ...deps, configPath: path.join(dir, 'config.json') });
    const exec = { agent: { id: 'agent-1' } };

    const leadCmd = host.commands.get('lead');
    const onRes = await leadCmd.handler({ ...exec, rawInput: 'on' });
    assert.equal(onRes.kind, 'success');
    assert.match(onRes.text, /ENABLED/);

    const preStep = host.preSteps[0];
    const baseDecision = {
      kind: 'enter',
      messages: [{ id: 'u1', role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'Plan it' }] }],
    };
    const injected = await preStep({ agent: { id: 'agent-1' } }, async () => baseDecision);
    assert.equal(injected.messages.length, 2);
    assert.match(injected.messages[1].content[0].text, /oc_wait/);
    assert.match(injected.messages[1].content[0].text, /triage/i);
    assert.match(injected.messages[1].content[0].text, /Max 2 outer reworks/);

    const secondPass = await preStep({ agent: { id: 'agent-1' } }, async () => baseDecision);
    assert.equal(secondPass.messages.length, 1);

    const createTool = host.tools.get('oc_task_create');
    const updateTool = host.tools.get('oc_task_update');
    const dispatchTool = host.tools.get('oc_dispatch');
    const replyTool = host.tools.get('oc_reply');
    const cleanupTool = host.tools.get('oc_cleanup');

    await createTool.execute({ kind: 'verify', title: 'Verify API', prompt: 'Check endpoints' }, exec);
    await createTool.execute({ kind: 'dev', title: 'Implement feature', prompt: 'Write code', blockedBy: ['T-001'] }, exec);
    await createTool.execute({ kind: 'test', title: 'Later test', prompt: 'Test it' }, exec);

    // Upstream contract propagation on a pending downstream task.
    const updated = JSON.parse(await updateTool.execute({ taskId: 'T-003', prompt: 'Updated contract: use v2 endpoint' }, exec));
    assert.equal(updated.task.prompt, 'Updated contract: use v2 endpoint');

    await assert.rejects(
      () => dispatchTool.execute({ taskId: 'T-002' }, exec),
      /blocked by: T-001/,
    );

    const dispatched = JSON.parse(await dispatchTool.execute({ taskId: 'T-001' }, exec));
    assert.equal(dispatched.status, 'running');
    assert.equal(dispatched.directory, dir);

    await cleanupTool.execute({ taskId: 'T-001', removeWorktree: false }, exec);
    const devDispatched = JSON.parse(await dispatchTool.execute({ taskId: 'T-002' }, exec));
    assert.match(devDispatched.directory, /\.slim\/worktrees\/t-002-implement-feature$/);
    assert.match(devDispatched.branch, /^lead\/t-002-implement-feature$/);

    await replyTool.execute({ taskId: 'T-002', feedback: 'Fix padding' }, exec);
    await replyTool.execute({ taskId: 'T-002', feedback: 'Add null check' }, exec);
    await assert.rejects(
      () => replyTool.execute({ taskId: 'T-002', feedback: 'Third fix' }, exec),
      /Circuit breaker/,
    );

    const stateRoute = host.routes.get('/api/dsh-opencode-lead/state');
    const beforeEnsure = deps.calls.filter((c) => c[0] === 'ensureServer').length;
    const stateRes = await stateRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/state', {
      method: 'POST',
      body: JSON.stringify({ sessionId: 'agent-1' }),
    }));
    const stateJson = await stateRes.json();
    assert.equal(stateJson.ok, true);
    assert.equal(stateJson.value.leadActive, true);
    assert.equal(stateJson.value.tasks.length, 3);
    assert.equal(deps.calls.filter((c) => c[0] === 'ensureServer').length, beforeEnsure, '/state must not spawn/probe processes');

    for (const dispose of host.cleanups) dispose();
    assert.ok(deps.calls.some((c) => c[0] === 'dispose'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('oc_wait returns on input_required, oc_input resumes, and active cleanup is guarded', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-oc-lead-wait-'));
  try {
    const deps = createFakeDeps(dir);
    const host = createMockHost(dir, { ...deps, configPath: path.join(dir, 'config.json') });
    const exec = { agent: { id: 'agent-1' } };
    const createTool = host.tools.get('oc_task_create');
    const dispatchTool = host.tools.get('oc_dispatch');
    const waitTool = host.tools.get('oc_wait');
    const inputTool = host.tools.get('oc_input');
    const cleanupTool = host.tools.get('oc_cleanup');

    await createTool.execute({ kind: 'dev', title: 'Feature', prompt: 'Build it' }, exec);
    await dispatchTool.execute({ taskId: 'T-001' }, exec);

    // Running task cannot lose its worktree without an explicit interrupt.
    await assert.rejects(
      () => cleanupTool.execute({ taskId: 'T-001', removeWorktree: true }, exec),
      /pass interrupt:true/,
    );

    deps.runtime.setInspectStatus('input_required');
    const waited = JSON.parse(await waitTool.execute({ taskIds: ['T-001'], timeoutSec: 5 }, exec));
    assert.equal(waited.event, 'input_required');
    assert.equal(waited.triggered[0].id, 'T-001');

    const resumed = JSON.parse(await inputTool.execute({
      taskId: 'T-001',
      kind: 'permission',
      requestId: 'perm-1',
      decision: 'once',
    }, exec));
    assert.equal(resumed.status, 'running');
    assert.ok(deps.calls.some((c) => c[0] === 'replyPermission' && c[1].decision === 'once'));

    const aborted = JSON.parse(await cleanupTool.execute({
      taskId: 'T-001',
      interrupt: true,
      abort: true,
      removeWorktree: false,
    }, exec));
    assert.equal(aborted.status, 'cancelled');
    assert.ok(deps.calls.some((c) => c[0] === 'interruptSession'));

    for (const dispose of host.cleanups) dispose();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('oc_review records prRef and returns acceptance gates plus timeline metadata', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-oc-lead-review-'));
  try {
    const deps = createFakeDeps(dir);
    const host = createMockHost(dir, { ...deps, configPath: path.join(dir, 'config.json') });
    const exec = { agent: { id: 'agent-1' } };
    const createTool = host.tools.get('oc_task_create');
    const dispatchTool = host.tools.get('oc_dispatch');
    const reviewTool = host.tools.get('oc_review');
    const statusTool = host.tools.get('oc_status');

    await createTool.execute({ kind: 'dev', title: 'Feature', prompt: 'Build it' }, exec);
    await dispatchTool.execute({ taskId: 'T-001' }, exec);
    deps.runtime.setInspectStatus('completed');

    const reviewed = JSON.parse(await reviewTool.execute({ taskId: 'T-001', pr: '42' }, exec));
    assert.equal(reviewed.pr.number, 7);
    assert.ok(Array.isArray(reviewed.gate));
    assert.ok(reviewed.gate.some((item) => item.key === 'deepwork_not_committed'));
    assert.equal(reviewed.task.prRef, '42');

    deps.runtime.setInspectStatus('completed');
    const status = JSON.parse(await statusTool.execute({ taskId: 'T-001' }, exec));
    assert.equal(status.status, 'completed');
    assert.equal(status.timeline[0].name, 'bash');
    assert.equal(status.children[0].agent, 'oracle');
    assert.equal(status.diffFiles[0].path, 'src/app.js');

    for (const dispose of host.cleanups) dispose();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('preflight route is cached separately and SSE events route streams a snapshot', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-oc-lead-routes-'));
  try {
    const deps = createFakeDeps(dir);
    const host = createMockHost(dir, { ...deps, configPath: path.join(dir, 'config.json') });
    const preRoute = host.routes.get('/api/dsh-opencode-lead/preflight');

    const first = await preRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/preflight', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cwd: dir, ensureServer: true, force: true }),
    }));
    const firstJson = await first.json();
    assert.equal(firstJson.ok, true);
    assert.equal(firstJson.value.preflight.server.running, true);
    assert.equal(deps.calls.filter((c) => c[0] === 'ensureServer').length, 1);

    const second = await preRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/preflight', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cwd: dir, ensureServer: false, force: false }),
    }));
    assert.equal(second.status, 200);
    assert.equal(deps.calls.filter((c) => c[0] === 'ensureServer').length, 1);

    const eventsRoute = host.routes.get('/api/dsh-opencode-lead/events');
    const streamRes = await eventsRoute.fetch(new Request(
      `http://localhost/api/dsh-opencode-lead/events?cwd=${encodeURIComponent(dir)}`,
      { method: 'GET' },
    ));
    assert.equal(streamRes.status, 200);
    assert.match(streamRes.headers.get('content-type') ?? '', /text\/event-stream/);
    const reader = streamRes.body.getReader();
    const firstChunk = await reader.read();
    const text = new TextDecoder().decode(firstChunk.value);
    assert.match(text, /event: snapshot/);
    await reader.cancel();

    for (const dispose of host.cleanups) dispose();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('oc_wait without taskIds detects finished tasks, oc_input handles forms, and preflight redacts passwords', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-oc-lead-p0-'));
  try {
    const deps = createFakeDeps(dir);
    const host = createMockHost(dir, { ...deps, configPath: path.join(dir, 'config.json') });
    const exec = { agent: { id: 'agent-1' } };
    const createTool = host.tools.get('oc_task_create');
    const dispatchTool = host.tools.get('oc_dispatch');
    const waitTool = host.tools.get('oc_wait');
    const inputTool = host.tools.get('oc_input');
    const reviewTool = host.tools.get('oc_review');

    const emptyWait = JSON.parse(await waitTool.execute({}, exec));
    assert.equal(emptyWait.event, 'no_active_tasks');

    await createTool.execute({ kind: 'dev', title: 'Auto wait task', prompt: 'Implement it' }, exec);
    await dispatchTool.execute({ taskId: 'T-001' }, exec);
    deps.runtime.setInspectStatus('completed');

    // Omitting taskIds must still return task_finished when live tasks complete.
    const finishedWait = JSON.parse(await waitTool.execute({ timeoutSec: 5 }, exec));
    assert.equal(finishedWait.event, 'task_finished');
    assert.equal(finishedWait.triggered[0].id, 'T-001');
    assert.equal(finishedWait.triggered[0].status, 'completed');

    // Form reply path via oc_input.
    const formReply = JSON.parse(await inputTool.execute({
      taskId: 'T-001',
      kind: 'form',
      formId: 'form-1',
      answer: { mode: 'strict' },
    }, exec));
    assert.equal(formReply.status, 'running');
    assert.ok(deps.calls.some((c) => c[0] === 'replyForm' && c[1].formId === 'form-1'));

    // oc_review catches committed .slim/deepwork in session diff even when statusShort is clean.
    deps.runtime.getSessionDiff = async () => ({
      data: [{ path: '.slim/deepwork/t-001/progress.md', status: 'added' }],
    });
    const reviewed = JSON.parse(await reviewTool.execute({ taskId: 'T-001' }, exec));
    const dwGate = reviewed.gate.find((g) => g.key === 'deepwork_not_committed');
    assert.equal(dwGate.ok, false);

    await host.tools.get('oc_cleanup').execute({ taskId: 'T-001', interrupt: true, abort: true, removeWorktree: false }, exec);

    // /config + /preflight password redaction and sessionController fallback.
    const configRoute = host.routes.get('/api/dsh-opencode-lead/config');
    const preRoute = host.routes.get('/api/dsh-opencode-lead/preflight');
    const actionRoute = host.routes.get('/api/dsh-opencode-lead/action');

    const saveRes = await configRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/config', {
      method: 'POST',
      body: JSON.stringify({ serverPassword: 'top-secret' }),
    }));
    const saveJson = await saveRes.json();
    assert.equal(saveJson.value.serverPassword, '');
    assert.equal(saveJson.value.hasServerPassword, true);

    // Blank password preserves existing secret; explicit clear removes it.
    const keepRes = await configRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/config', {
      method: 'POST',
      body: JSON.stringify({ serverPassword: '', serverPort: 4097 }),
    }));
    const keepJson = await keepRes.json();
    assert.equal(keepJson.value.hasServerPassword, true);
    assert.equal(keepJson.value.serverPort, 4097);

    const preRes = await preRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/preflight', {
      method: 'POST',
      body: JSON.stringify({ force: true }),
    }));
    const preJson = await preRes.json();
    assert.equal(preJson.value.cwd, dir);
    assert.equal(preJson.value.preflight.git.ok, true);
    assert.equal(preJson.value.preflight.config.serverPassword, '');
    assert.equal(preJson.value.preflight.config.hasServerPassword, true);

    const clearRes = await configRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/config', {
      method: 'POST',
      body: JSON.stringify({ clearServerPassword: true }),
    }));
    const clearJson = await clearRes.json();
    assert.equal(clearJson.value.hasServerPassword, false);

    const toggleRes = await actionRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/action', {
      method: 'POST',
      body: JSON.stringify({ action: 'toggleLead', sessionId: 'agent-1', enabled: true }),
    }));
    const toggleJson = await toggleRes.json();
    assert.equal(toggleJson.value.leadActive, true);
    assert.equal(toggleJson.value.preflight.server.running, true);

    for (const dispose of host.cleanups) dispose();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('config route rejects OpenCode server changes while a task is active', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-oc-lead-config-guard-'));
  try {
    const deps = createFakeDeps(dir);
    const host = createMockHost(dir, { ...deps, configPath: path.join(dir, 'config.json') });
    const exec = { agent: { id: 'agent-1' } };
    await host.tools.get('oc_task_create').execute({ kind: 'dev', title: 'Active', prompt: 'Work' }, exec);
    await host.tools.get('oc_dispatch').execute({ taskId: 'T-001' }, exec);

    const configRoute = host.routes.get('/api/dsh-opencode-lead/config');
    const res = await configRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/config', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ serverPort: 4097 }),
    }));
    const json = await res.json();
    assert.equal(res.status, 400);
    assert.match(json.error.message, /Cannot change OpenCode server settings while tasks are active/);

    // Non-server settings remain editable while active.
    const pollRes = await configRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/config', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pollIntervalMs: 6000 }),
    }));
    const pollJson = await pollRes.json();
    assert.equal(pollRes.status, 200);
    assert.equal(pollJson.value.pollIntervalMs, 6000);

    await host.tools.get('oc_cleanup').execute({
      taskId: 'T-001', interrupt: true, abort: true, removeWorktree: false,
    }, exec);
    for (const dispose of host.cleanups) dispose();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('GUI actions support createTask/dispatch/delete/clearClosed/getWebAuth, autoStartIfEnabled, and non-git guard', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-oc-lead-gui-actions-'));
  try {
    const deps = createFakeDeps(dir);
    let subscribeCalls = 0;
    deps.runtime.subscribeEvents = async ({ signal, onStatus }) => {
      subscribeCalls += 1;
      onStatus?.('connected');
      await new Promise((resolve) => {
        if (signal?.aborted) resolve();
        else signal?.addEventListener('abort', resolve, { once: true });
      });
    };
    deps.runtime.getWebAuth = async () => ({
      url: 'http://127.0.0.1:4096',
      username: 'opencode',
      password: 'managed-secret',
      source: 'managed',
    });

    const host = createMockHost(dir, { ...deps, configPath: path.join(dir, 'config.json') });
    const actionRoute = host.routes.get('/api/dsh-opencode-lead/action');
    const preRoute = host.routes.get('/api/dsh-opencode-lead/preflight');
    const configRoute = host.routes.get('/api/dsh-opencode-lead/config');
    const eventsRoute = host.routes.get('/api/dsh-opencode-lead/events');

    // Connecting GUI SSE before any server/task is known must NOT spin up OpenCode /api/event.
    const streamRes = await eventsRoute.fetch(new Request(
      `http://localhost/api/dsh-opencode-lead/events?cwd=${encodeURIComponent(dir)}`,
      { method: 'GET' },
    ));
    const reader = streamRes.body.getReader();
    await reader.read();
    assert.equal(subscribeCalls, 0);
    await reader.cancel();

    // autoStartIfEnabled respects autoStartServer: false (probes without calling ensureServer).
    await configRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/config', {
      method: 'POST',
      body: JSON.stringify({ autoStartServer: false }),
    }));
    const beforeEnsure = deps.calls.filter((c) => c[0] === 'ensureServer').length;
    const preRes = await preRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/preflight', {
      method: 'POST',
      body: JSON.stringify({ cwd: dir, autoStartIfEnabled: true, force: true }),
    }));
    const preJson = await preRes.json();
    assert.equal(preJson.ok, true);
    assert.equal(deps.calls.filter((c) => c[0] === 'ensureServer').length, beforeEnsure);

    // GUI createTask (queue only) -> createTask (blocked by T-001) -> dispatch -> close -> clearClosed.
    const c1 = await (await actionRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/action', {
      method: 'POST',
      body: JSON.stringify({ action: 'createTask', cwd: dir, kind: 'dev', title: 'First', prompt: 'Do first', dispatchNow: false }),
    }))).json();
    assert.equal(c1.ok, true);
    assert.equal(c1.value.task.id, 'T-001');
    assert.equal(c1.value.dispatched, false);

    const c2 = await (await actionRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/action', {
      method: 'POST',
      body: JSON.stringify({ action: 'createTask', cwd: dir, kind: 'verify', title: 'Second', prompt: 'Verify', blockedBy: ['T-001'], dispatchNow: false }),
    }))).json();
    assert.equal(c2.value.task.id, 'T-002');

    // Deleting non-closed task referenced by T-002 is rejected.
    const badDel = await actionRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/action', {
      method: 'POST',
      body: JSON.stringify({ action: 'deleteTask', cwd: dir, taskId: 'T-001' }),
    }));
    assert.equal(badDel.status, 400);

    // Dispatch T-001, cleanup & remove worktree, then re-dispatch recreates worktree.
    const disp1 = await (await actionRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/action', {
      method: 'POST',
      body: JSON.stringify({ action: 'dispatch', cwd: dir, taskId: 'T-001' }),
    }))).json();
    assert.equal(disp1.value.status, 'running');
    assert.equal(disp1.value.createdWorktree, true);

    await actionRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/action', {
      method: 'POST',
      body: JSON.stringify({ action: 'cleanup', cwd: dir, taskId: 'T-001', interrupt: true, abort: true, removeWorktree: true }),
    }));
    const redispatch = await (await actionRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/action', {
      method: 'POST',
      body: JSON.stringify({ action: 'dispatch', cwd: dir, taskId: 'T-001' }),
    }))).json();
    assert.equal(redispatch.value.createdWorktree, true);

    // Close T-001 and clearClosed -> removes T-001 and cleans its satisfied id out of T-002.blockedBy.
    await actionRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/action', {
      method: 'POST',
      body: JSON.stringify({ action: 'cleanup', cwd: dir, taskId: 'T-001', interrupt: true, removeWorktree: false }),
    }));
    const cleared = await (await actionRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/action', {
      method: 'POST',
      body: JSON.stringify({ action: 'clearClosed', cwd: dir }),
    }))).json();
    assert.deepEqual(cleared.value.removed, ['T-001']);

    // T-002 is now unblocked and can be dispatched even in a non-git workspace (since it is verify).
    deps.tracker.checkGitRepo = async () => ({ ok: false, root: null, branch: null, error: 'not a git repo' });
    const disp2 = await (await actionRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/action', {
      method: 'POST',
      body: JSON.stringify({ action: 'dispatch', cwd: dir, taskId: 'T-002' }),
    }))).json();
    assert.equal(disp2.ok, true);
    assert.equal(disp2.value.status, 'running');

    // Creating + dispatching a dev task in a non-git workspace fails with a clear message.
    const devFail = await actionRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/action', {
      method: 'POST',
      body: JSON.stringify({ action: 'createTask', cwd: dir, kind: 'dev', title: 'Needs git', prompt: 'Edit', dispatchNow: true }),
    }));
    const devFailJson = await devFail.json();
    assert.equal(devFail.status, 400);
    assert.match(devFailJson.error.message, /no Git repository/);

    // Explicit getWebAuth returns managed credentials on demand.
    const authRes = await (await actionRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/action', {
      method: 'POST',
      body: JSON.stringify({ action: 'getWebAuth' }),
    }))).json();
    assert.equal(authRes.ok, true);
    assert.equal(authRes.value.password, 'managed-secret');

    for (const dispose of host.cleanups) dispose();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('multi-repo workspace requires/honors repoDir and overview route + global SSE aggregate across workspaces', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-oc-lead-multi-'));
  try {
    const repoA = path.join(dir, 'repo-a');
    const repoB = path.join(dir, 'repo-b');
    const deps = createFakeDeps(dir);
    deps.tracker.discoverGitRepos = async () => ({
      ok: true,
      mode: 'multi',
      root: null,
      branch: null,
      repos: [
        { root: repoA, branch: 'main', name: 'repo-a', relativePath: 'repo-a' },
        { root: repoB, branch: 'dev', name: 'repo-b', relativePath: 'repo-b' },
      ],
      error: null,
    });
    deps.tracker.checkGitRepo = async (target) => {
      if (target === repoA) return { ok: true, root: repoA, branch: 'main', error: null };
      if (target === repoB) return { ok: true, root: repoB, branch: 'dev', error: null };
      return { ok: false, root: null, branch: null, error: 'not a git repo' };
    };
    deps.tracker.createWorktree = async ({ repoDir, slug }) => {
      const worktreeDir = path.join(repoDir, '.slim', 'worktrees', slug);
      deps.calls.push(['createWorktree', repoDir, worktreeDir]);
      return { worktreeDir, branch: `lead/${slug}`, created: true };
    };

    const host = createMockHost(dir, { ...deps, configPath: path.join(dir, 'config.json') });
    const actionRoute = host.routes.get('/api/dsh-opencode-lead/action');
    const overviewRoute = host.routes.get('/api/dsh-opencode-lead/overview');
    const eventsRoute = host.routes.get('/api/dsh-opencode-lead/events');

    // Without repoDir under multi-repo workspace, dev dispatch asks caller to choose a repo.
    const ambiguous = await actionRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/action', {
      method: 'POST',
      body: JSON.stringify({ action: 'createTask', cwd: dir, kind: 'dev', title: 'Ambiguous', prompt: 'Work', dispatchNow: true }),
    }));
    assert.equal(ambiguous.status, 400);
    assert.match((await ambiguous.json()).error.message, /Multiple Git repositories detected/);

    // With explicit repoDir, task dispatches into that sub-repo's worktree and cleans up from it.
    const created = await (await actionRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/action', {
      method: 'POST',
      body: JSON.stringify({ action: 'createTask', cwd: dir, kind: 'dev', repoDir: 'repo-b', title: 'Targeted', prompt: 'Edit B', dispatchNow: true }),
    }))).json();
    assert.equal(created.ok, true);
    assert.equal(created.value.task.repoDir, repoB);
    assert.equal(created.value.task.repoName, 'repo-b');
    assert.ok(created.value.task.directory.startsWith(repoB));

    // Overview route returns aggregated KPIs and per-workspace groups.
    const ov = await (await overviewRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/overview', {
      method: 'POST',
      body: JSON.stringify({}),
    }))).json();
    assert.equal(ov.ok, true);
    assert.equal(ov.value.summary.totalWorkspaces, 1);
    assert.equal(ov.value.summary.activeTasks, 1);
    assert.equal(ov.value.workspaces[0].git.repos.length, 2);

    // Global SSE route (?scope=all) emits event: overview.
    const sseRes = await eventsRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/events?scope=all', { method: 'GET' }));
    assert.equal(sseRes.status, 200);
    const reader = sseRes.body.getReader();
    const first = await reader.read();
    const text = new TextDecoder().decode(first.value);
    assert.match(text, /event: overview/);
    await reader.cancel();

    // Cleanup removes worktree using task.repoDir (repoB), not parent cwd.
    await actionRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/action', {
      method: 'POST',
      body: JSON.stringify({ action: 'cleanup', cwd: dir, taskId: created.value.task.id, interrupt: true, removeWorktree: true }),
    }));
    assert.ok(deps.calls.some((c) => c[0] === 'removeWorktree' && c[1].repoDir === repoB));

    for (const dispose of host.cleanups) dispose();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('overview discovery skips blank, migration-required, and throwing sessions', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-oc-lead-resilient-'));
  try {
    const deps = createFakeDeps(dir);
    const routes = new Map();
    const cleanups = [];
    const ctx = {
      logger: { warn() {}, debug() {} },
      effect(cb) {
        const dispose = cb();
        if (typeof dispose === 'function') cleanups.push(dispose);
      },
      tools: { register() { return () => {}; } },
      commands: { register() { return () => {}; } },
      on() { return () => {}; },
      sessionController: {
        async list() {
          return {
            items: [
              { sessionId: 'blank-1', blank: true },
              { sessionId: 'mig-1', formatStatus: 'migration-required' },
              { sessionId: 'broken-1' },
              { sessionId: 'good-1' },
            ],
          };
        },
      },
      sessionQuery: {
        async observeSession(id) {
          if (id === 'broken-1') throw new Error('corrupt session');
          return { header: { cwd: dir }, [Symbol.dispose]() {} };
        },
      },
      connection: {
        fetch: {
          register(route) {
            routes.set(route.path, route);
            return () => routes.delete(route.path);
          },
        },
      },
    };
    apply(ctx, { ...deps, configPath: path.join(dir, 'config.json') });
    const overviewRoute = routes.get('/api/dsh-opencode-lead/overview');
    const ov = await (await overviewRoute.fetch(new Request('http://localhost/api/dsh-opencode-lead/overview', {
      method: 'POST',
      body: JSON.stringify({}),
    }))).json();
    assert.equal(ov.ok, true);
    assert.equal(ov.value.summary.totalWorkspaces, 1);
    assert.equal(ov.value.workspaces[0].cwd, dir);

    for (const dispose of cleanups) dispose();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
