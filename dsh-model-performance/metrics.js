import { createHash } from 'node:crypto';

/**
 * Pure performance metrics over the durable Session event log.
 *
 * This module has no runtime dependencies. The Host plugin registers
 * `perfTurnsProjection` with `ctx.sessionProjections`; every query folds the
 * committed turn, step, model, route, and tool events into per-turn/per-step
 * figures.
 *
 * Definitions:
 * - A request is a completed model step (an `assistant/message` that was not
 *   interrupted). Retries inside the step are recorded on that request.
 * - Request metrics belong to the day of `step/start`; turn E2E belongs to
 *   `turn/start`. Queue wait before `turn/start` is not observable here.
 * - Only events owned by the Session (after the fork-inherited prefix) count
 *   for turns/steps, while `request/header` and `model/selection` in the
 *   inherited prefix still seed the active model/provider for subsequent steps.
 */

export const PROJECTION_KEY = 'perfTurns';
export const PROJECTION_STATE_VERSION = 2;
export const CONFIG_PROJECTION_KEY = 'perfConfig';
export const CONFIG_STATE_VERSION = 2;

const PROMPT_PREVIEW_LIMIT = 80;
const NORMAL_END_KINDS = new Set(['completed', 'max-tokens']);
const MS_PER_HOUR = 3600 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function integer(value) {
  return Number.isInteger(value) ? value : null;
}

function nonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function optionalStringOrNull(value) {
  return value === undefined || value === null || typeof value === 'string';
}

function maxOf(current, candidate) {
  if (candidate === null) return current;
  return current === null || candidate > current ? candidate : current;
}

/** Stable composite identifier for a provider + model pair. */
export function modelKeyOf(provider, model) {
  const cleanProvider = nonEmptyString(provider) ?? '';
  const cleanModel = nonEmptyString(model) ?? '';
  if (cleanProvider === '' && cleanModel === '') return '::unknown';
  return `${cleanProvider}::${cleanModel || 'unknown'}`;
}

function normalizeUsage(usage) {
  if (!isObject(usage)) return null;
  const input = finiteNumber(usage.inputTokens);
  const output = finiteNumber(usage.outputTokens);
  if (input === null || output === null) return null;
  const cacheRead = finiteNumber(usage.cacheReadTokens);
  const cacheWrite = finiteNumber(usage.cacheWriteTokens);
  const reasoning = finiteNumber(usage.reasoningTokens);
  return {
    input: Math.max(0, input),
    output: Math.max(0, output),
    cacheRead: cacheRead === null ? 0 : Math.max(0, cacheRead),
    cacheWrite: cacheWrite === null ? 0 : Math.max(0, cacheWrite),
    reasoning: reasoning === null ? 0 : Math.max(0, reasoning),
  };
}

function runFirstMemberTime(record, fragments, time0) {
  let time = time0;
  for (let index = 0; index < fragments.length; index += 1) {
    if (index > 0) {
      const dt = finiteNumber(record.dt?.[index - 1]);
      time += dt === null ? 0 : dt;
    }
    if (typeof fragments[index] === 'string' && fragments[index] !== '') return time;
  }
  return null;
}

function streamRecordFirstToken(record) {
  if (!isObject(record)) return null;
  if (record.type === 'chunk') {
    const chunk = record.chunk;
    if (!isObject(chunk)) return null;
    if (chunk.type === 'text-delta' || chunk.type === 'reasoning-delta') {
      return typeof chunk.text === 'string' && chunk.text !== '' ? finiteNumber(record.time) : null;
    }
    if (chunk.type === 'tool-call-delta') {
      const hasArgs = typeof chunk.argumentsDelta === 'string' && chunk.argumentsDelta !== '';
      return hasArgs || chunk.name !== undefined ? finiteNumber(record.time) : null;
    }
    return null;
  }
  if (record.type === 'tool-call-chunks') {
    if (record.name !== undefined) return finiteNumber(record.time0);
    if (!Array.isArray(record.args)) return null;
    return runFirstMemberTime(record, record.args, finiteNumber(record.time0) ?? 0);
  }
  if (record.type === 'text-chunks' || record.type === 'reasoning-chunks') {
    if (!Array.isArray(record.texts)) return null;
    return runFirstMemberTime(record, record.texts, finiteNumber(record.time0) ?? 0);
  }
  return null;
}

function firstTokenTime(stream) {
  if (!Array.isArray(stream)) return null;
  for (const record of stream) {
    const time = streamRecordFirstToken(record);
    if (time !== null) return time;
  }
  return null;
}

function lastStreamUsage(stream) {
  if (!Array.isArray(stream)) return null;
  for (let index = stream.length - 1; index >= 0; index -= 1) {
    const record = stream[index];
    if (!isObject(record) || record.type !== 'chunk' || record.chunk?.type !== 'usage') continue;
    const usage = normalizeUsage(record.chunk.usage);
    if (usage !== null) return usage;
  }
  return null;
}

function messageUsage(event) {
  const direct = normalizeUsage(event.data?.usage);
  return direct ?? lastStreamUsage(event.data?.stream);
}

function promptPreview(content) {
  if (!Array.isArray(content)) return null;
  let text = '';
  let clipped = false;
  for (const block of content) {
    if (!isObject(block) || block.type !== 'text' || typeof block.text !== 'string') continue;
    let chunk = block.text;
    if (text.length >= PROMPT_PREVIEW_LIMIT * 2) {
      clipped = true;
      break;
    }
    if (chunk.length > PROMPT_PREVIEW_LIMIT * 2) {
      chunk = chunk.slice(0, PROMPT_PREVIEW_LIMIT * 2);
      clipped = true;
    }
    text += text === '' ? chunk : ` ${chunk}`;
  }
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized === '') return null;
  if (normalized.length > PROMPT_PREVIEW_LIMIT - 1) {
    return `${normalized.slice(0, PROMPT_PREVIEW_LIMIT - 1).trimEnd()}…`;
  }
  return clipped ? `${normalized}…` : normalized;
}

function unionMs(intervals) {
  if (!Array.isArray(intervals) || intervals.length === 0) return 0;
  const clean = [];
  for (const item of intervals) {
    if (!Array.isArray(item)) continue;
    const left = finiteNumber(item[0]);
    const right = finiteNumber(item[1]);
    if (left === null || right === null) continue;
    clean.push([Math.min(left, right), Math.max(left, right)]);
  }
  if (clean.length === 0) return 0;
  clean.sort((left, right) => left[0] - right[0]);
  let total = 0;
  let start = clean[0][0];
  let end = clean[0][1];
  for (let index = 1; index < clean.length; index += 1) {
    const [nextStart, nextEnd] = clean[index];
    if (nextStart > end) {
      total += end - start;
      start = nextStart;
      end = nextEnd;
    } else if (nextEnd > end) {
      end = nextEnd;
    }
  }
  total += end - start;
  return Math.max(0, total);
}

function createTurn(turn, startTime, partial) {
  return {
    turn,
    startTime,
    endTime: null,
    ended: false,
    endReason: null,
    partial,
    prompt: null,
    steps: [],
  };
}

function createOpenStep(step, startTime, route) {
  return {
    step,
    startTime,
    firstTokenTime: null,
    messageTime: null,
    hasMessage: false,
    interrupted: false,
    usage: null,
    model: route?.model ?? null,
    provider: route?.provider ?? null,
    reasoningEffort: route?.reasoningEffort ?? null,
    retries: 0,
    pending: [],
    intervals: [],
    toolCalls: 0,
    toolErrors: 0,
  };
}

export function createInitialState(inheritedEventCount) {
  const inherited = finiteNumber(inheritedEventCount);
  return {
    v: PROJECTION_STATE_VERSION,
    inherited: inherited !== null && inherited >= 0 ? Math.trunc(inherited) : 0,
    activeModel: null,
    activeProvider: null,
    activeReasoningEffort: null,
    turns: [],
    current: null,
  };
}

function ensureCurrent(state, turnNumber) {
  if (turnNumber === null) return null;
  if (state.current && state.current.turn === turnNumber) return state;
  const last = state.turns[state.turns.length - 1];
  if (last && last.turn === turnNumber) {
    if (last.ended) return null;
    return { ...state, current: { turn: turnNumber, step: null } };
  }
  if (last && last.turn > turnNumber) return null;
  return {
    ...state,
    turns: [...state.turns, createTurn(turnNumber, null, true)],
    current: { turn: turnNumber, step: null },
  };
}

function ensureOpenStep(state, turnNumber, stepNumber, startTime) {
  if (stepNumber === null) return null;
  let next = ensureCurrent(state, turnNumber);
  if (next === null) return null;
  const open = next.current.step;
  if (open && open.step === stepNumber) {
    if (startTime !== null && open.startTime === null) {
      next = {
        ...next,
        current: { ...next.current, step: { ...open, startTime } },
      };
    }
    return next;
  }
  return {
    ...next,
    current: {
      ...next.current,
      step: createOpenStep(stepNumber, startTime, {
        model: next.activeModel ?? null,
        provider: next.activeProvider ?? null,
        reasoningEffort: next.activeReasoningEffort ?? null,
      }),
    },
  };
}

function finalizeStep(open, endTime) {
  const startTime = finiteNumber(open.startTime);
  const first = finiteNumber(open.firstTokenTime);
  const messageTime = finiteNumber(open.messageTime);
  const usage = open.usage;
  const completed = open.hasMessage && !open.interrupted;
  return {
    step: open.step,
    startTime,
    endTime,
    firstTokenTime: first,
    messageTime,
    hasMessage: open.hasMessage,
    interrupted: open.interrupted,
    completed,
    status: completed ? 'ok' : open.hasMessage ? 'interrupted' : 'incomplete',
    model: open.model ?? null,
    provider: open.provider ?? null,
    reasoningEffort: open.reasoningEffort ?? null,
    ttftMs: first !== null && startTime !== null ? Math.max(0, first - startTime) : null,
    modelMs: messageTime !== null && startTime !== null ? Math.max(0, messageTime - startTime) : null,
    decodeMs: first !== null && messageTime !== null ? Math.max(0, messageTime - first) : null,
    promptTokens: usage === null ? null : usage.input + usage.cacheRead + usage.cacheWrite,
    uncachedInputTokens: usage === null ? null : usage.input,
    outputTokens: usage === null ? null : usage.output,
    reasoningTokens: usage === null ? null : usage.reasoning,
    cacheReadTokens: usage === null ? null : usage.cacheRead,
    cacheWriteTokens: usage === null ? null : usage.cacheWrite,
    retries: open.retries,
    toolMs: unionMs(open.intervals),
    toolCalls: open.toolCalls,
    toolErrors: open.toolErrors,
  };
}

function appendStep(state, turnNumber, step) {
  const lastIndex = state.turns.length - 1;
  const last = lastIndex >= 0 ? state.turns[lastIndex] : null;
  if (!last || last.turn !== turnNumber) return state;
  const updated = { ...last, steps: [...last.steps, step] };
  return {
    ...state,
    turns: [...state.turns.slice(0, lastIndex), updated],
  };
}

function applyRouteModel(state, event, isInherited) {
  let nextModel = state.activeModel ?? null;
  let nextProvider = state.activeProvider ?? null;
  let nextReasoningEffort = state.activeReasoningEffort ?? null;

  if (event.type === 'request/header') {
    const cfg = event.data?.header?.config;
    if (!isObject(cfg)) return state;
    const model = nonEmptyString(cfg.model);
    const provider = nonEmptyString(cfg.provider);
    const reasoningEffort = nonEmptyString(cfg.reasoningEffort);
    if (model !== null) nextModel = model;
    if (provider !== null) nextProvider = provider;
    nextReasoningEffort = reasoningEffort;
  } else if (event.type === 'model/selection') {
    const data = event.data;
    if (!isObject(data)) return state;
    const model = nonEmptyString(data.model);
    const provider = nonEmptyString(data.provider);
    if (model !== null) nextModel = model;
    if (provider !== null) nextProvider = provider;
  } else {
    return state;
  }

  const routeChanged =
    nextModel !== (state.activeModel ?? null)
    || nextProvider !== (state.activeProvider ?? null)
    || nextReasoningEffort !== (state.activeReasoningEffort ?? null);

  const openStep = !isInherited ? state.current?.step : null;
  const shouldUpdateOpenStep = Boolean(openStep && !openStep.hasMessage) && (
    (nextModel !== null && nextModel !== (openStep.model ?? null))
    || (nextProvider !== null && nextProvider !== (openStep.provider ?? null))
    || (nextReasoningEffort !== (openStep.reasoningEffort ?? null))
  );

  if (!routeChanged && !shouldUpdateOpenStep) return state;

  let next = state;
  if (routeChanged) {
    next = {
      ...next,
      activeModel: nextModel,
      activeProvider: nextProvider,
      activeReasoningEffort: nextReasoningEffort,
    };
  }
  if (shouldUpdateOpenStep) {
    next = {
      ...next,
      current: {
        ...next.current,
        step: {
          ...openStep,
          model: nextModel ?? openStep.model ?? null,
          provider: nextProvider ?? openStep.provider ?? null,
          reasoningEffort: nextReasoningEffort,
        },
      },
    };
  }
  return next;
}

function applyTurnStart(state, event) {
  const turnNumber = integer(event.data?.turn);
  const time = finiteNumber(event.time);
  if (turnNumber === null || time === null) return state;
  const last = state.turns[state.turns.length - 1];
  if (last && last.turn === turnNumber) {
    if (last.ended) return state;
    if (last.startTime !== null) {
      return state.current?.turn === turnNumber ? state : { ...state, current: { turn: turnNumber, step: null } };
    }
    return {
      ...state,
      turns: [...state.turns.slice(0, -1), { ...last, startTime: time, partial: false }],
      current: { turn: turnNumber, step: state.current?.turn === turnNumber ? state.current.step : null },
    };
  }
  if (last && last.turn > turnNumber) return state;
  return {
    ...state,
    turns: [...state.turns, createTurn(turnNumber, time, false)],
    current: { turn: turnNumber, step: null },
  };
}

function applyUserMessage(state, event) {
  if (event.data?.source?.kind !== 'user') return state;
  const lastIndex = state.turns.length - 1;
  const last = lastIndex >= 0 ? state.turns[lastIndex] : null;
  if (!last || last.ended || last.prompt !== null) return state;
  const preview = promptPreview(event.data?.content);
  if (preview === null) return state;
  return {
    ...state,
    turns: [...state.turns.slice(0, lastIndex), { ...last, prompt: preview }],
  };
}

function applyAssistantAttempt(state, event) {
  const turnNumber = integer(event.data?.turn);
  const stepNumber = integer(event.data?.step);
  if (finiteNumber(event.time) === null) return state;
  const next = ensureOpenStep(state, turnNumber, stepNumber, null);
  if (next === null) return state;
  const open = next.current.step;
  if (open.firstTokenTime !== null) return next;
  const first = firstTokenTime(event.data?.stream);
  if (first === null) return next;
  return {
    ...next,
    current: { ...next.current, step: { ...open, firstTokenTime: first } },
  };
}

function applyAssistantMessage(state, event) {
  const turnNumber = integer(event.data?.turn);
  const stepNumber = integer(event.data?.step);
  const time = finiteNumber(event.time);
  if (time === null) return state;
  const next = ensureOpenStep(state, turnNumber, stepNumber, null);
  if (next === null) return state;
  const open = next.current.step;
  const streamFirst = firstTokenTime(event.data?.stream);
  const usage = messageUsage(event) ?? open.usage;
  const model = open.model ?? next.activeModel ?? null;
  const provider = open.provider ?? next.activeProvider ?? null;
  const reasoningEffort = open.reasoningEffort ?? next.activeReasoningEffort ?? null;
  return {
    ...next,
    current: {
      ...next.current,
      step: {
        ...open,
        firstTokenTime: open.firstTokenTime ?? streamFirst,
        messageTime: time,
        hasMessage: true,
        interrupted: event.data?.interrupted === true,
        usage,
        model,
        provider,
        reasoningEffort,
      },
    },
  };
}

function applyRetry(state, event) {
  const turnNumber = integer(event.data?.turn);
  const stepNumber = integer(event.data?.step);
  if (!state.current || state.current.turn !== turnNumber || state.current.step?.step !== stepNumber) return state;
  return {
    ...state,
    current: {
      ...state.current,
      step: { ...state.current.step, retries: state.current.step.retries + 1 },
    },
  };
}

function applyToolCall(state, event) {
  const turnNumber = integer(event.data?.turn);
  const stepNumber = integer(event.data?.step);
  const time = finiteNumber(event.time);
  const callId = event.data?.callId;
  if (time === null || typeof callId !== 'string') return state;
  const next = ensureOpenStep(state, turnNumber, stepNumber, null);
  if (next === null) return state;
  const open = next.current.step;
  if (open.pending.some((call) => call.id === callId)) return next;
  return {
    ...next,
    current: {
      ...next.current,
      step: {
        ...open,
        pending: [...open.pending, { id: callId, start: time }],
        toolCalls: open.toolCalls + 1,
      },
    },
  };
}

function applyToolResult(state, event) {
  const turnNumber = integer(event.data?.turn);
  const stepNumber = integer(event.data?.step);
  const time = finiteNumber(event.time);
  const callId = event.data?.message?.source?.callId;
  if (time === null || typeof callId !== 'string') return state;
  if (!state.current || state.current.turn !== turnNumber || state.current.step?.step !== stepNumber) return state;
  const open = state.current.step;
  const index = open.pending.findIndex((call) => call.id === callId);
  if (index < 0) return state;
  const call = open.pending[index];
  const pending = [...open.pending.slice(0, index), ...open.pending.slice(index + 1)];
  const error = event.data?.error !== undefined || event.data?.message?.isError === true;
  return {
    ...state,
    current: {
      ...state.current,
      step: {
        ...open,
        pending,
        intervals: [...open.intervals, [call.start, time]],
        toolErrors: open.toolErrors + (error ? 1 : 0),
      },
    },
  };
}

function applyStepStart(state, event) {
  const turnNumber = integer(event.data?.turn);
  const stepNumber = integer(event.data?.step);
  const time = finiteNumber(event.time);
  if (time === null) return state;
  const next = ensureOpenStep(state, turnNumber, stepNumber, time);
  return next === null ? state : next;
}

function applyStepEnd(state, event) {
  const turnNumber = integer(event.data?.turn);
  const stepNumber = integer(event.data?.step);
  const time = finiteNumber(event.time);
  if (time === null) return state;
  if (!state.current || state.current.turn !== turnNumber || state.current.step?.step !== stepNumber) return state;
  const step = finalizeStep(state.current.step, time);
  const withStep = appendStep(state, turnNumber, step);
  if (withStep === state) return state;
  return { ...withStep, current: { ...withStep.current, step: null } };
}

function applyTurnEnd(state, event) {
  const turnNumber = integer(event.data?.turn);
  const time = finiteNumber(event.time);
  if (turnNumber === null || time === null) return state;
  const lastIndex = state.turns.length - 1;
  const last = lastIndex >= 0 ? state.turns[lastIndex] : null;
  if (!last || last.turn !== turnNumber || last.ended) return state;
  let steps = last.steps;
  if (state.current?.turn === turnNumber && state.current.step) {
    steps = [...steps, finalizeStep(state.current.step, time)];
  }
  const reason = typeof event.data?.reason?.kind === 'string' ? event.data.reason.kind : 'unknown';
  return {
    ...state,
    turns: [...state.turns.slice(0, lastIndex), { ...last, steps, ended: true, endTime: time, endReason: reason }],
    current: null,
  };
}

/**
 * One pure projection transition. Uninteresting events and events inside the
 * fork-inherited prefix return the same state reference (except `request/header`
 * and `model/selection`, which seed the active model/provider even when inherited).
 */
export function applyPerfEvent(state, event) {
  if (!isObject(state) || !isObject(event)) return state;
  const isInherited = typeof event.seq === 'number' && event.seq < state.inherited;
  if (event.type === 'request/header' || event.type === 'model/selection') {
    return applyRouteModel(state, event, isInherited);
  }
  if (isInherited) return state;
  switch (event.type) {
    case 'turn/start': return applyTurnStart(state, event);
    case 'turn/end': return applyTurnEnd(state, event);
    case 'user/message': return applyUserMessage(state, event);
    case 'step/start': return applyStepStart(state, event);
    case 'step/end': return applyStepEnd(state, event);
    case 'assistant/attempt': return applyAssistantAttempt(state, event);
    case 'assistant/message': return applyAssistantMessage(state, event);
    case 'llm/retry': return applyRetry(state, event);
    case 'tool/call': return applyToolCall(state, event);
    case 'tool/result': return applyToolResult(state, event);
    default: return state;
  }
}

function validateState(value) {
  if (!isObject(value) || value.v !== PROJECTION_STATE_VERSION) {
    throw new TypeError('dsh-model-performance: unsupported perfTurns state version');
  }
  if (!Number.isSafeInteger(value.inherited) || value.inherited < 0 || !Array.isArray(value.turns)) {
    throw new TypeError('dsh-model-performance: malformed perfTurns state');
  }
  if (value.current !== null && !isObject(value.current)) {
    throw new TypeError('dsh-model-performance: malformed perfTurns current state');
  }
  if (
    !optionalStringOrNull(value.activeModel)
    || !optionalStringOrNull(value.activeProvider)
    || !optionalStringOrNull(value.activeReasoningEffort)
  ) {
    throw new TypeError('dsh-model-performance: malformed perfTurns route state');
  }
  return value;
}

/** Host-only session projection unit. Its state is never sent in Session summaries. */
export const perfTurnsProjection = {
  key: PROJECTION_KEY,
  stateVersion: PROJECTION_STATE_VERSION,
  stateSchema: { parse: validateState },
  init: (_header, inheritedEventCount) => createInitialState(inheritedEventCount),
  apply: applyPerfEvent,
};

// ---------------------------------------------------------------------------
// Harness-config change timeline
// ---------------------------------------------------------------------------

function sha1Hex(text) {
  return createHash('sha1').update(String(text)).digest('hex');
}

function stableConfigValue(value) {
  if (Array.isArray(value)) return value.map(stableConfigValue);
  if (!isObject(value)) return value;
  const result = {};
  for (const key of Object.keys(value).sort()) result[key] = stableConfigValue(value[key]);
  return result;
}

function toolsFingerprint(tools) {
  if (!Array.isArray(tools)) return null;
  const normalized = tools.map((tool) => ({
    name: nonEmptyString(tool?.name) ?? '',
    description: typeof tool?.description === 'string' ? tool.description : '',
    parameters: stableConfigValue(tool?.parameters ?? null),
  }));
  normalized.sort((left, right) => left.name.localeCompare(right.name)
    || JSON.stringify(left.description).localeCompare(JSON.stringify(right.description)));
  return {
    toolCount: tools.length,
    toolNames: normalized.map((tool) => tool.name),
    toolsHash: sha1Hex(JSON.stringify(normalized)),
  };
}

function systemMessageText(message) {
  if (!isObject(message)) return '';
  if (typeof message.content === 'string') return message.content;
  if (!Array.isArray(message.content)) return '';
  let text = '';
  for (const block of message.content) {
    if (isObject(block) && block.type === 'text' && typeof block.text === 'string') text += block.text;
  }
  return text;
}

function textOfContentBlock(block) {
  if (typeof block === 'string') return block;
  return isObject(block) && block.type === 'text' && typeof block.text === 'string' ? block.text : '';
}

function textAtContentIndex(content, index) {
  if (!Array.isArray(content)) return typeof content === 'string' ? content : '';
  const indices = Array.isArray(index) ? index : (Number.isInteger(index) ? [index] : []);
  let text = '';
  for (const itemIndex of indices) text += textOfContentBlock(content[itemIndex]);
  return text;
}

/**
 * A `system/message` can be either a full system prompt or an incremental
 * update of one or more named sections. `source.sections[].contentIndex`
 * points into the message's content blocks; `noticeIndex` blocks are
 * replacement notices, not prompt text. Rebuild the section map so a
 * one-section substitution is never mistaken for a 152 → 23,274 character
 * replacement of the whole prompt.
 */
function updatePromptSections(previous, message) {
  const content = message?.content;
  const source = message?.source;
  const sections = isObject(source) && source.kind === 'system-prompt' && Array.isArray(source.sections)
    ? source.sections
    : null;

  if (sections === null) {
    const text = systemMessageText(message);
    if (text === '') return null;
    return [{ name: '__system__', order: 0, text }];
  }

  const map = new Map((Array.isArray(previous) ? previous : [])
    .filter((section) => isObject(section) && typeof section.name === 'string')
    .map((section) => [section.name, section]));
  for (const section of sections) {
    const name = nonEmptyString(section?.name);
    if (name === null) continue;
    if (typeof section.state === 'string' && section.state !== 'active') {
      map.delete(name);
      continue;
    }
    const current = map.get(name);
    map.set(name, {
      name,
      order: finiteNumber(section.order) ?? current?.order ?? 0,
      text: textAtContentIndex(content, section.contentIndex),
    });
  }
  return [...map.values()].sort((left, right) => left.order - right.order
    || left.name.localeCompare(right.name));
}

/**
 * The rendered system prompt embeds the model name (e.g. "powered by the … model").
 * Replace it before hashing so a model switch alone is not reported as a prompt change.
 */
function promptFingerprint(sections, model) {
  const modelName = nonEmptyString(model);
  const normalized = (Array.isArray(sections) ? sections : []).map((section) => ({
    name: typeof section.name === 'string' ? section.name : '',
    order: finiteNumber(section.order) ?? 0,
    text: modelName === null
      ? String(section.text ?? '')
      : String(section.text ?? '').split(modelName).join('<model>'),
  }));
  const flattenedPrompt = normalized.map((section) => section.text).join('\n');
  const promptChars = flattenedPrompt.length;
  return {
    promptChars,
    promptHash: normalized.length > 0
      // Hash the flattened text, not section names/orders: a legacy full-prompt
      // message and a sectioned message with identical content are the same
      // prompt and must not create a representation-only change event.
      ? sha1Hex(flattenedPrompt)
      : null,
    promptSections: normalized,
  };
}

function configSnapshotsEqual(left, right) {
  return left.provider === right.provider
    && left.model === right.model
    && left.reasoningEffort === right.reasoningEffort
    && left.maxTokens === right.maxTokens
    && left.toolCount === right.toolCount
    && left.toolsHash === right.toolsHash
    && left.promptHash === right.promptHash
    && left.agentPreset === right.agentPreset;
}

export function createInitialConfigState(inheritedEventCount, header) {
  const inherited = finiteNumber(inheritedEventCount);
  return {
    v: CONFIG_STATE_VERSION,
    inherited: inherited !== null && inherited >= 0 ? Math.trunc(inherited) : 0,
    agentPreset: nonEmptyString(header?.agentPreset),
    active: null,
    promptSections: [],
    lastStepStart: null,
    snapshots: [],
  };
}

/**
 * Fold the two events that define a request's effective harness configuration:
 * `system/message` (the rendered system prompt) and `request/header` (route,
 * sampling options, and the complete tool catalog). A compact snapshot is
 * recorded only when the configuration actually changed. A first request after
 * a fork-inherited prefix is recorded as the new Session's baseline.
 */
export function applyConfigEvent(state, event) {
  if (!isObject(state) || !isObject(event)) return state;
  const isInherited = typeof event.seq === 'number' && event.seq < state.inherited;

  if (event.type === 'step/start') {
    const time = finiteNumber(event.time);
    return time === null ? state : { ...state, lastStepStart: time };
  }
  if (event.type === 'system/message') {
    const promptSections = updatePromptSections(state.promptSections, event.data?.message);
    return promptSections === null ? state : { ...state, promptSections };
  }
  if (event.type !== 'request/header') return state;

  const header = event.data?.header;
  if (!isObject(header)) return state;
  const time = finiteNumber(event.time);
  if (time === null) return state;
  const previous = state.active;
  const config = isObject(header.config) ? header.config : {};
  const model = nonEmptyString(config.model) ?? previous?.model ?? null;
  const provider = nonEmptyString(config.provider) ?? previous?.provider ?? null;
  const tools = toolsFingerprint(header.tools) ?? {
    toolCount: previous?.toolCount ?? 0,
    toolNames: previous?.toolNames ?? [],
    toolsHash: previous?.toolsHash ?? null,
  };
  const prompt = promptFingerprint(state.promptSections, model);

  const snapshot = {
    seq: Number.isFinite(event.seq) ? event.seq : null,
    time,
    stepStartTime: state.lastStepStart ?? time,
    provider,
    model,
    modelKey: modelKeyOf(provider, model),
    reasoningEffort: nonEmptyString(config.reasoningEffort),
    maxTokens: finiteNumber(config.maxTokens),
    toolCount: tools.toolCount,
    toolNames: tools.toolNames,
    toolsHash: tools.toolsHash,
    promptChars: prompt.promptChars,
    promptHash: prompt.promptHash,
    promptSections: prompt.promptSections,
    agentPreset: state.agentPreset,
  };

  if (isInherited) {
    return { ...state, active: snapshot };
  }

  const shouldRecord = state.snapshots.length === 0 || !configSnapshotsEqual(previous ?? snapshot, snapshot);
  return {
    ...state,
    active: snapshot,
    snapshots: shouldRecord ? [...state.snapshots, snapshot] : state.snapshots,
  };
}

function validateConfigState(value) {
  if (!isObject(value) || value.v !== CONFIG_STATE_VERSION) {
    throw new TypeError('dsh-model-performance: unsupported perfConfig state version');
  }
  if (
    !Number.isSafeInteger(value.inherited)
    || value.inherited < 0
    || !Array.isArray(value.snapshots)
    || !Array.isArray(value.promptSections)
  ) {
    throw new TypeError('dsh-model-performance: malformed perfConfig state');
  }
  return value;
}

/** Host-only session projection for the effective harness configuration. */
export const configProjection = {
  key: CONFIG_PROJECTION_KEY,
  stateVersion: CONFIG_STATE_VERSION,
  stateSchema: { parse: validateConfigState },
  init: (header, inheritedEventCount) => createInitialConfigState(inheritedEventCount, header),
  apply: applyConfigEvent,
};

const CONFIG_IMPACT_MAX_MS = MS_PER_DAY;
const CONFIG_CHANGE_LIMIT = 20;

function snapshotSummary(snapshot) {
  return {
    provider: snapshot.provider,
    model: snapshot.model,
    modelKey: snapshot.modelKey,
    reasoningEffort: snapshot.reasoningEffort,
    maxTokens: snapshot.maxTokens,
    toolCount: snapshot.toolCount,
    promptChars: snapshot.promptChars,
    agentPreset: snapshot.agentPreset,
  };
}

function diffToolNames(previous, next) {
  const before = new Set(previous.toolNames ?? []);
  const after = new Set(next.toolNames ?? []);
  const added = [];
  const removed = [];
  for (const name of after) if (!before.has(name)) added.push(name);
  for (const name of before) if (!after.has(name)) removed.push(name);
  added.sort();
  removed.sort();
  return { added, removed };
}

function diffConfigSnapshots(previous, next) {
  const diffs = [];
  if (previous.modelKey !== next.modelKey) {
    diffs.push({ kind: 'model', from: previous.modelKey, to: next.modelKey });
  }
  if (previous.reasoningEffort !== next.reasoningEffort) {
    diffs.push({ kind: 'reasoning', from: previous.reasoningEffort, to: next.reasoningEffort });
  }
  if (previous.maxTokens !== next.maxTokens) {
    diffs.push({ kind: 'maxTokens', from: previous.maxTokens, to: next.maxTokens });
  }
  if (previous.agentPreset !== next.agentPreset) {
    diffs.push({ kind: 'agentPreset', from: previous.agentPreset, to: next.agentPreset });
  }
  if (previous.toolsHash !== next.toolsHash || previous.toolCount !== next.toolCount) {
    const { added, removed } = diffToolNames(previous, next);
    diffs.push({
      kind: 'tools',
      from: previous.toolCount,
      to: next.toolCount,
      added,
      removed,
    });
  }
  return diffs;
}

const PROMPT_DIFF_LINE_LIMIT = 20;
const PROMPT_DIFF_LINE_CHARS = 600;
const PROMPT_DIFF_DP_LIMIT = 250000;

function clipPromptDiffLine(line) {
  const text = String(line ?? '');
  return text.length > PROMPT_DIFF_LINE_CHARS
    ? `${text.slice(0, PROMPT_DIFF_LINE_CHARS - 1)}…`
    : text;
}

/**
 * Line-level diff of one prompt section. Common lines are trimmed from both
 * ends first; typical prompts (hundreds of lines) get an exact LCS diff. A
 * pathological pair falls back to a set-difference so building a change card
 * can never become quadratic in huge prompt bodies.
 */
function diffPromptLines(beforeText, afterText) {
  const before = String(beforeText ?? '').split(/\r?\n/);
  const after = String(afterText ?? '').split(/\r?\n/);
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start += 1;
  let endBefore = before.length - 1;
  let endAfter = after.length - 1;
  while (endBefore >= start && endAfter >= start && before[endBefore] === after[endAfter]) {
    endBefore -= 1;
    endAfter -= 1;
  }
  const left = before.slice(start, endBefore + 1);
  const right = after.slice(start, endAfter + 1);
  let removed = [];
  let added = [];

  if (left.length === 0) {
    added = right;
  } else if (right.length === 0) {
    removed = left;
  } else if (left.length * right.length <= PROMPT_DIFF_DP_LIMIT) {
    const rows = Array.from({ length: left.length + 1 }, () => new Uint32Array(right.length + 1));
    for (let i = left.length - 1; i >= 0; i -= 1) {
      for (let j = right.length - 1; j >= 0; j -= 1) {
        rows[i][j] = left[i] === right[j]
          ? rows[i + 1][j + 1] + 1
          : Math.max(rows[i + 1][j], rows[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < left.length && j < right.length) {
      if (left[i] === right[j]) {
        i += 1;
        j += 1;
      } else if (rows[i + 1][j] >= rows[i][j + 1]) {
        removed.push(left[i]);
        i += 1;
      } else {
        added.push(right[j]);
        j += 1;
      }
    }
    while (i < left.length) {
      removed.push(left[i]);
      i += 1;
    }
    while (j < right.length) {
      added.push(right[j]);
      j += 1;
    }
  } else {
    const beforeSet = new Set(left);
    const afterSet = new Set(right);
    removed = left.filter((line) => !afterSet.has(line));
    added = right.filter((line) => !beforeSet.has(line));
  }

  return {
    addedCount: added.length,
    removedCount: removed.length,
    addedLines: added.slice(0, PROMPT_DIFF_LINE_LIMIT).map(clipPromptDiffLine),
    removedLines: removed.slice(0, PROMPT_DIFF_LINE_LIMIT).map(clipPromptDiffLine),
    truncated: added.length > PROMPT_DIFF_LINE_LIMIT || removed.length > PROMPT_DIFF_LINE_LIMIT,
  };
}

function diffPromptSections(previous, next) {
  const before = Array.isArray(previous?.promptSections) ? previous.promptSections : [];
  const after = Array.isArray(next?.promptSections) ? next.promptSections : [];
  if (
    before.some((section) => section.name === '__system__')
    || after.some((section) => section.name === '__system__')
  ) {
    const beforeText = before.map((section) => section.text ?? '').join('\n');
    const afterText = after.map((section) => section.text ?? '').join('\n');
    if (beforeText === afterText) return [];
    return [{
      name: '__system__',
      change: 'changed',
      beforeChars: beforeText.length,
      afterChars: afterText.length,
      ...diffPromptLines(beforeText, afterText),
    }];
  }
  const beforeByName = new Map(before.map((section) => [section.name, section]));
  const afterByName = new Map(after.map((section) => [section.name, section]));
  const orderedNames = [
    ...after.map((section) => section.name),
    ...before.map((section) => section.name).filter((name) => !afterByName.has(name)),
  ];
  const sections = [];
  for (const name of [...new Set(orderedNames)]) {
    const from = beforeByName.get(name);
    const to = afterByName.get(name);
    if (from === undefined && to === undefined) continue;
    const fromText = from?.text ?? '';
    const toText = to?.text ?? '';
    if (from !== undefined && to !== undefined && fromText === toText) continue;
    const lines = diffPromptLines(fromText, toText);
    sections.push({
      name,
      change: from === undefined ? 'added' : to === undefined ? 'removed' : 'changed',
      beforeChars: fromText.length,
      afterChars: toText.length,
      ...lines,
    });
  }
  return sections;
}

function promptChangeDiff(previous, next) {
  return {
    kind: 'prompt',
    from: previous.promptChars,
    to: next.promptChars,
    sections: diffPromptSections(previous, next),
  };
}

function makeConfigChange(previous, next, diffs, scope) {
  return {
    id: `${next.sessionId}:${next.seq ?? next.time}:${scope}`,
    scope,
    seq: next.seq,
    time: next.time,
    stepStartTime: next.stepStartTime ?? next.time,
    sessionId: next.sessionId,
    sessionTitle: next.sessionTitle ?? null,
    cwd: next.cwd ?? null,
    agentPreset: next.agentPreset ?? null,
    kinds: [...new Set(diffs.map((diff) => diff.kind))],
    diffs,
    before: snapshotSummary(previous),
    after: snapshotSummary(next),
  };
}

function summarizeConfigPeriod(entries, range, scope) {
  const acc = createAccumulator();
  let sessions = 0;
  if (!(range.from < range.to)) {
    return { from: range.from, to: range.to, sessions: 0, requests: 0 };
  }
  for (const entry of entries) {
    if (scope !== null) {
      if ((entry.cwd ?? null) !== scope.cwd) continue;
      const preset = entry.agentPreset ?? entry.configState?.agentPreset ?? null;
      if (preset !== scope.agentPreset) continue;
    }
    const analysis = analyzeEntry(entry, range, null);
    if (!analysis.hasActivity) continue;
    sessions += 1;
    mergeAccumulator(acc, analysis.acc);
  }
  const final = finalizeAccumulator(acc);
  return {
    from: range.from,
    to: range.to,
    sessions,
    requests: final.requests,
    totalTokens: final.totalTokens,
    promptTokens: final.promptTokens,
    cacheHitRate: final.cacheHitRate,
    avgIsl: final.avgIsl,
    avgOsl: final.avgOsl,
    avgTtftMs: final.avgTtftMs,
    avgTpotMs: final.avgTpotMs,
    avgSpeedTps: final.avgSpeedTps,
    avgE2eMs: final.avgE2eMs,
  };
}

function configSnapshotEntries(entries) {
  const snapshots = [];
  for (const entry of entries) {
    const state = entry.configState;
    if (!isObject(state) || !Array.isArray(state.snapshots)) continue;
    const preset = entry.agentPreset ?? state.agentPreset ?? null;
    for (const snapshot of state.snapshots) {
      if (!isObject(snapshot) || !Number.isFinite(snapshot.time)) continue;
      snapshots.push({
        ...snapshot,
        sessionId: entry.sessionId,
        sessionTitle: entry.title ?? null,
        cwd: entry.cwd ?? null,
        agentPreset: snapshot.agentPreset ?? preset,
      });
    }
  }
  snapshots.sort((left, right) => left.time - right.time
    || (left.seq ?? 0) - (right.seq ?? 0)
    || left.sessionId.localeCompare(right.sessionId));
  return snapshots;
}

function latestConfigTime(entries) {
  let latest = null;
  for (const entry of entries) {
    const state = entry.configState;
    if (isObject(state) && Array.isArray(state.snapshots)) {
      for (const snapshot of state.snapshots) {
        latest = maxOf(latest, finiteNumber(snapshot.time));
      }
    }
    const turns = Array.isArray(entry.state?.turns) ? entry.state.turns : [];
    for (const turn of turns) {
      if (!Array.isArray(turn.steps)) continue;
      for (const step of turn.steps) latest = maxOf(latest, finiteNumber(step.startTime));
    }
  }
  return latest;
}

function attachConfigImpact(changes, entries, window, limitTime, scopeFor) {
  const boundaries = changes.map((change) => finiteNumber(change.stepStartTime) ?? change.time);
  const from = finiteNumber(window?.from);
  for (let index = 0; index < changes.length; index += 1) {
    const change = changes[index];
    const start = boundaries[index];
    const nextStart = index + 1 < boundaries.length ? boundaries[index + 1] : limitTime;
    if (!Number.isFinite(start) || !Number.isFinite(nextStart) || nextStart <= start) {
      change.impact = null;
      continue;
    }
    let duration = Math.min(CONFIG_IMPACT_MAX_MS, nextStart - start);
    let beforeStart = start - duration;
    if (from !== null) beforeStart = Math.max(beforeStart, from);
    if (index > 0) beforeStart = Math.max(beforeStart, boundaries[index - 1]);
    duration = Math.min(duration, start - beforeStart);
    if (!(duration > 0)) {
      change.impact = null;
      continue;
    }
    const before = summarizeConfigPeriod(entries, { from: beforeStart, to: start }, scopeFor(change));
    const after = summarizeConfigPeriod(entries, { from: start, to: start + duration }, scopeFor(change));
    change.impact = {
      durationMs: duration,
      before,
      after,
      deltas: {
        requests: computeDelta(after.requests, before.requests),
        avgTtftMs: computeDelta(after.avgTtftMs, before.avgTtftMs),
        avgTpotMs: computeDelta(after.avgTpotMs, before.avgTpotMs),
        avgSpeedTps: computeDelta(after.avgSpeedTps, before.avgSpeedTps),
        cacheHitRate: computeDelta(after.cacheHitRate, before.cacheHitRate),
        avgIsl: computeDelta(after.avgIsl, before.avgIsl),
        avgE2eMs: computeDelta(after.avgE2eMs, before.avgE2eMs),
      },
    };
  }
  return changes;
}

/**
 * Build the cross-Session harness-config change timeline.
 *
 * Two streams are detected separately:
 * - `global`: route / reasoning / maxTokens / preset / tool-catalog differences
 *   between consecutive snapshots anywhere in the window.
 * - `project`: a changed rendered system prompt, compared only inside the same
 *   cwd + preset so switching projects is not mistaken for an instruction change.
 */
function buildConfigChanges(entries, window, options = {}) {
  const snapshots = configSnapshotEntries(entries);
  if (snapshots.length === 0) return [];

  const globalChanges = [];
  let previous = null;
  for (const snapshot of snapshots) {
    if (previous !== null) {
      const diffs = diffConfigSnapshots(previous, snapshot);
      if (diffs.length > 0) globalChanges.push(makeConfigChange(previous, snapshot, diffs, 'global'));
    }
    previous = snapshot;
  }

  const projectChanges = [];
  const lastByProject = new Map();
  for (const snapshot of snapshots) {
    const key = `${snapshot.cwd ?? ''}\u0000${snapshot.agentPreset ?? ''}`;
    const prior = lastByProject.get(key);
    if (
      prior !== undefined
      && prior.promptHash !== null
      && snapshot.promptHash !== null
      && prior.promptHash !== snapshot.promptHash
    ) {
      projectChanges.push(makeConfigChange(
        prior,
        snapshot,
        [promptChangeDiff(prior, snapshot)],
        'project',
      ));
    }
    lastByProject.set(key, snapshot);
  }

  const toTime = finiteNumber(window?.to);
  const now = finiteNumber(options.nowMs);
  const latest = latestConfigTime(entries);
  const limitTime = toTime ?? (now !== null ? now : (latest !== null ? latest + 1 : Infinity));

  const from = finiteNumber(window?.from);
  const inWindow = (change) => {
    const time = finiteNumber(change.stepStartTime) ?? change.time;
    if (from !== null && time < from) return false;
    if (toTime !== null && time >= toTime) return false;
    return true;
  };

  attachConfigImpact(globalChanges, entries, window, limitTime, () => null);
  attachConfigImpact(projectChanges, entries, window, limitTime, (change) => ({
    cwd: change.cwd ?? null,
    agentPreset: change.agentPreset ?? null,
  }));

  return [...globalChanges, ...projectChanges]
    .filter(inWindow)
    .sort((left, right) => right.time - left.time
      || (right.seq ?? 0) - (left.seq ?? 0)
      || left.scope.localeCompare(right.scope))
    .slice(0, CONFIG_CHANGE_LIMIT);
}

function stepView(step) {
  const promptTokens = finiteNumber(step.promptTokens);
  const outputTokens = finiteNumber(step.outputTokens);
  const reasoningTokens = finiteNumber(step.reasoningTokens);
  const cacheReadTokens = finiteNumber(step.cacheReadTokens);
  const decodeMs = finiteNumber(step.decodeMs);
  const hasDecode = decodeMs !== null && decodeMs > 0 && outputTokens !== null && outputTokens > 0;
  const model = nonEmptyString(step.model);
  const provider = nonEmptyString(step.provider);
  return {
    step: step.step,
    startTime: finiteNumber(step.startTime),
    endTime: finiteNumber(step.endTime),
    firstTokenTime: finiteNumber(step.firstTokenTime),
    messageTime: finiteNumber(step.messageTime),
    completed: step.completed === true,
    interrupted: step.interrupted === true,
    hasMessage: step.hasMessage === true,
    status: step.status,
    model,
    provider,
    modelKey: modelKeyOf(provider, model),
    reasoningEffort: nonEmptyString(step.reasoningEffort),
    ttftMs: finiteNumber(step.ttftMs),
    modelMs: finiteNumber(step.modelMs),
    decodeMs,
    tpotMs: hasDecode ? decodeMs / outputTokens : null,
    speedTps: hasDecode ? outputTokens / (decodeMs / 1000) : null,
    promptTokens,
    uncachedInputTokens: finiteNumber(step.uncachedInputTokens),
    outputTokens,
    reasoningTokens,
    cacheReadTokens,
    cacheWriteTokens: finiteNumber(step.cacheWriteTokens),
    cacheHitRate: promptTokens !== null && promptTokens > 0 && cacheReadTokens !== null
      ? cacheReadTokens / promptTokens
      : null,
    retries: finiteNumber(step.retries) ?? 0,
    toolMs: finiteNumber(step.toolMs) ?? 0,
    toolCalls: finiteNumber(step.toolCalls) ?? 0,
    toolErrors: finiteNumber(step.toolErrors) ?? 0,
  };
}

function summarizeStepModels(steps) {
  const byKey = new Map();
  for (const step of steps) {
    const key = step.modelKey;
    let bucket = byKey.get(key);
    if (!bucket) {
      bucket = {
        key,
        model: step.model,
        provider: step.provider,
        requests: 0,
        steps: 0,
        totalTokens: 0,
      };
      byKey.set(key, bucket);
    }
    bucket.steps += 1;
    if (step.completed) {
      bucket.requests += 1;
      if (step.promptTokens !== null) {
        bucket.totalTokens += step.promptTokens + (step.outputTokens ?? 0);
      }
    }
  }
  return [...byKey.values()]
    .sort((left, right) => (
      right.requests - left.requests
      || right.steps - left.steps
      || right.totalTokens - left.totalTokens
      || left.key.localeCompare(right.key)
    ))
    .map(({ key, model, provider, requests, totalTokens }) => ({
      key,
      model,
      provider,
      requests,
      totalTokens,
    }));
}

function turnView(turn, window) {
  const restrict = window !== undefined && window !== null;
  const rawSteps = Array.isArray(turn.steps) ? turn.steps : [];
  const visibleSteps = restrict ? rawSteps.filter((step) => inWindow(step.startTime, window)) : rawSteps;
  const steps = visibleSteps.map(stepView);
  const completed = steps.filter((step) => step.completed);
  const start = finiteNumber(turn.startTime);
  const end = finiteNumber(turn.endTime);
  const turnStartedInWindow = !restrict || inWindow(turn.startTime, window);
  const stepsClipped = restrict && visibleSteps.length !== rawSteps.length;
  const clipped = stepsClipped || !turnStartedInWindow;
  let firstToken = null;
  for (const step of steps) {
    if (step.firstTokenTime !== null && (firstToken === null || step.firstTokenTime < firstToken)) {
      firstToken = step.firstTokenTime;
    }
  }
  let modelMs = 0;
  let hasModel = false;
  let toolMs = 0;
  let retries = 0;
  let requests = 0;
  let usageRequests = 0;
  let promptTokens = 0;
  let uncachedInputTokens = 0;
  let outputTokens = 0;
  let reasoningTokens = 0;
  let cacheReadTokens = 0;
  let cacheWriteTokens = 0;
  let decodeMs = 0;
  let tpotOutputTokens = 0;
  let hasDecode = false;
  for (const step of steps) {
    if (step.modelMs !== null) {
      modelMs += step.modelMs;
      hasModel = true;
    }
    toolMs += step.toolMs;
    retries += step.retries;
  }
  for (const step of completed) {
    requests += 1;
    if (step.promptTokens !== null) {
      usageRequests += 1;
      promptTokens += step.promptTokens;
      uncachedInputTokens += step.uncachedInputTokens ?? 0;
      outputTokens += step.outputTokens ?? 0;
      reasoningTokens += step.reasoningTokens ?? 0;
      cacheReadTokens += step.cacheReadTokens ?? 0;
      cacheWriteTokens += step.cacheWriteTokens ?? 0;
      if (step.decodeMs !== null && step.decodeMs > 0 && step.outputTokens !== null && step.outputTokens > 0) {
        decodeMs += step.decodeMs;
        tpotOutputTokens += step.outputTokens;
        hasDecode = true;
      }
    }
  }
  const models = summarizeStepModels(steps);
  const primary = models[0] ?? null;
  const ended = turn.ended === true;
  const endReason = typeof turn.endReason === 'string' ? turn.endReason : null;
  return {
    turn: turn.turn,
    prompt: typeof turn.prompt === 'string' ? turn.prompt : null,
    startTime: start,
    endTime: end,
    ended,
    endReason,
    partial: turn.partial === true || clipped,
    clipped,
    normalEnded: ended && NORMAL_END_KINDS.has(endReason),
    status: ended ? endReason ?? 'unknown' : 'running',
    primaryModel: primary?.model ?? null,
    primaryProvider: primary?.provider ?? null,
    models,
    e2eMs: ended && turnStartedInWindow && start !== null && end !== null ? Math.max(0, end - start) : null,
    ttftMs: turnStartedInWindow && !stepsClipped && start !== null && firstToken !== null
      ? Math.max(0, firstToken - start)
      : null,
    firstTokenTime: firstToken,
    modelMs: hasModel ? modelMs : null,
    toolMs,
    promptTokens,
    totalTokens: promptTokens + outputTokens,
    uncachedInputTokens,
    outputTokens,
    reasoningTokens,
    cacheReadTokens,
    cacheWriteTokens,
    cacheHitRate: promptTokens > 0 ? cacheReadTokens / promptTokens : null,
    decodeMs: hasDecode ? decodeMs : null,
    tpotMs: hasDecode && tpotOutputTokens > 0 ? decodeMs / tpotOutputTokens : null,
    speedTps: hasDecode && tpotOutputTokens > 0 ? tpotOutputTokens / (decodeMs / 1000) : null,
    requests,
    usageRequests,
    retries,
    interruptedSteps: steps.filter((step) => step.status === 'interrupted').length,
    unfinishedSteps: steps.filter((step) => step.status === 'incomplete').length,
    steps,
  };
}

function createAccumulator() {
  return {
    requests: 0,
    usageRequests: 0,
    promptTokens: 0,
    uncachedInputTokens: 0,
    outputTokens: 0,
    reasoningTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    retries: 0,
    interruptedSteps: 0,
    unfinishedSteps: 0,
    turns: 0,
    turnsStarted: 0,
    completedTurns: 0,
    runningTurns: 0,
    otherEndedTurns: 0,
    ttftValues: [],
    tpotValues: [],
    speedValues: [],
    e2eValues: [],
    modelMsValues: [],
    ttftSum: 0,
    e2eSum: 0,
    modelMsSum: 0,
    prefillMsSum: 0,
    decodeMsSum: 0,
    toolMsSum: 0,
    tpotDecodeSum: 0,
    tpotOutputSum: 0,
  };
}

function addCompletedStep(acc, step) {
  acc.requests += 1;
  acc.retries += step.retries;
  if (step.promptTokens !== null) {
    acc.usageRequests += 1;
    acc.promptTokens += step.promptTokens;
    acc.uncachedInputTokens += step.uncachedInputTokens ?? 0;
    acc.outputTokens += step.outputTokens ?? 0;
    acc.reasoningTokens += step.reasoningTokens ?? 0;
    acc.cacheReadTokens += step.cacheReadTokens ?? 0;
    acc.cacheWriteTokens += step.cacheWriteTokens ?? 0;
  }
  if (step.ttftMs !== null) {
    acc.ttftValues.push(step.ttftMs);
    acc.ttftSum += step.ttftMs;
    acc.prefillMsSum += step.ttftMs;
  }
  if (step.modelMs !== null) {
    acc.modelMsValues.push(step.modelMs);
    acc.modelMsSum += step.modelMs;
  }
  if (step.decodeMs !== null && step.decodeMs > 0) {
    acc.decodeMsSum += step.decodeMs;
    if (step.outputTokens !== null && step.outputTokens > 0) {
      acc.tpotValues.push(step.decodeMs / step.outputTokens);
      acc.speedValues.push(step.outputTokens / (step.decodeMs / 1000));
      acc.tpotDecodeSum += step.decodeMs;
      acc.tpotOutputSum += step.outputTokens;
    }
  }
}

function mergeAccumulator(target, source) {
  target.requests += source.requests;
  target.usageRequests += source.usageRequests;
  target.promptTokens += source.promptTokens;
  target.uncachedInputTokens += source.uncachedInputTokens;
  target.outputTokens += source.outputTokens;
  target.reasoningTokens += source.reasoningTokens;
  target.cacheReadTokens += source.cacheReadTokens;
  target.cacheWriteTokens += source.cacheWriteTokens;
  target.retries += source.retries;
  target.interruptedSteps += source.interruptedSteps;
  target.unfinishedSteps += source.unfinishedSteps;
  target.turns += source.turns;
  target.turnsStarted += source.turnsStarted;
  target.completedTurns += source.completedTurns;
  target.runningTurns += source.runningTurns;
  target.otherEndedTurns += source.otherEndedTurns;
  target.ttftValues.push(...source.ttftValues);
  target.tpotValues.push(...source.tpotValues);
  target.speedValues.push(...source.speedValues);
  target.e2eValues.push(...source.e2eValues);
  target.modelMsValues.push(...source.modelMsValues);
  target.ttftSum += source.ttftSum;
  target.e2eSum += source.e2eSum;
  target.modelMsSum += source.modelMsSum;
  target.prefillMsSum += source.prefillMsSum;
  target.decodeMsSum += source.decodeMsSum;
  target.toolMsSum += source.toolMsSum;
  target.tpotDecodeSum += source.tpotDecodeSum;
  target.tpotOutputSum += source.tpotOutputSum;
}

function finalizeAccumulator(acc) {
  return {
    requests: acc.requests,
    usageRequests: acc.usageRequests,
    promptTokens: acc.promptTokens,
    uncachedInputTokens: acc.uncachedInputTokens,
    outputTokens: acc.outputTokens,
    reasoningTokens: acc.reasoningTokens,
    totalTokens: acc.promptTokens + acc.outputTokens,
    cacheReadTokens: acc.cacheReadTokens,
    cacheWriteTokens: acc.cacheWriteTokens,
    cacheHitRate: acc.promptTokens > 0 ? acc.cacheReadTokens / acc.promptTokens : null,
    usageCoverage: acc.requests > 0 ? acc.usageRequests / acc.requests : null,
    tpotCoverage: acc.usageRequests > 0 ? acc.tpotValues.length / acc.usageRequests : null,
    avgIsl: acc.usageRequests > 0 ? acc.promptTokens / acc.usageRequests : null,
    avgOsl: acc.usageRequests > 0 ? acc.outputTokens / acc.usageRequests : null,
    avgTtftMs: acc.ttftValues.length > 0 ? acc.ttftSum / acc.ttftValues.length : null,
    avgTpotMs: acc.tpotOutputSum > 0 ? acc.tpotDecodeSum / acc.tpotOutputSum : null,
    avgSpeedTps: acc.tpotDecodeSum > 0 ? acc.tpotOutputSum / (acc.tpotDecodeSum / 1000) : null,
    avgModelMs: acc.modelMsValues.length > 0 ? acc.modelMsSum / acc.modelMsValues.length : null,
    avgE2eMs: acc.e2eValues.length > 0 ? acc.e2eSum / acc.e2eValues.length : null,
    totalModelMs: acc.modelMsSum,
    totalPrefillMs: acc.prefillMsSum,
    totalDecodeMs: acc.decodeMsSum,
    totalToolMs: acc.toolMsSum,
    turns: acc.turns,
    turnsStarted: acc.turnsStarted,
    completedTurns: acc.completedTurns,
    runningTurns: acc.runningTurns,
    otherEndedTurns: acc.otherEndedTurns,
    retries: acc.retries,
    interruptedSteps: acc.interruptedSteps,
    unfinishedSteps: acc.unfinishedSteps,
    samples: {
      ttft: acc.ttftValues.length,
      tpot: acc.tpotValues.length,
      speed: acc.speedValues.length,
      model: acc.modelMsValues.length,
      e2e: acc.e2eValues.length,
    },
  };
}

function compositionOf(final) {
  return {
    promptTokens: final.promptTokens,
    uncachedInputTokens: final.uncachedInputTokens,
    cacheReadTokens: final.cacheReadTokens,
    cacheWriteTokens: final.cacheWriteTokens,
    outputTokens: final.outputTokens,
    reasoningTokens: final.reasoningTokens,
    totalModelMs: final.totalModelMs,
    totalPrefillMs: final.totalPrefillMs,
    totalDecodeMs: final.totalDecodeMs,
    totalToolMs: final.totalToolMs,
  };
}

function createModelTracker() {
  return new Map();
}

function recordStepModel(tracker, step, sessionId, keyOverride = null) {
  const key = keyOverride ?? step.modelKey;
  let bucket = tracker.get(key);
  if (!bucket) {
    bucket = {
      key,
      modelKey: step.modelKey,
      model: step.model ?? null,
      provider: step.provider ?? null,
      reasoningEffort: keyOverride === null ? null : (step.reasoningEffort ?? null),
      sessionIds: new Set(),
      acc: createAccumulator(),
    };
    tracker.set(key, bucket);
  }
  bucket.sessionIds.add(sessionId);
  bucket.acc.toolMsSum += step.toolMs;
  if (step.completed) {
    addCompletedStep(bucket.acc, step);
  } else {
    bucket.acc.retries += step.retries;
    if (step.interrupted) bucket.acc.interruptedSteps += 1;
    else bucket.acc.unfinishedSteps += 1;
  }
}

function mergeModelTrackers(target, source) {
  for (const [key, src] of source.entries()) {
    let dst = target.get(key);
    if (!dst) {
      dst = {
        key,
        modelKey: src.modelKey ?? src.key,
        model: src.model,
        provider: src.provider,
        reasoningEffort: src.reasoningEffort ?? null,
        sessionIds: new Set(),
        acc: createAccumulator(),
      };
      target.set(key, dst);
    }
    for (const sid of src.sessionIds) dst.sessionIds.add(sid);
    mergeAccumulator(dst.acc, src.acc);
  }
}

function finalizeModelList(tracker, totalRequests, totalTokens) {
  const list = [];
  for (const bucket of tracker.values()) {
    const final = finalizeAccumulator(bucket.acc);
    const ttftQuantiles = percentiles(bucket.acc.ttftValues);
    const attempts = final.requests + final.unfinishedSteps + final.interruptedSteps;
    list.push({
      key: bucket.key,
      modelKey: bucket.modelKey ?? bucket.key,
      model: bucket.model,
      provider: bucket.provider,
      reasoningEffort: bucket.reasoningEffort ?? null,
      sessions: bucket.sessionIds.size,
      requests: final.requests,
      attempts,
      completionRate: attempts > 0 ? final.requests / attempts : null,
      unfinishedSteps: final.unfinishedSteps,
      interruptedSteps: final.interruptedSteps,
      requestShare: totalRequests > 0 ? final.requests / totalRequests : null,
      usageRequests: final.usageRequests,
      usageCoverage: final.requests > 0 ? final.usageRequests / final.requests : null,
      ttftSamples: bucket.acc.ttftValues.length,
      ttftCoverage: final.requests > 0 ? bucket.acc.ttftValues.length / final.requests : null,
      tpotSamples: bucket.acc.tpotValues.length,
      tpotCoverage: final.requests > 0 ? bucket.acc.tpotValues.length / final.requests : null,
      totalTokens: final.totalTokens,
      tokenShare: totalTokens > 0 ? final.totalTokens / totalTokens : null,
      promptTokens: final.promptTokens,
      uncachedInputTokens: final.uncachedInputTokens,
      outputTokens: final.outputTokens,
      reasoningTokens: final.reasoningTokens,
      cacheReadTokens: final.cacheReadTokens,
      cacheWriteTokens: final.cacheWriteTokens,
      cacheHitRate: final.cacheHitRate,
      avgIsl: final.avgIsl,
      avgOsl: final.avgOsl,
      avgTtftMs: final.avgTtftMs,
      p95TtftMs: ttftQuantiles.p95,
      avgTpotMs: final.avgTpotMs,
      avgSpeedTps: final.avgSpeedTps,
      avgModelMs: final.avgModelMs,
      retries: final.retries,
    });
  }
  list.sort((left, right) => (
    right.requests - left.requests
    || right.totalTokens - left.totalTokens
    || left.key.localeCompare(right.key)
  ));
  return list;
}

/** Whether a timestamp belongs to [window.from, window.to), with null bounds open. */
export function inWindow(time, window) {
  const from = finiteNumber(window?.from);
  const to = finiteNumber(window?.to);
  const point = finiteNumber(time);
  if (point === null) return from === null && to === null;
  if (from !== null && point < from) return false;
  if (to !== null && point >= to) return false;
  return true;
}

function analyzeEntry(entry, window, filterModelKey = null) {
  const acc = createAccumulator();
  const modelTracker = createModelTracker();
  const allWindowModelTracker = createModelTracker();
  const allWindowModelEffortTracker = createModelTracker();
  const slowCandidates = [];
  const hasFilter = typeof filterModelKey === 'string' && filterModelKey !== '';
  let hasActivity = false;
  let lastActivityAt = null;
  let modelSwitchCount = 0;
  let lastCompletedModelKey = null;
  let allWindowRequests = 0;
  let allWindowTokens = 0;

  const turns = Array.isArray(entry.state?.turns) ? entry.state.turns : [];
  for (const turn of turns) {
    const rawSteps = Array.isArray(turn.steps) ? turn.steps : [];
    const view = turnView(turn);
    const inWindowStepPairs = [];
    for (let index = 0; index < rawSteps.length; index += 1) {
      const step = rawSteps[index];
      if (!inWindow(step.startTime, window)) continue;
      const metrics = view.steps[index];
      inWindowStepPairs.push({ raw: step, metrics });
      recordStepModel(allWindowModelTracker, metrics, entry.sessionId);
      recordStepModel(
        allWindowModelEffortTracker,
        metrics,
        entry.sessionId,
        `${metrics.modelKey}\u0000${metrics.reasoningEffort ?? ''}`,
      );
      if (metrics.completed) {
        allWindowRequests += 1;
        if (metrics.promptTokens !== null) {
          allWindowTokens += metrics.promptTokens + (metrics.outputTokens ?? 0);
        }
        if (lastCompletedModelKey !== null && metrics.modelKey !== lastCompletedModelKey) {
          modelSwitchCount += 1;
        }
        lastCompletedModelKey = metrics.modelKey;
      }
    }

    const matchingPairs = hasFilter
      ? inWindowStepPairs.filter((pair) => pair.metrics.modelKey === filterModelKey)
      : inWindowStepPairs;

    const turnStarted = inWindow(turn.startTime, window);
    if (hasFilter) {
      if (matchingPairs.length === 0) continue;
    } else if (inWindowStepPairs.length === 0 && !turnStarted) {
      continue;
    }

    hasActivity = true;
    acc.turns += 1;

    const allCompletedMatch = !hasFilter || (
      inWindowStepPairs.length > 0
      && inWindowStepPairs.every((pair) => !pair.metrics.completed || pair.metrics.modelKey === filterModelKey)
    );

    if (turnStarted) {
      acc.turnsStarted += 1;
      if (!turn.ended) {
        acc.runningTurns += 1;
      } else if (view.normalEnded) {
        acc.completedTurns += 1;
        if (allCompletedMatch && view.steps.length > 0 && view.e2eMs !== null) {
          acc.e2eValues.push(view.e2eMs);
          acc.e2eSum += view.e2eMs;
        }
      } else {
        acc.otherEndedTurns += 1;
      }
    }

    if (turnStarted && (!hasFilter || matchingPairs.length > 0)) {
      lastActivityAt = maxOf(lastActivityAt, finiteNumber(turn.startTime));
    }
    if (turn.ended && inWindow(turn.endTime, window) && (!hasFilter || matchingPairs.length > 0)) {
      lastActivityAt = maxOf(lastActivityAt, finiteNumber(turn.endTime));
    }

    for (const { raw: step, metrics } of matchingPairs) {
      lastActivityAt = maxOf(lastActivityAt, finiteNumber(step.startTime));
      lastActivityAt = maxOf(lastActivityAt, finiteNumber(step.endTime));
      acc.toolMsSum += metrics.toolMs;
      if (hasFilter) recordStepModel(modelTracker, metrics, entry.sessionId);
      if (metrics.completed) {
        addCompletedStep(acc, metrics);
        slowCandidates.push({
          sessionId: entry.sessionId,
          sessionTitle: entry.title ?? null,
          cwd: entry.cwd ?? null,
          isSubagent: entry.origin === 'subagent',
          turn: turn.turn,
          step: metrics.step,
          startTime: metrics.startTime,
          model: metrics.model,
          provider: metrics.provider,
          modelKey: metrics.modelKey,
          reasoningEffort: metrics.reasoningEffort,
          ttftMs: metrics.ttftMs,
          tpotMs: metrics.tpotMs,
          modelMs: metrics.modelMs,
          outputTokens: metrics.outputTokens,
          promptTokens: metrics.promptTokens,
          uncachedInputTokens: metrics.uncachedInputTokens,
          cacheReadTokens: metrics.cacheReadTokens,
          cacheWriteTokens: metrics.cacheWriteTokens,
          reasoningTokens: metrics.reasoningTokens,
          decodeMs: metrics.decodeMs,
          speedTps: metrics.speedTps,
          cacheHitRate: metrics.cacheHitRate,
          retries: metrics.retries,
          status: metrics.status,
        });
      } else {
        acc.retries += metrics.retries;
        if (metrics.interrupted) acc.interruptedSteps += 1;
        else acc.unfinishedSteps += 1;
      }
    }
  }

  const final = finalizeAccumulator(acc);
  const models = hasFilter
    ? finalizeModelList(modelTracker, final.requests, final.totalTokens)
    : finalizeModelList(allWindowModelTracker, final.requests, final.totalTokens);
  const primary = models[0] ?? (
    nonEmptyString(entry.state?.activeModel) !== null
      ? {
        key: modelKeyOf(entry.state?.activeProvider, entry.state?.activeModel),
        model: nonEmptyString(entry.state?.activeModel),
        provider: nonEmptyString(entry.state?.activeProvider),
      }
      : null
  );

  return {
    entry,
    acc,
    final,
    models,
    primaryModel: primary?.model ?? null,
    primaryProvider: primary?.provider ?? null,
    primaryModelKey: primary?.key ?? null,
    modelSwitchCount,
    allWindowModelTracker,
    allWindowModelEffortTracker,
    allWindowRequests,
    allWindowTokens,
    hasActivity,
    lastActivityAt,
    slowCandidates,
  };
}

function percentile(sorted, fraction) {
  if (sorted.length === 0) return null;
  const rank = Math.min(sorted.length, Math.max(1, Math.ceil(fraction * sorted.length)));
  return sorted[rank - 1];
}

export function percentiles(values) {
  const sorted = [...values].sort((left, right) => left - right);
  return {
    p50: percentile(sorted, 0.5),
    p90: percentile(sorted, 0.9),
    p95: percentile(sorted, 0.95),
  };
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function localParts(utcMs, tzOffsetMinutes) {
  const localMs = utcMs - tzOffsetMinutes * 60000;
  const d = new Date(localMs);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth(),
    date: d.getUTCDate(),
    hour: d.getUTCHours(),
    day: d.getUTCDay(),
  };
}

function utcFromLocal(year, month, date, hour, tzOffsetMinutes) {
  return Date.UTC(year, month, date, hour, 0, 0, 0) + tzOffsetMinutes * 60000;
}

function bucketInfo(utcMs, granularity, tzOffsetMinutes) {
  const p = localParts(utcMs, tzOffsetMinutes);
  if (granularity === 'hour') {
    const startMs = utcFromLocal(p.year, p.month, p.date, p.hour, tzOffsetMinutes);
    const label = `${pad2(p.hour)}:00`;
    const key = `${p.year}-${pad2(p.month + 1)}-${pad2(p.date)}T${pad2(p.hour)}`;
    return { key, label, startMs };
  }
  if (granularity === 'week') {
    // Align to Monday of local week.
    const diffToMonday = (p.day + 6) % 7;
    const mondayStartMs = utcFromLocal(p.year, p.month, p.date - diffToMonday, 0, tzOffsetMinutes);
    const mp = localParts(mondayStartMs, tzOffsetMinutes);
    const label = `${pad2(mp.month + 1)}-${pad2(mp.date)}`;
    const key = `${mp.year}-${pad2(mp.month + 1)}-${pad2(mp.date)}`;
    return { key, label, startMs: mondayStartMs };
  }
  const startMs = utcFromLocal(p.year, p.month, p.date, 0, tzOffsetMinutes);
  const label = `${pad2(p.month + 1)}-${pad2(p.date)}`;
  const key = `${p.year}-${pad2(p.month + 1)}-${pad2(p.date)}`;
  return { key, label, startMs };
}

function nextBucketStart(startMs, granularity, tzOffsetMinutes) {
  const p = localParts(startMs, tzOffsetMinutes);
  if (granularity === 'hour') return utcFromLocal(p.year, p.month, p.date, p.hour + 1, tzOffsetMinutes);
  if (granularity === 'week') return utcFromLocal(p.year, p.month, p.date + 7, 0, tzOffsetMinutes);
  return utcFromLocal(p.year, p.month, p.date + 1, 0, tzOffsetMinutes);
}

function buildTrend(entries, window, options = {}) {
  const filterModelKey = typeof options.modelKey === 'string' && options.modelKey !== ''
    ? options.modelKey
    : null;
  const tzOffsetMinutes = Number.isFinite(options.tzOffsetMinutes) ? options.tzOffsetMinutes : 0;

  const stepsInScope = [];
  let minTime = null;
  let maxTime = null;

  for (const entry of entries) {
    const turns = Array.isArray(entry.state?.turns) ? entry.state.turns : [];
    for (const turn of turns) {
      const rawSteps = Array.isArray(turn.steps) ? turn.steps : [];
      for (const rawStep of rawSteps) {
        if (!inWindow(rawStep.startTime, window)) continue;
        const step = stepView(rawStep);
        if (filterModelKey !== null && step.modelKey !== filterModelKey) continue;
        const ts = step.startTime;
        if (ts === null) continue;
        stepsInScope.push(step);
        if (minTime === null || ts < minTime) minTime = ts;
        if (maxTime === null || ts > maxTime) maxTime = ts;
      }
    }
  }

  const from = finiteNumber(window?.from);
  const to = finiteNumber(window?.to);
  const spanStart = from ?? minTime;
  const spanEnd = to !== null ? to - 1 : maxTime;

  let granularity = 'day';
  if (from !== null && to !== null && (to - from) <= 36 * MS_PER_HOUR) {
    granularity = 'hour';
  } else if (spanStart !== null && spanEnd !== null && (spanEnd - spanStart) > 60 * MS_PER_DAY) {
    granularity = 'week';
  }

  const buckets = new Map();
  const ensureBucket = (info) => {
    let bucket = buckets.get(info.key);
    if (!bucket) {
      bucket = {
        key: info.key,
        label: info.label,
        startMs: info.startMs,
        acc: createAccumulator(),
      };
      buckets.set(info.key, bucket);
    }
    return bucket;
  };

  if (spanStart !== null && spanEnd !== null && spanEnd >= spanStart) {
    const first = bucketInfo(spanStart, granularity, tzOffsetMinutes);
    const last = bucketInfo(spanEnd, granularity, tzOffsetMinutes);
    let cursor = first.startMs;
    let guard = 0;
    while (cursor <= last.startMs && guard < 400) {
      ensureBucket(bucketInfo(cursor, granularity, tzOffsetMinutes));
      cursor = nextBucketStart(cursor, granularity, tzOffsetMinutes);
      guard += 1;
    }
  }

  for (const step of stepsInScope) {
    const bucket = ensureBucket(bucketInfo(step.startTime, granularity, tzOffsetMinutes));
    bucket.acc.toolMsSum += step.toolMs;
    if (step.completed) addCompletedStep(bucket.acc, step);
  }

  const sorted = [...buckets.values()].sort((left, right) => left.startMs - right.startMs);
  const points = sorted.map(({ key, label, startMs, acc }) => {
    const final = finalizeAccumulator(acc);
    return {
      key,
      label,
      startMs,
      requests: final.requests,
      totalTokens: final.totalTokens,
      promptTokens: final.promptTokens,
      uncachedInputTokens: final.uncachedInputTokens,
      outputTokens: final.outputTokens,
      cacheReadTokens: final.cacheReadTokens,
      cacheHitRate: final.cacheHitRate,
      avgTtftMs: final.avgTtftMs,
      avgTpotMs: final.avgTpotMs,
      avgSpeedTps: final.avgSpeedTps,
      modelMs: final.totalModelMs,
      toolMs: final.totalToolMs,
    };
  });

  return { granularity, points };
}

function computeDelta(current, previous) {
  const cur = finiteNumber(current);
  const prev = finiteNumber(previous);
  if (cur === null || prev === null) {
    return { current: cur, previous: prev, diff: null, pct: null, direction: 'none' };
  }
  const diff = cur - prev;
  const pct = prev > 0 ? diff / prev : null;
  const direction = Math.abs(diff) < 1e-9 ? 'flat' : diff > 0 ? 'up' : 'down';
  return { current: cur, previous: prev, diff, pct, direction };
}

function buildComparison(entries, compareWindow, filterModelKey, final) {
  if (
    !isObject(compareWindow)
    || (finiteNumber(compareWindow.from) === null && finiteNumber(compareWindow.to) === null)
  ) {
    return null;
  }
  const normalizedWindow = {
    from: finiteNumber(compareWindow.from),
    to: finiteNumber(compareWindow.to),
  };
  const prevAcc = createAccumulator();
  let prevSessionCount = 0;
  for (const entry of entries) {
    const analysis = analyzeEntry(entry, normalizedWindow, filterModelKey);
    if (analysis.hasActivity) {
      prevSessionCount += 1;
      mergeAccumulator(prevAcc, analysis.acc);
    }
  }
  const prevFinal = finalizeAccumulator(prevAcc);
  return {
    window: normalizedWindow,
    cards: {
      totalTokens: prevFinal.totalTokens,
      promptTokens: prevFinal.promptTokens,
      outputTokens: prevFinal.outputTokens,
      cacheReadTokens: prevFinal.cacheReadTokens,
      requests: prevFinal.requests,
      cacheHitRate: prevFinal.cacheHitRate,
      avgIsl: prevFinal.avgIsl,
      avgOsl: prevFinal.avgOsl,
      sessions: prevSessionCount,
      turns: prevFinal.turns,
    },
    latency: {
      avgTtftMs: prevFinal.avgTtftMs,
      avgTpotMs: prevFinal.avgTpotMs,
      avgSpeedTps: prevFinal.avgSpeedTps,
      avgE2eMs: prevFinal.avgE2eMs,
      avgModelMs: prevFinal.avgModelMs,
    },
    deltas: {
      totalTokens: computeDelta(final.totalTokens, prevFinal.totalTokens),
      requests: computeDelta(final.requests, prevFinal.requests),
      cacheHitRate: computeDelta(final.cacheHitRate, prevFinal.cacheHitRate),
      avgIsl: computeDelta(final.avgIsl, prevFinal.avgIsl),
      avgOsl: computeDelta(final.avgOsl, prevFinal.avgOsl),
      avgTtftMs: computeDelta(final.avgTtftMs, prevFinal.avgTtftMs),
      avgTpotMs: computeDelta(final.avgTpotMs, prevFinal.avgTpotMs),
      avgSpeedTps: computeDelta(final.avgSpeedTps, prevFinal.avgSpeedTps),
      avgE2eMs: computeDelta(final.avgE2eMs, prevFinal.avgE2eMs),
    },
  };
}

/**
 * The slowest completed requests in the current window, keyed by total model
 * time (step start to assistant message). This is a cross-session leaderboard,
 * so a single slow outlier is visible even when the averages are fine.
 */
const SLOW_REQUEST_LIMIT = 10;

function buildSlowRequests(analyses, limit = SLOW_REQUEST_LIMIT) {
  const candidates = [];
  for (const analysis of analyses) {
    for (const candidate of analysis.slowCandidates ?? []) candidates.push(candidate);
  }
  candidates.sort((left, right) => (
    (right.modelMs ?? -1) - (left.modelMs ?? -1)
    || (right.ttftMs ?? -1) - (left.ttftMs ?? -1)
    || (right.startTime ?? 0) - (left.startTime ?? 0)
    || left.sessionId.localeCompare(right.sessionId)
    || left.turn - right.turn
    || left.step - right.step
  ));
  return candidates.slice(0, limit);
}

/**
 * Group the same analysed Sessions by their working directory (cwd). The
 * aggregate uses the same accumulator as the global overview so averages and
 * cache-hit numbers stay token-weighted rather than becoming averages of
 * averages.
 */
function buildProjects(analyses) {
  const buckets = new Map();
  let totalRequests = 0;
  let totalTokens = 0;
  for (const analysis of analyses) {
    const cwd = analysis.entry.cwd ?? null;
    let bucket = buckets.get(cwd);
    if (!bucket) {
      bucket = { cwd, acc: createAccumulator(), sessions: 0 };
      buckets.set(cwd, bucket);
    }
    bucket.sessions += 1;
    mergeAccumulator(bucket.acc, analysis.acc);
    totalRequests += analysis.final.requests;
    totalTokens += analysis.final.totalTokens;
  }
  const projects = [];
  for (const bucket of buckets.values()) {
    const final = finalizeAccumulator(bucket.acc);
    projects.push({
      cwd: bucket.cwd,
      sessions: bucket.sessions,
      requests: final.requests,
      turns: final.turns,
      totalTokens: final.totalTokens,
      promptTokens: final.promptTokens,
      outputTokens: final.outputTokens,
      cacheReadTokens: final.cacheReadTokens,
      cacheHitRate: final.cacheHitRate,
      avgTtftMs: final.avgTtftMs,
      avgTpotMs: final.avgTpotMs,
      avgSpeedTps: final.avgSpeedTps,
      avgE2eMs: final.avgE2eMs,
      requestShare: totalRequests > 0 ? final.requests / totalRequests : null,
      tokenShare: totalTokens > 0 ? final.totalTokens / totalTokens : null,
    });
  }
  projects.sort((left, right) => (
    right.requests - left.requests
    || right.totalTokens - left.totalTokens
    || (left.cwd ?? '').localeCompare(right.cwd ?? '')
  ));
  return projects;
}

const PROMPT_BUCKET_LIMITS = [
  { key: 'lt32k', max: 32 * 1024 },
  { key: '32-128k', max: 128 * 1024 },
  { key: '128-256k', max: 256 * 1024 },
  { key: 'gte256k', max: Infinity },
];

function promptBucketKey(tokens) {
  for (const bucket of PROMPT_BUCKET_LIMITS) {
    if (tokens < bucket.max) return bucket.key;
  }
  return PROMPT_BUCKET_LIMITS[PROMPT_BUCKET_LIMITS.length - 1].key;
}

/**
 * Aggregate completed requests by prompt size. Requests without a reported
 * prompt-token count are left out rather than being forced into the smallest
 * bucket. Token averages come from the shared accumulator, so cache-hit and
 * TPOT figures keep their token weighting.
 */
function buildPromptBuckets(analyses) {
  const buckets = new Map(PROMPT_BUCKET_LIMITS.map((bucket) => [
    bucket.key,
    { acc: createAccumulator() },
  ]));
  for (const analysis of analyses) {
    for (const candidate of analysis.slowCandidates ?? []) {
      if (candidate.promptTokens === null || candidate.promptTokens === undefined) continue;
      const bucket = buckets.get(promptBucketKey(candidate.promptTokens));
      if (!bucket) continue;
      addCompletedStep(bucket.acc, candidate);
    }
  }
  const finals = [...buckets.entries()].map(([key, bucket]) => [key, finalizeAccumulator(bucket.acc)]);
  const totalRequests = finals.reduce((sum, [, final]) => sum + final.requests, 0);
  return finals.map(([key, final]) => {
    return {
      key,
      requests: final.requests,
      requestShare: totalRequests > 0 ? final.requests / totalRequests : null,
      promptTokens: final.promptTokens,
      totalTokens: final.totalTokens,
      cacheReadTokens: final.cacheReadTokens,
      cacheHitRate: final.cacheHitRate,
      avgTtftMs: final.avgTtftMs,
      avgTpotMs: final.avgTpotMs,
      avgSpeedTps: final.avgSpeedTps,
    };
  });
}

function buildSubagentSplit(analyses) {
  const parts = {
    main: { acc: createAccumulator(), sessions: 0 },
    subagent: { acc: createAccumulator(), sessions: 0 },
  };
  for (const analysis of analyses) {
    const part = analysis.entry.origin === 'subagent' ? parts.subagent : parts.main;
    mergeAccumulator(part.acc, analysis.acc);
    part.sessions += 1;
  }
  const finals = {
    main: finalizeAccumulator(parts.main.acc),
    subagent: finalizeAccumulator(parts.subagent.acc),
  };
  const totalRequests = finals.main.requests + finals.subagent.requests;
  const totalTokens = finals.main.totalTokens + finals.subagent.totalTokens;
  const result = {};
  for (const key of ['main', 'subagent']) {
    const final = finals[key];
    result[key] = {
      sessions: parts[key].sessions,
      requests: final.requests,
      turns: final.turns,
      totalTokens: final.totalTokens,
      cacheHitRate: final.cacheHitRate,
      avgTtftMs: final.avgTtftMs,
      avgTpotMs: final.avgTpotMs,
      avgSpeedTps: final.avgSpeedTps,
      avgE2eMs: final.avgE2eMs,
      requestShare: totalRequests > 0 ? final.requests / totalRequests : null,
      tokenShare: totalTokens > 0 ? final.totalTokens / totalTokens : null,
    };
  }
  return result;
}

/**
 * Request activity by local weekday (Monday = 0) and hour (0..23). Cells are
 * fixed at 168 entries, ordered by weekday then hour, so the client can render
 * the grid without depending on sparse rows.
 */
function buildHeatmap(entries, window, options = {}) {
  const filterModelKey = typeof options.modelKey === 'string' && options.modelKey !== ''
    ? options.modelKey
    : null;
  const tzOffsetMinutes = Number.isFinite(options.tzOffsetMinutes) ? options.tzOffsetMinutes : 0;
  const cells = Array.from({ length: 7 * 24 }, (_, index) => ({
    weekday: Math.floor(index / 24),
    hour: index % 24,
    acc: createAccumulator(),
  }));

  for (const entry of entries) {
    const turns = Array.isArray(entry.state?.turns) ? entry.state.turns : [];
    for (const turn of turns) {
      const rawSteps = Array.isArray(turn.steps) ? turn.steps : [];
      for (const rawStep of rawSteps) {
        if (!inWindow(rawStep.startTime, window)) continue;
        const step = stepView(rawStep);
        if (filterModelKey !== null && step.modelKey !== filterModelKey) continue;
        if (step.startTime === null) continue;
        const parts = localParts(step.startTime, tzOffsetMinutes);
        const cell = cells[((parts.day + 6) % 7) * 24 + parts.hour];
        cell.acc.toolMsSum += step.toolMs;
        if (step.completed) addCompletedStep(cell.acc, step);
      }
    }
  }

  return {
    days: 7,
    hours: 24,
    cells: cells.map((cell) => {
      const final = finalizeAccumulator(cell.acc);
      return {
        weekday: cell.weekday,
        hour: cell.hour,
        requests: final.requests,
        totalTokens: final.totalTokens,
        cacheHitRate: final.cacheHitRate,
        avgTtftMs: final.avgTtftMs,
        avgTpotMs: final.avgTpotMs,
        avgSpeedTps: final.avgSpeedTps,
      };
    }),
  };
}

/**
 * Aggregate already-folded Session entries into the cross-session overview.
 */
export function buildOverview(entries, window, meta = {}) {
  const filterModelKey = typeof meta.modelKey === 'string' && meta.modelKey !== '' ? meta.modelKey : null;
  const tzOffsetMinutes = Number.isFinite(meta.tzOffsetMinutes) ? meta.tzOffsetMinutes : 0;

  const analyses = [];
  const globalModelTracker = createModelTracker();
  const globalModelEffortTracker = createModelTracker();
  let unfilteredRequests = 0;
  let unfilteredTokens = 0;

  for (const entry of entries) {
    const analysis = analyzeEntry(entry, window, filterModelKey);
    mergeModelTrackers(globalModelTracker, analysis.allWindowModelTracker);
    mergeModelTrackers(globalModelEffortTracker, analysis.allWindowModelEffortTracker);
    unfilteredRequests += analysis.allWindowRequests;
    unfilteredTokens += analysis.allWindowTokens;
    if (analysis.hasActivity) analyses.push(analysis);
  }

  const acc = createAccumulator();
  for (const analysis of analyses) mergeAccumulator(acc, analysis.acc);
  const final = finalizeAccumulator(acc);
  const models = finalizeModelList(globalModelTracker, unfilteredRequests, unfilteredTokens);
  const modelEfforts = finalizeModelList(globalModelEffortTracker, unfilteredRequests, unfilteredTokens);
  const projects = buildProjects(analyses);
  const slowRequests = buildSlowRequests(analyses);
  const promptBuckets = buildPromptBuckets(analyses);
  const subagents = buildSubagentSplit(analyses);
  const heatmap = buildHeatmap(entries, window, { modelKey: filterModelKey, tzOffsetMinutes });
  const configChanges = buildConfigChanges(entries, window, { nowMs: meta.nowMs });

  const sessions = analyses.map(({
    entry,
    final: summary,
    lastActivityAt,
    models: sessionModels,
    primaryModel,
    primaryProvider,
    primaryModelKey,
    modelSwitchCount,
  }) => ({
    sessionId: entry.sessionId,
    title: entry.title ?? null,
    cwd: entry.cwd ?? null,
    origin: entry.origin ?? null,
    isSubagent: entry.origin === 'subagent',
    parentSessionId: entry.parentSessionId ?? null,
    updatedAt: entry.updatedAt ?? null,
    createdAt: entry.createdAt ?? null,
    running: entry.running === true,
    lastActivityAt,
    primaryModel,
    primaryProvider,
    primaryModelKey,
    models: sessionModels.map((item) => ({
      key: item.key,
      model: item.model,
      provider: item.provider,
      requests: item.requests,
      totalTokens: item.totalTokens,
    })),
    modelSwitchCount,
    ...summary,
  }));
  sessions.sort((left, right) => (right.lastActivityAt ?? -Infinity) - (left.lastActivityAt ?? -Infinity));
  const completedRequests = final.requests;
  const tpotCovered = acc.tpotValues.length;
  const attempts = final.requests + final.unfinishedSteps + final.interruptedSteps;
  const endedTurns = final.completedTurns + final.otherEndedTurns;
  const reliability = {
    attempts,
    completedRequests: final.requests,
    completionRate: attempts > 0 ? final.requests / attempts : null,
    retries: final.retries,
    retryRate: attempts > 0 ? final.retries / attempts : null,
    unfinishedSteps: final.unfinishedSteps,
    interruptedSteps: final.interruptedSteps,
    turnsStarted: final.turnsStarted,
    completedTurns: final.completedTurns,
    otherEndedTurns: final.otherEndedTurns,
    runningTurns: final.runningTurns,
    turnCompletionRate: endedTurns > 0 ? final.completedTurns / endedTurns : null,
  };
  const trend = buildTrend(entries, window, { modelKey: filterModelKey, tzOffsetMinutes });
  const comparison = buildComparison(entries, meta.compareWindow, filterModelKey, final);

  return {
    window,
    activeModelKey: filterModelKey,
    comparison,
    cards: {
      totalTokens: final.totalTokens,
      promptTokens: final.promptTokens,
      uncachedInputTokens: final.uncachedInputTokens,
      outputTokens: final.outputTokens,
      reasoningTokens: final.reasoningTokens,
      cacheReadTokens: final.cacheReadTokens,
      cacheWriteTokens: final.cacheWriteTokens,
      requests: final.requests,
      cacheHitRate: final.cacheHitRate,
      avgIsl: final.avgIsl,
      avgOsl: final.avgOsl,
      sessions: sessions.length,
      turns: final.turns,
      models: models.length,
    },
    composition: compositionOf(final),
    models,
    modelEfforts,
    reliability,
    projects,
    slowRequests,
    promptBuckets,
    subagents,
    heatmap,
    configChanges,
    trend,
    latency: {
      avgTtftMs: final.avgTtftMs,
      avgTpotMs: final.avgTpotMs,
      avgSpeedTps: final.avgSpeedTps,
      avgModelMs: final.avgModelMs,
      avgE2eMs: final.avgE2eMs,
      quantiles: {
        ttft: percentiles(acc.ttftValues),
        tpot: percentiles(acc.tpotValues),
        speed: percentiles(acc.speedValues),
        model: percentiles(acc.modelMsValues),
        e2e: percentiles(acc.e2eValues),
      },
      samples: {
        ttft: acc.ttftValues.length,
        tpot: acc.tpotValues.length,
        speed: acc.speedValues.length,
        model: acc.modelMsValues.length,
        e2e: acc.e2eValues.length,
      },
    },
    sample: {
      completedRequests,
      usageRequests: final.usageRequests,
      ttftCovered: acc.ttftValues.length,
      tpotCovered,
      usageCoverage: final.usageCoverage,
      tpotCoverage: final.tpotCoverage,
      retries: final.retries,
      interruptedSteps: final.interruptedSteps,
      unfinishedSteps: final.unfinishedSteps,
      turns: final.turns,
      turnsStarted: final.turnsStarted,
      completedTurns: final.completedTurns,
      runningTurns: final.runningTurns,
      otherEndedTurns: final.otherEndedTurns,
      sessionsScanned: meta.scannedSessions ?? entries.length,
      sessionsIncluded: sessions.length,
      sessionsSkipped: meta.skippedSessions ?? 0,
    },
    sessions,
  };
}

/**
 * Turn-level detail for one Session. `window` uses the same bounds as the overview.
 */
export function buildSessionDetail(entry, window) {
  const analysis = analyzeEntry(entry, window);
  const turns = (Array.isArray(entry.state?.turns) ? entry.state.turns : [])
    .filter((turn) => inWindow(turn.startTime, window)
      || (Array.isArray(turn.steps) && turn.steps.some((step) => inWindow(step.startTime, window))))
    .map((turn) => turnView(turn, window));
  return {
    window,
    session: {
      sessionId: entry.sessionId,
      title: entry.title ?? null,
      cwd: entry.cwd ?? null,
      origin: entry.origin ?? null,
      isSubagent: entry.origin === 'subagent',
      parentSessionId: entry.parentSessionId ?? null,
      updatedAt: entry.updatedAt ?? null,
      createdAt: entry.createdAt ?? null,
      running: entry.running === true,
      primaryModel: analysis.primaryModel,
      primaryProvider: analysis.primaryProvider,
      modelSwitchCount: analysis.modelSwitchCount,
    },
    summary: { ...analysis.final, lastActivityAt: analysis.lastActivityAt },
    composition: compositionOf(analysis.final),
    models: analysis.models,
    turns,
  };
}

export const __testing = { stepView, turnView, buildTrend };
