# harness-plugins

Plugins and extensions for **DeepSeek Harness (DSH)** and AI agent harnesses.

## Plugins

| Plugin | Version | Description | Docs |
| --- | --- | --- | --- |
| [`dsh-performance`](./dsh-performance) | `0.2.0` | Cross-session, per-model, and per-turn performance observability for DeepSeek Harness (TTFT, TPOT, throughput, cache hit rate, activity trends, latency percentiles, and period-over-period comparisons) | [README](./dsh-performance/README.md) |

## Usage

Clone this repository and link any plugin subdirectory in DeepSeek Harness Plugin Manager (or follow the individual plugin's README):

```bash
git clone https://github.com/taosyntax/harness-plugins.git
```

### Run Tests

```bash
cd dsh-performance
node --test test/*.test.js
```

## License

[MIT](LICENSE) © 2026 taosyntax
