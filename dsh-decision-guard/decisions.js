/**
 * Pure decision-ledger logic for dsh-decision-guard.
 *
 * No I/O happens here: callers pass a store object and Markdown text. This
 * makes import, search, supersede, and conflict hints directly unit-testable.
 */

import { createHash } from 'node:crypto';

export const DECISION_STORE_VERSION = 1;
export const AUTO_RECALL_MIN_SCORE = 5;
export const AUTO_RECALL_LIMIT = 3;

const DECISION_HEADING_RE = /已确认|确认结论|决策|决定|定稿|评审加固|无需重复讨论|decision|confirmed|conclusion/i;
const STOP = new Set([
  '的', '了', '在', '是', '和', '及', '与', '或', '也', '就', '都', '并', '把', '被',
  '为', '对', '中', '上', '下', '个', '这', '那', '我', '你', '他', '它', '们', '一个',
  '这个', '那个', '哪些', '什么', '怎么', '如何', '目前', '之后', '之前', '如果',
  '因为', '所以', '然后', '现在', '我们', '可以', '需要', '应该', '要求', '是否',
]);

function sha1Hex(value) {
  return createHash('sha1').update(String(value)).digest('hex');
}

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function normalizeWhitespace(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function normalizeSignaturePart(value) {
  return normalizeWhitespace(value).toLowerCase();
}

export function decisionSignature(title, text) {
  return sha1Hex(`${normalizeSignaturePart(title)}\n${normalizeSignaturePart(text)}`);
}

export function createEmptyStore() {
  return { version: DECISION_STORE_VERSION, updatedAt: null, decisions: [] };
}

/**
 * Turn a decision bullet's Markdown into a short human title.
 * Examples:
 *   **迁移规范**：必须使用 make migration。
 *   1A：套餐分组 ∩ QoS 主池取交集…
 */
export function titleFromDecisionText(text) {
  const raw = String(text ?? '').trim();
  const bold = raw.match(/\*\*(.+?)\*\*/);
  let title = bold ? bold[1] : raw;
  title = title.replace(/`/g, '').replace(/\*\*/g, '').trim();
  if (!bold) {
    const beforeColon = title.match(/^([^：:]{1,56})[：:]/);
    if (beforeColon) title = beforeColon[1].trim();
  }
  if (title.length > 72) title = `${title.slice(0, 71).trimEnd()}…`;
  return title || raw.slice(0, 72);
}

/**
 * Extract candidate decisions from a Markdown document.
 *
 * If the document has decision-like headings (for example the QoS handoff's
 * 「已确认全部结论速查（无需重复讨论）」), only bullets in those sections are
 * considered. Otherwise all list items are returned. Each result carries its
 * 1-based source line so the original document remains the provenance.
 */
export function parseDecisionMarkdown(markdown) {
  const lines = String(markdown ?? '').split(/\r?\n/);
  const headingStack = [];
  const candidates = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      headingStack[level - 1] = heading[2].trim();
      headingStack.length = level;
      continue;
    }
    const item = line.match(/^(\s*)(?:[-*+]|\d+[.)])\s+(.+)$/);
    if (!item) continue;
    const text = item[2].trim();
    if (text.length < 4 || /^[-–—]+$/.test(text)) continue;
    const path = headingStack.filter(Boolean);
    candidates.push({
      title: titleFromDecisionText(text),
      text,
      section: path[path.length - 1] ?? '',
      line: index + 1,
      indent: item[1].length,
      inDecisionSection: path.some((part) => DECISION_HEADING_RE.test(part)),
    });
  }

  const scoped = candidates.filter((item) => item.inDecisionSection);
  const selected = scoped.length > 0 ? scoped : candidates;
  return selected.map(({ inDecisionSection: _ignored, indent: _indent, ...item }) => item);
}

function nextDecisionId(decisions) {
  let maximum = 0;
  for (const decision of decisions) {
    const match = /^D-(\d+)$/.exec(decision.id ?? '');
    if (match) maximum = Math.max(maximum, Number(match[1]));
  }
  return `D-${String(maximum + 1).padStart(3, '0')}`;
}

function copyStore(store) {
  if (!store || typeof store !== 'object' || !Array.isArray(store.decisions)) return createEmptyStore();
  return {
    version: DECISION_STORE_VERSION,
    updatedAt: store.updatedAt ?? null,
    decisions: store.decisions.map((decision) => ({ ...decision, source: decision.source ? { ...decision.source } : decision.source })),
  };
}

/**
 * Replace the decisions imported from one source file. Decisions with the same
 * semantic signature keep their id, status, and supersededBy linkage.
 * Bullets removed from the source file are removed from the ledger too.
 */
export function importDecisionMarkdown(store, markdown, { file, now = Date.now() } = {}) {
  const incoming = parseDecisionMarkdown(markdown);
  if (incoming.length === 0) return { store: copyStore(store), imported: 0 };
  const current = copyStore(store);
  const sourceFile = String(file ?? '');
  const fromOtherSources = current.decisions.filter((decision) => decision.source?.file !== sourceFile);
  const previousFromSameSource = current.decisions.filter((decision) => decision.source?.file === sourceFile);
  const existingBySignature = new Map(previousFromSameSource.map((decision) => [decision.signature, decision]));
  const takenSignatures = new Set(fromOtherSources.map((decision) => decision.signature).filter(Boolean));
  const usedIds = new Set(fromOtherSources.map((decision) => decision.id));
  const next = [...fromOtherSources];

  for (const item of incoming) {
    const signature = decisionSignature(item.title, item.text);
    if (takenSignatures.has(signature)) continue;
    const previous = existingBySignature.get(signature);
    let id = previous?.id;
    if (!id || usedIds.has(id)) id = nextDecisionId([...current.decisions, ...next]);
    usedIds.add(id);
    const createdAt = previous?.createdAt ?? now;
    next.push({
      id,
      title: item.title,
      text: item.text,
      section: item.section,
      status: previous?.status ?? 'active',
      supersededBy: previous?.supersededBy ?? null,
      createdAt,
      updatedAt: now,
      signature,
      source: { file: sourceFile, line: item.line },
    });
  }

  next.sort((left, right) => {
    const leftLine = left.source?.file === sourceFile ? left.source.line ?? 0 : 0;
    const rightLine = right.source?.file === sourceFile ? right.source.line ?? 0 : 0;
    if ((left.source?.file === sourceFile) !== (right.source?.file === sourceFile)) {
      return left.source?.file === sourceFile ? -1 : 1;
    }
    return leftLine - rightLine || String(left.id).localeCompare(String(right.id));
  });

  return { store: { version: DECISION_STORE_VERSION, updatedAt: now, decisions: next }, imported: incoming.length };
}

/**
 * Add one manually-authored decision. Passing `supersedes` marks that old
 * decision superseded in the same CAS-like update.
 */
export function addDecision(store, input = {}) {
  const current = copyStore(store);
  const now = finiteNumber(input.now) ?? Date.now();
  const title = normalizeWhitespace(input.title) || titleFromDecisionText(input.text);
  const text = normalizeWhitespace(input.text);
  if (!title || !text) throw new Error('decision title and text are required');
  const reason = normalizeWhitespace(input.reason) || null;
  const signature = decisionSignature(title, text);
  const existing = current.decisions.find((decision) => decision.signature === signature);
  if (existing) return { store: current, decision: existing, created: false };

  const id = nextDecisionId(current.decisions);
  const decision = {
    id,
    title,
    text,
    reason,
    section: '',
    status: 'active',
    supersededBy: null,
    createdAt: now,
    updatedAt: now,
    signature,
    source: input.source ?? null,
  };
  current.decisions.push(decision);
  current.updatedAt = now;

  if (input.supersedes) {
    const previous = current.decisions.find((candidate) => candidate.id === input.supersedes);
    if (previous) {
      previous.status = 'superseded';
      previous.supersededBy = id;
      previous.updatedAt = now;
    }
  }
  return { store: current, decision, created: true };
}

/** Mark a decision as superseded (optionally by a specific newer decision id). */
export function supersedeDecision(store, id, { supersededBy = null, now = Date.now() } = {}) {
  const current = copyStore(store);
  const decision = current.decisions.find((candidate) => candidate.id === id);
  if (!decision) return { store: current, decision: null };
  decision.status = 'superseded';
  decision.supersededBy = supersededBy;
  decision.updatedAt = now;
  current.updatedAt = now;
  return { store: current, decision };
}

function tokenize(text) {
  const lower = String(text ?? '').toLowerCase();
  const out = [];
  for (const match of lower.matchAll(/[a-z0-9][a-z0-9_.:/-]*/g)) {
    const token = match[0].replace(/[.:/-]+$/g, '');
    if (token.length > 1 && !STOP.has(token)) out.push(token);
  }
  for (const match of lower.matchAll(/[\u4e00-\u9fff]+/g)) {
    const run = match[0];
    if (run.length === 1) {
      if (!STOP.has(run)) out.push(run);
      continue;
    }
    for (let index = 0; index < run.length - 1; index += 1) {
      const bigram = run.slice(index, index + 2);
      if (!STOP.has(bigram)) out.push(bigram);
    }
  }
  return out;
}

function buildIndex(decisions) {
  const df = new Map();
  const docs = [];
  for (const decision of decisions) {
    const tokens = tokenize(`${decision.section ?? ''}\n${decision.title ?? ''}\n${decision.text ?? ''}`);
    const tf = new Map();
    for (const token of tokens) tf.set(token, (tf.get(token) ?? 0) + 1);
    for (const token of tf.keys()) df.set(token, (df.get(token) ?? 0) + 1);
    docs.push({ decision, tf, length: tokens.length });
  }
  const total = docs.length;
  const avgLength = docs.reduce((sum, doc) => sum + doc.length, 0) / Math.max(1, total);
  return { docs, df, total, avgLength };
}

/**
 * Local BM25 search over active decisions. Chinese is tokenized as bigrams,
 * English/number runs as words; no embedding or network is required.
 */
export function searchDecisions(store, query, { limit = 3, minScore = 0, includeSuperseded = false } = {}) {
  const all = Array.isArray(store) ? store : (Array.isArray(store?.decisions) ? store.decisions : []);
  const decisions = includeSuperseded ? all : all.filter((decision) => decision.status !== 'superseded');
  if (decisions.length === 0) return [];
  const index = buildIndex(decisions);
  const queryTokens = [...new Set(tokenize(query))];
  if (queryTokens.length === 0) return [];
  const k1 = 1.2;
  const b = 0.75;
  const scored = [];
  for (const doc of index.docs) {
    let score = 0;
    for (const token of queryTokens) {
      const tf = doc.tf.get(token) ?? 0;
      if (tf === 0) continue;
      const df = index.df.get(token) ?? 0;
      const idf = Math.log(1 + (index.total - df + 0.5) / (df + 0.5));
      score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * doc.length / index.avgLength)));
    }
    if (score > 0 && score >= minScore) scored.push({ ...doc.decision, score });
  }
  scored.sort((left, right) => right.score - left.score
    || String(left.id).localeCompare(String(right.id)));
  return scored.slice(0, Math.max(1, Math.floor(limit)));
}

function percentages(text) {
  return [...new Set([...String(text ?? '').matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((match) => match[1]))];
}

/**
 * Explainable, intentionally conservative conflict hints. They are only
 * hints: the real prompt-level rule still asks the agent to confirm with the
 * user before changing a decision.
 */
export function conflictHints(query, matches) {
  const top = matches?.[0];
  if (!top) return [];
  const hints = [];
  const queryPercents = percentages(query);
  const decisionPercents = percentages(top.text ?? '');
  if (queryPercents.length > 0 && decisionPercents.length > 0) {
    const fresh = queryPercents.filter((value) => !decisionPercents.includes(value));
    if (fresh.length > 0) {
      hints.push(`提案里的 ${fresh.map((value) => `${value}%`).join('、')} 不在该决策的阈值里（决策提到 ${decisionPercents.map((value) => `${value}%`).join('、')}）`);
    }
  }
  if (/(另造|另做|另起|再做一个|独立的?)[^。！？]{0,16}(大盘|面板|页面|视图)/.test(String(query ?? ''))
    && /(不在|不要|统一融合|不另造|无需另造)/.test(String(top.text ?? ''))) {
    hints.push('提案方向与该决策的“统一融合、不另造独立大盘”相反');
  }
  if (/(禁用|取消|去掉|删除|做减法|不再)/.test(String(query ?? ''))
    && /(必须|必须同时满足|禁止|保留|仍|默认|全部)/.test(String(top.text ?? ''))) {
    hints.push('提案含有“去掉/禁用”，该决策要求保留相关约束');
  }
  return hints;
}

function clip(text, max = 300) {
  const flat = normalizeWhitespace(text);
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

export function buildDecisionReminder(matches, hints = []) {
  const lines = [
    '<decision-guard>',
    '以下是可能相关的既有项目决策（来自项目决策账本）。如果当前方案与它们矛盾，请先指出对应编号并向用户确认，不要默默推翻；不相关请忽略。',
    '',
  ];
  for (const match of matches) {
    const source = match.source?.file
      ? ` [${match.source.file}${match.source.line ? `:${match.source.line}` : ''}]`
      : '';
    lines.push(`- ${match.id} ${match.title}：${clip(match.text)}${source}`);
  }
  if (hints.length > 0) {
    lines.push('');
    lines.push(`疑似冲突提示：${hints.join('；')}`);
  }
  lines.push('</decision-guard>');
  return lines.join('\n');
}

/**
 * The short, bounded result used by the agent/pre-step hook. Returns null when
 * the message has no strong match, so irrelevant context is never injected.
 */
export function recallDecisions(store, query) {
  if (!query || String(query).trim() === '') return null;
  const matches = searchDecisions(store, query, { limit: AUTO_RECALL_LIMIT });
  if (matches.length === 0 || matches[0].score < AUTO_RECALL_MIN_SCORE) return null;
  const hints = conflictHints(query, matches);
  return { matches, hints, reminder: buildDecisionReminder(matches, hints) };
}
