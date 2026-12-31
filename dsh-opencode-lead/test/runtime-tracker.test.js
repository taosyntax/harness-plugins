import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile as execFileCb } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { createOpencodeRuntime } from '../opencode-runtime.js';
import { DEFAULT_CONFIG } from '../store.js';
import { createTracker, summarizeChecks } from '../tracker.js';

const execFile = promisify(execFileCb);

function jsonResponse(status, value) {
  const text = JSON.stringify(value);
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() { return text; },
    headers: new Map(),
  };
}

test('runtime ensureServer auto-starts opencode serve and augments PATH/config env', async () => {
  let serverReady = false;
  let spawnedArgs = null;
  let spawnedEnv = null;
  let killed = false;

  const runtime = createOpencodeRuntime({
    isExecutable: async (p) => p === '/usr/local/bin/opencode',
    sleep: async () => { serverReady = true; },
    spawn: (_bin, args, opts) => {
      spawnedArgs = args;
      spawnedEnv = opts.env;
      const child = new EventEmitter();
      child.exitCode = null;
      child.stderr = new EventEmitter();
      child.kill = () => {
        killed = true;
        child.exitCode = 0;
      };
      return child;
    },
    execFile: async (_cmd, args) => {
      if (args[0] === '--version') return { stdout: 'opencode v2.1.4\n' };
      throw new Error(`Unexpected execFile: ${args.join(' ')}`);
    },
    fetch: async (url, options = {}) => {
      if (!serverReady) throw new Error('ECONNREFUSED');
      assert.equal(url.pathname, '/api/info');
      assert.equal(options.headers?.Authorization, `Basic ${Buffer.from(`opencode:${spawnedEnv.OPENCODE_PASSWORD}`, 'utf8').toString('base64')}`);
      return jsonResponse(200, { version: '2.1.4', pid: 123 });
    },
    env: { PATH: '/usr/bin:/bin' },
  });

  const cfg = {
    ...DEFAULT_CONFIG,
    opencodeBin: '/usr/local/bin/opencode',
    opencodeConfigDir: '/tmp/custom-config/opencode',
  };
  const srv = await runtime.ensureServer(cfg);
  assert.equal(srv.ok, true);
  assert.equal(srv.running, true);
  assert.equal(srv.managed, true);
  assert.deepEqual(spawnedArgs, ['serve', '--hostname', '127.0.0.1', '--port', '4096']);
  assert.match(spawnedEnv.PATH, /\/usr\/local\/bin/);
  assert.equal(spawnedEnv.OPENCODE_CONFIG_DIR, '/tmp/custom-config/opencode');
  assert.equal(spawnedEnv.XDG_CONFIG_HOME, '/tmp/custom-config');
  assert.match(spawnedEnv.OPENCODE_PASSWORD, /^[A-Za-z0-9_-]{32}$/);

  runtime.dispose({ force: true });
  assert.equal(killed, true);

  const refused = await createOpencodeRuntime({
    env: { PATH: '/usr/bin' },
    isExecutable: async (p) => p === '/usr/local/bin/opencode',
    fetch: async () => { throw new Error('connect ECONNREFUSED'); },
    execFile: async (_cmd, args) => {
      if (args[0] === '--version') return { stdout: 'opencode v2.1.4\n' };
      throw new Error(`Unexpected execFile: ${args.join(' ')}`);
    },
  }).ensureServer({
    ...DEFAULT_CONFIG,
    opencodeBin: '/usr/local/bin/opencode',
    serverHost: '0.0.0.0',
  });
  assert.equal(refused.ok, false);
  assert.match(refused.error, /non-loopback/);

  // External already-running server succeeds even without a local opencode binary.
  const external = await createOpencodeRuntime({
    env: { PATH: '' },
    isExecutable: async () => false,
    execFile: async () => { throw new Error('missing'); },
    fetch: async () => jsonResponse(200, { version: '2.1.4', pid: 456 }),
  }).ensureServer({
    ...DEFAULT_CONFIG,
    autoStartServer: false,
  });
  assert.equal(external.ok, true);
  assert.equal(external.running, true);
  assert.equal(external.managed, false);
});

test('runtime deduplicates concurrent ensureServer calls and recovers persisted managed auth across restarts', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-oc-runtime-auth-'));
  try {
    const authStatePath = path.join(dir, 'runtime-auth.json');
    let serverReady = false;
    let spawnCount = 0;
    let activePassword = null;

    const makeDeps = () => ({
      authStatePath,
      env: { PATH: '/usr/bin:/bin', HOME: dir },
      isExecutable: async (p) => p === '/usr/local/bin/opencode',
      sleep: async () => { serverReady = true; },
      spawn: (_bin, _args, opts) => {
        spawnCount += 1;
        activePassword = opts.env.OPENCODE_PASSWORD;
        const child = new EventEmitter();
        child.pid = 4200 + spawnCount;
        child.exitCode = null;
        child.stderr = new EventEmitter();
        child.kill = () => { child.exitCode = 0; };
        return child;
      },
      execFile: async (_cmd, args) => {
        if (args[0] === '--version') return { stdout: 'opencode v2.1.4\n' };
        throw new Error(`Unexpected execFile: ${args.join(' ')}`);
      },
      fetch: async (_url, options = {}) => {
        if (!serverReady) throw new Error('ECONNREFUSED');
        const expected = `Basic ${Buffer.from(`opencode:${activePassword}`, 'utf8').toString('base64')}`;
        if (options.headers?.Authorization !== expected) {
          return jsonResponse(401, { message: 'Authentication required' });
        }
        return jsonResponse(200, { version: '2.1.4', pid: 4201 });
      },
    });

    const cfg = { ...DEFAULT_CONFIG, opencodeBin: '/usr/local/bin/opencode' };
    const rt1 = createOpencodeRuntime(makeDeps());

    // Two concurrent ensureServer calls must share one spawn.
    const [a, b] = await Promise.all([rt1.ensureServer(cfg), rt1.ensureServer(cfg)]);
    assert.equal(a.ok, true);
    assert.equal(b.ok, true);
    assert.equal(spawnCount, 1);

    // Unload without killing the server (active task kept alive).
    assert.equal(rt1.dispose({ force: false }), false);

    // A fresh runtime instance recovers the persisted password and reconnects with zero spawns.
    const rt2 = createOpencodeRuntime(makeDeps());
    const probed = await rt2.probeServer(cfg);
    assert.equal(probed.running, true);
    assert.equal(probed.info.version, '2.1.4');
    const ensured = await rt2.ensureServer(cfg);
    assert.equal(ensured.ok, true);
    assert.equal(ensured.managed, true);
    assert.equal(spawnCount, 1);

    const webAuth = await rt2.getWebAuth(cfg);
    assert.equal(webAuth.source, 'managed');
    assert.equal(webAuth.password, activePassword);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('runtime inspectSession uses direct HTTP, Basic auth, and time-based idle settling', async () => {
  let scenario = 'permission';
  let current = 1000;
  const seen = [];

  const runtime = createOpencodeRuntime({
    now: () => current,
    fetch: async (url, options) => {
      seen.push({ path: url.pathname, headers: options.headers });
      const headers = options.headers ?? {};
      const expectedAuth = `Basic ${Buffer.from('opencode:secret', 'utf8').toString('base64')}`;
      assert.equal(headers.Authorization, expectedAuth);
      const apiPath = url.pathname;
      if (headers['x-opencode-directory'] !== undefined) assert.equal(headers['x-opencode-directory'], '/repo');
      if (apiPath === '/api/session/active') return jsonResponse(200, { data: {} });
      if (apiPath.endsWith('/permission')) {
        return jsonResponse(200, {
          data: scenario === 'permission' ? [{ id: 'perm-1', action: 'bash', sessionID: 'ses-1' }] : [],
        });
      }
      if (apiPath.endsWith('/form')) return jsonResponse(200, { data: [] });
      if (apiPath === '/api/session/ses-1') {
        return jsonResponse(200, {
          data: {
            id: 'ses-1',
            outcome: scenario === 'done' ? 'succeeded' : null,
            time: scenario === 'running' ? { busy: 200, idle: 100 } : { busy: 100, idle: 200 },
          },
        });
      }
      if (apiPath.endsWith('/message')) {
        return jsonResponse(200, {
          data: [
            { type: 'idle', outcome: 'succeeded' },
            { type: 'assistant', content: [{ type: 'text', text: 'All tests passed.' }] },
          ],
        });
      }
      throw new Error(`Unexpected path: ${apiPath}`);
    },
  });

  const cfg = { ...DEFAULT_CONFIG, opencodeBin: '/bin/opencode', serverPassword: 'secret' };
  const s1 = await runtime.inspectSession(cfg, { sessionId: 'ses-1', directory: '/repo', settleMs: 1000 });
  assert.equal(s1.status, 'input_required');
  assert.equal(s1.permissions.length, 1);

  scenario = 'running';
  const s2 = await runtime.inspectSession(cfg, { sessionId: 'ses-1', directory: '/repo', settleMs: 1000 });
  assert.equal(s2.status, 'running');

  scenario = 'done';
  current = 2000;
  const s3 = await runtime.inspectSession(cfg, { sessionId: 'ses-1', directory: '/repo', settleMs: 1000 });
  assert.equal(s3.status, 'settling');
  current = 2500;
  const s4 = await runtime.inspectSession(cfg, { sessionId: 'ses-1', directory: '/repo', settleMs: 1000 });
  assert.equal(s4.status, 'settling');
  current = 3500;
  const s5 = await runtime.inspectSession(cfg, { sessionId: 'ses-1', directory: '/repo', settleMs: 1000 });
  assert.equal(s5.status, 'completed');
  assert.equal(s5.lastAssistantPreview, 'All tests passed.');
  assert.ok(seen.length > 0);
});

test('summarizeChecks classifies passing, pending, and failing rollups', () => {
  assert.equal(summarizeChecks([]).state, 'none');
  assert.equal(summarizeChecks([{ name: 'lint', status: 'COMPLETED', conclusion: 'SUCCESS' }]).state, 'passing');
  assert.equal(summarizeChecks([{ name: 'e2e', status: 'IN_PROGRESS', conclusion: '' }]).state, 'pending');
  const failing = summarizeChecks([
    { name: 'lint', status: 'COMPLETED', conclusion: 'SUCCESS' },
    { name: 'unit', status: 'COMPLETED', conclusion: 'FAILURE' },
  ]);
  assert.equal(failing.state, 'failing');
  assert.deepEqual(failing.failed, [{ name: 'unit', conclusion: 'FAILURE' }]);
});

test('tracker resolves gh outside PATH and parses gh pr view output', async () => {
  const tracker = createTracker({
    isExecutable: async (p) => p === '/opt/homebrew/bin/gh',
    env: {},
    execFile: async (cmd, args) => {
      assert.equal(cmd, '/opt/homebrew/bin/gh');
      assert.equal(args[0], 'pr');
      return {
        stdout: JSON.stringify({
          number: 42,
          url: 'https://github.com/org/repo/pull/42',
          state: 'OPEN',
          mergeable: 'MERGEABLE',
          headRefOid: 'abc123',
          statusCheckRollup: [{ name: 'ci', status: 'COMPLETED', conclusion: 'SUCCESS' }],
        }),
      };
    },
  });
  const pr = await tracker.getPrStatus({ cwd: '/repo', pr: 42 });
  assert.equal(pr.number, 42);
  assert.equal(pr.checks.state, 'passing');
});

test('tracker adds .slim/worktrees to .git/info/exclude when creating a worktree', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-oc-worktree-'));
  try {
    await execFile('git', ['init', dir]);
    await execFile('git', ['-C', dir, 'config', 'user.email', 'test@example.com']);
    await execFile('git', ['-C', dir, 'config', 'user.name', 'Tester']);
    await writeFile(path.join(dir, 'README.md'), '# test\n');
    await execFile('git', ['-C', dir, 'add', 'README.md']);
    await execFile('git', ['-C', dir, 'commit', '-m', 'init']);

    const tracker = createTracker();
    const wt = await tracker.createWorktree({ repoDir: dir, slug: 't-001-demo' });
    const exclude = await readFile(path.join(dir, '.git', 'info', 'exclude'), 'utf8');
    assert.match(exclude, /\.slim\/worktrees\//);
    assert.equal(wt.created, true);

    await mkdir(path.join(wt.worktreeDir, '.slim', 'deepwork', 'demo'), { recursive: true });
    await writeFile(path.join(wt.worktreeDir, '.slim', 'deepwork', 'demo', 'progress.md'), '# pass 1\n');
    await execFile('git', ['-C', wt.worktreeDir, 'add', '.slim/deepwork/demo/progress.md']);
    await execFile('git', ['-C', wt.worktreeDir, 'commit', '-m', 'oops committed deepwork']);
    const hb = await tracker.getHeartbeat(wt.worktreeDir);
    assert.deepEqual(hb.deepworkTracked, ['.slim/deepwork/demo/progress.md']);

    await tracker.removeWorktree({ repoDir: dir, worktreeDir: wt.worktreeDir, branch: wt.branch, force: true });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('tracker discoverGitRepos detects multiple Git repositories inside a non-git container workspace', async () => {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'dsh-oc-multirepo-'));
  try {
    for (const name of ['repo-a', 'repo-b']) {
      const repo = path.join(parent, name);
      await execFile('git', ['init', repo]);
      await execFile('git', ['-C', repo, 'config', 'user.email', 'test@example.com']);
      await execFile('git', ['-C', repo, 'config', 'user.name', 'Tester']);
      await writeFile(path.join(repo, 'README.md'), `# ${name}\n`);
      await execFile('git', ['-C', repo, 'add', 'README.md']);
      await execFile('git', ['-C', repo, 'commit', '-m', 'init']);
    }

    const tracker = createTracker();
    const discovered = await tracker.discoverGitRepos(parent);
    assert.equal(discovered.ok, true);
    assert.equal(discovered.mode, 'multi');
    assert.equal(discovered.repos.length, 2);
    assert.deepEqual(discovered.repos.map((r) => r.relativePath).sort(), ['repo-a', 'repo-b']);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test('runtime ensureServer surfaces HTTP 401 auth conflict instead of spawning duplicate server', async () => {
  let spawnCalls = 0;
  const runtime = createOpencodeRuntime({
    authStatePath: null,
    env: { PATH: '/usr/bin:/bin' },
    isExecutable: async (p) => p === '/usr/local/bin/opencode',
    execFile: async () => ({ stdout: 'opencode v2.1.4\n' }),
    spawn: () => {
      spawnCalls += 1;
      throw new Error('should not spawn on 401');
    },
    fetch: async () => jsonResponse(401, { error: 'Unauthorized' }),
  });

  const res = await runtime.ensureServer({ ...DEFAULT_CONFIG, opencodeBin: '/usr/local/bin/opencode', autoStartServer: true });
  assert.equal(res.ok, false);
  assert.equal(res.running, false);
  assert.equal(spawnCalls, 0);
  assert.match(res.error, /HTTP 401/);
});
