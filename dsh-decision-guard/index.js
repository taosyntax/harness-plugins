/**
 * dsh-decision-guard — host plugin.
 *
 * A small, local-first decision ledger for a DSH workspace:
 * - import confirmed decisions from an existing Markdown handoff document;
 * - recall only the relevant decisions before a model step;
 * - expose explicit search / record / supersede tools and /decision commands.
 *
 * The plugin reads and writes `<workspace>/.dsh/decision-guard/decisions.json`.
 * It never sends data anywhere and never blocks a model step.
 */

import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  addDecision,
  conflictHints,
  createEmptyStore,
  importDecisionMarkdown,
  recallDecisions,
  searchDecisions,
  supersedeDecision,
  titleFromDecisionText,
} from './decisions.js';

export const name = 'decision-guard';
export const inject = ['tools', 'commands', 'sessionQuery'];

const STORE_DIRECTORY = path.join('.dsh', 'decision-guard');
const STORE_FILENAME = 'decisions.json';
const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

export function decisionStorePath(cwd) {
  return path.join(cwd, STORE_DIRECTORY, STORE_FILENAME);
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function clip(text, max = 300) {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

function normalizeStore(value) {
  if (!isObject(value) || !Array.isArray(value.decisions)) return createEmptyStore();
  return {
    version: 1,
    updatedAt: typeof value.updatedAt === 'number' ? value.updatedAt : null,
    decisions: value.decisions.filter((item) => isObject(item) && typeof item.id === 'string'),
  };
}

async function loadStore(cwd) {
  const file = decisionStorePath(cwd);
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return createEmptyStore();
    throw error;
  }
  try {
    return normalizeStore(JSON.parse(text));
  } catch (error) {
    throw new Error(`decision store is not valid JSON: ${file}: ${error.message}`);
  }
}

async function saveStore(cwd, store) {
  const file = decisionStorePath(cwd);
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temp, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
  await rename(temp, file);
}

function sourceLabel(decision) {
  const source = decision.source;
  if (!isObject(source) || typeof source.file !== 'string' || source.file === '') return '';
  return ` [${source.file}${Number.isFinite(source.line) ? `:${source.line}` : ''}]`;
}

function decisionLine(decision, { score = false } = {}) {
  const scored = score && Number.isFinite(decision.score) ? ` (${decision.score.toFixed(1)})` : '';
  return `${decision.id} ${decision.title}${scored} — ${clip(decision.text, 420)}${sourceLabel(decision)}`;
}

function matchesText(matches) {
  return matches.map((match, index) => `${index + 1}. ${decisionLine(match, { score: true })}`).join('\n');
}

function helpText() {
  return [
    'dsh-decision-guard commands:',
    '  /decision import <markdown-file>     Import decisions from a Markdown handoff document',
    '  /decision list [query]               List active decisions, or search them',
    '  /decision search <query>             Search relevant decisions',
    '  /decision check <proposal>           Search + show conflict hints',
    '  /decision record <title> | <text>    Add a manual decision',
    '  /decision supersede <id> [new-id]    Mark a decision as superseded',
  ].join('\n');
}

function parseSubcommand(rawInput) {
  const trimmed = String(rawInput ?? '').trim();
  if (trimmed === '') return { command: 'help', rest: '' };
  const match = trimmed.match(/^(\S+)(?:\s+([\s\S]*))?$/);
  return {
    command: (match?.[1] ?? 'help').toLowerCase(),
    rest: (match?.[2] ?? '').trim(),
  };
}

function stripQuotes(value) {
  const text = String(value ?? '').trim();
  if (text.length >= 2 && ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'")))) {
    return text.slice(1, -1);
  }
  return text;
}

function displaySourcePath(cwd, absolutePath) {
  const relative = path.relative(cwd, absolutePath);
  if (relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)) {
    return relative.split(path.sep).join('/');
  }
  return absolutePath;
}

async function readDecisionMarkdown(cwd, rawPath) {
  const absolutePath = path.resolve(cwd, stripQuotes(rawPath));
  const info = await stat(absolutePath);
  if (!info.isFile()) throw new Error(`not a file: ${absolutePath}`);
  if (info.size > MAX_IMPORT_BYTES) throw new Error(`file is larger than ${MAX_IMPORT_BYTES} bytes`);
  const markdown = await readFile(absolutePath, 'utf8');
  return { absolutePath, markdown, sourceFile: displaySourcePath(cwd, absolutePath) };
}

function contentText(message) {
  const content = message?.content;
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  let text = '';
  for (const block of content) {
    if (isObject(block) && block.type === 'text' && typeof block.text === 'string') text += block.text;
  }
  return text;
}

/**
 * Host plugin entry. Registers three model tools, one /decision command and a
 * bounded agent/pre-step recall hook. Everything is local to the Session cwd.
 */
export function apply(ctx) {
  const cwdByAgent = new Map();
  const recalledMessageIds = new Map();

  const resolveCwd = async (agent) => {
    if (!agent || typeof agent.id !== 'string' || agent.id === '') return null;
    if (cwdByAgent.has(agent.id)) return cwdByAgent.get(agent.id);
    const observation = await ctx.sessionQuery.observeSession(agent.id, { projectionMode: 'none' });
    try {
      const cwd = typeof observation?.header?.cwd === 'string' && observation.header.cwd !== ''
        ? observation.header.cwd
        : null;
      cwdByAgent.set(agent.id, cwd);
      return cwd;
    } finally {
      if (typeof observation?.[Symbol.dispose] === 'function') observation[Symbol.dispose]();
    }
  };

  const storeForAgent = async (agent) => {
    const cwd = await resolveCwd(agent);
    if (cwd === null) return null;
    return { cwd, store: await loadStore(cwd) };
  };

  const agentFromExec = (exec) => exec?.agent ?? null;

  const searchTool = {
    name: 'decision_search',
    description: 'Search the workspace decision ledger for decisions relevant to a query. Returns the matching decision ids, text, and source references. Use this before changing a previously decided architecture or rule.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'What you are about to do or decide.' },
        limit: { type: 'integer', description: 'Maximum number of matches, 1–10. Defaults to 3.' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: String(value) }],
    },
    async execute(args, exec) {
      const q = String(args?.query ?? '').trim();
      if (q === '') return 'decision_search: query must not be empty.';
      const found = await storeForAgent(agentFromExec(exec));
      if (found === null) return 'decision_search: no workspace cwd is available for this session.';
      if (found.store.decisions.length === 0) {
        return `No decisions stored for ${found.cwd}. Use /decision import <markdown-file> or decision_record first.`;
      }
      const limit = Number.isFinite(Number(args?.limit)) ? Math.min(10, Math.max(1, Math.trunc(Number(args.limit)))) : 3;
      const matches = searchDecisions(found.store, q, { limit });
      if (matches.length === 0) return 'No relevant decisions found.';
      const hints = conflictHints(q, matches);
      return [
        `Relevant decisions (${matches.length}):`,
        matchesText(matches),
        ...(hints.length > 0 ? ['', 'Possible conflict:', ...hints.map((hint) => `- ${hint}`)] : []),
      ].join('\n');
    },
  };

  const recordTool = {
    name: 'decision_record',
    description: 'Record a project decision in the workspace decision ledger. Include the chosen option and the reason; optionally pass supersedes to replace an older decision id.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short decision title.' },
        text: { type: 'string', description: 'The decision, including the chosen option and constraints.' },
        reason: { type: 'string', description: 'Why this decision was made.' },
        supersedes: { type: 'string', description: 'Optional active decision id this decision replaces.' },
      },
      required: ['title', 'text'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: String(value) }],
    },
    async execute(args, exec) {
      const found = await storeForAgent(agentFromExec(exec));
      if (found === null) return 'decision_record: no workspace cwd is available for this session.';
      const title = String(args?.title ?? '').trim();
      const text = String(args?.text ?? '').trim();
      if (title === '' || text === '') return 'decision_record: title and text are required.';
      if (args?.supersedes && !found.store.decisions.some((item) => item.id === args.supersedes)) {
        return `decision_record: no decision with id ${args.supersedes}.`;
      }
      const result = addDecision(found.store, {
        title,
        text,
        reason: args?.reason,
        supersedes: args?.supersedes,
        now: Date.now(),
      });
      await saveStore(found.cwd, result.store);
      return result.created
        ? `Recorded ${result.decision.id}: ${result.decision.title}${args?.supersedes ? ` (supersedes ${args.supersedes})` : ''}.`
        : `An identical decision already exists: ${result.decision.id}.`;
    },
  };

  const supersedeTool = {
    name: 'decision_supersede',
    description: 'Mark an existing workspace decision as superseded so it is excluded from future recall. Optionally name the newer decision that replaces it.',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Decision id to supersede, e.g. D-004.' },
        supersededBy: { type: 'string', description: 'Optional replacing decision id.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: String(value) }],
    },
    async execute(args, exec) {
      const found = await storeForAgent(agentFromExec(exec));
      if (found === null) return 'decision_supersede: no workspace cwd is available for this session.';
      const id = String(args?.id ?? '').trim();
      const result = supersedeDecision(found.store, id, {
        supersededBy: args?.supersededBy ?? null,
        now: Date.now(),
      });
      if (result.decision === null) return `No decision with id ${id}.`;
      await saveStore(found.cwd, result.store);
      return `Marked ${id} as superseded${args?.supersededBy ? ` by ${args.supersededBy}` : ''}.`;
    },
  };

  ctx.effect(() => ctx.tools.register(searchTool), 'dsh-decision-guard: decision_search');
  ctx.effect(() => ctx.tools.register(recordTool), 'dsh-decision-guard: decision_record');
  ctx.effect(() => ctx.tools.register(supersedeTool), 'dsh-decision-guard: decision_supersede');

  const decisionCommand = {
    name: 'decision',
    description: 'Import, inspect, search, or record project decisions (dsh-decision-guard).',
    input: { hint: 'help | import <file> | list [query] | search <query> | check <proposal> | record <title> | <text> | supersede <id> [new-id]' },
    async handler(invocation) {
      try {
        const cwd = await resolveCwd(invocation?.agent);
        if (cwd === null) return { kind: 'error', text: 'decision: no workspace cwd is available for this session.' };
        const { command, rest } = parseSubcommand(invocation?.rawInput);
        if (command === 'help') return { kind: 'success', text: helpText() };

        if (command === 'import') {
          if (rest === '') return { kind: 'error', text: 'Usage: /decision import <markdown-file>' };
          const input = await readDecisionMarkdown(cwd, rest);
          const store = await loadStore(cwd);
          const result = importDecisionMarkdown(store, input.markdown, {
            file: input.sourceFile,
            now: Date.now(),
          });
          if (result.imported === 0) {
            return { kind: 'error', text: `No decision bullet was parsed from ${input.sourceFile}.` };
          }
          await saveStore(cwd, result.store);
          return { kind: 'success', text: `Imported ${result.imported} decisions from ${input.sourceFile} into ${decisionStorePath(cwd)}.` };
        }

        if (command === 'list') {
          const store = await loadStore(cwd);
          const query = rest;
          const decisions = query === ''
            ? store.decisions.filter((item) => item.status !== 'superseded').sort((a, b) => String(a.id).localeCompare(String(b.id)))
            : searchDecisions(store, query, { limit: 10 });
          if (decisions.length === 0) return { kind: 'success', text: 'No matching decisions.' };
          const lines = decisions.slice(0, 20).map((item) => decisionLine(item, { score: query !== '' }));
          return { kind: 'success', text: `${lines.join('\n')}${decisions.length > 20 ? `\n… ${decisions.length - 20} more` : ''}` };
        }

        if (command === 'search' || command === 'check') {
          if (rest === '') return { kind: 'error', text: `Usage: /decision ${command} <text>` };
          const store = await loadStore(cwd);
          const matches = searchDecisions(store, rest, { limit: 5 });
          if (matches.length === 0) return { kind: 'success', text: 'No relevant decisions found.' };
          const hints = command === 'check' ? conflictHints(rest, matches) : [];
          return {
            kind: 'success',
            text: [
              matchesText(matches),
              ...(hints.length > 0 ? ['', `Possible conflict: ${hints.join('；')}`] : []),
            ].join('\n'),
          };
        }

        if (command === 'record') {
          if (rest === '') return { kind: 'error', text: 'Usage: /decision record <title> | <text>' };
          const separator = rest.indexOf('|');
          const title = separator >= 0 ? rest.slice(0, separator).trim() : titleFromDecisionText(rest);
          const text = separator >= 0 ? rest.slice(separator + 1).trim() : rest;
          if (title === '' || text === '') return { kind: 'error', text: 'Usage: /decision record <title> | <text>' };
          const store = await loadStore(cwd);
          const result = addDecision(store, { title, text, now: Date.now() });
          await saveStore(cwd, result.store);
          return {
            kind: 'success',
            text: result.created ? `Recorded ${result.decision.id}: ${result.decision.title}.` : `An identical decision already exists: ${result.decision.id}.`,
          };
        }

        if (command === 'supersede') {
          if (rest === '') return { kind: 'error', text: 'Usage: /decision supersede <id> [new-id]' };
          const [id, supersededBy = null] = rest.split(/\s+/);
          const store = await loadStore(cwd);
          const result = supersedeDecision(store, id, { supersededBy, now: Date.now() });
          if (result.decision === null) return { kind: 'error', text: `No decision with id ${id}.` };
          await saveStore(cwd, result.store);
          return { kind: 'success', text: `Marked ${id} as superseded.` };
        }

        return { kind: 'error', text: `Unknown command: ${command}\n${helpText()}` };
      } catch (error) {
        return { kind: 'error', text: `decision: ${error instanceof Error ? error.message : String(error)}` };
      }
    },
  };
  ctx.effect(() => ctx.commands.register(decisionCommand), 'dsh-decision-guard: decision command');

  const handlePreStep = async (payload, next) => {
    const decision = await next();
    if (decision?.kind !== 'enter' || !Array.isArray(decision.messages)) return decision;
    try {
      const agentId = payload?.agent?.id;
      if (!agentId || !Array.isArray(decision.messages)) return decision;
      const userMessages = decision.messages.filter((message) => (
        message?.role === 'user'
        && message?.source?.kind === 'user'
        && contentText(message).trim() !== ''
      ));
      if (userMessages.length === 0) return decision;

      let seen = recalledMessageIds.get(agentId);
      if (!seen) {
        seen = new Set();
        recalledMessageIds.set(agentId, seen);
      }
      const fresh = userMessages.filter((message) => !seen.has(message.id));
      if (fresh.length === 0) return decision;
      for (const message of fresh) {
        if (typeof message.id === 'string') seen.add(message.id);
      }
      if (seen.size > 1000) {
        const trimmed = new Set([...seen].slice(-500));
        recalledMessageIds.set(agentId, trimmed);
      }

      const query = fresh.map(contentText).join('\n').trim();
      if (query === '') return decision;
      const found = await storeForAgent(payload.agent);
      if (found === null) return decision;
      const recall = recallDecisions(found.store, query);
      if (recall === null) return decision;

      const reminder = {
        id: randomUUID(),
        role: 'user',
        content: [{ type: 'text', text: recall.reminder }],
        source: { kind: 'decision-guard' },
      };
      return { ...decision, messages: [...decision.messages, reminder] };
    } catch (error) {
      ctx.logger?.warn?.('dsh-decision-guard: pre-step recall failed:', error);
      return decision;
    }
  };
  ctx.on('agent/pre-step', handlePreStep);
}
