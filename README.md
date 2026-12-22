# harness-plugins

Plugins and extensions for **DeepSeek Harness (DSH)** and AI agent harnesses.

## Plugins

| Plugin | Version | Description | Docs |
| --- | --- | --- | --- |
| [`dsh-model-performance`](./dsh-model-performance) | `0.5.1` | Cross-session, per-model, and per-turn performance observability for DeepSeek Harness (TTFT, TPOT, throughput, cache hit rate, activity trends, latency percentiles, and period-over-period comparisons) | [README](./dsh-model-performance/README.md) |

## Install

Each plugin directory is a standalone DSH bundle (`dsh.bundle` in its `package.json`), so it can be installed on its own.

From the DSH Plugin Manager, add the plugin's GitHub directory, or install it from the CLI into a profile:

```bash
# Replace `web` with your profile name (e.g. `desktop`)
dsh plugin --profile web add github:taosyntax/harness-plugins#path:/dsh-model-performance
```

You can also clone this repository and link a plugin subdirectory as a local plugin:

```bash
git clone https://github.com/taosyntax/harness-plugins.git
```

### Run Tests

```bash
cd dsh-model-performance
node --test test/*.test.js
```

## Feedback & contributing

- 🐛 [Report a bug](https://github.com/taosyntax/harness-plugins/issues/new?template=bug_report.yml)
- 💡 [Request a feature](https://github.com/taosyntax/harness-plugins/issues/new?template=feature_request.yml)
- 📖 [Contributing guide](./CONTRIBUTING.md)

## License

[MIT](LICENSE) © 2026 taosyntax
