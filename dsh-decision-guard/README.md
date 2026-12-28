# dsh-decision-guard

A local-first **project decision ledger** for DeepSeek Harness (DSH).

It imports decisions that already exist in a Markdown handoff document, answers
search queries over them, and — before a model step — recalls only the few
decisions that are likely relevant to what the user just asked. If a proposal
contradicts a decision, the recalled context asks the agent to point out the
decision id and confirm with the user instead of silently overriding it.

No network, no embedding service, no automatic LLM extraction.

## Install

From the DSH Plugin Manager, add:

```text
https://github.com/taosyntax/harness-plugins/tree/main/dsh-decision-guard
```

Or install from the CLI:

```bash
dsh plugin --profile web add github:taosyntax/harness-plugins#path:/dsh-decision-guard
```

Requires DeepSeek Harness `^0.4.0-rc.1`. Version 0.1.0 is host-only: it adds
tools, a `/decision` command, and the pre-step recall hook, but no sidebar
page yet.

## Quick start

Import an existing handoff document (the path is resolved from the session
workspace):

```text
/decision import docs/qos-context-handoff.md
```

That extracts decision bullets from decision-like sections (for example
「已确认全部结论速查（无需重复讨论）」) and writes them to:

```text
<workspace>/.dsh/decision-guard/decisions.json
```

Then ask normally. On the next user message, the plugin searches its local
BM25 index and, when a strong match exists, adds a short
`<decision-guard>…</decision-guard>` reminder to that step. Unrelated messages
receive nothing. A user message is only recalled once.

## Commands

| Command | Purpose |
| --- | --- |
| `/decision import <markdown-file>` | Import or re-import decisions from a Markdown handoff file |
| `/decision list [query]` | List active decisions, or search them |
| `/decision search <query>` | Search decisions and show scores |
| `/decision check <proposal>` | Search a proposal and show conflict hints |
| `/decision record <title> \| <text>` | Add a manual decision |
| `/decision supersede <id> [new-id]` | Mark a decision as superseded |
| `/decision help` | Show the command reference |

## Tools for the model

- `decision_search(query, limit?)` — returns matching decisions, with source
  references and conflict hints.
- `decision_record(title, text, reason?, supersedes?)` — add a decision (and
  optionally mark an older decision superseded in the same write).
- `decision_supersede(id, supersededBy?)` — mark an existing decision
  superseded so it is excluded from future recall.

Search only includes `active` decisions by default.

## What is stored

`decisions.json` is plain, reviewable JSON:

```json
{
  "version": 1,
  "updatedAt": 1790000000000,
  "decisions": [
    {
      "id": "D-004",
      "title": "重保应急红线",
      "text": "常规保底绑定 70%；临时提级允许 70% ~ 85%，超过 85% 硬拦截。",
      "section": "4.2 模块一：管理台配置与防超卖（9 项已确认）",
      "status": "active",
      "supersededBy": null,
      "source": { "file": "docs/qos-context-handoff.md", "line": 46 },
      "signature": "…",
      "createdAt": 1790000000000,
      "updatedAt": 1790000000000
    }
  ]
}
```

Re-importing the same file keeps ids for unchanged bullets and preserves
`status` / `supersededBy`. A changed bullet is replaced instead of duplicated.
The original Markdown file is never modified.

## Recall and conflict hints

Recall is local BM25 over Chinese bigrams and English/number tokens. The top
match must clear a score threshold; at most three decisions are inserted and
long text is clipped.

Conflict hints are deliberately simple heuristics, not a verdict:

- a percentage threshold in the proposal that does not appear in the recalled
  decision;
- "make a separate dashboard" against a decision saying "unify, do not build a
  separate dashboard";
- "disable/remove" against a decision saying "must/keep".

The injected text tells the agent to treat a hint as a reason to **ask the
user first**, not as permission to block or rewrite the plan. Complex semantic
conflicts may be missed.

## Limits (0.1.0)

- No sidebar or settings UI yet.
- No LLM extraction from chat; decisions come from Markdown import or explicit
  `decision_record` calls.
- Recall only looks at newly entered user messages with source kind `user`.
- No embedding or semantic model. Paraphrases with little token overlap can be
  missed.
- If a store file is invalid JSON, the plugin reports the error to commands and
  skips pre-step recall; it never deletes the file.
