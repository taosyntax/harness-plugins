/**
 * OpenCode runtime manager.
 *
 * Uses direct HTTP calls (fetch) against an OpenCode HTTP server. It supports
 * Basic auth via `serverPassword` or OPENCODE_PASSWORD, auto-starts `opencode
 * serve` when needed, augments PATH for Electron-launched DSH, and exposes an
 * SSE event subscription helper.
 */

import { randomBytes, randomUUID } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { access, constants, mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function isExecutable(filePath) {
  if (!filePath) return false;
  try {
    await access(filePath, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function serverUrl(host, port) {
  return `http://${host}:${port}`;
}

function isLoopbackHost(host) {
  const h = String(host ?? '').trim().toLowerCase();
  return h === '127.0.0.1' || h === 'localhost' || h === '::1' || h === '[::1]';
}

async function discoverNvmBinaries(home) {
  const nvmVersions = path.join(home, '.nvm', 'versions', 'node');
  try {
    const entries = await readdir(nvmVersions);
    return entries
      .sort()
      .reverse()
      .map((dir) => path.join(nvmVersions, dir, 'bin', 'opencode'));
  } catch {
    return [];
  }
}

async function candidateBinaries(configuredBin, home = os.homedir()) {
  const candidates = [];
  if (configuredBin) candidates.push(configuredBin);
  const nvmCandidates = await discoverNvmBinaries(home);
  candidates.push(
    'opencode',
    ...nvmCandidates,
    path.join(home, '.local', 'bin', 'opencode'),
    path.join(home, '.opencode', 'bin', 'opencode'),
    path.join(home, '.volta', 'bin', 'opencode'),
    path.join(home, '.bun', 'bin', 'opencode'),
    '/opt/homebrew/bin/opencode',
    '/usr/local/bin/opencode',
  );
  return candidates;
}

function authHeaders(config, env, managedPassword = '') {
  const password = config.serverPassword || env.OPENCODE_PASSWORD || managedPassword || '';
  if (!password) return {};
  return {
    Authorization: `Basic ${Buffer.from(`opencode:${password}`, 'utf8').toString('base64')}`,
  };
}

/**
 * Build a child-process environment suitable for Electron-launched DSH, where
 * PATH is usually only /usr/bin:/bin:/usr/sbin:/sbin.
 */
async function buildSpawnEnv(config, binPath, baseEnv) {
  const env = { ...baseEnv };
  const pathKey = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'PATH';
  const dirs = new Set(String(env[pathKey] ?? '').split(path.delimiter).filter(Boolean));
  const addDir = (dir) => {
    if (dir) dirs.add(dir);
  };

  if (binPath) addDir(path.dirname(binPath));
  const home = baseEnv.HOME || os.homedir();
  addDir(path.join(home, '.local', 'bin'));
  addDir(path.join(home, '.opencode', 'bin'));
  addDir(path.join(home, '.volta', 'bin'));
  addDir(path.join(home, '.bun', 'bin'));
  addDir('/opt/homebrew/bin');
  addDir('/usr/local/bin');
  for (const candidate of await discoverNvmBinaries(home)) {
    addDir(path.dirname(candidate));
  }
  env[pathKey] = [...dirs].join(path.delimiter);

  if (config.opencodeConfigDir) {
    env.OPENCODE_CONFIG_DIR = config.opencodeConfigDir;
    if (path.basename(config.opencodeConfigDir) === 'opencode') {
      env.XDG_CONFIG_HOME = path.dirname(config.opencodeConfigDir);
    }
  }
  if (config.serverPassword) {
    env.OPENCODE_PASSWORD = config.serverPassword;
  }
  return env;
}

export function createOpencodeRuntime(deps = {}) {
  const runExecFile = deps.execFile ?? execFileAsync;
  const spawnProc = deps.spawn ?? spawn;
  const checkExec = deps.isExecutable ?? isExecutable;
  const wait = deps.sleep ?? sleep;
  const fetchImpl = deps.fetch ?? globalThis.fetch;
  const now = deps.now ?? (() => Date.now());
  const baseEnv = deps.env ?? process.env;
  const authStatePath = deps.authStatePath !== undefined
    ? deps.authStatePath
    : (deps.env && !deps.env.HOME
      ? null
      : path.join(baseEnv.HOME || os.homedir(), '.dsh', 'opencode-lead', 'runtime-auth.json'));

  let managedChild = null;
  let managedUrl = null;
  const managedPasswords = new Map();
  let authLoadedFromDisk = false;
  const ensureInFlight = new Map();
  const idleSince = new Map();
  const binaryCache = new Map();

  async function readAuthStore() {
    if (!authStatePath) return {};
    try {
      const text = await readFile(authStatePath, 'utf8');
      const parsed = JSON.parse(text);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  async function writeAuthStore(data) {
    if (!authStatePath) return;
    try {
      await mkdir(path.dirname(authStatePath), { recursive: true });
      const tmpPath = `${authStatePath}.${process.pid}.${Date.now()}.${randomUUID().slice(0, 8)}.tmp`;
      await writeFile(tmpPath, `${JSON.stringify(data, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
      await rename(tmpPath, authStatePath);
    } catch {
      // Best-effort persistence: runtime still works in-memory if disk is read-only.
    }
  }

  async function ensureAuthLoaded() {
    if (authLoadedFromDisk || !authStatePath) return;
    authLoadedFromDisk = true;
    const stored = await readAuthStore();
    for (const [url, entry] of Object.entries(stored)) {
      if (entry && typeof entry.password === 'string' && entry.password !== '' && !managedPasswords.has(url)) {
        managedPasswords.set(url, entry.password);
      }
    }
  }

  async function saveManagedPassword(url, password, pid = null) {
    managedPasswords.set(url, password);
    if (!authStatePath) return;
    const stored = await readAuthStore();
    stored[url] = { password, pid, updatedAt: now() };
    await writeAuthStore(stored);
  }

  async function clearManagedPassword(url) {
    if (!url) return;
    managedPasswords.delete(url);
    if (!authStatePath) return;
    const stored = await readAuthStore();
    if (url in stored) {
      delete stored[url];
      await writeAuthStore(stored);
    }
  }

  async function resolveManagedPassword(config, url) {
    if (config.serverPassword || baseEnv.OPENCODE_PASSWORD) return '';
    await ensureAuthLoaded();
    return managedPasswords.get(url) ?? '';
  }

  async function getWebAuth(config) {
    const url = serverUrl(config.serverHost, config.serverPort);
    if (config.serverPassword) {
      return { url, username: 'opencode', password: config.serverPassword, source: 'config' };
    }
    if (baseEnv.OPENCODE_PASSWORD) {
      return { url, username: 'opencode', password: baseEnv.OPENCODE_PASSWORD, source: 'env' };
    }
    await ensureAuthLoaded();
    const managed = managedPasswords.get(url) ?? '';
    return {
      url,
      username: 'opencode',
      password: managed,
      source: managed ? 'managed' : 'none',
    };
  }

  async function findBinary(configuredBin = '') {
    const key = configuredBin || '';
    const cached = binaryCache.get(key);
    if (cached && cached.ok) return cached;

    for (const candidate of await candidateBinaries(configuredBin, baseEnv.HOME || os.homedir())) {
      if (path.isAbsolute(candidate)) {
        if (await checkExec(candidate)) {
          const resolved = await resolveVersion(candidate);
          if (resolved.ok) binaryCache.set(key, resolved);
          return resolved;
        }
        continue;
      }
      try {
        const { stdout } = await runExecFile('which', [candidate], { timeout: 5000 });
        const resolvedPath = stdout.trim().split(/\r?\n/)[0]?.trim();
        if (resolvedPath) {
          const resolved = await resolveVersion(resolvedPath);
          if (resolved.ok) binaryCache.set(key, resolved);
          return resolved;
        }
      } catch {
        // try next candidate
      }
    }
    return { ok: false, path: null, version: null, error: 'opencode binary not found in PATH or common locations' };
  }

  async function resolveVersion(binPath) {
    try {
      const { stdout } = await runExecFile(binPath, ['--version'], { timeout: 5000 });
      return { ok: true, path: binPath, version: stdout.trim(), error: null };
    } catch (error) {
      // The executable exists; a failed --version probe (e.g. read-only runtime
      // cache/log dir) should not hide a usable binary. `ensureServer` will still
      // report a real failure if the binary cannot serve.
      return {
        ok: true,
        path: binPath,
        version: null,
        versionError: error instanceof Error ? error.message : String(error),
        error: null,
      };
    }
  }

  async function apiRequest(config, method, apiPath, {
    directory,
    params = {},
    body,
    allow404 = false,
    timeoutMs = 20_000,
    signal,
  } = {}) {
    if (typeof fetchImpl !== 'function') throw new Error('Global fetch is not available in this Node.js runtime');

    const base = serverUrl(config.serverHost, config.serverPort);
    const url = new URL(apiPath, `${base}/`);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }
    const managedPassword = await resolveManagedPassword(config, base);
    const headers = { ...authHeaders(config, baseEnv, managedPassword) };
    if (directory) headers['x-opencode-directory'] = directory;
    if (body !== undefined) headers['content-type'] = 'application/json';

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error(`OpenCode request timed out after ${timeoutMs}ms`)), timeoutMs);
    timer.unref?.();
    const onAbort = () => controller.abort(signal.reason ?? new Error('Aborted'));
    if (signal) {
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }

    try {
      const res = await fetchImpl(url, {
        method: method.toUpperCase(),
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      const text = await res.text();
      if (res.status === 404 && allow404) return { data: [] };
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status} for ${method.toUpperCase()} ${apiPath}: ${text.slice(0, 300)}`);
        err.status = res.status;
        throw err;
      }
      if (!text) return null;
      try {
        return JSON.parse(text);
      } catch (error) {
        throw new Error(`Invalid JSON from ${method.toUpperCase()} ${apiPath}: ${error instanceof Error ? error.message : String(error)}`);
      }
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    }
  }

  async function probeServer(config) {
    try {
      const info = await apiRequest(config, 'GET', '/api/info', { timeoutMs: 3000 });
      return { running: true, status: 200, info };
    } catch (error) {
      return {
        running: false,
        status: Number.isInteger(error?.status) ? error.status : null,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async function ensureServer(config) {
    const url = serverUrl(config.serverHost, config.serverPort);
    if (ensureInFlight.has(url)) return ensureInFlight.get(url);

    const promise = ensureServerInner(config, url);
    ensureInFlight.set(url, promise);
    try {
      return await promise;
    } finally {
      if (ensureInFlight.get(url) === promise) ensureInFlight.delete(url);
    }
  }

  async function ensureServerInner(config, url) {
    const initial = await probeServer(config);
    if (initial.running) {
      const bin = await findBinary(config.opencodeBin).catch(() => ({
        ok: false,
        path: null,
        version: null,
        error: null,
      }));
      return {
        ok: true,
        running: true,
        managed: (managedChild !== null && managedUrl === url) || managedPasswords.has(url),
        url,
        binary: bin,
        info: initial.info,
      };
    }

    const bin = await findBinary(config.opencodeBin);
    if (initial.status === 401 || initial.status === 403) {
      return {
        ok: false,
        running: false,
        managed: false,
        url,
        binary: bin,
        error: `An existing opencode serve at ${url} rejected authentication (HTTP ${initial.status}). Configure matching serverPassword in Settings, or stop the existing opencode serve process and retry.`,
      };
    }
    if (!config.autoStartServer) {
      return {
        ok: false,
        running: false,
        managed: false,
        url,
        binary: bin,
        error: `opencode serve is not running at ${url} and autoStartServer is disabled`,
      };
    }

    if (!bin.ok) {
      return { ok: false, running: false, managed: false, url: null, binary: bin, error: bin.error };
    }

    if (!isLoopbackHost(config.serverHost) && !(config.serverPassword || baseEnv.OPENCODE_PASSWORD)) {
      return {
        ok: false,
        running: false,
        managed: false,
        url,
        binary: bin,
        error: 'Refusing to auto-start opencode serve on a non-loopback host without serverPassword / OPENCODE_PASSWORD',
      };
    }

    if (managedChild && managedChild.exitCode === null) {
      managedChild.kill('SIGTERM');
      managedChild = null;
      if (managedUrl) await clearManagedPassword(managedUrl);
      managedUrl = null;
    }

    const explicitPassword = config.serverPassword || baseEnv.OPENCODE_PASSWORD || '';
    const spawnPassword = explicitPassword || randomBytes(24).toString('base64url');
    const env = await buildSpawnEnv(config, bin.path, baseEnv);
    env.OPENCODE_PASSWORD = spawnPassword;
    const child = spawnProc(
      bin.path,
      ['serve', '--hostname', config.serverHost, '--port', String(config.serverPort)],
      { stdio: ['ignore', 'ignore', 'pipe'], detached: false, env },
    );
    if (!explicitPassword) {
      managedPasswords.set(url, spawnPassword);
    }
    let stderr = '';
    child.stderr?.on?.('data', (chunk) => {
      if (stderr.length < 4096) stderr += String(chunk);
    });
    child.once?.('exit', () => {
      if (managedChild === child) {
        managedChild = null;
        managedUrl = null;
        if (!explicitPassword) void clearManagedPassword(url);
      }
    });
    managedChild = child;
    managedUrl = url;

    const deadline = now() + 12_000;
    while (now() < deadline) {
      if (child.exitCode !== null) {
        if (managedChild === child) {
          managedChild = null;
          managedUrl = null;
        }
        if (!explicitPassword) managedPasswords.delete(url);
        return {
          ok: false,
          running: false,
          managed: false,
          url,
          binary: bin,
          error: `opencode serve exited early (${child.exitCode})${stderr ? `: ${stderr.trim()}` : ''}`,
        };
      }
      const probe = await probeServer(config);
      if (probe.running) {
        if (!explicitPassword) {
          await saveManagedPassword(url, spawnPassword, child.pid ?? null);
        }
        return { ok: true, running: true, managed: true, url, binary: bin, info: probe.info };
      }
      await wait(300);
    }

    if (managedChild === child && child.exitCode === null) {
      child.kill('SIGTERM');
      managedChild = null;
      managedUrl = null;
    }
    if (!explicitPassword) managedPasswords.delete(url);
    return {
      ok: false,
      running: false,
      managed: false,
      url,
      binary: bin,
      error: `Timed out waiting for opencode serve at ${url}`,
    };
  }

  async function createAndPrompt(config, { directory, title, agent, prompt }) {
    const srv = await ensureServer(config);
    if (!srv.ok) throw new Error(srv.error);

    const created = await apiRequest(config, 'POST', '/api/session', {
      directory,
      body: {
        title,
        agent: agent || config.defaultAgent || 'orchestrator',
        location: { directory },
      },
    });
    const session = created?.data ?? created;
    if (!session?.id) throw new Error('OpenCode /api/session did not return a session id');

    const sent = await apiRequest(
      config,
      'POST',
      `/api/session/${encodeURIComponent(session.id)}/prompt`,
      { directory, body: { text: prompt } },
    );
    const message = sent?.data ?? sent;
    idleSince.delete(session.id);
    return {
      serverUrl: srv.url,
      sessionId: session.id,
      messageId: message?.id ?? null,
    };
  }

  async function sendReply(config, { sessionId, directory, text, delivery }) {
    const body = { text, resume: true };
    if (delivery) body.delivery = delivery;
    const sent = await apiRequest(
      config,
      'POST',
      `/api/session/${encodeURIComponent(sessionId)}/prompt`,
      { directory, body },
    );
    idleSince.delete(sessionId);
    return sent?.data ?? sent;
  }

  async function getActiveMap(config) {
    const res = await apiRequest(config, 'GET', '/api/session/active', { allow404: true });
    const raw = res?.data ?? res;
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  }

  async function listSessions(config, { directory, parentID, limit = 20, order = 'desc' } = {}) {
    const res = await apiRequest(config, 'GET', '/api/session', {
      directory,
      params: { limit, order, parentID },
    });
    const raw = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
    return raw;
  }

  async function getSessionMessages(config, { sessionId, directory, limit = 20, order = 'desc' }) {
    const res = await apiRequest(
      config,
      'GET',
      `/api/session/${encodeURIComponent(sessionId)}/message`,
      { directory, params: { limit, order } },
    );
    return Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
  }

  async function inspectSession(config, {
    sessionId,
    directory,
    settleMs = 8000,
    activeMap: providedActiveMap,
  } = {}) {
    const sid = encodeURIComponent(sessionId);
    const activeMap = providedActiveMap ?? await getActiveMap(config);
    const [permRes, formRes, sessionRes] = await Promise.all([
      apiRequest(config, 'GET', `/api/session/${sid}/permission`, { directory, allow404: true }),
      apiRequest(config, 'GET', `/api/session/${sid}/form`, { directory, allow404: true }),
      apiRequest(config, 'GET', `/api/session/${sid}`, { directory }),
    ]);

    const permissions = (Array.isArray(permRes) ? permRes : Array.isArray(permRes?.data) ? permRes.data : [])
      .filter((p) => p?.sessionID === undefined || p.sessionID === sessionId);
    const forms = (Array.isArray(formRes) ? formRes : Array.isArray(formRes?.data) ? formRes.data : [])
      .filter((f) => f?.sessionID === undefined || f.sessionID === sessionId);

    const session = sessionRes?.data ?? sessionRes ?? {};
    const busyAt = Number(session?.time?.busy ?? 0);
    const idleAt = Number(session?.time?.idle ?? 0);
    const isActive = typeof activeMap?.[sessionId]?.type === 'string';
    const isBusyByClock = busyAt > idleAt;

    if (permissions.length > 0 || forms.length > 0) {
      idleSince.delete(sessionId);
      return {
        status: 'input_required',
        permissions,
        forms,
        outcome: session?.outcome ?? null,
      };
    }

    if (isActive || isBusyByClock || idleAt === 0) {
      idleSince.delete(sessionId);
      return {
        status: 'running',
        permissions: [],
        forms: [],
        outcome: session?.outcome ?? null,
        agent: session?.agent ?? null,
        model: session?.model ?? null,
      };
    }

    const firstIdleAt = idleSince.get(sessionId);
    if (firstIdleAt === undefined) {
      idleSince.set(sessionId, now());
      if (settleMs > 0) {
        return {
          status: 'settling',
          permissions: [],
          forms: [],
          outcome: session?.outcome ?? null,
          agent: session?.agent ?? null,
          model: session?.model ?? null,
        };
      }
    } else if (now() - firstIdleAt < settleMs) {
      return {
        status: 'settling',
        permissions: [],
        forms: [],
        outcome: session?.outcome ?? null,
        agent: session?.agent ?? null,
        model: session?.model ?? null,
      };
    }

    const rows = await getSessionMessages(config, { sessionId, directory, limit: 3, order: 'desc' });
    const latest = rows[0];
    const idleMarker = rows.find((m) => m?.type === 'idle');
    const lastAssistant = rows.find((m) => m?.type === 'assistant');
    const parts = Array.isArray(lastAssistant?.content) ? lastAssistant.content : [];
    const preview = parts
      .filter((p) => p?.type === 'text' && typeof p.text === 'string')
      .map((p) => p.text)
      .join('\n')
      .trim();

    const outcome = idleMarker?.outcome ?? session?.outcome ?? 'succeeded';
    const status = outcome === 'interrupted' ? 'cancelled' : outcome === 'failed' ? 'failed' : 'completed';
    return {
      status,
      outcome,
      error: status === 'failed' ? (idleMarker?.error ?? null) : null,
      lastAssistantPreview: preview.length > 400 ? `${preview.slice(0, 400)}...` : preview,
      permissions: [],
      forms: [],
      latestMessageType: latest?.type ?? null,
      agent: session?.agent ?? null,
      model: session?.model ?? null,
    };
  }

  async function replyPermission(config, { sessionId, requestId, decision, message, directory }) {
    const body = { decision };
    if (message) body.message = message;
    return apiRequest(
      config,
      'POST',
      `/api/session/${encodeURIComponent(sessionId)}/permission/${encodeURIComponent(requestId)}/reply`,
      { directory, body },
    );
  }

  async function replyForm(config, { sessionId, formId, answer, directory }) {
    return apiRequest(
      config,
      'POST',
      `/api/session/${encodeURIComponent(sessionId)}/form/${encodeURIComponent(formId)}/reply`,
      { directory, body: { answer } },
    );
  }

  async function interruptSession(config, { sessionId, directory }) {
    return apiRequest(
      config,
      'POST',
      `/api/session/${encodeURIComponent(sessionId)}/interrupt`,
      { directory },
    );
  }

  async function getSessionDiff(config, { sessionId, directory }) {
    return apiRequest(
      config,
      'GET',
      `/api/session/${encodeURIComponent(sessionId)}/diff`,
      { directory, allow404: true },
    );
  }

  /**
   * Subscribe to OpenCode SSE events. The event payload is intentionally passed
   * through opaquely; callers can debounce and refresh authoritative snapshots.
   */
  async function subscribeEvents(config, { signal, onEvent, onStatus } = {}) {
    if (typeof fetchImpl !== 'function') throw new Error('Global fetch is not available in this Node.js runtime');
    const base = serverUrl(config.serverHost, config.serverPort);
    const url = new URL('/api/event', `${base}/`);
    const managedPassword = await resolveManagedPassword(config, base);
    const headers = { ...authHeaders(config, baseEnv, managedPassword), accept: 'text/event-stream' };
    let response;
    try {
      response = await fetchImpl(url, { method: 'GET', headers, signal });
      if (!response.ok) throw new Error(`HTTP ${response.status} subscribing to /api/event`);
      if (!response.body) throw new Error('OpenCode /api/event returned no response body');
      onStatus?.('connected');
    } catch (error) {
      if (!signal?.aborted) onStatus?.('error', error);
      throw error;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        buffer = buffer.replace(/\r\n/g, '\n');
        let separator;
        while ((separator = buffer.indexOf('\n\n')) >= 0) {
          const block = buffer.slice(0, separator);
          buffer = buffer.slice(separator + 2);
          const dataLines = [];
          for (const line of block.split('\n')) {
            if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
          }
          if (dataLines.length === 0) continue;
          const raw = dataLines.join('\n');
          let event = raw;
          try {
            event = JSON.parse(raw);
          } catch {
            // Keep raw string event.
          }
          onEvent?.(event);
        }
      }
    } catch (error) {
      if (!signal?.aborted) onStatus?.('error', error);
      throw error;
    } finally {
      try {
        await reader.cancel();
      } catch {
        // ignore
      }
      onStatus?.('disconnected');
    }
  }

  function dispose({ force = true } = {}) {
    if (!force) return false;
    let killed = false;
    const urlToClear = managedUrl;
    if (managedChild && managedChild.exitCode === null) {
      managedChild.kill('SIGTERM');
      killed = true;
    }
    managedChild = null;
    managedUrl = null;
    if (urlToClear) void clearManagedPassword(urlToClear);
    return killed;
  }

  return {
    findBinary,
    probeServer,
    ensureServer,
    getWebAuth,
    createAndPrompt,
    sendReply,
    getActiveMap,
    listSessions,
    getSessionMessages,
    inspectSession,
    replyPermission,
    replyForm,
    interruptSession,
    getSessionDiff,
    subscribeEvents,
    dispose,
  };
}
