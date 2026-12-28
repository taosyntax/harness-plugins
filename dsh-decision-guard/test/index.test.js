import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { apply, decisionStorePath } from '../index.js';

const SAMPLE = `# QoS handoff

## 四、已确认全部结论速查（无需重复讨论）

### 4.1 表结构

- **迁移规范**：必须使用 make migration。

### 4.2 监控

1. **统一监控架构**：不在服务等级（QoS）下另造独立重型大盘，统一融合进 dashboard-new。
2. **重保应急红线**：常规保底绑定 70%；临时提级允许 70% ~ 85%，超过 85% 硬拦截。
`;

function makeHost(cwd) {
  const tools = new Map();
  const commands = new Map();
  const preSteps = [];
  const ctx = {
    logger: { warn() {}, debug() {} },
    effect(callback) {
      const disposer = callback();
      assert.equal(typeof disposer, 'function');
    },
    tools: {
      register(tool) {
        tools.set(tool.name, tool);
        return () => tools.delete(tool.name);
      },
    },
    commands: {
      register(command) {
        commands.set(command.name, command);
        return () => commands.delete(command.name);
      },
    },
    on(name, handler) {
      if (name === 'agent/pre-step') preSteps.push(handler);
      return () => {};
    },
    sessionQuery: {
      async observeSession() {
        return { header: { cwd }, [Symbol.dispose]() {} };
      },
    },
  };
  apply(ctx);
  return { tools, commands, preSteps };
}

test('apply registers the decision tools, command and pre-step hook', () => {
  const host = makeHost('/tmp/example-project');
  assert.deepEqual([...host.tools.keys()].sort(), [
    'decision_record',
    'decision_search',
    'decision_supersede',
  ]);
  assert.equal(host.commands.has('decision'), true);
  assert.equal(host.preSteps.length, 1);
});

test('/decision import writes the workspace ledger and search finds imported decisions', async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'dsh-decision-guard-'));
  try {
    await mkdir(path.join(cwd, 'docs'));
    await writeFile(path.join(cwd, 'docs/handoff.md'), SAMPLE, 'utf8');
    const host = makeHost(cwd);
    const command = host.commands.get('decision');

    const imported = await command.handler({ agent: { id: 'agent-1' }, rawInput: 'import docs/handoff.md' });
    assert.equal(imported.kind, 'success');
    assert.match(imported.text, /Imported 3 decisions/);
    const stored = JSON.parse(await readFile(decisionStorePath(cwd), 'utf8'));
    assert.equal(stored.decisions.length, 3);
    assert.equal(stored.decisions[0].source.file, 'docs/handoff.md');

    const tool = host.tools.get('decision_search');
    const result = await tool.execute(
      { query: '在服务等级下另造一个独立重型监控大盘' },
      { agent: { id: 'agent-1' }, signal: new AbortController().signal },
    );
    assert.match(result, /D-002/);
    assert.match(result, /统一监控架构/);

    const recorded = await command.handler({ agent: { id: 'agent-1' }, rawInput: 'record 登录方案 | 登录使用 JWT，不使用 session cookie。' });
    assert.equal(recorded.kind, 'success');
    assert.match(recorded.text, /D-004/);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test('pre-step hook injects relevant decisions once per user message and stays silent for unrelated text', async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'dsh-decision-guard-'));
  try {
    await mkdir(path.join(cwd, 'docs'));
    await writeFile(path.join(cwd, 'docs/handoff.md'), SAMPLE, 'utf8');
    const host = makeHost(cwd);
    const command = host.commands.get('decision');
    await command.handler({ agent: { id: 'agent-1' }, rawInput: 'import docs/handoff.md' });
    const hook = host.preSteps[0];

    const relevant = {
      id: 'message-1',
      role: 'user',
      content: [{ type: 'text', text: '我想在服务等级下另造一个独立的重型监控大盘' }],
      source: { kind: 'user' },
    };
    const entered = { kind: 'enter', messages: [relevant] };
    const first = await hook({ agent: { id: 'agent-1' } }, async () => entered);
    assert.equal(first.kind, 'enter');
    assert.equal(first.messages.length, 2);
    assert.equal(first.messages[1].source.kind, 'decision-guard');
    assert.match(first.messages[1].content[0].text, /decision-guard/);
    assert.match(first.messages[1].content[0].text, /D-002/);

    const second = await hook({ agent: { id: 'agent-1' } }, async () => entered);
    assert.equal(second, entered);

    const unrelated = {
      id: 'message-2',
      role: 'user',
      content: [{ type: 'text', text: '今天天气怎么样' }],
      source: { kind: 'user' },
    };
    const third = await hook({ agent: { id: 'agent-1' } }, async () => ({ kind: 'enter', messages: [unrelated] }));
    assert.equal(third.messages.length, 1);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
