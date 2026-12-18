# Contributing / 参与贡献

Thanks for helping improve **harness-plugins**! / 感谢你愿意参与改进！

## Report an issue / 反馈问题

Use the issue templates for each plugin:

- [🐛 Bug report](https://github.com/taosyntax/harness-plugins/issues/new?template=bug_report.yml) · 问题反馈
- [✨ Feature request](https://github.com/taosyntax/harness-plugins/issues/new?template=feature_request.yml) · 功能建议

Please include:

- the plugin name and version (e.g. `dsh-model-performance 0.2.0`)
- the DeepSeek Harness version (e.g. `0.3.0-rc.3`)
- your OS and whether you use DSH Desktop or DSH Web
- exact steps to reproduce, plus a screenshot or log excerpt if possible

**Please do not paste API keys, tokens, cookies, or private session content.** Redact them first.

For security problems, see [SECURITY.md](SECURITY.md) — please don't open a public issue for them.

## Pull requests / 提交代码

1. Fork the repository and create a branch from `main`.
2. Make one logical change per PR; keep unrelated refactors separate.
3. Run the tests before opening the PR:

   ```bash
   cd dsh-model-performance
   node --test test/*.test.js
   node --check index.js && node --check metrics.js && node --check client.js
   ```

4. Describe **what** and **why** in the PR body; for UI changes, attach before/after screenshots (light and dark theme are appreciated).
5. Changes to metric aggregation in `metrics.js` should come with a test in `test/metrics.test.js`.
6. Docs are part of the change: update `README.md` and both the English and Chinese `MESSAGES` entries in `client.js` when behaviour or wording changes.

## Development / 本地开发

Requirements: Node.js 20+ (the plugin itself has no runtime dependencies).

```bash
git clone https://github.com/taosyntax/harness-plugins.git
cd harness-plugins/dsh-model-performance
node --test test/*.test.js
```

To try a local checkout in DSH Desktop, add the `dsh-model-performance` folder as a local plugin in the Plugin Manager (or link it into a profile as described in its README), then restart/reload DSH.

## Code of conduct / 行为准则

Be kind, assume good faith, and keep discussions focused on the issue at hand.
