import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  DEFAULT_CONFIG,
  buildLeadProtocolReminder,
  createEmptyWorkspaceState,
  getBlockingDependencies,
  loadConfig,
  loadWorkspaceState,
  nextTaskId,
  normalizeConfig,
  sanitizeConfigForClient,
  saveConfig,
  saveWorkspaceState,
  slugify,
} from '../store.js';

test('normalizeConfig applies defaults and clamps invalid values', () => {
  const cfg = normalizeConfig({
    opencodeBin: '  /usr/local/bin/opencode  ',
    serverPort: 99999,
    pollIntervalMs: 100,
    autoStartServer: false,
    serverPassword: 'secret',
  });
  assert.equal(cfg.opencodeBin, '/usr/local/bin/opencode');
  assert.equal(cfg.serverPort, DEFAULT_CONFIG.serverPort);
  assert.equal(cfg.pollIntervalMs, DEFAULT_CONFIG.pollIntervalMs);
  assert.equal(cfg.autoStartServer, false);

  const sanitized = sanitizeConfigForClient(cfg);
  assert.equal(sanitized.serverPassword, '');
  assert.equal(sanitized.hasServerPassword, true);
});

test('saveConfig and saveWorkspaceState persist atomically', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-oc-lead-store-'));
  try {
    const cfgPath = path.join(dir, 'config.json');
    const saved = await saveConfig({ serverPort: 4100, defaultDeepwork: false }, cfgPath);
    assert.equal(saved.serverPort, 4100);
    const loaded = await loadConfig(cfgPath);
    assert.equal(loaded.serverPort, 4100);
    assert.equal(loaded.defaultDeepwork, false);

    const ws = createEmptyWorkspaceState();
    ws.leadSessions['sess-1'] = true;
    ws.tasks['T-001'] = { id: 'T-001', kind: 'dev', title: 'Add auth', status: 'pending', blockedBy: [] };
    await saveWorkspaceState(dir, ws);
    const loadedWs = await loadWorkspaceState(dir);
    assert.equal(loadedWs.leadSessions['sess-1'], true);
    assert.equal(loadedWs.tasks['T-001'].title, 'Add auth');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('DAG helpers compute nextTaskId, blockers, and protocol reminders', () => {
  const state = createEmptyWorkspaceState();
  assert.equal(nextTaskId(state), 'T-001');
  state.tasks['T-001'] = { id: 'T-001', kind: 'verify', title: 'Check API', status: 'running', blockedBy: [] };
  state.tasks['T-002'] = { id: 'T-002', kind: 'dev', title: 'Build UI', status: 'pending', blockedBy: ['T-001'] };
  state.tasks['T-003'] = { id: 'T-003', kind: 'dev', title: 'Docs', status: 'pending', blockedBy: [] };
  assert.equal(nextTaskId(state), 'T-004');
  assert.deepEqual(getBlockingDependencies(state, state.tasks['T-002']), [{ id: 'T-001', status: 'running' }]);
  assert.deepEqual(getBlockingDependencies(state, state.tasks['T-003']), []);

  const reminder = buildLeadProtocolReminder('/repo', state);
  assert.match(reminder, /Lead Orchestrator mode is ACTIVE/);
  assert.match(reminder, /Currently running \(1\): T-001\[running\]/);
  assert.match(reminder, /Unblocked frontier tasks ready to dispatch \(1\): T-003\(Docs\)/);
  assert.equal(slugify('Hello, World! #123'), 'hello-world-123');
});
