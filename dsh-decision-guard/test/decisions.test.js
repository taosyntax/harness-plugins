import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEmptyStore,
  parseDecisionMarkdown,
  importDecisionMarkdown,
  addDecision,
  supersedeDecision,
  searchDecisions,
  conflictHints,
  recallDecisions,
} from '../decisions.js';

const SAMPLE = `# QoS handoff

## 背景

- 这里只是一般说明，不是决策。

## 四、已确认全部结论速查（无需重复讨论）

### 4.1 表结构

- **迁移规范**：必须使用 make migration。

### 4.2 监控

1. **统一监控架构**：不在服务等级（QoS）下另造独立重型大盘，统一融合进 dashboard-new。
2. **重保应急红线**：常规保底绑定 70%；临时提级允许 70% ~ 85%，超过 85% 硬拦截。
`;

function lineOf(markdown, needle) {
  return markdown.split('\n').findIndex((line) => line.includes(needle)) + 1;
}

test('parseDecisionMarkdown keeps confirmed-section bullets with source line and title', () => {
  const items = parseDecisionMarkdown(SAMPLE);
  assert.equal(items.length, 3);
  assert.equal(items[0].title, '迁移规范');
  assert.match(items[0].section, /4\.1/);
  assert.equal(items[0].line, lineOf(SAMPLE, '迁移规范'));
  assert.equal(items[1].title, '统一监控架构');
  assert.equal(items[2].title, '重保应急红线');
  assert.ok(items.every((item) => !item.text.includes('一般说明')));
});

test('parseDecisionMarkdown falls back to all list items when no decision heading exists', () => {
  const markdown = '# Notes\n\n## Choices\n\n- Use Node 22.\n- Keep the API read-only.\n';
  const items = parseDecisionMarkdown(markdown);
  assert.deepEqual(items.map((item) => item.text), ['Use Node 22.', 'Keep the API read-only.']);
});

test('importDecisionMarkdown is idempotent and keeps ids and status on re-import', () => {
  const first = importDecisionMarkdown(createEmptyStore(), SAMPLE, { file: 'docs/handoff.md', now: 100 });
  assert.equal(first.imported, 3);
  assert.equal(first.store.decisions.length, 3);
  assert.deepEqual(first.store.decisions.map((item) => item.id), ['D-001', 'D-002', 'D-003']);
  assert.equal(first.store.decisions[0].source.file, 'docs/handoff.md');
  assert.equal(first.store.decisions[0].source.line, lineOf(SAMPLE, '迁移规范'));

  const changed = first.store.decisions.map((item) => item.id === 'D-002'
    ? { ...item, status: 'superseded', supersededBy: 'D-099' }
    : item);
  const second = importDecisionMarkdown({ ...first.store, decisions: changed }, SAMPLE, {
    file: 'docs/handoff.md',
    now: 200,
  });
  assert.equal(second.store.decisions.length, 3);
  assert.deepEqual(second.store.decisions.map((item) => item.id), ['D-001', 'D-002', 'D-003']);
  assert.equal(second.store.decisions[1].status, 'superseded');
  assert.equal(second.store.decisions[1].supersededBy, 'D-099');
});

test('importDecisionMarkdown replaces a changed source bullet without duplicating it', () => {
  const first = importDecisionMarkdown(createEmptyStore(), SAMPLE, { file: 'docs/handoff.md', now: 100 });
  const changed = SAMPLE.replace('必须使用 make migration', '必须使用 pnpm migrate');
  const second = importDecisionMarkdown(first.store, changed, { file: 'docs/handoff.md', now: 200 });
  assert.equal(second.store.decisions.length, 3);
  assert.ok(second.store.decisions.some((item) => item.text.includes('pnpm migrate')));
  assert.ok(!second.store.decisions.some((item) => item.text.includes('make migration')));
  assert.equal(second.store.decisions.some((item) => item.title === '迁移规范'), true);
});

test('addDecision and supersedeDecision maintain the ledger', () => {
  const first = importDecisionMarkdown(createEmptyStore(), SAMPLE, { file: 'docs/handoff.md', now: 100 });
  const added = addDecision(first.store, {
    title: '登录方案',
    text: '登录使用 JWT，不使用 session cookie。',
    reason: '多端共享',
    now: 200,
  });
  assert.equal(added.decision.id, 'D-004');
  assert.equal(added.decision.status, 'active');
  assert.equal(added.store.decisions.length, 4);

  const replaced = supersedeDecision(added.store, 'D-004', { supersededBy: 'D-099', now: 300 });
  assert.equal(replaced.decision.status, 'superseded');
  assert.equal(replaced.decision.supersededBy, 'D-099');
  assert.equal(replaced.store.decisions.length, 4);
});

test('searchDecisions returns the matching decision and excludes superseded ones', () => {
  const first = importDecisionMarkdown(createEmptyStore(), SAMPLE, { file: 'docs/handoff.md', now: 100 });
  const results = searchDecisions(first.store, '在服务等级下另造一个独立重型监控大盘');
  assert.equal(results[0].title, '统一监控架构');
  assert.ok(results[0].score > 0);
  assert.equal(results[0].status, 'active');

  const superseded = supersedeDecision(first.store, results[0].id, { now: 200 });
  const after = searchDecisions(superseded.store, '在服务等级下另造一个独立重型监控大盘');
  assert.ok(after.every((item) => item.id !== results[0].id));
});

test('conflictHints finds a threshold mismatch and a direction contradiction', () => {
  const first = importDecisionMarkdown(createEmptyStore(), SAMPLE, { file: 'docs/handoff.md', now: 100 });
  const thresholdMatches = searchDecisions(first.store, '临时提级红线从85%放宽到90%');
  const thresholdHints = conflictHints('临时提级红线从85%放宽到90%', thresholdMatches);
  assert.ok(thresholdHints.some((hint) => hint.includes('90%')));
  assert.ok(thresholdHints.some((hint) => hint.includes('85%')));

  const monitorMatches = searchDecisions(first.store, '在服务等级下再做一个独立监控大盘');
  const monitorHints = conflictHints('在服务等级下再做一个独立监控大盘', monitorMatches);
  assert.ok(monitorHints.some((hint) => hint.includes('统一融合')));
});

test('recallDecisions stays silent for unrelated text and returns a bounded reminder for relevant text', () => {
  const first = importDecisionMarkdown(createEmptyStore(), SAMPLE, { file: 'docs/handoff.md', now: 100 });
  assert.equal(recallDecisions(first.store, '今天天气怎么样'), null);

  const recalled = recallDecisions(first.store, '我想在服务等级下另造一个独立的重型监控大盘');
  assert.ok(recalled !== null);
  assert.equal(recalled.matches[0].title, '统一监控架构');
  assert.ok(recalled.matches.length <= 3);
  assert.match(recalled.reminder, /decision-guard/);
  assert.match(recalled.reminder, /D-\d+/);
  assert.ok(recalled.reminder.length < 2000);
});
