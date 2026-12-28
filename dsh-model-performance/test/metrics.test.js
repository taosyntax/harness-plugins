import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPerfEvent,
  buildOverview,
  buildSessionDetail,
  createInitialState,
  perfTurnsProjection,
  configProjection,
} from '../metrics.js';

function event(seq, type, time, data) {
  return { seq, type, time, data };
}

function entry(state, extra = {}) {
  return {
    sessionId: 's1',
    title: 'Session one',
    cwd: '/tmp/project',
    origin: null,
    parentSessionId: null,
    updatedAt: 1000,
    createdAt: 1000,
    running: false,
    state,
    ...extra,
  };
}

function fold(events, initial = createInitialState(0)) {
  return events.reduce((state, item) => applyPerfEvent(state, item), initial);
}

const ALL = { from: null, to: null };

test('one completed turn yields per-step and per-turn timing, tokens, cache and tools', () => {
  const state = fold([
    event(0, 'turn/start', 1000, { turn: 1 }),
    event(1, 'user/message', 1010, {
      source: { kind: 'user' },
      content: [{ type: 'text', text: 'hello world' }],
    }),
    event(2, 'step/start', 1020, { turn: 1, step: 1 }),
    event(3, 'assistant/attempt', 1300, {
      turn: 1,
      step: 1,
      stream: [{ type: 'chunk', time: 1200, chunk: { type: 'text-delta', text: 'a' } }],
    }),
    event(4, 'llm/retry', 1310, { turn: 1, step: 1, retry: 1 }),
    event(5, 'assistant/message', 2000, {
      turn: 1,
      step: 1,
      stream: [],
      usage: { inputTokens: 100, outputTokens: 50, cacheReadTokens: 80, cacheWriteTokens: 5 },
    }),
    event(6, 'tool/call', 2050, { turn: 1, step: 1, callId: 'c1', name: 'read' }),
    event(7, 'tool/result', 2150, {
      turn: 1,
      step: 1,
      message: { source: { callId: 'c1' }, isError: false },
    }),
    event(8, 'step/end', 2200, { turn: 1, step: 1 }),
    event(9, 'turn/end', 2500, { turn: 1, reason: { kind: 'completed' } }),
  ]);

  assert.equal(state.v, perfTurnsProjection.stateVersion);
  assert.equal(state.turns.length, 1);
  const turn = state.turns[0];
  assert.equal(turn.prompt, 'hello world');
  assert.equal(turn.ended, true);
  assert.equal(turn.steps.length, 1);

  const step = turn.steps[0];
  assert.equal(step.completed, true);
  assert.equal(step.ttftMs, 180); // 1200 first token - 1020 step start
  assert.equal(step.modelMs, 980); // 2000 message - 1020 step start
  assert.equal(step.decodeMs, 800); // 2000 message - 1200 first token
  assert.equal(step.toolMs, 100);
  assert.equal(step.toolCalls, 1);
  assert.equal(step.toolErrors, 0);
  assert.equal(step.retries, 1);
  assert.equal(step.promptTokens, 185);
  assert.equal(step.uncachedInputTokens, 100);
  assert.equal(step.outputTokens, 50);
  assert.equal(step.cacheReadTokens, 80);
  assert.equal(step.cacheWriteTokens, 5);

  const detail = buildSessionDetail(entry(state), ALL);
  assert.equal(detail.turns.length, 1);
  const view = detail.turns[0];
  assert.equal(view.e2eMs, 1500);
  assert.equal(view.ttftMs, 200);
  assert.equal(view.requests, 1);
  assert.equal(view.retries, 1);
  assert.equal(view.toolMs, 100);
  assert.equal(view.promptTokens, 185);
  assert.equal(view.totalTokens, 235);
  assert.equal(view.usageRequests, 1);
  assert.ok(Math.abs(view.tpotMs - 16) < 1e-9);
  assert.ok(Math.abs(view.speedTps - 62.5) < 1e-9);
  assert.equal(view.cacheHitRate, 80 / 185);

  const overview = buildOverview([entry(state)], ALL, { scannedSessions: 1, skippedSessions: 0 });
  assert.equal(overview.cards.requests, 1);
  assert.equal(overview.cards.totalTokens, 235);
  assert.equal(overview.cards.promptTokens, 185);
  assert.equal(overview.cards.sessions, 1);
  assert.equal(overview.cards.turns, 1);
  assert.equal(overview.sample.tpotCovered, 1);
  assert.equal(overview.sample.usageCoverage, 1);
  assert.equal(overview.sample.tpotCoverage, 1);
  assert.equal(overview.sample.turnsStarted, 1);
  assert.equal(overview.latency.quantiles.ttft.p95, 180);
  assert.equal(overview.latency.quantiles.e2e.p50, 1500);
  assert.equal(overview.latency.quantiles.tpot.p50, 16);
  assert.equal(overview.sessions.length, 1);
  assert.equal(overview.sessions[0].totalTokens, 235);
});

test('first-token and usage readers understand packed stream records', () => {
  const state = fold([
    event(0, 'turn/start', 1000, { turn: 1 }),
    event(1, 'step/start', 1000, { turn: 1, step: 1 }),
    event(2, 'assistant/message', 2000, {
      turn: 1,
      step: 1,
      stream: [
        { type: 'text-chunks', time0: 1100, index: 0, dt: [200, 100], texts: ['', 'a', 'b'] },
        { type: 'chunk', time: 1900, chunk: { type: 'usage', usage: { inputTokens: 10, outputTokens: 4 } } },
      ],
    }),
    event(3, 'step/end', 2100, { turn: 1, step: 1 }),
    event(4, 'turn/end', 2200, { turn: 1, reason: { kind: 'completed' } }),
  ]);
  const step = state.turns[0].steps[0];
  assert.equal(step.firstTokenTime, 1300);
  assert.equal(step.ttftMs, 300);
  assert.equal(step.decodeMs, 700);
  assert.equal(step.promptTokens, 10);
  assert.equal(step.outputTokens, 4);
  // The omitted data.usage falls back to the packed stream's last usage chunk.
  assert.equal(step.uncachedInputTokens, 10);
});

test('interrupted and failed steps are reported but excluded from latency and token samples', () => {
  const state = fold([
    event(0, 'turn/start', 1000, { turn: 1 }),
    event(1, 'step/start', 1000, { turn: 1, step: 1 }),
    event(2, 'assistant/message', 1500, {
      turn: 1,
      step: 1,
      stream: [{ type: 'chunk', time: 1100, chunk: { type: 'text-delta', text: 'x' } }],
      usage: { inputTokens: 10, outputTokens: 2 },
      interrupted: true,
    }),
    event(3, 'step/end', 1600, { turn: 1, step: 1 }),
    event(4, 'step/start', 1700, { turn: 1, step: 2 }),
    event(5, 'step/end', 1800, { turn: 1, step: 2 }),
    event(6, 'turn/end', 1900, { turn: 1, reason: { kind: 'aborted' } }),
  ]);
  const detail = buildSessionDetail(entry(state), ALL);
  assert.equal(detail.turns[0].steps.length, 2);
  assert.equal(detail.turns[0].steps[0].status, 'interrupted');
  assert.equal(detail.turns[0].steps[1].status, 'incomplete');
  assert.equal(detail.turns[0].requests, 0);
  assert.equal(detail.turns[0].totalTokens, 0);
  assert.equal(detail.turns[0].interruptedSteps, 1);
  assert.equal(detail.turns[0].unfinishedSteps, 1);
  assert.equal(detail.turns[0].normalEnded, false);

  const overview = buildOverview([entry(state)], ALL);
  assert.equal(overview.cards.requests, 0);
  assert.equal(overview.sample.interruptedSteps, 1);
  assert.equal(overview.sample.unfinishedSteps, 1);
  assert.equal(overview.sample.completedRequests, 0);
  assert.equal(overview.sample.tpotCoverage, null);
  assert.equal(overview.sample.otherEndedTurns, 1);
  assert.equal(overview.latency.avgE2eMs, null);
});

test('fork-inherited events do not create duplicate metrics', () => {
  const inherited = fold(
    [
      event(0, 'turn/start', 500, { turn: 1 }),
      event(1, 'step/start', 510, { turn: 1, step: 1 }),
    ],
    createInitialState(2),
  );
  assert.equal(inherited.turns.length, 0);
  const state = fold(
    [
      event(2, 'assistant/message', 900, {
        turn: 1,
        step: 1,
        stream: [{ type: 'chunk', time: 800, chunk: { type: 'text-delta', text: 'x' } }],
        usage: { inputTokens: 5, outputTokens: 1 },
      }),
      event(3, 'step/end', 950, { turn: 1, step: 1 }),
      event(4, 'turn/end', 1000, { turn: 1, reason: { kind: 'completed' } }),
      event(5, 'turn/start', 1100, { turn: 2 }),
      event(6, 'step/start', 1100, { turn: 2, step: 1 }),
      event(7, 'assistant/message', 1600, {
        turn: 2,
        step: 1,
        stream: [{ type: 'chunk', time: 1200, chunk: { type: 'text-delta', text: 'y' } }],
        usage: { inputTokens: 10, outputTokens: 2 },
      }),
      event(8, 'step/end', 1700, { turn: 2, step: 1 }),
      event(9, 'turn/end', 1800, { turn: 2, reason: { kind: 'completed' } }),
    ],
    inherited,
  );
  // The inherited turn has no owned turn/start, so the owned suffix creates a
  // partial turn; only the complete owned turn contributes E2E.
  const detail = buildSessionDetail(entry(state), ALL);
  assert.equal(detail.turns.length, 2);
  assert.equal(detail.turns[0].startTime, null);
  assert.equal(detail.turns[0].e2eMs, null);
  assert.equal(detail.turns[0].requests, 1);
  assert.equal(detail.turns[1].requests, 1);
  const overview = buildOverview([entry(state)], ALL);
  assert.equal(overview.cards.requests, 2);
  assert.equal(overview.sample.completedTurns, 2);
  assert.equal(overview.latency.samples.e2e, 1);
});

test('window bounds use step start for request samples and turn start for E2E', () => {
  const state = fold([
    event(0, 'turn/start', 1000, { turn: 1 }),
    event(1, 'step/start', 1000, { turn: 1, step: 1 }),
    event(2, 'assistant/message', 1400, {
      turn: 1,
      step: 1,
      stream: [{ type: 'chunk', time: 1100, chunk: { type: 'text-delta', text: 'a' } }],
      usage: { inputTokens: 10, outputTokens: 5 },
    }),
    event(3, 'step/end', 1500, { turn: 1, step: 1 }),
    event(4, 'turn/end', 1600, { turn: 1, reason: { kind: 'completed' } }),
    event(5, 'turn/start', 2000, { turn: 2 }),
    event(6, 'step/start', 2100, { turn: 2, step: 1 }),
    event(7, 'assistant/message', 2600, {
      turn: 2,
      step: 1,
      stream: [{ type: 'chunk', time: 2300, chunk: { type: 'text-delta', text: 'b' } }],
      usage: { inputTokens: 20, outputTokens: 8 },
    }),
    event(8, 'step/end', 2700, { turn: 2, step: 1 }),
    event(9, 'turn/end', 2800, { turn: 2, reason: { kind: 'completed' } }),
  ]);

  const morning = buildOverview([entry(state)], { from: 0, to: 2000 });
  assert.equal(morning.cards.requests, 1);
  assert.equal(morning.cards.totalTokens, 15);
  assert.equal(morning.sample.completedTurns, 1);
  assert.equal(morning.latency.quantiles.e2e.p50, 600);

  const afternoon = buildOverview([entry(state)], { from: 2000, to: 3000 });
  assert.equal(afternoon.cards.requests, 1);
  assert.equal(afternoon.cards.totalTokens, 28);
  assert.equal(afternoon.latency.quantiles.ttft.p50, 200);
  assert.equal(afternoon.latency.quantiles.e2e.p50, 800);

  // Turn 2 started in the afternoon, so the morning E2E boundary is its own start.
  const evening = buildOverview([entry(state)], { from: 2800, to: 3000 });
  assert.equal(evening.sessions.length, 0);

  const detailAfternoon = buildSessionDetail(entry(state), { from: 2000, to: 3000 });
  assert.equal(detailAfternoon.turns.length, 1);
  assert.equal(detailAfternoon.turns[0].turn, 2);
});

test('parallel tool calls use their union as tool time', () => {
  const state = fold([
    event(0, 'turn/start', 1000, { turn: 1 }),
    event(1, 'step/start', 1000, { turn: 1, step: 1 }),
    event(2, 'assistant/message', 1500, {
      turn: 1,
      step: 1,
      stream: [{ type: 'chunk', time: 1200, chunk: { type: 'text-delta', text: 'a' } }],
      usage: { inputTokens: 10, outputTokens: 5 },
    }),
    event(3, 'tool/call', 1600, { turn: 1, step: 1, callId: 'a', name: 'x' }),
    event(4, 'tool/call', 1650, { turn: 1, step: 1, callId: 'b', name: 'y' }),
    event(5, 'tool/result', 1900, { turn: 1, step: 1, message: { source: { callId: 'a' } } }),
    event(6, 'tool/result', 1950, { turn: 1, step: 1, message: { source: { callId: 'b' } } }),
    event(7, 'step/end', 2000, { turn: 1, step: 1 }),
    event(8, 'turn/end', 2100, { turn: 1, reason: { kind: 'completed' } }),
  ]);
  const step = state.turns[0].steps[0];
  assert.equal(step.toolMs, 350);
  assert.equal(step.toolCalls, 2);
});

test('uninteresting events preserve the state reference', () => {
  const state = createInitialState(0);
  assert.equal(applyPerfEvent(state, event(0, 'request/header', 100, {})), state);
  const forked = createInitialState(1);
  assert.equal(applyPerfEvent(forked, event(0, 'turn/start', 100, { turn: 1 })), forked);
});

test('a running turn with no finalized step still appears in the window', () => {
  const state = fold([
    event(0, 'turn/start', 1000, { turn: 1 }),
  ]);
  const window = { from: 0, to: 2000 };
  const overview = buildOverview([entry(state)], window);
  assert.equal(overview.cards.turns, 1);
  assert.equal(overview.cards.requests, 0);
  assert.equal(overview.sample.turnsStarted, 1);
  assert.equal(overview.sample.runningTurns, 1);

  const detail = buildSessionDetail(entry(state), window);
  assert.equal(detail.turns.length, 1);
  assert.equal(detail.turns[0].steps.length, 0);
  assert.equal(detail.turns[0].status, 'running');
  assert.equal(detail.summary.turns, 1);
});

test('session detail and overview apply the same step-level window to a boundary turn', () => {
  const state = fold([
    event(0, 'turn/start', 1000, { turn: 1 }),
    event(1, 'user/message', 1005, {
      source: { kind: 'user' },
      content: [{ type: 'text', text: 'boundary turn' }],
    }),
    event(2, 'step/start', 1000, { turn: 1, step: 1 }),
    event(3, 'assistant/message', 1200, {
      turn: 1,
      step: 1,
      stream: [{ type: 'chunk', time: 1100, chunk: { type: 'text-delta', text: 'a' } }],
      usage: { inputTokens: 10, outputTokens: 5 },
    }),
    event(4, 'step/end', 1300, { turn: 1, step: 1 }),
    event(5, 'step/start', 1400, { turn: 1, step: 2 }),
    event(6, 'assistant/message', 1600, {
      turn: 1,
      step: 2,
      stream: [{ type: 'chunk', time: 1500, chunk: { type: 'text-delta', text: 'b' } }],
      usage: { inputTokens: 20, outputTokens: 8 },
    }),
    event(7, 'step/end', 1700, { turn: 1, step: 2 }),
    event(8, 'turn/end', 1800, { turn: 1, reason: { kind: 'completed' } }),
  ]);
  const window = { from: 1350, to: 2000 };

  const overview = buildOverview([entry(state)], window);
  assert.equal(overview.cards.requests, 1);
  assert.equal(overview.cards.totalTokens, 28);
  assert.equal(overview.cards.turns, 1);
  assert.equal(overview.sample.turnsStarted, 0);
  assert.equal(overview.sample.completedTurns, 0);
  assert.equal(overview.latency.samples.e2e, 0);

  const detail = buildSessionDetail(entry(state), window);
  assert.equal(detail.turns.length, 1);
  assert.equal(detail.summary.requests, 1);
  assert.equal(detail.summary.totalTokens, 28);
  assert.equal(detail.summary.turns, 1);
  const view = detail.turns[0];
  assert.equal(view.steps.length, 1);
  assert.equal(view.steps[0].step, 2);
  assert.equal(view.requests, 1);
  assert.equal(view.totalTokens, 28);
  assert.equal(view.e2eMs, null);
  assert.equal(view.ttftMs, null);
  assert.equal(view.clipped, true);
  assert.equal(view.partial, true);
});

test('model and provider tracking updates open steps and handles mid-session switching', () => {
  const state = fold([
    event(0, 'request/header', 900, {
      reason: 'initial',
      header: { config: { provider: 'deepseek-account', model: 'deepseek-flash', reasoningEffort: 'high' } },
    }),
    event(1, 'turn/start', 1000, { turn: 1 }),
    event(2, 'step/start', 1010, { turn: 1, step: 1 }),
    event(3, 'assistant/message', 1610, {
      turn: 1,
      step: 1,
      stream: [{ type: 'chunk', time: 1110, chunk: { type: 'text-delta', text: 'hi' } }],
      usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 80, reasoningTokens: 8 },
    }),
    event(4, 'tool/call', 1620, { turn: 1, step: 1, callId: 'c1', name: 'read' }),
    event(5, 'tool/result', 1720, { turn: 1, step: 1, message: { source: { callId: 'c1' } } }),
    event(6, 'step/end', 1750, { turn: 1, step: 1 }),
    event(7, 'model/selection', 1800, { provider: 'antigravity', model: 'gemini-pro-orchestrator-neon' }),
    event(8, 'step/start', 1810, { turn: 1, step: 2 }),
    // request/header arriving after step/start updates the open step before assistant/message.
    event(9, 'request/header', 1820, {
      reason: 'change',
      header: { config: { provider: 'asia', model: 'volc/deepseek-v4-1-flash' } },
    }),
    event(10, 'assistant/message', 2310, {
      turn: 1,
      step: 2,
      stream: [{ type: 'chunk', time: 1910, chunk: { type: 'text-delta', text: 'ok' } }],
      usage: { inputTokens: 40, outputTokens: 10, cacheReadTokens: 10 },
    }),
    event(11, 'step/end', 2350, { turn: 1, step: 2 }),
    event(12, 'turn/end', 2400, { turn: 1, reason: { kind: 'completed' } }),
  ]);

  const detail = buildSessionDetail(entry(state), ALL);
  assert.equal(detail.session.modelSwitchCount, 1);
  assert.equal(detail.models.length, 2);
  assert.equal(detail.turns[0].models.length, 2);
  assert.equal(detail.turns[0].steps[0].provider, 'deepseek-account');
  assert.equal(detail.turns[0].steps[0].model, 'deepseek-flash');
  assert.equal(detail.turns[0].steps[0].reasoningEffort, 'high');
  assert.equal(detail.turns[0].steps[0].reasoningTokens, 8);
  assert.equal(detail.turns[0].steps[1].provider, 'asia');
  assert.equal(detail.turns[0].steps[1].model, 'volc/deepseek-v4-1-flash');
  assert.equal(detail.turns[0].steps[1].reasoningEffort, null);

  assert.equal(detail.composition.reasoningTokens, 8);
  assert.equal(detail.composition.totalPrefillMs, 200);
  assert.equal(detail.composition.totalDecodeMs, 900);
  assert.equal(detail.composition.totalToolMs, 100);

  const overview = buildOverview([entry(state)], ALL);
  assert.equal(overview.cards.models, 2);
  assert.equal(overview.cards.reasoningTokens, 8);
  assert.equal(overview.latency.quantiles.model.p50, 500);
  assert.equal(overview.latency.quantiles.model.p95, 600);
  assert.equal(overview.models.length, 2);
  assert.equal(overview.sessions[0].modelSwitchCount, 1);
  assert.equal(overview.sessions[0].models.length, 2);

  // Filtering overview by one model scopes KPIs, sessions, and trend while keeping all available models.
  const filtered = buildOverview([entry(state)], ALL, { modelKey: 'asia::volc/deepseek-v4-1-flash' });
  assert.equal(filtered.activeModelKey, 'asia::volc/deepseek-v4-1-flash');
  assert.equal(filtered.cards.requests, 1);
  assert.equal(filtered.cards.totalTokens, 60);
  assert.equal(filtered.models.length, 2);
  assert.equal(filtered.sessions.length, 1);
  assert.equal(filtered.sessions[0].requests, 1);
  assert.equal(filtered.sessions[0].primaryModel, 'volc/deepseek-v4-1-flash');
  assert.equal(filtered.latency.samples.e2e, 0);
});

test('fork-inherited route events seed active model without counting inherited turns', () => {
  const inherited = fold(
    [
      event(0, 'request/header', 100, {
        reason: 'initial',
        header: { config: { provider: 'inner', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'medium' } },
      }),
      event(1, 'turn/start', 200, { turn: 1 }),
      event(2, 'step/start', 210, { turn: 1, step: 1 }),
      event(3, 'assistant/message', 400, {
        turn: 1,
        step: 1,
        usage: { inputTokens: 999, outputTokens: 99 },
      }),
      event(4, 'step/end', 420, { turn: 1, step: 1 }),
      event(5, 'turn/end', 450, { turn: 1, reason: { kind: 'completed' } }),
    ],
    createInitialState(6),
  );

  assert.equal(inherited.turns.length, 0);
  assert.equal(inherited.activeProvider, 'inner');
  assert.equal(inherited.activeModel, 'deepseek-v4.1-flash-1214');
  assert.equal(inherited.activeReasoningEffort, 'medium');

  const child = fold(
    [
      event(6, 'turn/start', 1000, { turn: 2 }),
      event(7, 'step/start', 1010, { turn: 2, step: 1 }),
      event(8, 'assistant/message', 1510, {
        turn: 2,
        step: 1,
        stream: [{ type: 'chunk', time: 1110, chunk: { type: 'text-delta', text: 'child' } }],
        usage: { inputTokens: 20, outputTokens: 5 },
      }),
      event(9, 'step/end', 1550, { turn: 2, step: 1 }),
      event(10, 'turn/end', 1600, { turn: 2, reason: { kind: 'completed' } }),
    ],
    inherited,
  );

  const overview = buildOverview([entry(child)], ALL);
  assert.equal(overview.cards.requests, 1);
  assert.equal(overview.cards.totalTokens, 25);
  assert.equal(overview.models[0].provider, 'inner');
  assert.equal(overview.models[0].model, 'deepseek-v4.1-flash-1214');
  assert.equal(overview.sessions[0].primaryModel, 'deepseek-v4.1-flash-1214');
});

test('trend bucketing supports hourly, daily with gap fill, and weekly across time zones', () => {
  const tzOffsetMinutes = -480; // UTC+8
  const day1NoonUtc8 = Date.UTC(2026, 11, 10, 4, 0, 0); // 2026-12-10 12:00 UTC+8
  const day3NoonUtc8 = Date.UTC(2026, 11, 12, 4, 0, 0); // 2026-12-12 12:00 UTC+8
  const day1StartUtc8 = Date.UTC(2026, 11, 9, 16, 0, 0); // 2026-12-10 00:00 UTC+8
  const day3EndUtc8 = Date.UTC(2026, 11, 12, 16, 0, 0); // 2026-12-13 00:00 UTC+8

  const state = fold([
    event(0, 'request/header', day1NoonUtc8 - 10, {
      reason: 'initial',
      header: { config: { provider: 'deepseek-account', model: 'deepseek-flash' } },
    }),
    event(1, 'turn/start', day1NoonUtc8, { turn: 1 }),
    event(2, 'step/start', day1NoonUtc8, { turn: 1, step: 1 }),
    event(3, 'assistant/message', day1NoonUtc8 + 500, {
      turn: 1,
      step: 1,
      stream: [{ type: 'chunk', time: day1NoonUtc8 + 100, chunk: { type: 'text-delta', text: 'a' } }],
      usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 30 },
    }),
    event(4, 'step/end', day1NoonUtc8 + 550, { turn: 1, step: 1 }),
    event(5, 'turn/end', day1NoonUtc8 + 600, { turn: 1, reason: { kind: 'completed' } }),
    event(6, 'turn/start', day3NoonUtc8, { turn: 2 }),
    event(7, 'step/start', day3NoonUtc8, { turn: 2, step: 1 }),
    event(8, 'assistant/message', day3NoonUtc8 + 400, {
      turn: 2,
      step: 1,
      stream: [{ type: 'chunk', time: day3NoonUtc8 + 200, chunk: { type: 'text-delta', text: 'b' } }],
      usage: { inputTokens: 20, outputTokens: 10, cacheReadTokens: 60 },
    }),
    event(9, 'step/end', day3NoonUtc8 + 450, { turn: 2, step: 1 }),
    event(10, 'turn/end', day3NoonUtc8 + 500, { turn: 2, reason: { kind: 'completed' } }),
  ]);

  const daily = buildOverview([entry(state)], { from: day1StartUtc8, to: day3EndUtc8 }, { tzOffsetMinutes });
  assert.equal(daily.trend.granularity, 'day');
  assert.equal(daily.trend.points.length, 3);
  assert.equal(daily.trend.points[0].label, '12-10');
  assert.equal(daily.trend.points[0].requests, 1);
  assert.equal(daily.trend.points[0].totalTokens, 45);
  assert.equal(daily.trend.points[1].label, '12-11');
  assert.equal(daily.trend.points[1].requests, 0);
  assert.equal(daily.trend.points[1].totalTokens, 0);
  assert.equal(daily.trend.points[2].label, '12-12');
  assert.equal(daily.trend.points[2].requests, 1);
  assert.equal(daily.trend.points[2].totalTokens, 90);

  const hourly = buildOverview([entry(state)], {
    from: day1StartUtc8,
    to: day1NoonUtc8 + 3600 * 1000,
  }, { tzOffsetMinutes });
  assert.equal(hourly.trend.granularity, 'hour');
  assert.ok(hourly.trend.points.some((p) => p.label === '12:00' && p.requests === 1));

  // Long span (>60 days) switches automatically to weekly buckets.
  const longState = fold([
    event(0, 'turn/start', Date.UTC(2026, 0, 1, 10), { turn: 1 }),
    event(1, 'step/start', Date.UTC(2026, 0, 1, 10), { turn: 1, step: 1 }),
    event(2, 'assistant/message', Date.UTC(2026, 0, 1, 10) + 200, {
      turn: 1,
      step: 1,
      usage: { inputTokens: 10, outputTokens: 2 },
    }),
    event(3, 'step/end', Date.UTC(2026, 0, 1, 10) + 250, { turn: 1, step: 1 }),
    event(4, 'turn/end', Date.UTC(2026, 0, 1, 10) + 300, { turn: 1, reason: { kind: 'completed' } }),
    event(5, 'turn/start', Date.UTC(2026, 4, 1, 10), { turn: 2 }),
    event(6, 'step/start', Date.UTC(2026, 4, 1, 10), { turn: 2, step: 1 }),
    event(7, 'assistant/message', Date.UTC(2026, 4, 1, 10) + 200, {
      turn: 2,
      step: 1,
      usage: { inputTokens: 10, outputTokens: 2 },
    }),
    event(8, 'step/end', Date.UTC(2026, 4, 1, 10) + 250, { turn: 2, step: 1 }),
    event(9, 'turn/end', Date.UTC(2026, 4, 1, 10) + 300, { turn: 2, reason: { kind: 'completed' } }),
  ]);
  const weekly = buildOverview([entry(longState)], ALL, { tzOffsetMinutes });
  assert.equal(weekly.trend.granularity, 'week');
  assert.ok(weekly.trend.points.length >= 10);
});

test('period-over-period comparison calculates deltas and respects modelKey filter', () => {
  const prevStart = 1000;
  const curStart = 10000;
  const state = fold([
    event(0, 'request/header', 900, {
      reason: 'initial',
      header: { config: { provider: 'deepseek-account', model: 'deepseek-flash' } },
    }),
    // Previous period: 1 request with flash (100 prompt, 20 out, 80 cache -> 120 total, 80% cache, TTFT 200ms)
    event(1, 'turn/start', prevStart, { turn: 1 }),
    event(2, 'step/start', prevStart, { turn: 1, step: 1 }),
    event(3, 'assistant/message', prevStart + 600, {
      turn: 1,
      step: 1,
      stream: [{ type: 'chunk', time: prevStart + 200, chunk: { type: 'text-delta', text: 'a' } }],
      usage: { inputTokens: 20, outputTokens: 20, cacheReadTokens: 80 },
    }),
    event(4, 'step/end', prevStart + 650, { turn: 1, step: 1 }),
    // Also a second model in previous period (to test modelKey isolation)
    event(5, 'model/selection', prevStart + 700, { provider: 'asia', model: 'other-model' }),
    event(6, 'step/start', prevStart + 710, { turn: 1, step: 2 }),
    event(7, 'assistant/message', prevStart + 1010, {
      turn: 1,
      step: 2,
      stream: [{ type: 'chunk', time: prevStart + 810, chunk: { type: 'text-delta', text: 'b' } }],
      usage: { inputTokens: 500, outputTokens: 100 },
    }),
    event(8, 'step/end', prevStart + 1050, { turn: 1, step: 2 }),
    event(9, 'turn/end', prevStart + 1100, { turn: 1, reason: { kind: 'completed' } }),
    // Current period: back to flash, 2 requests (total 180 tokens -> +50%, TTFT 100ms -> -50%, cache 100% -> +25%)
    event(10, 'model/selection', curStart - 10, { provider: 'deepseek-account', model: 'deepseek-flash' }),
    event(11, 'turn/start', curStart, { turn: 2 }),
    event(12, 'step/start', curStart, { turn: 2, step: 1 }),
    event(13, 'assistant/message', curStart + 300, {
      turn: 2,
      step: 1,
      stream: [{ type: 'chunk', time: curStart + 100, chunk: { type: 'text-delta', text: 'c' } }],
      usage: { inputTokens: 0, outputTokens: 10, cacheReadTokens: 80 },
    }),
    event(14, 'step/end', curStart + 320, { turn: 2, step: 1 }),
    event(15, 'step/start', curStart + 400, { turn: 2, step: 2 }),
    event(16, 'assistant/message', curStart + 700, {
      turn: 2,
      step: 2,
      stream: [{ type: 'chunk', time: curStart + 500, chunk: { type: 'text-delta', text: 'd' } }],
      usage: { inputTokens: 0, outputTokens: 10, cacheReadTokens: 80 },
    }),
    event(17, 'step/end', curStart + 720, { turn: 2, step: 2 }),
    event(18, 'turn/end', curStart + 750, { turn: 2, reason: { kind: 'completed' } }),
  ]);

  const ovFiltered = buildOverview(
    [entry(state)],
    { from: curStart, to: curStart + 5000 },
    {
      compareWindow: { from: prevStart, to: prevStart + 5000 },
      modelKey: 'deepseek-account::deepseek-flash',
    },
  );

  assert.ok(ovFiltered.comparison);
  assert.equal(ovFiltered.comparison.cards.requests, 1);
  assert.equal(ovFiltered.comparison.cards.totalTokens, 120);
  assert.equal(ovFiltered.comparison.deltas.requests.direction, 'up');
  assert.equal(ovFiltered.comparison.deltas.requests.pct, 1);
  assert.equal(ovFiltered.comparison.deltas.totalTokens.direction, 'up');
  assert.ok(Math.abs(ovFiltered.comparison.deltas.totalTokens.pct - 0.5) < 1e-9);
  assert.equal(ovFiltered.comparison.deltas.avgTtftMs.direction, 'down');
  assert.ok(Math.abs(ovFiltered.comparison.deltas.avgTtftMs.pct - (-0.5)) < 1e-9);
  assert.equal(ovFiltered.comparison.deltas.cacheHitRate.direction, 'up');
  assert.ok(Math.abs(ovFiltered.comparison.deltas.cacheHitRate.pct - 0.25) < 1e-9);

  // Zero-baseline window never yields Infinity/NaN.
  const emptyBaseline = buildOverview(
    [entry(state)],
    { from: curStart, to: curStart + 5000 },
    { compareWindow: { from: 50000, to: 55000 } },
  );
  assert.equal(emptyBaseline.comparison.cards.requests, 0);
  assert.equal(emptyBaseline.comparison.deltas.requests.pct, null);
  assert.equal(emptyBaseline.comparison.deltas.requests.direction, 'up');
  assert.equal(emptyBaseline.comparison.deltas.avgTtftMs.direction, 'none');

  // Flat comparison.
  const flatBaseline = buildOverview(
    [entry(state)],
    { from: curStart, to: curStart + 5000 },
    { compareWindow: { from: curStart, to: curStart + 5000 } },
  );
  assert.equal(flatBaseline.comparison.deltas.totalTokens.direction, 'flat');
  assert.equal(flatBaseline.comparison.deltas.totalTokens.pct, 0);
});

function oneStepState(base, { ttftMs, decodeMs, provider, model, inputTokens = 100, outputTokens = 20, cacheReadTokens = 0, reasoningEffort }) {
  return fold([
    event(0, 'request/header', base - 1, {
      reason: 'initial',
      header: { config: { provider, model, ...(reasoningEffort === undefined ? {} : { reasoningEffort }) } },
    }),
    event(1, 'turn/start', base, { turn: 1 }),
    event(2, 'step/start', base, { turn: 1, step: 1 }),
    event(3, 'assistant/message', base + ttftMs + decodeMs, {
      turn: 1,
      step: 1,
      stream: [{ type: 'chunk', time: base + ttftMs, chunk: { type: 'text-delta', text: 'a' } }],
      usage: { inputTokens, outputTokens, cacheReadTokens },
    }),
    event(4, 'step/end', base + ttftMs + decodeMs + 10, { turn: 1, step: 1 }),
    event(5, 'turn/end', base + ttftMs + decodeMs + 20, { turn: 1, reason: { kind: 'completed' } }),
  ]);
}

test('overview includes slowest completed requests sorted by model time', () => {
  const s1 = entry(oneStepState(1000, { ttftMs: 100, decodeMs: 900, provider: 'p1', model: 'm1' }));
  const s2 = entry(oneStepState(1000, { ttftMs: 500, decodeMs: 100, provider: 'p2', model: 'm2' }), {
    sessionId: 's2',
    title: 'Session two',
    cwd: '/tmp/other',
  });
  const s3 = entry(oneStepState(2000, { ttftMs: 200, decodeMs: 300, provider: 'p2', model: 'm2' }), {
    sessionId: 's3',
    title: 'Session three',
    cwd: '/tmp/other',
  });

  const overview = buildOverview([s1, s2, s3], ALL);
  assert.equal(overview.slowRequests.length, 3);
  assert.deepEqual(overview.slowRequests.map((item) => item.sessionId), ['s1', 's2', 's3']);
  assert.equal(overview.slowRequests[0].turn, 1);
  assert.equal(overview.slowRequests[0].step, 1);
  assert.equal(overview.slowRequests[0].modelMs, 1000);
  assert.equal(overview.slowRequests[0].ttftMs, 100);
  assert.equal(overview.slowRequests[0].sessionTitle, 'Session one');
  assert.equal(overview.slowRequests[0].cwd, '/tmp/project');

  // The model filter narrows the leaderboard as well.
  const filtered = buildOverview([s1, s2, s3], ALL, { modelKey: 'p1::m1' });
  assert.equal(filtered.slowRequests.length, 1);
  assert.equal(filtered.slowRequests[0].sessionId, 's1');
});

test('overview groups sessions by cwd into a project breakdown', () => {
  const s1 = entry(oneStepState(1000, { ttftMs: 100, decodeMs: 900, provider: 'p1', model: 'm1' }));
  const s2 = entry(oneStepState(1000, { ttftMs: 500, decodeMs: 100, provider: 'p2', model: 'm2' }), {
    sessionId: 's2',
    cwd: '/tmp/other',
  });
  const s3 = entry(oneStepState(2000, { ttftMs: 200, decodeMs: 300, provider: 'p2', model: 'm2' }), {
    sessionId: 's3',
    cwd: '/tmp/other',
  });

  const overview = buildOverview([s1, s2, s3], ALL);
  assert.equal(overview.projects.length, 2);
  const other = overview.projects[0];
  assert.equal(other.cwd, '/tmp/other');
  assert.equal(other.sessions, 2);
  assert.equal(other.requests, 2);
  assert.equal(other.turns, 2);
  assert.equal(other.totalTokens, 240);
  assert.equal(other.requestShare, 2 / 3);
  assert.equal(other.tokenShare, 240 / 360);

  const project = overview.projects[1];
  assert.equal(project.cwd, '/tmp/project');
  assert.equal(project.sessions, 1);
  assert.equal(project.requests, 1);

  // Model filtering changes the grouped aggregate too.
  const filtered = buildOverview([s1, s2, s3], ALL, { modelKey: 'p1::m1' });
  assert.deepEqual(filtered.projects.map((item) => item.cwd), ['/tmp/project']);
  assert.equal(filtered.projects[0].requests, 1);
});

test('overview keeps a null cwd as its own project bucket', () => {
  const s1 = entry(oneStepState(1000, { ttftMs: 100, decodeMs: 900, provider: 'p1', model: 'm1' }), { cwd: null });
  const overview = buildOverview([s1], ALL);
  assert.equal(overview.projects.length, 1);
  assert.equal(overview.projects[0].cwd, null);
});

test('overview splits main and subagent sessions', () => {
  const main = entry(oneStepState(1000, { ttftMs: 100, decodeMs: 900, provider: 'p1', model: 'm1' }));
  const sub = entry(oneStepState(1000, { ttftMs: 500, decodeMs: 100, provider: 'p2', model: 'm2' }), {
    sessionId: 'sub',
    origin: 'subagent',
    cwd: '/tmp/other',
  });
  const overview = buildOverview([main, sub], ALL);
  assert.equal(overview.subagents.main.sessions, 1);
  assert.equal(overview.subagents.subagent.sessions, 1);
  assert.equal(overview.subagents.main.requests, 1);
  assert.equal(overview.subagents.subagent.requests, 1);
  assert.equal(overview.subagents.main.requestShare, 0.5);
  assert.equal(overview.subagents.subagent.requestShare, 0.5);
  assert.equal(overview.subagents.subagent.tokenShare, 0.5);
  assert.equal(overview.subagents.subagent.totalTokens, 120);
  assert.equal(overview.subagents.main.avgTtftMs, 100);
  assert.equal(overview.subagents.subagent.avgTtftMs, 500);
});

test('overview buckets completed requests by prompt size', () => {
  const states = [1000, 50_000, 200_000, 300_000].map((inputTokens, index) => entry(
    oneStepState(1000 + index * 100, {
      ttftMs: 100,
      decodeMs: 900,
      provider: 'p1',
      model: 'm1',
      inputTokens,
      outputTokens: 20,
    }),
    { sessionId: `s${index}`, cwd: `/tmp/p${index}` },
  ));
  const overview = buildOverview(states, ALL);
  assert.deepEqual(
    overview.promptBuckets.map((bucket) => [bucket.key, bucket.requests]),
    [['lt32k', 1], ['32-128k', 1], ['128-256k', 1], ['gte256k', 1]],
  );
  for (const bucket of overview.promptBuckets) {
    assert.equal(bucket.requestShare, 0.25);
    assert.equal(bucket.avgTtftMs, 100);
  }
  // The prompt token sum is the full bucket total (not just the uncached input).
  assert.equal(overview.promptBuckets[3].promptTokens, 300_000);
});

test('overview heatmap groups requests by local weekday and hour', () => {
  const base = Date.UTC(2026, 11, 14, 10, 0, 0);
  const expectedWeekday = (new Date(base).getUTCDay() + 6) % 7;
  const state = entry(oneStepState(base, { ttftMs: 100, decodeMs: 900, provider: 'p1', model: 'm1' }));
  const overview = buildOverview([state], ALL, { tzOffsetMinutes: 0 });
  assert.equal(overview.heatmap.days, 7);
  assert.equal(overview.heatmap.hours, 24);
  assert.equal(overview.heatmap.cells.length, 168);
  const cell = overview.heatmap.cells[expectedWeekday * 24 + 10];
  assert.equal(cell.requests, 1);
  assert.equal(cell.avgTtftMs, 100);
  assert.equal(overview.heatmap.cells.reduce((sum, item) => sum + item.requests, 0), 1);

  // A shifted timezone moves the same request to another weekday/hour cell.
  const shifted = buildOverview([state], ALL, { tzOffsetMinutes: -120 });
  const shiftedCell = shifted.heatmap.cells.find((item) => item.requests === 1);
  assert.ok(shiftedCell);
  assert.notEqual(shiftedCell.hour, cell.hour);
});

// ---- Harness config change timeline ----

function configStateFor({ time, provider = 'p1', model = 'm1', tools = [{ name: 'read', description: 'read a file', parameters: {} }], prompt = 'You are powered by <model>.' }) {
  let state = configProjection.init({ agentPreset: 'standard' }, 0);
  state = configProjection.apply(state, event(0, 'system/message', time - 2, {
    message: { content: [{ type: 'text', text: prompt }] },
  }));
  state = configProjection.apply(state, event(1, 'request/header', time - 1, {
    reason: 'initial',
    header: { config: { provider, model }, tools },
  }));
  return state;
}

test('config projection records snapshots and normalizes the model name in the system prompt', () => {
  let state = configProjection.init({ agentPreset: 'standard' }, 0);
  state = configProjection.apply(state, event(0, 'system/message', 10, {
    message: { content: [{ type: 'text', text: 'You are powered by m1.' }] },
  }));
  state = configProjection.apply(state, event(1, 'step/start', 100, { turn: 1, step: 1 }));
  state = configProjection.apply(state, event(2, 'request/header', 110, {
    reason: 'initial',
    header: { config: { provider: 'p1', model: 'm1' }, tools: [{ name: 'read', description: 'r', parameters: {} }] },
  }));
  assert.equal(state.snapshots.length, 1);
  assert.equal(state.snapshots[0].stepStartTime, 100);

  state = configProjection.apply(state, event(3, 'system/message', 180, {
    message: { content: [{ type: 'text', text: 'You are powered by m2.' }] },
  }));
  state = configProjection.apply(state, event(4, 'step/start', 190, { turn: 2, step: 1 }));
  state = configProjection.apply(state, event(5, 'request/header', 200, {
    reason: 'change',
    header: { config: { provider: 'p1', model: 'm2' }, tools: [{ name: 'read', description: 'r', parameters: {} }] },
  }));
  assert.equal(state.snapshots.length, 2);
  assert.equal(state.snapshots[0].promptHash, state.snapshots[1].promptHash);
  assert.equal(state.snapshots[0].model, 'm1');
  assert.equal(state.snapshots[1].model, 'm2');
});

test('overview records model config changes with before/after impact', () => {
  const s1 = entry(oneStepState(1000, { ttftMs: 100, decodeMs: 900, provider: 'p1', model: 'm1' }), {
    sessionId: 's1',
    configState: configStateFor({
      time: 1000,
      provider: 'p1',
      model: 'm1',
      prompt: 'You are powered by m1.',
    }),
  });
  const s2 = entry(oneStepState(2000, { ttftMs: 500, decodeMs: 900, provider: 'p1', model: 'm2' }), {
    sessionId: 's2',
    title: 'Session two',
    configState: configStateFor({
      time: 2000,
      provider: 'p1',
      model: 'm2',
      prompt: 'You are powered by m2.',
    }),
  });
  const overview = buildOverview([s1, s2], { from: 0, to: 5000 }, { nowMs: 5000 });
  assert.equal(overview.configChanges.length, 1);
  const change = overview.configChanges[0];
  assert.equal(change.scope, 'global');
  assert.equal(change.sessionId, 's2');
  assert.deepEqual(change.kinds, ['model']);
  assert.equal(change.diffs[0].from, 'p1::m1');
  assert.equal(change.diffs[0].to, 'p1::m2');
  assert.equal(change.impact.before.requests, 1);
  assert.equal(change.impact.after.requests, 1);
  assert.equal(change.impact.before.avgTtftMs, 100);
  assert.equal(change.impact.after.avgTtftMs, 500);
  assert.equal(change.impact.deltas.avgTtftMs.pct, 4);
});

test('overview reports a project system-prompt change separately from runtime config', () => {
  const s1 = entry(oneStepState(1000, { ttftMs: 100, decodeMs: 900, provider: 'p1', model: 'm1' }), {
    sessionId: 's1',
    configState: configStateFor({ time: 1000, prompt: 'Rule set one.' }),
  });
  const s2 = entry(oneStepState(3000, { ttftMs: 200, decodeMs: 900, provider: 'p1', model: 'm1' }), {
    sessionId: 's2',
    configState: configStateFor({ time: 3000, prompt: 'Rule set two.' }),
  });
  const overview = buildOverview([s1, s2], { from: 0, to: 5000 }, { nowMs: 5000 });
  assert.equal(overview.configChanges.length, 1);
  assert.equal(overview.configChanges[0].scope, 'project');
  assert.deepEqual(overview.configChanges[0].kinds, ['prompt']);
  assert.equal(overview.configChanges[0].diffs[0].from, 'Rule set one.'.length);
  assert.equal(overview.configChanges[0].diffs[0].to, 'Rule set two.'.length);
});

test('overview reports tool definition changes as a config change', () => {
  const tools = [{ name: 'read', description: 'read', parameters: {} }];
  const tools2 = [...tools, { name: 'search', description: 'search', parameters: {} }];
  const s1 = entry(oneStepState(1000, { ttftMs: 100, decodeMs: 900, provider: 'p1', model: 'm1' }), {
    sessionId: 's1',
    configState: configStateFor({ time: 1000, tools }),
  });
  const s2 = entry(oneStepState(2000, { ttftMs: 100, decodeMs: 900, provider: 'p1', model: 'm1' }), {
    sessionId: 's2',
    configState: configStateFor({ time: 2000, tools: tools2 }),
  });
  const overview = buildOverview([s1, s2], { from: 0, to: 5000 }, { nowMs: 5000 });
  assert.equal(overview.configChanges.length, 1);
  assert.equal(overview.configChanges[0].kinds[0], 'tools');
  const diff = overview.configChanges[0].diffs[0];
  assert.equal(diff.from, 1);
  assert.equal(diff.to, 2);
  assert.deepEqual(diff.added, ['search']);
  assert.deepEqual(diff.removed, []);
});

test('config projection ignores inherited snapshots', () => {
  let state = configProjection.init({ agentPreset: 'standard' }, 2);
  state = configProjection.apply(state, event(0, 'system/message', 10, {
    message: { content: [{ type: 'text', text: 'old' }] },
  }));
  state = configProjection.apply(state, event(1, 'request/header', 20, {
    header: { config: { provider: 'p1', model: 'm1' }, tools: [] },
  }));
  assert.equal(state.snapshots.length, 0);
  state = configProjection.apply(state, event(2, 'request/header', 30, {
    header: { config: { provider: 'p1', model: 'm1' }, tools: [] },
  }));
  assert.equal(state.snapshots.length, 1);
});

// ---- 0.6 coverage, reliability, reasoning effort, section-aware prompts ----

test('model metrics expose usage/TTFT coverage and attempt reliability', () => {
  const s1 = entry(oneStepState(1000, { ttftMs: 100, decodeMs: 900, provider: 'p1', model: 'm1' }));
  const overview = buildOverview([s1], ALL);
  const model = overview.models[0];
  assert.equal(model.usageCoverage, 1);
  assert.equal(model.ttftSamples, 1);
  assert.equal(model.ttftCoverage, 1);
  assert.equal(model.attempts, 1);
  assert.equal(model.completionRate, 1);
  assert.equal(model.unfinishedSteps, 0);
  assert.equal(model.interruptedSteps, 0);
  assert.equal(overview.reliability.attempts, 1);
  assert.equal(overview.reliability.completionRate, 1);
  assert.equal(overview.reliability.turnCompletionRate, 1);
});

test('model reliability counts unfinished steps and turn outcomes', () => {
  const state = fold([
    event(0, 'request/header', 900, { header: { config: { provider: 'p1', model: 'm1' }, tools: [] } }),
    event(1, 'turn/start', 1000, { turn: 1 }),
    event(2, 'step/start', 1000, { turn: 1, step: 1 }),
    event(3, 'assistant/message', 1500, { turn: 1, step: 1, stream: [], usage: { inputTokens: 100, outputTokens: 20 } }),
    event(4, 'step/end', 1510, { turn: 1, step: 1 }),
    event(5, 'step/start', 1600, { turn: 1, step: 2 }),
    event(6, 'step/end', 1700, { turn: 1, step: 2 }),
    event(7, 'turn/end', 1800, { turn: 1, reason: { kind: 'aborted' } }),
  ]);
  const overview = buildOverview([entry(state)], ALL);
  const model = overview.models[0];
  assert.equal(model.requests, 1);
  assert.equal(model.attempts, 2);
  assert.equal(model.completionRate, 0.5);
  assert.equal(model.unfinishedSteps, 1);
  assert.equal(model.interruptedSteps, 0);
  assert.equal(overview.reliability.attempts, 2);
  assert.equal(overview.reliability.completionRate, 0.5);
  assert.equal(overview.reliability.unfinishedSteps, 1);
  assert.equal(overview.reliability.turnsStarted, 1);
  assert.equal(overview.reliability.completedTurns, 0);
  assert.equal(overview.reliability.otherEndedTurns, 1);
  assert.equal(overview.reliability.turnCompletionRate, 0);
});

test('model metrics can be split by reasoning effort', () => {
  const s1 = entry(oneStepState(1000, { ttftMs: 100, decodeMs: 900, provider: 'p1', model: 'm1', reasoningEffort: 'high' }), { sessionId: 's1' });
  const s2 = entry(oneStepState(2000, { ttftMs: 500, decodeMs: 900, provider: 'p1', model: 'm1' }), { sessionId: 's2' });
  const overview = buildOverview([s1, s2], ALL);
  assert.equal(overview.models.length, 1);
  assert.equal(overview.modelEfforts.length, 2);
  const high = overview.modelEfforts.find((item) => item.reasoningEffort === 'high');
  const none = overview.modelEfforts.find((item) => item.reasoningEffort === null);
  assert.ok(high);
  assert.ok(none);
  assert.equal(high.modelKey, 'p1::m1');
  assert.equal(high.requests, 1);
  assert.equal(high.avgTtftMs, 100);
  assert.equal(none.avgTtftMs, 500);
});

test('system prompt sections rebuild incrementally and ignore a model-name-only replacement', () => {
  const sections = [
    { name: 'harness:identity', order: -1000, state: 'active', contentIndex: 0 },
    { name: 'deployment:persona-prefix', order: 0, state: 'active', contentIndex: 1 },
    { name: 'project:rules', order: 10, state: 'active', contentIndex: 2 },
  ];
  let state = configProjection.init({ agentPreset: 'standard' }, 0);
  state = configProjection.apply(state, event(0, 'system/message', 10, {
    message: {
      content: [
        { type: 'text', text: 'Identity text.' },
        { type: 'text', text: 'You are a coding agent powered by the gemini model.' },
        { type: 'text', text: 'Rules one.' },
      ],
      source: { kind: 'system-prompt', sections },
    },
  }));
  state = configProjection.apply(state, event(1, 'step/start', 20, { turn: 1, step: 1 }));
  state = configProjection.apply(state, event(2, 'request/header', 30, {
    header: { config: { provider: 'p1', model: 'gemini' }, tools: [] },
  }));
  state = configProjection.apply(state, event(3, 'system/message', 40, {
    message: {
      content: [
        { type: 'text', text: 'The following replaces the earlier instructions from deployment:persona-prefix.' },
        { type: 'text', text: 'You are a coding agent powered by the claude model.' },
      ],
      source: {
        kind: 'system-prompt',
        sections: [{ name: 'deployment:persona-prefix', order: 0, state: 'active', contentIndex: 1, noticeIndex: [0] }],
      },
    },
  }));
  state = configProjection.apply(state, event(4, 'step/start', 50, { turn: 1, step: 2 }));
  state = configProjection.apply(state, event(5, 'request/header', 60, {
    header: { config: { provider: 'p1', model: 'claude' }, tools: [] },
  }));
  assert.equal(state.snapshots.length, 2);
  assert.equal(state.snapshots[0].promptChars, state.snapshots[1].promptChars);
  assert.equal(state.snapshots[0].promptHash, state.snapshots[1].promptHash);
  assert.equal(state.snapshots[1].promptSections.length, 3);
  assert.match(state.promptSections.find((s) => s.name === 'deployment:persona-prefix').text, /claude/);
});

test('prompt section diffs name the changed section and show added lines', () => {
  let state = configProjection.init({ agentPreset: 'standard' }, 0);
  state = configProjection.apply(state, event(0, 'system/message', 10, {
    message: {
      content: [
        { type: 'text', text: 'Identity text.' },
        { type: 'text', text: 'Rules one.' },
      ],
      source: {
        kind: 'system-prompt',
        sections: [
          { name: 'harness:identity', order: -1000, state: 'active', contentIndex: 0 },
          { name: 'project:rules', order: 10, state: 'active', contentIndex: 1 },
        ],
      },
    },
  }));
  state = configProjection.apply(state, event(1, 'step/start', 20, { turn: 1, step: 1 }));
  state = configProjection.apply(state, event(2, 'request/header', 30, {
    header: { config: { provider: 'p1', model: 'm1' }, tools: [] },
  }));
  state = configProjection.apply(state, event(3, 'system/message', 40, {
    message: {
      content: [
        { type: 'text', text: 'The following replaces the earlier instructions from project:rules.' },
        { type: 'text', text: 'Rules one.\nRules two.' },
      ],
      source: {
        kind: 'system-prompt',
        sections: [{ name: 'project:rules', order: 10, state: 'active', contentIndex: 1, noticeIndex: [0] }],
      },
    },
  }));
  state = configProjection.apply(state, event(4, 'step/start', 50, { turn: 1, step: 2 }));
  state = configProjection.apply(state, event(5, 'request/header', 60, {
    header: { config: { provider: 'p1', model: 'm1' }, tools: [] },
  }));
  const overview = buildOverview([entry(createInitialState(0), { configState: state })], { from: 0, to: 1000 }, { nowMs: 1000 });
  assert.equal(overview.configChanges.length, 1);
  const diff = overview.configChanges[0].diffs[0];
  assert.equal(diff.kind, 'prompt');
  assert.ok(Array.isArray(diff.sections));
  const changed = diff.sections.find((section) => section.name === 'project:rules');
  assert.ok(changed);
  assert.equal(changed.change, 'changed');
  assert.ok(changed.addedLines.some((line) => line.includes('Rules two.')));
});

test('legacy full prompt and sectioned prompt with the same flattening share a fingerprint', () => {
  function foldPrompt(systemEvent) {
    let state = configProjection.init({ agentPreset: 'standard' }, 0);
    state = configProjection.apply(state, systemEvent);
    state = configProjection.apply(state, event(1, 'step/start', 20, { turn: 1, step: 1 }));
    state = configProjection.apply(state, event(2, 'request/header', 30, {
      header: { config: { provider: 'p1', model: 'm1' }, tools: [] },
    }));
    return state;
  }
  const legacy = foldPrompt(event(0, 'system/message', 10, {
    message: { content: [{ type: 'text', text: 'Line one.\nLine two.' }] },
  }));
  const sectioned = foldPrompt(event(0, 'system/message', 10, {
    message: {
      content: [{ type: 'text', text: 'Line one.' }, { type: 'text', text: 'Line two.' }],
      source: {
        kind: 'system-prompt',
        sections: [
          { name: 'a', order: 0, state: 'active', contentIndex: 0 },
          { name: 'b', order: 1, state: 'active', contentIndex: 1 },
        ],
      },
    },
  }));
  assert.equal(legacy.snapshots[0].promptHash, sectioned.snapshots[0].promptHash);
  assert.equal(legacy.snapshots[0].promptChars, sectioned.snapshots[0].promptChars);
});
