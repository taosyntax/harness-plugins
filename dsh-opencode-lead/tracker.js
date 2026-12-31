/**
 * Git worktree, local progress inspection, and optional GitHub CLI (`gh`) helpers.
 */

import { execFile } from 'node:child_process';
import { access, appendFile, constants, mkdir, readdir, readFile, realpath, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const CHECK_FAIL_CONCLUSIONS = new Set([
  'FAILURE',
  'TIMED_OUT',
  'STARTUP_FAILURE',
  'ACTION_REQUIRED',
  'CANCELLED',
]);
const CHECK_PASS_CONCLUSIONS = new Set(['SUCCESS', 'NEUTRAL', 'SKIPPED']);

async function isExecutable(filePath) {
  if (!filePath) return false;
  try {
    await access(filePath, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function summarizeChecks(rollup) {
  const rows = Array.isArray(rollup) ? rollup : [];
  if (rows.length === 0) return { state: 'none', total: 0, passed: 0, failed: [], pending: [] };
  const failed = [];
  const pending = [];
  let passed = 0;

  for (const row of rows) {
    const name = row?.name || row?.context || 'unnamed-check';
    const status = String(row?.status || '').toUpperCase();
    const conclusion = String(row?.conclusion || row?.state || '').toUpperCase();
    const isCompleted = status ? status === 'COMPLETED' : conclusion !== 'PENDING' && conclusion !== 'EXPECTED';

    if (!isCompleted) {
      pending.push(name);
    } else if (CHECK_FAIL_CONCLUSIONS.has(conclusion)) {
      failed.push({ name, conclusion });
    } else if (CHECK_PASS_CONCLUSIONS.has(conclusion) || conclusion === '') {
      passed += 1;
    } else {
      pending.push(`${name}(${conclusion})`);
    }
  }

  const state = failed.length > 0 ? 'failing' : pending.length > 0 ? 'pending' : 'passing';
  return { state, total: rows.length, passed, failed, pending };
}

export function createTracker(deps = {}) {
  const runExecFile = deps.execFile ?? execFileAsync;
  const baseEnv = deps.env ?? process.env;
  const checkExec = deps.isExecutable ?? isExecutable;
  let cachedGhPath;

  async function resolveGh() {
    if (cachedGhPath !== undefined) return cachedGhPath;
    const home = baseEnv.HOME || os.homedir();
    const candidates = [
      baseEnv.GH_BIN,
      path.join(home, '.local', 'bin', 'gh'),
      '/opt/homebrew/bin/gh',
      '/usr/local/bin/gh',
      '/usr/bin/gh',
    ].filter(Boolean);
    for (const candidate of candidates) {
      if (path.isAbsolute(candidate) && await checkExec(candidate)) {
        cachedGhPath = candidate;
        return cachedGhPath;
      }
    }
    try {
      const { stdout } = await runExecFile('which', ['gh'], { timeout: 5000 });
      const resolved = stdout.trim().split(/\r?\n/)[0]?.trim();
      cachedGhPath = resolved || null;
      return cachedGhPath;
    } catch {
      cachedGhPath = null;
      return null;
    }
  }

  async function runGh(args, options = {}) {
    const ghPath = await resolveGh();
    if (!ghPath) {
      const error = new Error('gh CLI not installed (checked PATH, ~/.local/bin, /opt/homebrew/bin, /usr/local/bin)');
      error.code = 'GH_NOT_FOUND';
      throw error;
    }
    return runExecFile(ghPath, args, options);
  }

  const SKIP_SCAN_DIRS = new Set([
    'node_modules',
    'dist',
    'build',
    'target',
    'vendor',
    'venv',
    '__pycache__',
    'coverage',
  ]);

  async function pathExists(targetPath) {
    try {
      await stat(targetPath);
      return true;
    } catch {
      return false;
    }
  }

  async function checkGitRepo(cwd) {
    try {
      const { stdout } = await runExecFile('git', ['-C', cwd, 'rev-parse', '--show-toplevel'], { timeout: 5000 });
      const root = stdout.trim();
      const { stdout: branchOut } = await runExecFile('git', ['-C', root, 'rev-parse', '--abbrev-ref', 'HEAD'], { timeout: 5000 });
      return { ok: true, root, branch: branchOut.trim(), error: null };
    } catch (error) {
      return { ok: false, root: null, branch: null, error: error instanceof Error ? error.message : String(error) };
    }
  }

  async function discoverGitRepos(cwd, { maxDepth = 2, maxRepos = 24 } = {}) {
    if (!cwd) {
      return { ok: false, mode: 'none', root: null, branch: null, repos: [], error: 'no workspace' };
    }
    const baseDir = await realpath(cwd).catch(() => cwd);
    const direct = await checkGitRepo(cwd);
    if (direct.ok) {
      return {
        ok: true,
        mode: 'single',
        root: direct.root,
        branch: direct.branch,
        repos: [{
          root: direct.root,
          branch: direct.branch,
          name: path.basename(direct.root) || direct.root,
          relativePath: path.relative(baseDir, direct.root) || '.',
        }],
        error: null,
      };
    }

    const candidates = [];
    async function scan(dir, depth) {
      if (depth > maxDepth || candidates.length >= maxRepos) return;
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      entries.sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (candidates.length >= maxRepos) break;
        if (!entry.isDirectory()) continue;
        if (entry.name.startsWith('.') || SKIP_SCAN_DIRS.has(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (await pathExists(path.join(full, '.git'))) {
          candidates.push(full);
          continue;
        }
        if (depth < maxDepth) {
          await scan(full, depth + 1);
        }
      }
    }

    await scan(cwd, 1);

    const seen = new Set();
    const repos = [];
    const inspected = await Promise.all(candidates.map((dir) => checkGitRepo(dir)));
    for (const info of inspected) {
      if (!info.ok || !info.root || seen.has(info.root)) continue;
      seen.add(info.root);
      repos.push({
        root: info.root,
        branch: info.branch,
        name: path.basename(info.root) || info.root,
        relativePath: path.relative(baseDir, info.root) || path.basename(info.root),
      });
    }

    return {
      ok: repos.length > 0,
      mode: repos.length > 0 ? 'multi' : 'none',
      root: repos.length === 1 ? repos[0].root : null,
      branch: repos.length === 1 ? repos[0].branch : null,
      repos,
      error: repos.length > 0 ? null : direct.error,
    };
  }

  async function checkGhAuth(cwd) {
    try {
      await runGh(['auth', 'status'], { cwd, timeout: 8000 });
      return { ok: true, available: true, authenticated: true, error: null };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      const missing = error?.code === 'GH_NOT_FOUND' || error?.code === 'ENOENT' || /ENOENT/i.test(msg);
      return {
        ok: false,
        available: !missing,
        authenticated: false,
        error: missing ? 'gh CLI not installed' : msg,
      };
    }
  }

  async function ensureWorktreeExcluded(repoDir) {
    try {
      const { stdout } = await runExecFile('git', ['-C', repoDir, 'rev-parse', '--git-common-dir'], { timeout: 5000 });
      const rawCommon = stdout.trim();
      const commonDir = path.isAbsolute(rawCommon) ? rawCommon : path.resolve(repoDir, rawCommon);
      const excludePath = path.join(commonDir, 'info', 'exclude');
      await mkdir(path.dirname(excludePath), { recursive: true });
      let text = '';
      try {
        text = await readFile(excludePath, 'utf8');
      } catch (error) {
        if (error?.code !== 'ENOENT') throw error;
      }
      if (!/^\s*\.slim\/worktrees\/?\s*$/m.test(text)) {
        const prefix = text.length > 0 && !text.endsWith('\n') ? '\n' : '';
        await appendFile(
          excludePath,
          `${prefix}# dsh-opencode-lead worktrees\n.slim/worktrees/\n`,
          'utf8',
        );
      }
    } catch {
      // Best effort: worktree creation must still work in repos where .git/info is unusual.
    }
  }

  async function createWorktree({ repoDir, slug, baseRef = 'HEAD' }) {
    const worktreeDir = path.join(repoDir, '.slim', 'worktrees', slug);
    const branch = `lead/${slug}`;
    await ensureWorktreeExcluded(repoDir);
    await mkdir(path.dirname(worktreeDir), { recursive: true });
    try {
      await runExecFile(
        'git',
        ['-C', repoDir, 'worktree', 'add', '-b', branch, worktreeDir, baseRef],
        { timeout: 15_000 },
      );
      return { worktreeDir, branch, created: true };
    } catch (error) {
      // If branch already exists, attach worktree to existing branch.
      const msg = error instanceof Error ? error.message : String(error);
      if (/already exists/i.test(msg)) {
        await runExecFile(
          'git',
          ['-C', repoDir, 'worktree', 'add', worktreeDir, branch],
          { timeout: 15_000 },
        );
        return { worktreeDir, branch, created: false };
      }
      throw error;
    }
  }

  async function removeWorktree({ repoDir, worktreeDir, branch, force = false }) {
    const args = ['-C', repoDir, 'worktree', 'remove'];
    if (force) args.push('--force');
    args.push(worktreeDir);
    await runExecFile('git', args, { timeout: 15_000 });
    if (branch) {
      try {
        await runExecFile('git', ['-C', repoDir, 'branch', force ? '-D' : '-d', branch], { timeout: 8000 });
      } catch {
        // Keep best-effort branch cleanup non-fatal if already merged/deleted
      }
    }
  }

  async function getHeartbeat(directory) {
    let commits = [];
    let statusShort = '';
    let deepworkTracked = [];
    try {
      const [logRes, stRes, lsRes] = await Promise.all([
        runExecFile('git', ['-C', directory, 'log', '-n', '5', '--format=%h %cr %s'], { timeout: 5000 }),
        runExecFile('git', ['-C', directory, 'status', '--short'], { timeout: 5000 }),
        runExecFile('git', ['-C', directory, 'ls-files', '--', '.slim/deepwork'], { timeout: 5000 }),
      ]);
      commits = logRes.stdout.trim().split(/\r?\n/).filter(Boolean);
      statusShort = stRes.stdout.trim();
      deepworkTracked = lsRes.stdout.trim().split(/\r?\n/).filter(Boolean);
    } catch {
      // Non-git or inaccessible directory
    }

    let deepworkProgress = null;
    try {
      const dwDir = path.join(directory, '.slim', 'deepwork');
      const entries = await readdir(dwDir);
      for (const entry of entries) {
        const p = path.join(dwDir, entry, 'progress.md');
        try {
          const info = await stat(p);
          const content = await readFile(p, 'utf8');
          deepworkProgress = {
            file: p,
            mtimeMs: info.mtimeMs,
            preview: content.slice(0, 1200),
          };
          break;
        } catch {
          // continue checking
        }
      }
    } catch {
      // No .slim/deepwork directory
    }

    return { commits, statusShort, deepworkTracked, deepworkProgress };
  }

  async function getPrStatus({ cwd, pr }) {
    const { stdout } = await runGh(
      ['pr', 'view', String(pr), '--json', 'number,url,state,mergeable,headRefOid,statusCheckRollup'],
      { cwd, timeout: 15_000 },
    );
    const data = JSON.parse(stdout);
    return {
      number: data.number,
      url: data.url,
      state: data.state,
      mergeable: data.mergeable,
      headRefOid: data.headRefOid,
      checks: summarizeChecks(data.statusCheckRollup),
    };
  }

  return {
    resolveGh,
    checkGitRepo,
    discoverGitRepos,
    checkGhAuth,
    createWorktree,
    removeWorktree,
    getHeartbeat,
    getPrStatus,
  };
}
