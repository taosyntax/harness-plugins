/**
 * Host half of the Performance plugin.
 *
 * It registers one host-only, incrementally folded Session projection and two
 * authenticated read routes. It never writes Session events, changes prompts,
 * or sends data off the machine.
 */

import {
  PROJECTION_KEY,
  CONFIG_PROJECTION_KEY,
  buildOverview,
  buildSessionDetail,
  configProjection,
  perfTurnsProjection,
} from './metrics.js';

/** Host services required to project, read, and serve metrics. */
export const inject = [
  'sessionProjections',
  'sessionQuery',
  'sessionData',
  'sessionController',
  'sessions',
  'connection',
];

const ROUTE_PREFIX = '/api/dsh-model-performance';
const SCAN_CONCURRENCY = 8;

/**
 * How far before the requested window a Session's last user prompt may be while
 * the Session can still contribute to the window. A turn that started just
 * before a boundary can keep producing steps after it, so keep a one-day safety
 * margin on `summary.updatedAt` (the latest user-prompt timestamp).
 */
const WINDOW_PREFILTER_LOOKBACK_MS = 24 * 60 * 60 * 1000;

class HttpError extends Error {
  /**
   * @param {number} status - HTTP status code.
   * @param {string} code - Stable error code for the Client.
   * @param {string} message - Human-readable diagnostic.
   */
  constructor(status, code, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

function ok(value, status = 200) {
  return Response.json({ ok: true, value }, {
    status,
    headers: { 'cache-control': 'no-store' },
  });
}

function fail(status, code, message) {
  return Response.json({ ok: false, error: { code, message } }, {
    status,
    headers: { 'cache-control': 'no-store' },
  });
}

async function readJson(request) {
  const text = await request.text();
  if (text.trim() === '') return {};
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new HttpError(400, 'bad-request', 'Request body must be valid JSON');
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'bad-request', 'Request body must be a JSON object');
  }
  return body;
}

function parseWindow(body) {
  const read = (name) => {
    const value = body[name];
    if (value === undefined || value === null) return null;
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new HttpError(400, 'bad-request', `${name} must be a finite number of milliseconds`);
    }
    return value;
  };
  const from = read('from');
  const to = read('to');
  if (from !== null && to !== null && from >= to) {
    throw new HttpError(400, 'bad-request', 'from must be earlier than to');
  }
  return { from, to };
}

function readSessionId(body) {
  const value = body.sessionId;
  if (typeof value !== 'string' || value.length === 0 || value.length > 512) {
    throw new HttpError(400, 'bad-request', 'sessionId must be a non-empty string');
  }
  return value;
}

function parseOptionalModelKey(body) {
  const value = body.modelKey;
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > 256) {
    throw new HttpError(400, 'bad-request', 'modelKey must be a string');
  }
  return value;
}

function parseTzOffsetMinutes(body) {
  const value = body.tzOffsetMinutes;
  if (value === undefined || value === null) return 0;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < -840 || value > 840) {
    throw new HttpError(400, 'bad-request', 'tzOffsetMinutes must be a finite number between -840 and 840');
  }
  return Math.trunc(value);
}

function parseOptionalCompareWindow(body) {
  const rawFrom = body.compareFrom;
  const rawTo = body.compareTo;
  const hasFrom = rawFrom !== undefined && rawFrom !== null;
  const hasTo = rawTo !== undefined && rawTo !== null;
  if (!hasFrom && !hasTo) return null;
  if (!hasFrom || !hasTo) {
    throw new HttpError(400, 'bad-request', 'compareFrom and compareTo must both be provided');
  }
  if (
    typeof rawFrom !== 'number'
    || !Number.isFinite(rawFrom)
    || typeof rawTo !== 'number'
    || !Number.isFinite(rawTo)
  ) {
    throw new HttpError(400, 'bad-request', 'compareFrom and compareTo must be finite numbers of milliseconds');
  }
  if (rawFrom >= rawTo) {
    throw new HttpError(400, 'bad-request', 'compareFrom must be earlier than compareTo');
  }
  return { from: rawFrom, to: rawTo };
}

function titleOf(summary, observation) {
  const observed = observation.projections?.values?.title;
  if (typeof observed === 'string' && observed.length > 0) return observed;
  const hinted = summary.projections?.values?.title;
  if (typeof hinted === 'string' && hinted.length > 0) return hinted;
  return null;
}

async function mapLimit(items, limit, worker, signal) {
  const results = new Array(items.length);
  let next = 0;
  const run = async () => {
    for (;;) {
      if (signal?.aborted) {
        throw signal.reason instanceof Error ? signal.reason : new Error('Request aborted');
      }
      const index = next;
      next += 1;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  };
  const runners = [];
  for (let index = 0; index < Math.min(limit, items.length); index += 1) runners.push(run());
  await Promise.all(runners);
  return results;
}

/**
 * Whether a Session summary can contain activity inside `window`.
 *
 * `summary.updatedAt` is max(createdAt, lastPromptAt), not the last event time:
 * a turn that started before a window boundary can still produce steps inside
 * it. A one-day lookback covers that, running Sessions are always included, and
 * a missing timestamp is never treated as proof that the Session is idle.
 */
export function sessionMayOverlapWindow(
  summary,
  window,
  lookbackMs = WINDOW_PREFILTER_LOOKBACK_MS,
) {
  const from = window?.from;
  if (from === null || from === undefined) return true;
  if (summary?.running === true) return true;
  const updatedAt = summary?.updatedAt;
  if (typeof updatedAt !== 'number' || !Number.isFinite(updatedAt)) return true;
  return updatedAt >= from - lookbackMs;
}

/**
 * Install the host projection and its two read routes.
 * @param {object} ctx - Cordis Host context.
 */
export function apply(ctx) {
  let projectionRegistration = null;
  let configProjectionRegistration = null;

  ctx.effect(() => {
    const pending = ctx.sessionProjections.register(perfTurnsProjection);
    projectionRegistration = pending;
    pending.then(undefined, (error) => {
      ctx.logger?.warn?.('dsh-model-performance: projection registration failed:', error);
    });
    return () => {
      void pending.then((handle) => handle.dispose(), () => {});
    };
  }, 'dsh-model-performance: perfTurns projection');

  ctx.effect(() => {
    const pending = ctx.sessionProjections.register(configProjection);
    configProjectionRegistration = pending;
    pending.then(undefined, (error) => {
      ctx.logger?.warn?.('dsh-model-performance: config projection registration failed:', error);
    });
    return () => {
      void pending.then((handle) => handle.dispose(), () => {});
    };
  }, 'dsh-model-performance: perfConfig projection');

  // Session id -> { updatedAt, live, entry } for cold Sessions whose log has not
  // changed since the last read. Live Sessions are always refreshed.
  const cache = new Map();

  const ensureProjection = async () => {
    if (projectionRegistration === null || configProjectionRegistration === null) {
      throw new Error('Performance projections are not registered');
    }
    await Promise.all([projectionRegistration, configProjectionRegistration]);
  };

  const readEntry = async (summary, signal) => {
    const cached = cache.get(summary.sessionId);
    const isLive = ctx.sessions.get(summary.sessionId) !== undefined;
    if (
      !isLive
      && !summary.running
      && cached !== undefined
      && cached.live === false
      && cached.updatedAt === summary.updatedAt
    ) {
      return cached.entry;
    }

    // `none` skips folding every other registered projection here. Reading
    // `perfTurns` below folds only that unit on demand through its state cell.
    const observation = await ctx.sessionQuery.observeSession(summary.sessionId, {
      signal,
      projectionMode: 'none',
    });
    try {
      const stateEntry = ctx.sessionData.getState(observation.data, PROJECTION_KEY);
      if (stateEntry === undefined) throw new Error('Performance projection state is unavailable');
      if (stateEntry.meta?.error === true) throw stateEntry.error ?? new Error('Performance projection failed');
      const configStateEntry = ctx.sessionData.getState(observation.data, CONFIG_PROJECTION_KEY);
      if (configStateEntry?.meta?.error === true) {
        throw configStateEntry.error ?? new Error('Performance config projection failed');
      }
      const header = observation.header;
      const entry = {
        sessionId: summary.sessionId,
        title: titleOf(summary, observation),
        cwd: header.cwd ?? summary.cwd ?? null,
        origin: header.origin ?? summary.origin ?? null,
        parentSessionId: header.parentSession ?? summary.parentSessionId ?? null,
        updatedAt: summary.updatedAt,
        createdAt: header.createdAt,
        running: summary.running === true,
        agentPreset: header.agentPreset ?? null,
        state: stateEntry.value,
        configState: configStateEntry?.value ?? null,
      };
      cache.set(summary.sessionId, {
        updatedAt: summary.updatedAt,
        live: observation.source === 'live',
        entry,
      });
      return entry;
    } finally {
      observation[Symbol.dispose]();
    }
  };

  const loadEntries = async (signal, window) => {
    const listed = await ctx.sessionController.list({}, signal);
    const summaries = Array.isArray(listed?.items) ? listed.items : [];
    const candidates = [];
    let skipped = 0;
    for (const summary of summaries) {
      if (summary.blank === true) continue;
      if (summary.formatStatus === 'migration-required') {
        skipped += 1;
        continue;
      }
      candidates.push(summary);
    }

    const activeIds = new Set(candidates.map((summary) => summary.sessionId));
    for (const id of cache.keys()) {
      if (!activeIds.has(id)) cache.delete(id);
    }

    // The default range is Today, yet a full scan reads every historical
    // Session. Only read candidates whose last prompt can still overlap the
    // window; the rest cannot contribute a step or turn inside it.
    const scoped = candidates.filter((summary) => sessionMayOverlapWindow(summary, window));

    const results = await mapLimit(scoped, SCAN_CONCURRENCY, async (summary) => {
      try {
        return { ok: true, entry: await readEntry(summary, signal) };
      } catch (error) {
        if (signal?.aborted) throw error;
        ctx.logger?.warn?.(`dsh-model-performance: skipped Session ${summary.sessionId}:`, error);
        return { ok: false, error };
      }
    }, signal);

    const entries = [];
    let failed = 0;
    for (const result of results) {
      if (result.ok) entries.push(result.entry);
      else failed += 1;
    }
    return {
      entries,
      scanned: candidates.length,
      skippedSessions: skipped + failed,
      sessionsRead: scoped.length,
    };
  };

  const findSummary = async (sessionId, signal) => {
    const listed = await ctx.sessionController.list({}, signal);
    const summaries = Array.isArray(listed?.items) ? listed.items : [];
    const summary = summaries.find((item) => item.sessionId === sessionId);
    if (summary === undefined) throw new HttpError(404, 'not-found', 'Session not found');
    return summary;
  };

  const handleOverview = async (request) => {
    try {
      const startedAt = Date.now();
      const body = await readJson(request);
      const window = parseWindow(body);
      const compareWindow = parseOptionalCompareWindow(body);
      const modelKey = parseOptionalModelKey(body);
      const tzOffsetMinutes = parseTzOffsetMinutes(body);
      await ensureProjection();
      const { entries, scanned, skippedSessions, sessionsRead } = await loadEntries(request.signal, window);
      const value = buildOverview(entries, window, {
        scannedSessions: scanned,
        skippedSessions,
        modelKey,
        tzOffsetMinutes,
        compareWindow,
      });
      const diagnostics = {
        elapsedMs: Date.now() - startedAt,
        sessionsConsidered: scanned,
        sessionsRead,
        sessionsIncluded: value.sessions.length,
      };
      value.diagnostics = diagnostics;
      ctx.logger?.debug?.(`dsh-model-performance: overview ${diagnostics.elapsedMs} ms (${sessionsRead}/${scanned} sessions read, ${diagnostics.sessionsIncluded} included)`);
      return ok(value);
    } catch (error) {
      if (request.signal?.aborted) return new Response(null, { status: 499 });
      if (error instanceof HttpError) return fail(error.status, error.code, error.message);
      ctx.logger?.warn?.('dsh-model-performance: overview failed:', error);
      return fail(500, 'internal', error instanceof Error ? error.message : String(error));
    }
  };

  const handleSession = async (request) => {
    try {
      const body = await readJson(request);
      const window = parseWindow(body);
      const sessionId = readSessionId(body);
      await ensureProjection();
      const summary = await findSummary(sessionId, request.signal);
      const entry = await readEntry(summary, request.signal);
      return ok(buildSessionDetail(entry, window));
    } catch (error) {
      if (request.signal?.aborted) return new Response(null, { status: 499 });
      if (error instanceof HttpError) return fail(error.status, error.code, error.message);
      ctx.logger?.warn?.('dsh-model-performance: session detail failed:', error);
      return fail(500, 'internal', error instanceof Error ? error.message : String(error));
    }
  };

  ctx.effect(() => ctx.connection.fetch.register({
    path: `${ROUTE_PREFIX}/overview`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: handleOverview,
  }), 'dsh-model-performance: overview route');

  ctx.effect(() => ctx.connection.fetch.register({
    path: `${ROUTE_PREFIX}/session`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: handleSession,
  }), 'dsh-model-performance: session route');
}
