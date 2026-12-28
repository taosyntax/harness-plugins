window.__ModuleLoader__.load({
  id: 'dsh-model-performance',
  factory(require) {
    const React = require('react');
    const {
      createContext,
      useCallback,
      useContext,
      useEffect,
      useLayoutEffect,
      useMemo,
      useRef,
      useState,
    } = React;
    const h = React.createElement;

    const NS = 'dshModelPerformance';
    const PANEL_ID = 'performance';
    const RANGE_STORAGE_KEY = 'dsh.performance.range.v2';
    const RANGES = ['today', '7d', '30d', 'all'];
    const TREND_METRICS = ['tokens', 'requests', 'ttft', 'tpot', 'speed', 'cache'];
    const MODEL_SORTS = ['requests', 'tokens', 'ttft', 'speed', 'cache'];
    const PAGE_SIZES = [10, 20, 50];
    const MODEL_COLORS = [
      '#4E7CF6',
      '#0EA5E9',
      '#6366F1',
      '#8B5CF6',
      '#06B6D4',
      '#3B82F6',
      '#F59E0B',
      '#EC4899',
    ];

    const MESSAGES = {
      'nav.label': ['Performance', '性能分析'],
      'page.title': ['Performance insights', '性能分析'],
      'page.subtitle': ['Latency, throughput, cache, and per-model breakdown across sessions', '跨会话查看各模型耗时、吞吐、缓存与轮次明细'],
      'range.label': ['Time range', '时间范围'],
      'range.today': ['Today', '今日'],
      'range.7d': ['Last 7 days', '近 7 天'],
      'range.30d': ['Last 30 days', '近 30 天'],
      'range.all': ['All time', '全部'],
      'common.refresh': ['Refresh', '刷新'],
      'common.loading': ['Collecting session metrics…', '正在统计会话…'],
      'common.loading.session': ['Loading session…', '正在读取会话…'],
      'common.unknownModel': ['Unknown model', '未知模型'],
      'common.unknownProvider': ['Unknown provider', '未知渠道'],
      'empty.title': ['No data in this range', '当前时间范围内没有数据'],
      'empty.body': ['Choose a wider range or start a conversation.', '可以换个更宽的时间范围，或先进行一次对话。'],
      'error.title': ['Could not load metrics', '加载失败'],
      'error.retry': ['Try again', '重试'],
      'note.local': ['Computed from local session logs. Nothing is uploaded.', '数据来自本地会话日志，不会上传。'],
      'note.scanTiming': ['Read {sessions} of {considered} sessions in {elapsed}.', '本次读取 {sessions}/{considered} 个会话，用时 {elapsed}。'],
      'filter.model.label': ['Filter by model', '按模型筛选'],
      'filter.model.all': ['All models', '全部模型'],
      'filter.model.banner': ['Filtered to model:', '当前筛选模型：'],
      'filter.model.clear': ['Clear filter', '清除筛选'],
      'hint.tokens': ['Prompt tokens include uncached input, cache reads, and cache writes. Only completed requests that report provider usage contribute to token totals; the sample line shows the usage reporting rate.', '输入 Token 包含未缓存输入、缓存读取和缓存写入。Token 汇总只统计返回了用量的已完成请求，样本口径会显示用量上报率。'],
      'hint.requests': ['Completed model requests. Retries inside one step stay on that request.', '成功完成的模型请求；同一个 step 内的重试记在该请求上。'],
      'hint.cache': ['Cache-read tokens divided by prompt tokens.', '缓存读取 Token ÷ 输入 Token。'],
      'hint.islOsl': ['Average prompt and output tokens per request with provider usage.', '按有返回用量的请求平均输入和输出 Token。'],
      'hint.ttft': ['Step start to the first token, across retries.', '从 step 开始到首个 token（跨重试取最早）。'],
      'hint.tpot': ['Decode time divided by output tokens.', 'decode 耗时 ÷ 输出 Token。'],
      'hint.speed': ['Total output tokens divided by total decode time.', '总输出 Token ÷ 总 decode 耗时。'],
      'hint.e2e': ['Turn start to turn end. Queue wait is not logged; only normally completed turns enter the averages.', '从轮次开始到结束；不含排队等待，只统计正常结束的轮次。'],
      'hint.rangeNote': ['Request metrics use step start; turn E2E uses turn start. Queue wait is not included.', '请求指标按 step 开始时间归属，轮次 E2E 按轮次开始时间归属；不含排队等待。'],
      'hint.samples': ['Usage reporting rate is completed requests with provider usage divided by completed requests. TPOT coverage is requests with a first token and decode time divided by usage-reporting requests.', '用量上报率 = 含返回用量的已完成请求 ÷ 已完成请求；TPOT 覆盖 = 有首 Token 和 decode 时间的请求 ÷ 有返回用量的请求。'],
      'card.tokens': ['Total tokens', '总 Token'],
      'card.tokens.sub': ['{input} in · {output} out', '输入 {input} · 输出 {output}'],
      'card.requests': ['Requests', '请求总数'],
      'card.requests.sub': ['Completed requests', '已完成请求'],
      'card.usageBadge': ['Usage reported {percent}', '用量上报率 {percent}'],
      'card.cache': ['Cache hit rate', '缓存命中率'],
      'card.cache.sub': ['{cached} cached · {input} prompt', '命中 {cached} · 输入 {input}'],
      'card.islOsl': ['Avg ISL / OSL', '平均 ISL / OSL'],
      'card.islOsl.sub': ['Per usage-bearing request', '每请求平均'],
      'card.sessions': ['{count} sessions · {turns} turns · {models} models', '{count} 个会话 · {turns} 轮 · {models} 个模型'],
      'compare.label.today': ['vs yesterday same period', '较昨日同时段'],
      'compare.label.7d': ['vs previous 7 days', '较前 7 天同时段'],
      'compare.label.30d': ['vs previous 30 days', '较前 30 天同时段'],
      'compare.tip': ['{current} vs {previous} ({label})', '当前 {current} · {label} {previous}'],
      'compare.tipPp': ['{current} vs {previous} ({pp} pp, {label})', '当前 {current} · {label} {previous}（{pp} 百分点）'],
      'tip.usageDetail': ['{reported} / {total} completed requests reported token usage', '{reported} / {total} 次已完成请求包含模型返回的 Token 用量'],
      'tip.tokenSeg': ['{label}: {value} ({percent})', '{label}：{value}（{percent}）'],
      'tip.cacheHitBar': ['Cache read: {cached} / {prompt} ({percent})', '缓存命中：{cached} / {prompt}（{percent}）'],
      'tip.cacheMissBar': ['Non-cached input: {uncached} / {prompt} ({percent})', '未缓存输入：{uncached} / {prompt}（{percent}）'],
      'tip.isl': ['Avg ISL', '平均输入 ISL'],
      'tip.osl': ['Avg OSL', '平均输出 OSL'],
      'tip.islOsl': ['{label}: {value} tokens/req ({percent})', '{label}：{value} / 请求（{percent}）'],
      'tip.rangeSpread': ['P50 {p50} · P90 {p90} · P95 {p95} ({count} samples)', 'P50 {p50} · P90 {p90} · P95 {p95}（样本 {count}）'],
      'tip.modelShare': ['{model}{provider}: {requests} reqs ({reqPct}) · {tokens} tokens ({tokPct}) · Usage reported {usagePct}', '{model}{provider}：{requests} 次请求（{reqPct}）· {tokens} Token（{tokPct}）· 用量上报率 {usagePct}'],
      'tip.modelCache': ['Cache read {cached} / Prompt {prompt} ({percent})', '缓存读取 {cached} / 输入 {prompt}（{percent}）'],
      'tip.sessionTokens': ['Total {total} ({in} in · {out} out · {cached} cached)', '总计 {total}（输入 {in} · 输出 {out} · 缓存 {cached}）'],
      'tip.timeSeg': ['{label}: {duration} ({percent})', '{label}：{duration}（{percent}）'],
      'trend.title': ['Activity & latency trend', '活动与延迟趋势'],
      'trend.granularity.hour': ['Hourly', '按小时'],
      'trend.granularity.day': ['Daily', '按日'],
      'trend.granularity.week': ['Weekly', '按周'],
      'trend.metric.tokens': ['Tokens', 'Token'],
      'trend.metric.requests': ['Requests', '请求'],
      'trend.metric.ttft': ['TTFT', 'TTFT'],
      'trend.metric.tpot': ['TPOT', 'TPOT'],
      'trend.metric.speed': ['Output rate', '输出速率'],
      'trend.metric.cache': ['Cache hit', '缓存命中'],
      'trend.legend.cacheRead': ['Cache read', '缓存读取'],
      'trend.legend.uncached': ['Uncached input', '未缓存输入'],
      'trend.legend.output': ['Output', '输出'],
      'trend.empty': ['No trend data in this window.', '当前时间范围内暂无趋势数据。'],
      'trend.hoverHint': ['Hover chart to inspect bucket details', '悬停图表查看各时段明细'],
      'trend.summary.total': ['Total {value}', '合计 {value}'],
      'trend.summary.peak': ['Peak {value}', '峰值 {value}'],
      'comp.title': ['Token & time breakdown', '构成与耗时拆解'],
      'comp.tokensTitle': ['Token distribution', 'Token 构成'],
      'comp.cacheRead': ['Cache read', '缓存读取'],
      'comp.uncached': ['Uncached input', '未缓存输入'],
      'comp.output': ['Output', '输出 Token'],
      'comp.reasoning': ['Includes {count} reasoning tokens', '含推理 {count} Token'],
      'comp.timeTitle': ['Execution time split', '执行耗时拆解'],
      'comp.prefill': ['Prefill (TTFT)', '首字等待'],
      'comp.decode': ['Decode', '模型生成'],
      'comp.tool': ['Tool execution', '工具执行'],
      'tabs.label': ['Performance and model views', '性能与模型视图'],
      'tabs.latency': ['Performance & latency', '推理性能与延迟'],
      'tabs.models': ['Model comparison ({count})', '模型统计与对比 ({count})'],
      'models.title': ['Model comparison', '模型统计与对比'],
      'models.count': ['{count} models', '共 {count} 个模型'],
      'models.sort.requests': ['Requests', '按请求'],
      'models.sort.tokens': ['Tokens', '按 Token'],
      'models.sort.ttft': ['TTFT', '按 TTFT'],
      'models.sort.speed': ['Speed', '按速率'],
      'models.sort.cache': ['Cache', '按缓存'],
      'models.share.requests': ['Share by requests', '请求占比分布'],
      'models.share.tokens': ['Share by tokens', 'Token 占比分布'],
      'models.col.model': ['Model / Provider', '模型 / 提供商'],
      'models.col.requests': ['Requests & share', '请求与占比'],
      'models.col.tokens': ['Tokens', 'Token'],
      'models.col.cache': ['Cache hit', '缓存命中'],
      'models.col.ttft': ['TTFT (avg / P95)', 'TTFT (均值 / P95)'],
      'models.col.tpot': ['TPOT', 'TPOT'],
      'models.col.speed': ['Output rate', '输出速率'],
      'models.col.sessions': ['Sessions', '会话'],
      'models.col.action': ['Filter', '筛选'],
      'models.action.filter': ['Filter', '筛选'],
      'models.action.selected': ['Selected', '已选'],
      'models.inOut': ['{in} in · {out} out', '入 {in} · 出 {out}'],
      'models.empty': ['No model metrics recorded.', '暂无模型统计数据。'],
      'models.col.coverage': ['Coverage', '数据覆盖'],
      'models.coverage.usage': ['Usage {value}', '用量 {value}'],
      'models.coverage.ttft': ['TTFT {value}', 'TTFT {value}'],
      'models.coverage.tip': ['Usage reported {usage} / {total}; TTFT known {ttft} / {total}', '用量上报 {usage} / {total}；有首字时间 {ttft} / {total}'],
      'models.effortTag': ['Effort: {effort}', '推理等级：{effort}'],
      'models.effortDefault': ['default', '默认'],
      'models.group.label': ['Group model rows', '模型分组方式'],
      'models.group.model': ['By model', '按模型'],
      'models.group.effort': ['By reasoning effort', '按推理等级'],
      'tabs.requests': ['Slowest requests ({count})', '最慢请求 ({count})'],
      'tabs.projects': ['Projects ({count})', '项目统计 ({count})'],
      'insights.title': ['Key takeaways', '要点'],
      'insights.ttftTrend': ['TTFT {current} · {label} {previous} · {change}', 'TTFT {current} · {label} {previous} · {change}'],
      'insights.ttftOnly': ['TTFT {current} this period', '本期 TTFT {current}'],
      'insights.slowestModel': ['Slowest first token: {model} · avg {ttft} · P95 {p95}', '首字最慢：{model} · 平均 {ttft} · P95 {p95}'],
      'insights.slowestRequest': ['Slowest request: {model} · {modelMs} model time · TTFT {ttft}', '最慢请求：{model} · 模型耗时 {modelMs} · TTFT {ttft}'],
      'insights.quality': ['{retries} retries · {incomplete} unfinished · usage reported {usage}', '重试 {retries} 次 · 未完成 {incomplete} 次 · 用量上报 {usage}'],
      'insights.subagent': ['Subagents: {sessions} sessions · {reqShare} of requests · {tokShare} of tokens', '子会话：{sessions} 个会话 · 占 {reqShare} 请求 · {tokShare} Token'],
      'insights.viewSlowest': ['View slowest requests', '查看最慢请求'],
      'slow.empty': ['No completed requests in this range.', '当前时间范围内没有已完成请求。'],
      'slow.hint': ['Ranked by model time (step start to message). Click a row to open its session.', '按模型耗时排序（step 开始到 message）。点击行打开对应会话。'],
      'slow.col.model': ['Model', '模型'],
      'slow.col.session': ['Session', '会话'],
      'slow.col.start': ['Started', '开始时间'],
      'slow.col.ttft': ['TTFT', 'TTFT'],
      'slow.col.modelMs': ['Model time', '模型耗时'],
      'slow.col.output': ['Output tokens', '输出 Token'],
      'slow.col.cache': ['Cache hit', '缓存命中'],
      'slow.col.retries': ['Retries', '重试'],
      'slow.turnStep': ['Turn {turn} · step {step}', '第 {turn} 轮 · 步骤 {step}'],
      'projects.title': ['Projects', '项目统计'],
      'projects.empty': ['No project data in this range.', '当前时间范围内没有项目数据。'],
      'projects.unknown': ['Unknown project', '未知项目'],
      'projects.col.project': ['Project', '项目'],
      'projects.col.sessions': ['Sessions', '会话'],
      'projects.col.requests': ['Requests & share', '请求与占比'],
      'projects.col.tokens': ['Tokens', 'Token'],
      'projects.col.cache': ['Cache hit', '缓存命中'],
      'projects.col.ttft': ['Avg TTFT', '平均 TTFT'],
      'projects.col.e2e': ['Avg E2E', '平均 E2E'],
      'tabs.promptBuckets': ['Prompt size', '输入大小'],
      'tabs.changes': ['Config changes ({count})', '配置变更 ({count})'],
      'tabs.quality': ['Reliability', '可靠性'],
      'promptBucket.empty': ['No prompt-token data in this range.', '当前范围内没有输入 Token 数据。'],
      'promptBucket.note': ['Completed requests with reported prompt tokens only; buckets use promptTokens (uncached input + cache read + cache write).', '仅统计有输入 Token 上报的已完成请求；分桶按 promptTokens（未缓存输入 + 缓存读取 + 缓存写入）。'],
      'promptBucket.lt32k': ['< 32K', '< 32K'],
      'promptBucket.32-128k': ['32–128K', '32–128K'],
      'promptBucket.128-256k': ['128–256K', '128–256K'],
      'promptBucket.gte256k': ['≥ 256K', '≥ 256K'],
      'promptBucket.col.bucket': ['Prompt size', '输入大小'],
      'promptBucket.col.requests': ['Requests & share', '请求与占比'],
      'promptBucket.col.ttft': ['Avg TTFT', '平均 TTFT'],
      'promptBucket.col.tpot': ['Avg TPOT', '平均 TPOT'],
      'promptBucket.col.speed': ['Output rate', '输出速率'],
      'promptBucket.col.cache': ['Cache hit', '缓存命中'],
      'heatmap.title': ['Activity heatmap', '时段热力图'],
      'heatmap.subtitle': ['Requests by local weekday × hour', '按本地时间的请求分布（周几 × 小时）'],
      'heatmap.metric.requests': ['Requests', '请求数'],
      'heatmap.metric.ttft': ['Avg TTFT', '平均 TTFT'],
      'heatmap.hint': ['Use 7d / 30d / all for a meaningful pattern.', '数据较少时用近 7 天 / 30 天 / 全部更有参考意义。'],
      'heatmap.tip': ['{day} {hour}:00 · {requests} requests · TTFT {ttft}', '{day} {hour}:00 · {requests} 次请求 · TTFT {ttft}'],
      'heatmap.day.0': ['Mon', '周一'],
      'heatmap.day.1': ['Tue', '周二'],
      'heatmap.day.2': ['Wed', '周三'],
      'heatmap.day.3': ['Thu', '周四'],
      'heatmap.day.4': ['Fri', '周五'],
      'heatmap.day.5': ['Sat', '周六'],
      'heatmap.day.6': ['Sun', '周日'],
      'heatmap.peak': ['Peak {day} {hour}:00 · {requests} requests', '高峰：{day} {hour}:00 · {requests} 次请求'],
      'changes.hint': ['Detected from request headers and system prompts. Before/after use equal-length windows; small samples are directional only.', '从 request/header 与 system/message 指纹自动检测；前后使用等长窗口，样本不足时仅供参考。'],
      'changes.empty': ['No configuration changes detected in this range.', '当前范围内没有检测到配置变更。'],
      'changes.scope.global': ['Runtime', '运行配置'],
      'changes.scope.project': ['Project instructions', '项目指令'],
      'changes.kind.model': ['Model', '模型'],
      'changes.kind.reasoning': ['Reasoning', '推理等级'],
      'changes.kind.maxTokens': ['Max tokens', '最大 Token'],
      'changes.kind.agentPreset': ['Preset', 'Agent 预设'],
      'changes.kind.tools': ['Tools', '工具集'],
      'changes.kind.prompt': ['System prompt', '系统提示词'],
      'changes.tools.definitions': ['{count} tools · definitions changed', '{count} 个工具 · 定义有改动'],
      'changes.tools.list': ['{from} → {to} tools · added {added} · removed {removed}', '{from} → {to} 个工具 · 新增 {added} · 移除 {removed}'],
      'changes.prompt': ['{from} → {to} chars', '{from} → {to} 字符'],
      'changes.before': ['Before', '变更前'],
      'changes.after': ['After', '变更后'],
      'changes.sample': ['{sessions} sessions · {requests} requests', '{sessions} 个会话 · {requests} 次请求'],
      'changes.window': ['{duration} before / after', '前后各 {duration}'],
      'changes.smallSample': ['Small sample', '样本不足'],
      'changes.noImpact': ['Not enough activity around this change for a before/after comparison.', '这条变更前后活动太少，无法做前后对照。'],
      'changes.openSession': ['Open session', '查看会话'],
      'changes.impactTitle': ['Before → after', '变更前 → 变更后'],
      'changes.prompt.sections': ['Prompt sections', '提示词段落'],
      'changes.prompt.fallbackName': ['System prompt', '系统提示词'],
      'changes.prompt.change.added': ['Added', '新增'],
      'changes.prompt.change.removed': ['Removed', '删除'],
      'changes.prompt.change.changed': ['Changed', '修改'],
      'changes.prompt.lineCounts': ['+{added} / -{removed} lines', '+{added} / -{removed} 行'],
      'changes.prompt.normalized': ['Model name is normalised to <model>.', '模型名已归一化为 <model>。'],
      'changes.prompt.more': ['Showing the first 20 changed lines.', '仅显示前 20 行差异。'],
      'quality.title': ['Request reliability', '请求可靠性'],
      'quality.hint': ['Step completion and retry signals from local Session events; a completed step does not prove answer correctness.', '来自本地 Session 事件的 step 完成与重试信号；step 完成不代表回答正确。'],
      'quality.empty': ['No reliability data in this range.', '当前范围内没有可靠性数据。'],
      'quality.completion': ['Step completion', '请求完成率'],
      'quality.completion.sub': ['{completed} / {attempts} steps', '{completed} / {attempts} 个 step'],
      'quality.retries': ['Retries', '重试次数'],
      'quality.retries.sub': ['{rate} of attempts', '占全部 step 的 {rate}'],
      'quality.incomplete': ['Unfinished', '未完成'],
      'quality.incomplete.sub': ['{unfinished} unfinished · {interrupted} interrupted', '未完成 {unfinished} · 中断 {interrupted}'],
      'quality.turns': ['Turn completion', 'Turn 完成率'],
      'quality.turns.sub': ['{completed} / {ended} ended turns · {running} running', '{completed} / {ended} 已结束轮次 · {running} 进行中'],
      'quality.col.model': ['Model / Provider', '模型 / 提供商'],
      'quality.col.attempts': ['Steps', 'Step 数'],
      'quality.col.completion': ['Completion', '完成率'],
      'quality.col.retries': ['Retries', '重试'],
      'quality.col.unfinished': ['Unfinished', '未完成'],
      'quality.col.interrupted': ['Interrupted', '中断'],
      'quality.col.sessions': ['Sessions', '会话'],
      'perf.title': ['Inference performance and latency', '推理性能与延迟'],
      'perf.ttft': ['TTFT', 'TTFT'],
      'perf.tpot': ['TPOT', 'TPOT'],
      'perf.speed': ['Output speed', '平均输出速率'],
      'perf.e2e': ['Turn E2E', '轮次 E2E'],
      'perf.units.ttft': ['Time to first token', '首字延迟'],
      'perf.units.tpot': ['Time per output token', '单字耗时'],
      'perf.units.speed': ['Output tokens per second', '每秒输出 Token'],
      'perf.units.e2e': ['Start to end of a turn', '轮次开始到结束'],
      'perf.percentiles': ['Latency percentiles', '延迟分位统计'],
      'perf.p50': ['P50', 'P50'],
      'perf.p90': ['P90', 'P90'],
      'perf.p95': ['P95', 'P95'],
      'perf.spread': ['P50 → P95 spread', '分布跨度'],
      'perf.spread.p50': ['≤ P50', '≤ P50'],
      'perf.spread.p90': ['P50–P90', 'P50–P90'],
      'perf.spread.p95': ['P90–P95', 'P90–P95'],
      'perf.row.ttft': ['TTFT', 'TTFT'],
      'perf.row.tpot': ['TPOT', 'TPOT'],
      'perf.row.model': ['Model time', '模型耗时'],
      'perf.row.speed': ['Token/s', 'Token/s'],
      'perf.row.e2e': ['Turn E2E', '轮次 E2E'],
      'perf.samples': ['Samples', '样本口径'],
      'perf.sample.requests': ['Completed requests {count}', '已完成请求 {count}'],
      'perf.sample.ttft': ['With first token {count}', '有首 Token {count}'],
      'perf.sample.usage': ['Usage reported {percent}', '用量上报率 {percent}'],
      'perf.sample.tpot': ['TPOT coverage {percent}', 'TPOT 覆盖 {percent}'],
      'perf.sample.retries': ['Retries {count}', '重试 {count}'],
      'perf.sample.incomplete': ['Incomplete {count}', '未完成 {count}'],
      'perf.sample.turns': ['Completed turns {count}', '正常结束轮次 {count}'],
      'perf.sample.otherEnded': ['Ended abnormally {count}', '异常结束 {count}'],
      'perf.sample.running': ['Running turns {count}', '运行中轮次 {count}'],
      'perf.sample.skipped': ['Sessions skipped {count}', '已跳过 {count} 个会话'],
      'sessions.title': ['Sessions', '会话'],
      'sessions.search': ['Search title, directory, or model…', '搜索标题、目录或模型名…'],
      'sessions.sort': ['Sort', '排序'],
      'sessions.sort.activity': ['Last activity', '最近活动'],
      'sessions.sort.tokens': ['Total tokens', 'Token'],
      'sessions.sort.ttft': ['Average TTFT', '平均 TTFT'],
      'sessions.sort.e2e': ['Average E2E', '平均 E2E'],
      'sessions.sort.requests': ['Requests', '请求数'],
      'sessions.sort.cache': ['Cache hit', '缓存命中'],
      'sessions.hideSubagents': ['Hide subagents', '隐藏子会话'],
      'sessions.count': ['Total: {count}', '共 {count} 个会话'],
      'sessions.empty': ['No session activity matches.', '没有匹配的会话活动。'],
      'sessions.col.session': ['Session', '会话'],
      'sessions.col.model': ['Models', '使用模型'],
      'sessions.col.activity': ['Last activity', '最近活动'],
      'sessions.col.turns': ['Turns', '轮次'],
      'sessions.col.requests': ['Requests', '请求'],
      'sessions.col.tokens': ['Tokens', 'Token'],
      'sessions.col.cache': ['Cache hit', '缓存命中'],
      'sessions.col.ttft': ['Avg TTFT', '平均 TTFT'],
      'sessions.col.e2e': ['Avg E2E', '平均 E2E'],
      'sessions.open': ['Open session {title}', '查看会话 {title}'],
      'sessions.subagent': ['Subagent', '子会话'],
      'sessions.running': ['Running', '运行中'],
      'sessions.untitled': ['Untitled session', '未命名会话'],
      'sessions.page.summary': ['Showing {from}–{to} of {total}', '第 {from}–{to} 条，共 {total} 条'],
      'sessions.page.sizeLabel': ['Rows per page', '每页条数'],
      'sessions.page.sizeOption': ['{count} / page', '{count} 条/页'],
      'sessions.page.prev': ['Previous', '上一页'],
      'sessions.page.next': ['Next', '下一页'],
      'sessions.page.pageN': ['Page {page}', '第 {page} 页'],
      'detail.back': ['Back to overview', '返回总览'],
      'detail.updatedAt': ['Updated {time}', '最近活动 {time}'],
      'detail.switches': ['{count} model switches', '切换模型 {count} 次'],
      'detail.modelsTitle': ['Models used in this session', '本会话模型对比'],
      'detail.turns': ['Turns', '轮次'],
      'detail.rangeTurns': ['Current range', '当前范围'],
      'detail.allTurns': ['All turns', '全部轮次'],
      'detail.noTurns': ['No turns in this range.', '当前范围内没有轮次。'],
      'detail.partial': ['Partial', '部分数据'],
      'detail.partialHint': ['This turn started outside the selected window or has steps outside it; turn-level E2E and first-token latency are omitted.', '该轮次开始于所选时间窗之外或有步骤落在窗口之外，因此不显示轮次级 E2E 和首 Token。'],
      'detail.expandTurn': ['Show steps for turn {turn}', '展开第 {turn} 轮步骤'],
      'detail.collapseTurn': ['Hide steps for turn {turn}', '收起第 {turn} 轮步骤'],
      'detail.col.turn': ['Turn', '轮次'],
      'detail.col.prompt': ['Prompt', '提问'],
      'detail.col.modelName': ['Model', '模型'],
      'detail.col.start': ['Started', '开始时间'],
      'detail.col.e2e': ['E2E', '端到端'],
      'detail.col.ttft': ['Turn TTFT', '轮次首 Token'],
      'detail.col.model': ['Model time', '模型耗时'],
      'detail.col.tool': ['Tool time', '工具耗时'],
      'detail.col.speed': ['Output rate (Token/s)', '输出速率 (Token/s)'],
      'detail.col.output': ['Output tokens', '输出 Token'],
      'detail.col.cache': ['Cache hit', '缓存命中'],
      'detail.col.steps': ['Steps', '步骤'],
      'detail.col.status': ['Status', '状态'],
      'detail.kpi.turns': ['Turns', '轮次'],
      'detail.kpi.requests': ['Requests', '请求'],
      'detail.kpi.tokens': ['Tokens', 'Token'],
      'detail.kpi.cache': ['Cache hit', '缓存命中'],
      'detail.kpi.ttft': ['Avg TTFT', '平均 TTFT'],
      'detail.kpi.tpot': ['Avg TPOT', '平均 TPOT'],
      'detail.kpi.speed': ['Avg output speed', '平均输出速率'],
      'detail.kpi.e2e': ['Avg E2E', '平均 E2E'],
      'detail.steps.title': ['Steps', '步骤'],
      'detail.steps.step': ['Step', '步骤'],
      'detail.steps.modelName': ['Model', '模型'],
      'detail.steps.ttft': ['Request TTFT', '请求 TTFT'],
      'detail.steps.tpot': ['TPOT', 'TPOT'],
      'detail.steps.model': ['Model time', '模型耗时'],
      'detail.steps.decode': ['Decode', 'Decode'],
      'detail.steps.speed': ['Rate (Token/s)', '速率 (Token/s)'],
      'detail.steps.output': ['Output tokens', '输出 Token'],
      'detail.steps.input': ['Prompt tokens', '输入 Token'],
      'detail.steps.cache': ['Cache hit', '缓存命中'],
      'detail.steps.tool': ['Tool time', '工具耗时'],
      'detail.steps.retries': ['Retries', '重试'],
      'detail.steps.status': ['Status', '状态'],
      'detail.steps.empty': ['No finalized steps.', '没有已完成的步骤。'],
      'turn.status.running': ['Running', '运行中'],
      'turn.status.completed': ['Completed', '已完成'],
      'turn.status.max-tokens': ['Max tokens', '达到上限'],
      'turn.status.aborted': ['Aborted', '已中止'],
      'turn.status.error': ['Error', '失败'],
      'turn.status.blocked': ['Blocked', '已阻塞'],
      'turn.status.interrupted': ['Interrupted', '中断'],
      'turn.status.forked': ['Forked', '已截断'],
      'turn.status.unknown': ['Unknown', '未知'],
      'step.status.ok': ['Done', '完成'],
      'step.status.interrupted': ['Interrupted', '中断'],
      'step.status.incomplete': ['Incomplete', '未完成'],
    };

    const EN = {};
    const ZH = {};
    for (const [key, pair] of Object.entries(MESSAGES)) {
      EN[key] = pair[0];
      ZH[key] = pair[1];
    }

    const CSS = `
      .dsh-perf-page {
        --perf-radius-lg: 13px;
        --perf-radius-md: 9px;
        --perf-radius-sm: 6px;
        --perf-card-shadow: var(--dsw-shadow-lv1, 0 1px 3px rgba(15, 23, 42, 0.06));
        --perf-card-hover-shadow: var(--dsw-shadow-lv2, 0 6px 16px rgba(15, 23, 42, 0.1));
        --perf-mono: var(--dsw-font-family-mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace);
        --perf-accent: #3B82F6;
        --perf-accent-strong: #2563EB;
        --perf-c-cache: #3B82F6;
        --perf-c-uncached: #38BDF8;
        --perf-c-output: #8B5CF6;
        --perf-c-prefill: #3B82F6;
        --perf-c-decode: #38BDF8;
        --perf-c-tool: #8B5CF6;
        display: flex;
        flex-direction: column;
        height: 100%;
        min-height: 0;
        overflow: hidden;
        background: var(--dsw-alias-bg-base);
        color: var(--dsw-alias-label-primary);
        font-size: 14px;
        line-height: 1.48;
      }
      .dsh-perf-page *, .dsh-perf-page *::before, .dsh-perf-page *::after { box-sizing: border-box; }
      .dsh-perf-scroll { flex: 1; min-height: 0; overflow: auto; }
      .dsh-perf-content {
        max-width: calc(1280px + 2 * clamp(18px, 3vw, 40px));
        margin: 0 auto;
        padding: 0 clamp(18px, 3vw, 40px) 40px;
        min-height: 100%;
      }
      .dsh-perf-heading {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px 16px;
        padding-top: 20px;
        margin-bottom: 14px;
      }
      [data-platform='darwin'] .dsh-perf-heading {
        padding-top: calc(20px + var(--dsh-frame-top-clearance, 0px));
      }
      .dsh-perf-heading-main { flex: 1 1 320px; min-width: 0; }
      .dsh-perf-title {
        margin: 0;
        font-size: 20px;
        line-height: 27px;
        font-weight: 600;
        letter-spacing: -0.01em;
        overflow-wrap: anywhere;
      }
      .dsh-perf-subtitle {
        margin: 3px 0 0;
        color: var(--dsw-alias-label-secondary);
        font-size: 13px;
        min-height: 18px;
        overflow-wrap: anywhere;
      }
      .dsh-perf-heading-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }
      .dsh-perf-backline { margin: 0 0 4px; }
      .dsh-perf-back {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        border: 0;
        background: transparent;
        color: var(--dsw-alias-label-secondary);
        padding: 2px 0;
        cursor: pointer;
        font: inherit;
        font-size: 13px;
        transition: color 120ms ease;
      }
      .dsh-perf-back:hover { color: var(--dsw-alias-label-primary); }
      .dsh-perf-seg {
        display: inline-flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 2px;
        padding: 3px;
        border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        border-radius: var(--perf-radius-md);
        background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-layer-1));
      }
      .dsh-perf-seg button {
        border: 0;
        background: transparent;
        color: var(--dsw-alias-label-secondary);
        border-radius: var(--perf-radius-sm);
        padding: 4px 10px;
        font: inherit;
        font-size: 12.5px;
        line-height: 19px;
        cursor: pointer;
        white-space: nowrap;
        transition: background-color 120ms ease, color 120ms ease, box-shadow 120ms ease;
      }
      .dsh-perf-seg button:hover { color: var(--dsw-alias-label-primary); }
      .dsh-perf-seg button[aria-pressed='true'] {
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-primary);
        font-weight: 600;
        box-shadow: var(--perf-card-shadow);
      }
      .dsh-perf-seg--compact button {
        padding: 3px 9px;
        font-size: 12px;
        line-height: 18px;
      }
      .dsh-perf-tabs {
        display: inline-flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 4px;
      }
      .dsh-perf-tab {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        border: 1px solid transparent;
        background: transparent;
        color: var(--dsw-alias-label-secondary);
        border-radius: var(--perf-radius-sm);
        padding: 5px 12px;
        font: inherit;
        font-size: 13.5px;
        font-weight: 500;
        line-height: 20px;
        cursor: pointer;
        white-space: nowrap;
        transition: color 120ms ease, background-color 120ms ease, border-color 120ms ease;
      }
      .dsh-perf-tab:hover {
        color: var(--dsw-alias-label-primary);
        background: var(--dsw-alias-bg-layer-2);
      }
      .dsh-perf-tab[aria-selected='true'] {
        color: var(--perf-accent);
        background: color-mix(in srgb, var(--perf-accent) 10%, var(--dsw-alias-bg-layer-1));
        border-color: color-mix(in srgb, var(--perf-accent) 28%, var(--dsw-alias-border-l2));
        font-weight: 600;
      }
      .dsh-perf-secondary {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-primary);
        border-radius: var(--perf-radius-md);
        padding: 5px 12px;
        font: inherit;
        font-size: 13px;
        line-height: 20px;
        cursor: pointer;
        white-space: nowrap;
        box-shadow: var(--perf-card-shadow);
        transition: border-color 120ms ease, background-color 120ms ease;
      }
      .dsh-perf-secondary:hover {
        border-color: var(--perf-accent);
        background: var(--dsw-alias-bg-layer-2);
      }
      .dsh-perf-secondary:disabled { opacity: 0.5; cursor: default; }
      .dsh-perf-filter-banner {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 10px;
        margin: -2px 0 12px;
        padding: 8px 14px;
        border: 1px solid color-mix(in srgb, var(--perf-accent) 35%, var(--dsw-alias-border-l2));
        border-radius: var(--perf-radius-md);
        background: color-mix(in srgb, var(--perf-accent) 8%, var(--dsw-alias-bg-layer-1));
        font-size: 13px;
      }
      .dsh-perf-filter-banner-info {
        display: inline-flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
      }
      .dsh-perf-filter-clear {
        border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-primary);
        border-radius: var(--perf-radius-sm);
        padding: 3px 10px;
        font: inherit;
        font-size: 12px;
        cursor: pointer;
      }
      .dsh-perf-filter-clear:hover {
        border-color: var(--perf-accent);
        color: var(--perf-accent);
      }
      .dsh-perf-progress {
        position: relative;
        height: 2px;
        margin: -4px 0 12px;
        border-radius: 999px;
        overflow: hidden;
        background: var(--dsw-alias-bg-layer-2);
      }
      .dsh-perf-progress::after {
        content: '';
        position: absolute;
        inset: 0 auto 0 0;
        width: 35%;
        border-radius: 999px;
        background: var(--perf-accent);
        animation: dsh-perf-indeterminate 1.2s ease-in-out infinite;
      }
      @keyframes dsh-perf-indeterminate {
        0% { transform: translateX(-100%); }
        100% { transform: translateX(300%); }
      }
      .dsh-perf-card {
        background: var(--dsw-alias-bg-layer-1);
        border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        border-radius: var(--perf-radius-lg);
        box-shadow: var(--perf-card-shadow);
      }
      .dsh-perf-kpis {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 10px;
        margin-bottom: 12px;
      }
      .dsh-perf-stat {
        padding: 13px 15px;
        min-width: 0;
        display: flex;
        flex-direction: column;
        transition: border-color 150ms ease, box-shadow 150ms ease;
      }
      .dsh-perf-stat:hover {
        border-color: color-mix(in srgb, var(--perf-accent) 30%, var(--dsw-alias-border-l2));
        box-shadow: var(--perf-card-hover-shadow);
      }
      .dsh-perf-stat-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .dsh-perf-stat-label, .dsh-perf-metric-label {
        display: flex;
        align-items: center;
        gap: 6px;
        color: var(--dsw-alias-label-secondary);
        font-size: 12.5px;
        font-weight: 500;
      }
      .dsh-perf-icon-chip {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 24px;
        height: 24px;
        border-radius: 7px;
        flex: none;
      }
      .dsh-perf-icon-chip--brand {
        color: var(--perf-accent);
        background: color-mix(in srgb, var(--perf-accent) 12%, transparent);
      }
      .dsh-perf-icon-chip--sky {
        color: #0EA5E9;
        background: color-mix(in srgb, #0EA5E9 13%, transparent);
      }
      .dsh-perf-icon-chip--indigo {
        color: #6366F1;
        background: color-mix(in srgb, #6366F1 12%, transparent);
      }
      .dsh-perf-icon-chip--violet {
        color: #8B5CF6;
        background: color-mix(in srgb, #8B5CF6 12%, transparent);
      }
      .dsh-perf-hint {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: none;
        width: 14px;
        height: 14px;
        border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        border-radius: 50%;
        color: var(--dsw-alias-label-secondary);
        font-size: 10px;
        line-height: 12px;
        cursor: help;
        transition: border-color 120ms ease, color 120ms ease;
      }
      .dsh-perf-hint:hover {
        border-color: var(--perf-accent);
        color: var(--perf-accent);
      }
      .dsh-perf-stat-value-row {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 6px 8px;
        margin-top: 6px;
      }
      .dsh-perf-stat-main {
        display: inline-flex;
        align-items: baseline;
        flex-wrap: wrap;
        gap: 7px;
        min-width: 0;
      }
      .dsh-perf-stat-value {
        font-size: 24px;
        line-height: 30px;
        font-weight: 600;
        letter-spacing: -0.02em;
        font-variant-numeric: tabular-nums;
        overflow-wrap: anywhere;
      }
      .dsh-perf-delta {
        display: inline-flex;
        align-items: center;
        font-size: 12.5px;
        line-height: 18px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        cursor: help;
      }
      .dsh-perf-delta--neutral { color: var(--dsw-alias-label-secondary); }
      .dsh-perf-delta--good { color: var(--perf-accent); }
      .dsh-perf-delta--bad { color: var(--dsw-alias-state-error-primary, #EF4444); }
      .dsh-perf-tone--brand { color: var(--perf-accent); }
      .dsh-perf-tone--sky { color: #0EA5E9; }
      .dsh-perf-tone--neutral { color: var(--dsw-alias-label-primary); }
      .dsh-perf-tone--bad { color: var(--dsw-alias-state-error-primary, #EF4444); }
      .dsh-perf-stat-bar {
        display: flex;
        height: 6px;
        border-radius: 999px;
        overflow: hidden;
        background: var(--dsw-alias-bg-layer-2);
        margin-top: 8px;
        gap: 1px;
      }
      .dsh-perf-stat-bar-seg {
        height: 100%;
        min-width: 3px;
        transition: width 200ms ease, opacity 120ms ease;
      }
      .dsh-perf-stat-bar-seg[data-tip='true']:hover { opacity: 0.78; cursor: pointer; }
      .dsh-perf-stat-subwrap { margin-bottom: 8px; }
      .dsh-perf-stat-sub {
        margin-top: 6px;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        font-variant-numeric: tabular-nums;
      }
      .dsh-perf-stat-sub + .dsh-perf-stat-sub { margin-top: 2px; }
      .dsh-perf-stat-compare {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-top: auto;
        padding-top: 8px;
        border-top: 1px dashed var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        font-size: 12px;
        line-height: 18px;
        color: var(--dsw-alias-label-secondary);
        font-variant-numeric: tabular-nums;
      }
      .dsh-perf-cov-pill {
        display: inline-flex;
        align-items: center;
        padding: 1px 7px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 500;
        background: color-mix(in srgb, var(--perf-accent) 9%, var(--dsw-alias-bg-layer-2));
        color: var(--perf-accent);
        border: 1px solid color-mix(in srgb, var(--perf-accent) 24%, var(--dsw-alias-border-l1));
        white-space: nowrap;
        cursor: help;
      }

      /* 2-Column Visual Analytics Band */
      .dsh-perf-viz-row {
        display: grid;
        grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr);
        gap: 10px;
        margin-bottom: 12px;
      }
      .dsh-perf-card-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px 12px;
        padding: 11px 16px;
        border-bottom: 1px solid var(--dsw-alias-border-l1);
      }
      .dsh-perf-card-head-left {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }
      .dsh-perf-card-head h2, .dsh-perf-section-head h2 {
        margin: 0;
        font-size: 14.5px;
        line-height: 22px;
        font-weight: 600;
      }
      .dsh-perf-card-body { padding: 12px 16px 14px; }
      .dsh-perf-trend-strip {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
        margin-bottom: 6px;
        min-height: 20px;
        font-size: 12px;
        color: var(--dsw-alias-label-secondary);
      }
      .dsh-perf-trend-readout {
        display: inline-flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 10px;
        color: var(--dsw-alias-label-primary);
        font-variant-numeric: tabular-nums;
      }
      .dsh-perf-trend-legend {
        display: inline-flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 10px;
      }
      .dsh-perf-legend-item {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 11.5px;
        color: var(--dsw-alias-label-secondary);
      }
      .dsh-perf-dot {
        display: inline-block;
        width: 8px;
        height: 8px;
        border-radius: 50%;
        flex: none;
      }
      .dsh-perf-chart-wrap {
        width: 100%;
        overflow: hidden;
      }
      .dsh-perf-chart-svg {
        display: block;
        width: 100%;
        height: auto;
        user-select: none;
      }
      .dsh-perf-chart-empty {
        display: flex;
        align-items: center;
        justify-content: center;
        height: 176px;
        color: var(--dsw-alias-label-secondary);
        font-size: 13px;
      }

      /* Composition Card */
      .dsh-perf-comp-top {
        display: flex;
        align-items: center;
        gap: 16px;
        padding-bottom: 12px;
      }
      .dsh-perf-donut-wrap {
        position: relative;
        width: 102px;
        height: 102px;
        flex: none;
      }
      .dsh-perf-donut-slice {
        cursor: pointer;
        transition: opacity 120ms ease, stroke-width 120ms ease;
      }
      .dsh-perf-donut-center {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        text-align: center;
        pointer-events: none;
      }
      .dsh-perf-donut-val {
        font-size: 14px;
        font-weight: 600;
        line-height: 17px;
        font-variant-numeric: tabular-nums;
      }
      .dsh-perf-donut-sub {
        font-size: 10px;
        color: var(--dsw-alias-label-secondary);
      }
      .dsh-perf-comp-list {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .dsh-perf-comp-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 12.5px;
      }
      .dsh-perf-comp-name {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        color: var(--dsw-alias-label-secondary);
        min-width: 0;
      }
      .dsh-perf-comp-nums {
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        color: var(--dsw-alias-label-primary);
      }
      .dsh-perf-comp-pct {
        color: var(--dsw-alias-label-secondary);
        margin-left: 5px;
        font-size: 11px;
      }
      .dsh-perf-comp-note {
        font-size: 11.5px;
        color: var(--dsw-alias-label-secondary);
        padding-top: 1px;
      }
      .dsh-perf-comp-split {
        border-top: 1px solid var(--dsw-alias-border-l1);
        padding-top: 11px;
      }
      .dsh-perf-comp-subtitle {
        font-size: 12px;
        font-weight: 500;
        color: var(--dsw-alias-label-secondary);
        margin-bottom: 6px;
      }
      .dsh-perf-split-bar {
        display: flex;
        height: 9px;
        border-radius: 999px;
        overflow: hidden;
        background: var(--dsw-alias-bg-layer-2);
        gap: 1px;
        margin-bottom: 8px;
      }
      .dsh-perf-split-legend {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 6px;
      }
      .dsh-perf-split-item { min-width: 0; }
      .dsh-perf-split-item-val {
        font-size: 12.5px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        margin-top: 1px;
      }

      /* Key takeaways */
      .dsh-perf-insights {
        display: flex;
        align-items: flex-start;
        gap: 14px;
        margin-bottom: 12px;
        padding: 10px 16px 11px;
      }
      .dsh-perf-insights-title {
        flex: none;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding-top: 2px;
        color: var(--perf-accent);
        font-size: 12px;
        font-weight: 600;
        white-space: nowrap;
      }
      .dsh-perf-insights-list {
        flex: 1 1 auto;
        display: flex;
        flex-wrap: wrap;
        gap: 4px 22px;
        min-width: 0;
        margin: 0;
        padding: 0;
        list-style: none;
      }
      .dsh-perf-insight {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        font-size: 12.5px;
        line-height: 1.5;
        font-variant-numeric: tabular-nums;
      }
      .dsh-perf-insight-dot {
        width: 5px;
        height: 5px;
        flex: none;
        border-radius: 50%;
        background: var(--perf-accent);
      }
      .dsh-perf-insight-link {
        border: 0;
        background: transparent;
        color: var(--perf-accent);
        padding: 0;
        font: inherit;
        font-size: 12px;
        cursor: pointer;
        white-space: nowrap;
      }
      .dsh-perf-insight-link:hover { text-decoration: underline; }
      .dsh-perf-project-path {
        max-width: 360px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .dsh-perf-slow-table { min-width: 1020px; }
      .dsh-perf-project-table { min-width: 860px; }
      .dsh-perf-bucket-table { min-width: 760px; }
      .dsh-perf-heatmap-card { margin-bottom: 12px; }
      .dsh-perf-heatmap-hint {
        margin-bottom: 7px;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
      }
      .dsh-perf-heatmap-area { overflow-x: auto; }
      .dsh-perf-heatmap-grid {
        display: grid;
        grid-template-columns: 30px repeat(24, minmax(0, 1fr));
        gap: 3px;
        align-items: center;
        min-width: 680px;
      }
      .dsh-perf-heatmap-hour {
        font-size: 10px;
        line-height: 14px;
        text-align: center;
        color: var(--dsw-alias-label-secondary);
        font-variant-numeric: tabular-nums;
      }
      .dsh-perf-heatmap-day { font-size: 11px; color: var(--dsw-alias-label-secondary); }
      .dsh-perf-heatmap-cell {
        height: 18px;
        border-radius: 3px;
        background: var(--dsw-alias-bg-layer-2);
        cursor: help;
      }
      .dsh-perf-heatmap-cell[data-tip='true']:hover {
        outline: 1px solid var(--perf-accent);
        outline-offset: 1px;
      }

      /* Config change timeline */
      .dsh-perf-changes-body { padding: 12px 16px 14px; }
      .dsh-perf-changes-hint {
        margin-bottom: 10px;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
      }
      .dsh-perf-change-list { display: grid; gap: 8px; }
      .dsh-perf-change {
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 10px;
        background: var(--dsw-alias-bg-layer-1);
        overflow: hidden;
      }
      .dsh-perf-change--selected {
        border-color: color-mix(in srgb, var(--perf-accent) 45%, var(--dsw-alias-border-l1));
      }
      .dsh-perf-change-head {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
        width: 100%;
        padding: 9px 12px;
        border: 0;
        background: transparent;
        color: inherit;
        text-align: left;
        cursor: pointer;
        font: inherit;
      }
      .dsh-perf-change-head:hover { background: var(--dsw-alias-bg-layer-2); }
      .dsh-perf-change-time {
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .dsh-perf-change-kinds { font-size: 12.5px; font-weight: 600; }
      .dsh-perf-change-session {
        margin-left: auto;
        max-width: 320px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
      }
      .dsh-perf-change-detail {
        padding: 0 12px 12px;
        border-top: 1px solid var(--dsw-alias-border-l1);
      }
      .dsh-perf-change-diffs { display: grid; gap: 5px; padding: 10px 0 4px; }
      .dsh-perf-change-diff { display: flex; gap: 10px; font-size: 12px; line-height: 1.5; }
      .dsh-perf-change-difflabel {
        flex: none;
        min-width: 72px;
        color: var(--dsw-alias-label-secondary);
      }
      .dsh-perf-change-diffval { overflow-wrap: anywhere; }
      .dsh-perf-change-noimpact {
        padding: 8px 0 10px;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
      }
      .dsh-perf-change-impact {
        margin-bottom: 10px;
        padding: 10px 12px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 8px;
      }
      .dsh-perf-change-impact-head {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
        margin-bottom: 8px;
      }
      .dsh-perf-change-impact-title { font-size: 12px; font-weight: 600; }
      .dsh-perf-change-samples {
        margin-bottom: 8px;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
      }
      .dsh-perf-change-metrics {
        display: grid;
        grid-template-columns: repeat(5, minmax(0, 1fr));
        gap: 8px;
      }
      .dsh-perf-change-metric {
        display: flex;
        flex-direction: column;
        gap: 3px;
        min-width: 0;
        padding: 8px 10px;
        border-radius: 8px;
        background: var(--dsw-alias-bg-layer-2);
      }
      .dsh-perf-change-metric-label {
        color: var(--dsw-alias-label-secondary);
        font-size: 11px;
      }
      .dsh-perf-change-metric-values {
        font-size: 12.5px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        overflow-wrap: anywhere;
      }
      @media (max-width: 900px) {
        .dsh-perf-change-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      }
      .dsh-perf-model-controls {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        justify-content: flex-end;
        gap: 8px;
      }
      .dsh-perf-prompt-diff-section {
        margin: 6px 0 8px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 8px;
        overflow: hidden;
      }
      .dsh-perf-prompt-diff-head {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
        padding: 7px 10px;
        background: var(--dsw-alias-bg-layer-2);
      }
      .dsh-perf-prompt-diff-name {
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 11.5px;
        font-weight: 600;
      }
      .dsh-perf-prompt-diff-counts {
        margin-left: auto;
        color: var(--dsw-alias-label-secondary);
        font-size: 11.5px;
        font-variant-numeric: tabular-nums;
      }
      .dsh-perf-prompt-diff-lines {
        max-height: 280px;
        overflow: auto;
        padding: 6px 8px;
      }
      .dsh-perf-prompt-diff-line {
        padding: 1px 5px;
        border-radius: 4px;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 11.5px;
        line-height: 1.45;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }
      .dsh-perf-prompt-diff-line--added {
        background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #16A34A) 11%, transparent);
      }
      .dsh-perf-prompt-diff-line--removed {
        background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #EF4444) 11%, transparent);
      }
      .dsh-perf-quality-body { padding: 12px 16px 14px; }
      .dsh-perf-quality-hint {
        margin-bottom: 10px;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
      }
      .dsh-perf-quality-grid {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 10px;
        margin-bottom: 12px;
      }
      .dsh-perf-quality-card {
        padding: 10px 12px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 8px;
        background: var(--dsw-alias-bg-layer-1);
      }
      .dsh-perf-quality-label {
        color: var(--dsw-alias-label-secondary);
        font-size: 11px;
      }
      .dsh-perf-quality-value {
        margin: 2px 0;
        font-size: 22px;
        font-weight: 650;
        font-variant-numeric: tabular-nums;
      }
      .dsh-perf-quality-sub {
        color: var(--dsw-alias-label-secondary);
        font-size: 11.5px;
        overflow-wrap: anywhere;
      }
      .dsh-perf-quality-table { min-width: 760px; }
      @media (max-width: 900px) {
        .dsh-perf-quality-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      }

      /* Tabbed Analysis Card (Latency + Models) */
      .dsh-perf-analysis-card { margin-bottom: 14px; overflow: hidden; scroll-margin-top: 12px; }
      .dsh-perf-share-wrap {
        padding: 11px 16px;
        border-bottom: 1px solid var(--dsw-alias-border-l1);
        background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 50%, var(--dsw-alias-bg-layer-1));
      }
      .dsh-perf-share-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 7px;
        font-size: 12px;
        color: var(--dsw-alias-label-secondary);
      }
      .dsh-perf-share-bar {
        display: flex;
        height: 10px;
        border-radius: 999px;
        overflow: hidden;
        background: var(--dsw-alias-bg-layer-2);
        gap: 2px;
        margin-bottom: 9px;
      }
      .dsh-perf-share-seg {
        height: 100%;
        border: 0;
        padding: 0;
        cursor: pointer;
        transition: opacity 120ms ease;
      }
      .dsh-perf-share-seg:hover { opacity: 0.85; }
      .dsh-perf-share-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .dsh-perf-model-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 3px 9px;
        border-radius: 999px;
        border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-primary);
        font-size: 12px;
        line-height: 18px;
        max-width: 100%;
      }
      .dsh-perf-model-chip--btn { cursor: pointer; font-family: inherit; }
      .dsh-perf-model-chip--btn:hover {
        border-color: var(--perf-accent);
      }
      .dsh-perf-model-chip--active {
        border-color: var(--perf-accent);
        background: color-mix(in srgb, var(--perf-accent) 12%, var(--dsw-alias-bg-layer-1));
      }
      .dsh-perf-model-name {
        font-family: var(--perf-mono);
        font-size: 12px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        max-width: 240px;
      }
      .dsh-perf-provider-tag {
        display: inline-flex;
        align-items: center;
        padding: 0 6px;
        border-radius: 5px;
        background: var(--dsw-alias-bg-layer-2);
        color: var(--dsw-alias-label-secondary);
        font-size: 11px;
        line-height: 17px;
        white-space: nowrap;
      }
      .dsh-perf-model-cell {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }
      .dsh-perf-model-stack { min-width: 0; }
      .dsh-perf-model-sub {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-top: 2px;
        font-size: 11.5px;
        color: var(--dsw-alias-label-secondary);
      }
      .dsh-perf-model-row { cursor: pointer; }
      .dsh-perf-model-row--active td {
        background: color-mix(in srgb, var(--perf-accent) 8%, var(--dsw-alias-bg-layer-1)) !important;
      }
      .dsh-perf-model-row--active td:first-child {
        box-shadow: inset 3px 0 0 var(--perf-accent);
      }
      .dsh-perf-mini-bar-wrap {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        justify-content: flex-end;
        cursor: help;
      }
      .dsh-perf-mini-track {
        width: 48px;
        height: 5px;
        border-radius: 999px;
        background: var(--dsw-alias-bg-layer-2);
        overflow: hidden;
        flex: none;
      }
      .dsh-perf-mini-fill {
        height: 100%;
        border-radius: 999px;
      }
      .dsh-perf-subval {
        font-size: 11.5px;
        color: var(--dsw-alias-label-secondary);
        margin-top: 1px;
      }

      /* Latency & Percentiles Panel */
      .dsh-perf-perf-grid {
        display: grid;
        grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.15fr);
      }
      .dsh-perf-perf-metrics {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
        padding: 14px 16px;
        border-right: 1px solid var(--dsw-alias-border-l1);
      }
      .dsh-perf-metric {
        padding: 11px 13px;
        border-radius: var(--perf-radius-md);
        border: 1px solid var(--dsw-alias-border-l1);
        background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 45%, var(--dsw-alias-bg-layer-1));
      }
      .dsh-perf-metric-valrow {
        display: flex;
        align-items: baseline;
        flex-wrap: wrap;
        gap: 7px;
        margin-top: 5px;
      }
      .dsh-perf-metric-value {
        font-size: 21px;
        line-height: 26px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        overflow-wrap: anywhere;
      }
      .dsh-perf-metric-sub {
        margin-top: 2px;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
      }
      .dsh-perf-metric-compare {
        margin-top: 4px;
        color: var(--dsw-alias-label-secondary);
        font-size: 11.5px;
        font-variant-numeric: tabular-nums;
      }
      .dsh-perf-perf-dist { padding: 12px 16px; min-width: 0; overflow-x: auto; }
      .dsh-perf-range-track {
        display: flex;
        align-items: stretch;
        gap: 1.5px;
        width: 108px;
        height: 8px;
        border-radius: 999px;
        background: var(--dsw-alias-bg-layer-2);
        overflow: hidden;
        margin-left: auto;
        cursor: help;
      }
      .dsh-perf-range-seg {
        height: 100%;
        min-width: 2px;
        transition: opacity 0.12s ease;
      }
      .dsh-perf-range-track:hover .dsh-perf-range-seg {
        opacity: 0.92;
      }
      .dsh-perf-dist-legend {
        display: flex;
        flex-wrap: wrap;
        justify-content: flex-end;
        align-items: center;
        gap: 12px;
        margin-top: 8px;
        font-size: 11.5px;
        color: var(--dsw-alias-label-secondary);
      }
      .dsh-perf-dist-legend-item {
        display: inline-flex;
        align-items: center;
        gap: 5px;
      }
      .dsh-perf-sample {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
        padding: 10px 16px;
        border-top: 1px solid var(--dsw-alias-border-l1);
        background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 45%, var(--dsw-alias-bg-layer-1));
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
      }
      .dsh-perf-sample-label {
        color: var(--dsw-alias-label-primary);
        font-weight: 600;
        margin-right: 2px;
      }
      .dsh-perf-sample-pill {
        display: inline-flex;
        align-items: center;
        padding: 1px 8px;
        border-radius: 999px;
        background: var(--dsw-alias-bg-layer-1);
        border: 1px solid var(--dsw-alias-border-l1);
        font-variant-numeric: tabular-nums;
      }
      .dsh-perf-detail-sample {
        margin: 0 0 14px;
        border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        border-radius: var(--perf-radius-md);
        box-shadow: var(--perf-card-shadow);
        padding: 10px 14px;
      }

      /* Tables */
      .dsh-perf-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 13px;
      }
      .dsh-perf-table th {
        padding: 8px 10px;
        border-bottom: 1px solid var(--dsw-alias-border-l1);
        color: var(--dsw-alias-label-secondary);
        font-weight: 500;
        font-size: 12px;
        text-align: left;
        white-space: nowrap;
        background: transparent;
      }
      .dsh-perf-table td {
        padding: 9px 10px;
        border-bottom: 1px solid var(--dsw-alias-border-l1);
        vertical-align: middle;
      }
      .dsh-perf-table tbody tr:last-child td { border-bottom: 0; }
      .dsh-perf-dist-table th:first-child, .dsh-perf-dist-table td:first-child {
        text-align: left;
        padding-left: 0;
        color: var(--dsw-alias-label-primary);
        font-weight: 500;
      }
      .dsh-perf-dist-table th:last-child, .dsh-perf-dist-table td:last-child { padding-right: 0; }
      .dsh-perf-num {
        text-align: right !important;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .dsh-perf-table-card {
        border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        border-radius: var(--perf-radius-lg);
        background: var(--dsw-alias-bg-layer-1);
        box-shadow: var(--perf-card-shadow);
        overflow: hidden;
      }
      .dsh-perf-table-scroll { overflow-x: auto; }
      .dsh-perf-table-card .dsh-perf-table th {
        background: var(--dsw-alias-bg-layer-2);
      }
      .dsh-perf-table-card .dsh-perf-table tbody tr:hover td,
      .dsh-perf-analysis-card .dsh-perf-table tbody tr:hover td {
        background: var(--dsw-alias-bg-layer-2);
      }
      .dsh-perf-table-card .dsh-perf-table th:first-child,
      .dsh-perf-table-card .dsh-perf-table td:first-child,
      .dsh-perf-analysis-card .dsh-perf-model-table th:first-child,
      .dsh-perf-analysis-card .dsh-perf-model-table td:first-child { padding-left: 16px; }
      .dsh-perf-table-card .dsh-perf-table th:last-child,
      .dsh-perf-table-card .dsh-perf-table td:last-child,
      .dsh-perf-analysis-card .dsh-perf-model-table th:last-child,
      .dsh-perf-analysis-card .dsh-perf-model-table td:last-child { padding-right: 16px; }
      .dsh-perf-model-table { min-width: 960px; }
      .dsh-perf-session-table { min-width: 980px; }
      .dsh-perf-turn-table { min-width: 1240px; }

      /* Pagination Footer */
      .dsh-perf-pagination {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 10px 14px;
        padding: 10px 16px;
        border-top: 1px solid var(--dsw-alias-border-l1);
        background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 40%, var(--dsw-alias-bg-layer-1));
        font-size: 12.5px;
        color: var(--dsw-alias-label-secondary);
      }
      .dsh-perf-page-controls {
        display: inline-flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
      }
      .dsh-perf-page-select {
        border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-primary);
        border-radius: var(--perf-radius-sm);
        padding: 3px 8px;
        font: inherit;
        font-size: 12px;
        line-height: 18px;
      }
      .dsh-perf-page-btn {
        border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-primary);
        border-radius: var(--perf-radius-sm);
        min-width: 28px;
        height: 26px;
        padding: 0 8px;
        font: inherit;
        font-size: 12px;
        line-height: 24px;
        cursor: pointer;
        font-variant-numeric: tabular-nums;
      }
      .dsh-perf-page-btn:hover:not(:disabled) {
        border-color: var(--perf-accent);
        color: var(--perf-accent);
      }
      .dsh-perf-page-btn[aria-current='page'] {
        border-color: var(--perf-accent);
        background: var(--perf-accent);
        color: var(--dsw-alias-label-primary-foreground, #FFFFFF);
        font-weight: 600;
      }
      .dsh-perf-page-btn:disabled {
        opacity: 0.45;
        cursor: default;
      }
      .dsh-perf-page-ellipsis {
        padding: 0 4px;
        color: var(--dsw-alias-label-secondary);
      }

      /* Sessions section */
      .dsh-perf-section-head {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 12px;
        margin: 16px 0 8px;
      }
      .dsh-perf-section-count {
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
      }
      .dsh-perf-sessions-tools {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        margin-bottom: 10px;
      }
      .dsh-perf-search, .dsh-perf-select {
        border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-primary);
        border-radius: var(--perf-radius-md);
        padding: 6px 11px;
        font: inherit;
        font-size: 13px;
        line-height: 20px;
        box-shadow: var(--perf-card-shadow);
      }
      .dsh-perf-search { flex: 1 1 240px; max-width: 380px; min-width: 0; }
      .dsh-perf-search::placeholder { color: var(--dsw-alias-label-secondary); }
      .dsh-perf-select { flex: none; max-width: 240px; }
      .dsh-perf-toggle-chip {
        border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-secondary);
        border-radius: var(--perf-radius-md);
        padding: 6px 11px;
        font: inherit;
        font-size: 12.5px;
        line-height: 20px;
        cursor: pointer;
        white-space: nowrap;
      }
      .dsh-perf-toggle-chip[aria-pressed='true'] {
        border-color: var(--perf-accent);
        background: color-mix(in srgb, var(--perf-accent) 10%, var(--dsw-alias-bg-layer-1));
        color: var(--dsw-alias-label-primary);
        font-weight: 500;
      }
      .dsh-perf-session-row { cursor: pointer; }
      .dsh-perf-session-link {
        display: block;
        max-width: 360px;
        border: 0;
        background: transparent;
        color: var(--dsw-alias-label-primary);
        padding: 0;
        font: inherit;
        font-weight: 500;
        text-align: left;
        line-height: 1.4;
        cursor: pointer;
        overflow-wrap: anywhere;
      }
      .dsh-perf-session-row:hover .dsh-perf-session-link,
      .dsh-perf-session-link:hover { color: var(--perf-accent); }
      .dsh-perf-session-sub {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 4px 6px;
        margin-top: 3px;
        color: var(--dsw-alias-label-secondary);
        font-size: 11.5px;
      }
      .dsh-perf-session-sub:empty { display: none; }
      .dsh-perf-session-path {
        max-width: 240px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .dsh-perf-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 0 6px;
        border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        border-radius: 999px;
        color: var(--dsw-alias-label-secondary);
        font-size: 11px;
        line-height: 18px;
        white-space: nowrap;
      }
      .dsh-perf-badge-running {
        border-color: var(--perf-accent);
        color: var(--perf-accent);
        background: color-mix(in srgb, var(--perf-accent) 8%, transparent);
      }
      .dsh-perf-pulse {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: currentColor;
        animation: dsh-perf-pulse 1.6s ease-in-out infinite;
      }
      @keyframes dsh-perf-pulse {
        0%, 100% { opacity: 1; }
        50% { opacity: 0.35; }
      }
      .dsh-perf-pill {
        display: inline-flex;
        align-items: center;
        padding: 0 8px;
        border: 1px solid color-mix(in srgb, currentColor 45%, transparent);
        background: color-mix(in srgb, currentColor 8%, transparent);
        border-radius: 999px;
        font-size: 11px;
        line-height: 19px;
        white-space: nowrap;
      }
      .dsh-perf-pill--running { color: var(--perf-accent); }
      .dsh-perf-pill--success { color: var(--dsw-alias-state-success-primary); }
      .dsh-perf-pill--warn { color: var(--dsw-alias-state-warn-primary); }
      .dsh-perf-pill--error { color: var(--dsw-alias-state-error-primary); }
      .dsh-perf-pill--neutral { color: var(--dsw-alias-label-secondary); }
      .dsh-perf-chevron-cell {
        color: var(--dsw-alias-label-secondary);
        font-size: 16px;
        line-height: 1;
        width: 28px;
      }
      .dsh-perf-session-row:hover .dsh-perf-chevron-cell {
        color: var(--perf-accent);
      }

      /* Floating Tooltip */
      .dsh-perf-tooltip {
        position: fixed;
        z-index: 9999;
        pointer-events: none;
        max-width: min(320px, calc(100vw - 24px));
        padding: 7px 10px;
        border-radius: var(--perf-radius-sm);
        background: var(--dsw-alias-bg-layer-1);
        border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        box-shadow: var(--dsw-shadow-lv2, 0 8px 24px rgba(15, 23, 42, 0.16));
        color: var(--dsw-alias-label-primary);
        font-size: 12px;
        line-height: 1.45;
        font-variant-numeric: tabular-nums;
      }
      .dsh-perf-tooltip-line + .dsh-perf-tooltip-line {
        margin-top: 2px;
        color: var(--dsw-alias-label-secondary);
      }

      /* States & Errors */
      .dsh-perf-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        padding: 40px 24px;
        border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        border-radius: var(--perf-radius-lg);
        background: var(--dsw-alias-bg-layer-1);
        box-shadow: var(--perf-card-shadow);
        color: var(--dsw-alias-label-secondary);
        text-align: center;
      }
      .dsh-perf-state-title {
        color: var(--dsw-alias-label-primary);
        font-size: 15px;
        font-weight: 500;
      }
      .dsh-perf-state-body { font-size: 13px; overflow-wrap: anywhere; }
      .dsh-perf-state-error .dsh-perf-state-title { color: var(--dsw-alias-state-error-primary); }
      .dsh-perf-state .dsh-perf-secondary { margin-top: 8px; }
      .dsh-perf-inline-error {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 12px;
        padding: 9px 14px;
        border: 1px solid var(--dsw-alias-state-error-primary);
        border-radius: var(--perf-radius-md);
        color: var(--dsw-alias-state-error-primary);
        font-size: 12.5px;
      }
      .dsh-perf-note {
        margin: 20px 0 0;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
      }

      /* Detail View */
      .dsh-perf-detail-models-head {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-top: 8px;
      }
      .dsh-perf-detail-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 10px;
        margin: 16px 0 10px;
      }
      .dsh-perf-detail-kpis {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 10px;
        margin-bottom: 12px;
      }
      .dsh-perf-kpi-tile { padding: 12px 14px; min-width: 0; }
      .dsh-perf-kpi-label {
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
      }
      .dsh-perf-kpi-value {
        margin-top: 4px;
        font-size: 20px;
        line-height: 26px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        overflow-wrap: anywhere;
      }
      .dsh-perf-detail-split {
        margin-bottom: 12px;
        padding: 12px 16px;
      }
      .dsh-perf-expand {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 24px;
        height: 24px;
        padding: 0;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--dsw-alias-label-secondary);
        cursor: pointer;
      }
      .dsh-perf-expand:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
      .dsh-perf-expand svg { transition: transform 120ms ease; }
      .dsh-perf-prompt {
        display: block;
        max-width: 250px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .dsh-perf-turn-open td { background: var(--dsw-alias-bg-layer-2); }
      .dsh-perf-steps-panel { padding: 6px 0 8px; }
      .dsh-perf-steps-caption {
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        margin: 2px 0 6px;
      }
      .dsh-perf-subtable-scroll { overflow-x: auto; }
      .dsh-perf-subtable { min-width: 1080px; }
      .dsh-perf-subtable th, .dsh-perf-subtable td { padding: 6px 8px; font-size: 12px; }
      .dsh-perf-empty-cell { color: var(--dsw-alias-label-secondary); }
      .dsh-perf-view-button {
        border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-primary);
        border-radius: 6px;
        padding: 3px 10px;
        font: inherit;
        font-size: 12px;
        cursor: pointer;
        white-space: nowrap;
      }
      .dsh-perf-view-button:hover {
        border-color: var(--perf-accent);
        color: var(--perf-accent);
      }
      .dsh-perf-page button:focus-visible,
      .dsh-perf-page input:focus-visible,
      .dsh-perf-page select:focus-visible,
      .dsh-perf-page .dsh-perf-hint:focus-visible,
      .dsh-perf-page [data-tip='true']:focus-visible {
        outline: 2px solid var(--perf-accent);
        outline-offset: 2px;
      }

      @media (max-width: 1120px) {
        .dsh-perf-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .dsh-perf-viz-row { grid-template-columns: 1fr; }
        .dsh-perf-perf-grid { grid-template-columns: 1fr; }
        .dsh-perf-perf-metrics {
          border-right: 0;
          border-bottom: 1px solid var(--dsw-alias-border-l1);
        }
        .dsh-perf-detail-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      }
      @media (max-width: 720px) {
        .dsh-perf-content { padding-inline: 16px; }
        .dsh-perf-heading { padding-top: 16px; }
        [data-platform='darwin'] .dsh-perf-heading {
          padding-top: calc(16px + var(--dsh-frame-top-clearance, 0px));
        }
        .dsh-perf-kpis { grid-template-columns: 1fr; }
        .dsh-perf-perf-metrics { grid-template-columns: 1fr; padding: 12px; }
        .dsh-perf-perf-dist { padding: 12px; }
        .dsh-perf-comp-top { flex-direction: column; align-items: flex-start; }
        .dsh-perf-split-legend { grid-template-columns: 1fr; }
      }
      @media (prefers-reduced-motion: reduce) {
        .dsh-perf-progress::after { animation: none; width: 100%; transform: none; }
        .dsh-perf-expand svg { transition: none; }
        .dsh-perf-pulse { animation: none; }
      }
    `;

    const TooltipContext = createContext(null);

    function TooltipLayer({ tooltip }) {
      const ref = useRef(null);
      const [coords, setCoords] = useState(null);

      useLayoutEffect(() => {
        if (!tooltip || !ref.current) {
          setCoords(null);
          return;
        }
        const el = ref.current;
        const box = el.getBoundingClientRect();
        const pad = 12;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        let left = tooltip.cx - box.width / 2;
        left = Math.max(pad, Math.min(vw - box.width - pad, left));
        let top = tooltip.top - box.height - 8;
        if (top < pad) {
          top = Math.min(vh - box.height - pad, tooltip.bottom + 8);
        }
        setCoords({ left, top });
      }, [tooltip]);

      if (!tooltip || !Array.isArray(tooltip.lines) || tooltip.lines.length === 0) return null;
      const style = coords
        ? { left: `${coords.left}px`, top: `${coords.top}px`, visibility: 'visible' }
        : { left: `${tooltip.cx}px`, top: `${tooltip.top}px`, visibility: 'hidden' };

      return h('div', {
        ref,
        className: 'dsh-perf-tooltip',
        role: 'tooltip',
        style,
      }, tooltip.lines.map((line, index) => h('div', { key: index, className: 'dsh-perf-tooltip-line' }, line)));
    }

    function tipProps(tipCtx, content) {
      if (!tipCtx || !content) return {};
      const lines = Array.isArray(content) ? content.filter(Boolean) : [content];
      if (lines.length === 0) return {};
      const show = (event) => {
        const rect = event.currentTarget?.getBoundingClientRect?.();
        if (rect) tipCtx.show(rect, lines);
      };
      return {
        'data-tip': 'true',
        onMouseEnter: show,
        onMouseLeave: tipCtx.hide,
        onFocus: show,
        onBlur: tipCtx.hide,
      };
    }

    function translate(t, key) {
      const text = t(key);
      return text === key ? undefined : text;
    }

    function turnStatusLabel(t, status) {
      return translate(t, `turn.status.${status}`) ?? t('turn.status.unknown');
    }

    function turnStatusTone(status) {
      if (status === 'running') return 'running';
      if (status === 'completed') return 'success';
      if (status === 'max-tokens' || status === 'aborted' || status === 'blocked' || status === 'forked') return 'warn';
      if (status === 'error' || status === 'interrupted') return 'error';
      return 'neutral';
    }

    function stepStatusLabel(t, status) {
      return translate(t, `step.status.${status}`) ?? status;
    }

    function stepStatusTone(status) {
      if (status === 'ok') return 'success';
      if (status === 'interrupted') return 'warn';
      return 'error';
    }

    function cacheTone(rate) {
      if (rate === null || rate === undefined || !Number.isFinite(rate)) return 'neutral';
      if (rate >= 0.8) return 'brand';
      if (rate >= 0.5) return 'sky';
      return 'neutral';
    }

    function cacheColorVar(rate) {
      const tone = cacheTone(rate);
      if (tone === 'brand') return 'var(--perf-accent, #3B82F6)';
      if (tone === 'sky') return '#0EA5E9';
      return 'var(--dsw-alias-label-secondary)';
    }

    function hashString(text) {
      let hash = 2166136261;
      for (let index = 0; index < text.length; index += 1) {
        hash ^= text.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
      }
      return hash >>> 0;
    }

    function createColorMap(models) {
      const map = new Map();
      if (!Array.isArray(models)) return map;
      models.forEach((item, index) => {
        if (item && typeof item.key === 'string') {
          map.set(item.key, MODEL_COLORS[index % MODEL_COLORS.length]);
        }
      });
      return map;
    }

    function colorForModel(key, colorMap) {
      if (colorMap && colorMap.has(key)) return colorMap.get(key);
      if (!key) return MODEL_COLORS[MODEL_COLORS.length - 1];
      return MODEL_COLORS[hashString(key) % MODEL_COLORS.length];
    }

    function modelLabel(t, model) {
      return model && String(model).trim() !== '' ? String(model) : t('common.unknownModel');
    }

    function pathBasename(dir) {
      if (!dir) return '';
      const trimmed = String(dir).replace(/[\\/]+$/, '');
      if (trimmed === '') return dir;
      const parts = trimmed.split(/[\\/]/);
      return parts[parts.length - 1] || trimmed;
    }

    function formatNumber(value) {
      if (value === null || value === undefined || !Number.isFinite(value)) return '—';
      return new Intl.NumberFormat().format(value);
    }

    function formatTokens(value) {
      if (value === null || value === undefined || !Number.isFinite(value)) return '—';
      const absolute = Math.max(0, value);
      if (absolute >= 1e9) return `${(absolute / 1e9).toFixed(2)}B`;
      if (absolute >= 1e6) return `${(absolute / 1e6).toFixed(1)}M`;
      if (absolute >= 1e3) return `${(absolute / 1e3).toFixed(1)}K`;
      return String(Math.round(absolute));
    }

    function formatMs(value) {
      if (value === null || value === undefined || !Number.isFinite(value)) return '—';
      const ms = Math.max(0, value);
      if (ms < 100) return `${ms.toFixed(1)} ms`;
      if (ms < 1000) return `${Math.round(ms)} ms`;
      if (ms < 60000) return `${(ms / 1000).toFixed(2)} s`;
      return `${(ms / 60000).toFixed(1)} min`;
    }

    function formatSpeedValue(value) {
      if (value === null || value === undefined || !Number.isFinite(value)) return '—';
      return value >= 100 ? String(Math.round(value)) : value.toFixed(1);
    }

    function formatSpeedWithUnit(t, value) {
      if (value === null || value === undefined || !Number.isFinite(value)) return '—';
      return `${formatSpeedValue(value)} ${t('perf.row.speed')}`;
    }

    function formatPercent(ratio) {
      if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return '—';
      return `${(ratio * 100).toFixed(1)}%`;
    }

    function formatLocalTime(ms) {
      if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—';
      const date = new Date(ms);
      const pad = (n) => String(n).padStart(2, '0');
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }

    function readStoredRange() {
      try {
        const stored = window.localStorage.getItem(RANGE_STORAGE_KEY);
        if (RANGES.includes(stored)) return stored;
      } catch {
        // Storage is optional.
      }
      return 'today';
    }

    function rangeWindow(range) {
      const now = Date.now();
      if (range === 'all') return { from: null, to: null, compareFrom: null, compareTo: null };
      const start = new Date(now);
      start.setHours(0, 0, 0, 0);
      if (range === '7d') start.setDate(start.getDate() - 6);
      if (range === '30d') start.setDate(start.getDate() - 29);
      const from = start.getTime();
      const elapsed = Math.max(1, now - from);
      const prevStart = new Date(start);
      if (range === 'today') prevStart.setDate(prevStart.getDate() - 1);
      else if (range === '7d') prevStart.setDate(prevStart.getDate() - 7);
      else prevStart.setDate(prevStart.getDate() - 30);
      const compareFrom = prevStart.getTime();
      return { from, to: now, compareFrom, compareTo: compareFrom + elapsed };
    }

    function computeClientDelta(current, previous) {
      if (!Number.isFinite(current) || !Number.isFinite(previous)) {
        return {
          current: Number.isFinite(current) ? current : null,
          previous: Number.isFinite(previous) ? previous : null,
          diff: null,
          pct: null,
          direction: 'none',
        };
      }
      const diff = current - previous;
      const pct = previous > 0 ? diff / previous : null;
      const direction = Math.abs(diff) < 1e-9 ? 'flat' : diff > 0 ? 'up' : 'down';
      return { current, previous, diff, pct, direction };
    }

    function buildClientComparison(currentOverview, prevOverview, compareWindow) {
      const curCards = currentOverview?.cards || {};
      const prevCards = prevOverview?.cards || {};
      const curLat = currentOverview?.latency || {};
      const prevLat = prevOverview?.latency || {};
      const prevSummary = prevOverview?.summary || {};
      const numOrNull = (v) => (Number.isFinite(v) ? v : null);
      const cards = {
        totalTokens: numOrNull(prevCards.totalTokens),
        promptTokens: numOrNull(prevCards.promptTokens),
        outputTokens: numOrNull(prevCards.outputTokens),
        cacheReadTokens: numOrNull(prevCards.cacheReadTokens),
        requests: numOrNull(prevCards.requests),
        cacheHitRate: numOrNull(prevCards.cacheHitRate),
        avgIsl: numOrNull(prevCards.avgIsl),
        avgOsl: numOrNull(prevCards.avgOsl),
        sessions: numOrNull(prevCards.sessions ?? prevSummary.sessionCount),
        turns: numOrNull(prevCards.turns ?? prevSummary.turnCount),
      };
      const latency = {
        avgTtftMs: numOrNull(prevLat.avgTtftMs),
        avgTpotMs: numOrNull(prevLat.avgTpotMs),
        avgSpeedTps: numOrNull(prevLat.avgSpeedTps),
        avgE2eMs: numOrNull(prevLat.avgE2eMs),
        avgModelMs: numOrNull(prevLat.avgModelMs),
      };
      return {
        window: { from: compareWindow.from, to: compareWindow.to },
        cards,
        latency,
        deltas: {
          totalTokens: computeClientDelta(curCards.totalTokens, cards.totalTokens),
          requests: computeClientDelta(curCards.requests, cards.requests),
          cacheHitRate: computeClientDelta(curCards.cacheHitRate, cards.cacheHitRate),
          avgIsl: computeClientDelta(curCards.avgIsl, cards.avgIsl),
          avgOsl: computeClientDelta(curCards.avgOsl, cards.avgOsl),
          avgTtftMs: computeClientDelta(curLat.avgTtftMs, latency.avgTtftMs),
          avgTpotMs: computeClientDelta(curLat.avgTpotMs, latency.avgTpotMs),
          avgSpeedTps: computeClientDelta(curLat.avgSpeedTps, latency.avgSpeedTps),
          avgE2eMs: computeClientDelta(curLat.avgE2eMs, latency.avgE2eMs),
        },
      };
    }

    async function requestJson(path, body, signal) {
      let response;
      try {
        response = await fetch(path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal,
        });
      } catch (error) {
        if (signal?.aborted) throw error;
        throw new Error('Network request failed');
      }
      const text = await response.text();
      let payload = null;
      if (text !== '') {
        try {
          payload = JSON.parse(text);
        } catch {
          payload = null;
        }
      }
      if (!response.ok || payload === null || payload.ok !== true) {
        const message = payload?.error?.message || payload?.message || `HTTP ${response.status}`;
        const error = new Error(message);
        if (payload?.error?.code !== undefined) error.code = payload.error.code;
        throw error;
      }
      return payload.value;
    }

    function sampleParts(t, sample, includeSkipped) {
      const parts = [
        t('perf.sample.requests', { count: formatNumber(sample.completedRequests) }),
        t('perf.sample.ttft', { count: formatNumber(sample.ttftCovered) }),
        t('perf.sample.usage', { percent: formatPercent(sample.usageCoverage) }),
        t('perf.sample.tpot', { percent: formatPercent(sample.tpotCoverage) }),
        t('perf.sample.retries', { count: formatNumber(sample.retries) }),
        t('perf.sample.incomplete', { count: formatNumber((sample.interruptedSteps ?? 0) + (sample.unfinishedSteps ?? 0)) }),
        t('perf.sample.turns', { count: formatNumber(sample.completedTurns ?? 0) }),
      ];
      if ((sample.otherEndedTurns ?? 0) > 0) {
        parts.push(t('perf.sample.otherEnded', { count: formatNumber(sample.otherEndedTurns) }));
      }
      if ((sample.runningTurns ?? 0) > 0) {
        parts.push(t('perf.sample.running', { count: formatNumber(sample.runningTurns) }));
      }
      if (includeSkipped && (sample.sessionsSkipped ?? 0) > 0) {
        parts.push(t('perf.sample.skipped', { count: formatNumber(sample.sessionsSkipped) }));
      }
      return parts;
    }

    function detailSample(summary) {
      return {
        completedRequests: summary.requests,
        ttftCovered: summary.samples?.ttft ?? 0,
        tpotCovered: summary.samples?.tpot ?? 0,
        usageCoverage: summary.usageCoverage ?? (summary.requests > 0 ? (summary.usageRequests ?? 0) / summary.requests : null),
        tpotCoverage: summary.tpotCoverage ?? (summary.usageRequests > 0 ? (summary.samples?.tpot ?? 0) / summary.usageRequests : null),
        retries: summary.retries,
        interruptedSteps: summary.interruptedSteps,
        unfinishedSteps: summary.unfinishedSteps,
        completedTurns: summary.completedTurns,
        otherEndedTurns: summary.otherEndedTurns,
        runningTurns: summary.runningTurns,
        sessionsSkipped: 0,
      };
    }

    function Hint({ text }) {
      const tipCtx = useContext(TooltipContext);
      if (!text) return null;
      return h('span', {
        className: 'dsh-perf-hint',
        'aria-label': text,
        tabIndex: 0,
        ...tipProps(tipCtx, text),
      }, 'i');
    }

    function PerfIcon({ size = 18 }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': true,
      },
      h('path', { d: 'M4 17a8 8 0 1 1 16 0', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }),
      h('path', { d: 'M12 14l4.2-4.6', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }),
      h('circle', { cx: 12, cy: 14, r: 1.4, fill: 'currentColor' }));
    }

    function KpiGlyph({ kind }) {
      const common = { width: 15, height: 15, viewBox: '0 0 20 20', fill: 'none', 'aria-hidden': true };
      if (kind === 'tokens') {
        return h('svg', common,
          h('rect', { x: 3, y: 4, width: 14, height: 4, rx: 1.5, stroke: 'currentColor', strokeWidth: 1.5 }),
          h('rect', { x: 3, y: 12, width: 14, height: 4, rx: 1.5, stroke: 'currentColor', strokeWidth: 1.5 }));
      }
      if (kind === 'requests') {
        return h('svg', common,
          h('path', { d: 'M4 10h3l2-5 2.5 10L14 10h2', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }));
      }
      if (kind === 'cache') {
        return h('svg', common,
          h('path', { d: 'M11 2.5L5.5 10.5H10l-1 7 5.5-8H10l1-7z', stroke: 'currentColor', strokeWidth: 1.5, strokeLinejoin: 'round' }));
      }
      return h('svg', common,
        h('path', { d: 'M4 6h12M4 10h8M4 14h10', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' }));
    }

    function Chevron({ open }) {
      return h('svg', {
        width: 14,
        height: 14,
        viewBox: '0 0 16 16',
        fill: 'none',
        'aria-hidden': true,
        style: { transform: open ? 'rotate(90deg)' : 'rotate(0deg)' },
      },
      h('path', {
        d: 'M6 3.5L10.5 8 6 12.5',
        stroke: 'currentColor',
        strokeWidth: 1.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }));
    }

    function LoadingState({ label }) {
      return h('div', { className: 'dsh-perf-state', role: 'status', 'aria-live': 'polite' },
        h('div', { className: 'dsh-perf-state-title' }, label));
    }

    function ErrorState({ t, error, onRetry }) {
      const message = error && error.message ? String(error.message) : '';
      return h('div', { className: 'dsh-perf-state dsh-perf-state-error', role: 'alert' },
        h('div', { className: 'dsh-perf-state-title' }, t('error.title')),
        message !== '' ? h('div', { className: 'dsh-perf-state-body' }, message) : null,
        h('button', { className: 'dsh-perf-secondary', type: 'button', onClick: onRetry }, t('error.retry')));
    }

    function EmptyState({ t }) {
      return h('div', { className: 'dsh-perf-state' },
        h('div', { className: 'dsh-perf-state-title' }, t('empty.title')),
        h('div', { className: 'dsh-perf-state-body' }, t('empty.body')));
    }

    function ModelChip({ t, model, provider, modelKey, colorMap, extraCount, tipLines, onClick, active }) {
      const tipCtx = useContext(TooltipContext);
      const color = colorForModel(modelKey, colorMap);
      const label = modelLabel(t, model);
      const fallbackLines = provider ? [`${label} (${provider})`] : [label];
      const cls = [
        'dsh-perf-model-chip',
        onClick ? 'dsh-perf-model-chip--btn' : '',
        active ? 'dsh-perf-model-chip--active' : '',
      ].filter(Boolean).join(' ');
      return h(onClick ? 'button' : 'span', {
        type: onClick ? 'button' : undefined,
        className: cls,
        onClick,
        ...tipProps(tipCtx, tipLines || fallbackLines),
      },
      h('span', { className: 'dsh-perf-dot', style: { backgroundColor: color } }),
      h('span', { className: 'dsh-perf-model-name' }, label),
      extraCount > 0 ? h('span', { className: 'dsh-perf-provider-tag' }, `+${extraCount}`) : null);
    }

    function formatDeltaPct(delta) {
      if (!delta || delta.pct === null || delta.pct === undefined || !Number.isFinite(delta.pct)) return null;
      const absPct = Math.abs(delta.pct * 100);
      const text = absPct >= 100 ? String(Math.round(absPct)) : absPct.toFixed(1);
      if (delta.direction === 'up') return `↑ ${text}%`;
      if (delta.direction === 'down') return `↓ ${text}%`;
      return `${text}%`;
    }

    function deltaTone(delta, polarity) {
      if (!delta || delta.direction === 'flat' || delta.direction === 'none' || polarity === 'neutral') {
        return 'neutral';
      }
      if (polarity === 'higher-better') {
        return delta.direction === 'up' ? 'good' : 'bad';
      }
      if (polarity === 'lower-better') {
        return delta.direction === 'down' ? 'good' : 'bad';
      }
      return 'neutral';
    }

    function DeltaTag({ delta, polarity = 'neutral', tip }) {
      const tipCtx = useContext(TooltipContext);
      const text = formatDeltaPct(delta);
      if (!text) return null;
      const tone = deltaTone(delta, polarity);
      return h('span', {
        className: `dsh-perf-delta dsh-perf-delta--${tone}`,
        tabIndex: tip ? 0 : undefined,
        ...tipProps(tipCtx, tip),
      }, text);
    }

    function StatCard({
      title,
      hint,
      iconKind,
      iconTone,
      value,
      valueTone,
      delta,
      deltaPolarity,
      deltaTip,
      badge,
      badgeTip,
      barSegments,
      sub,
      compareLabel,
      compareValue,
    }) {
      const tipCtx = useContext(TooltipContext);
      const lines = sub === undefined || sub === null ? [] : Array.isArray(sub) ? sub : [sub];
      const totalSeg = Array.isArray(barSegments)
        ? barSegments.reduce((sum, seg) => sum + Math.max(0, seg.value || 0), 0)
        : 0;
      const hasCompare = Boolean(compareLabel);
      return h('div', { className: 'dsh-perf-card dsh-perf-stat' },
        h('div', { className: 'dsh-perf-stat-head' },
          h('div', { className: 'dsh-perf-stat-label' }, title, h(Hint, { text: hint })),
          h('span', { className: `dsh-perf-icon-chip dsh-perf-icon-chip--${iconTone || 'brand'}` },
            h(KpiGlyph, { kind: iconKind }))),
        h('div', { className: 'dsh-perf-stat-value-row' },
          h('div', { className: 'dsh-perf-stat-main' },
            h('div', { className: `dsh-perf-stat-value ${valueTone ? `dsh-perf-tone--${valueTone}` : ''}` }, value),
            h(DeltaTag, { delta, polarity: deltaPolarity, tip: deltaTip })),
          badge
            ? h('span', {
              className: 'dsh-perf-cov-pill',
              tabIndex: badgeTip ? 0 : undefined,
              ...tipProps(tipCtx, badgeTip),
            }, badge)
            : null),
        Array.isArray(barSegments)
          ? h('div', { className: 'dsh-perf-stat-bar' },
            totalSeg > 0
              ? barSegments.filter((seg) => (seg.value || 0) > 0).map((seg, index) => h('div', {
                key: index,
                className: 'dsh-perf-stat-bar-seg',
                style: {
                  width: `${(seg.value / totalSeg) * 100}%`,
                  backgroundColor: seg.color,
                },
                ...tipProps(tipCtx, seg.tip),
              }))
              : null)
          : null,
        lines.length > 0
          ? h('div', { className: hasCompare ? 'dsh-perf-stat-subwrap' : undefined },
            lines.map((line, index) => h('div', { className: 'dsh-perf-stat-sub', key: index }, line)))
          : null,
        hasCompare
          ? h('div', { className: 'dsh-perf-stat-compare' },
            h('span', null, compareLabel),
            h('span', null, compareValue ?? '—'))
          : null);
    }

    function renderModelOptions(t, models, activeModelKey, includeCount) {
      const list = Array.isArray(models) ? models : [];
      const hasActive = activeModelKey && !list.some((item) => item.key === activeModelKey);
      return [
        h('option', { key: '', value: '' }, t('filter.model.all')),
        ...list.map((item) => h('option', { key: item.key, value: item.key },
          includeCount
            ? `${modelLabel(t, item.model)}${item.provider ? ` · ${item.provider}` : ''} (${formatNumber(item.requests)})`
            : modelLabel(t, item.model))),
        hasActive
          ? h('option', { key: activeModelKey, value: activeModelKey },
            modelLabel(t, activeModelKey.split('::')[1] || activeModelKey))
          : null,
      ];
    }

    function RangeControls({ t, range, onChange, onRefresh, loading, models, modelKey, onModelChange, showModelFilter }) {
      return h(React.Fragment, null,
        showModelFilter
          ? h('select', {
            className: 'dsh-perf-select',
            value: modelKey || '',
            'aria-label': t('filter.model.label'),
            onChange: (event) => onModelChange(event.target.value || null),
          }, renderModelOptions(t, models, modelKey, true))
          : null,
        h('div', { className: 'dsh-perf-seg', role: 'group', 'aria-label': t('range.label') },
          RANGES.map((id) => h('button', {
            key: id,
            type: 'button',
            'aria-pressed': range === id,
            onClick: () => onChange(id),
          }, t(`range.${id}`)))),
        h('button', {
          className: 'dsh-perf-secondary',
          type: 'button',
          disabled: loading,
          onClick: onRefresh,
        }, t('common.refresh')));
    }

    function MetricBlock({ title, hint, value, unit, delta, deltaPolarity, deltaTip, compareLabel, compareValue }) {
      return h('div', { className: 'dsh-perf-metric' },
        h('div', { className: 'dsh-perf-metric-label' }, title, h(Hint, { text: hint })),
        h('div', { className: 'dsh-perf-metric-valrow' },
          h('div', { className: 'dsh-perf-metric-value' }, value),
          h(DeltaTag, { delta, polarity: deltaPolarity, tip: deltaTip })),
        h('div', { className: 'dsh-perf-metric-sub' }, unit),
        compareLabel
          ? h('div', { className: 'dsh-perf-metric-compare' }, `${compareLabel} ${compareValue ?? '—'}`)
          : null);
    }

    function SampleLine({ t, sample, includeSkipped, className }) {
      const tipCtx = useContext(TooltipContext);
      return h('div', {
        className: className === undefined ? 'dsh-perf-sample' : `dsh-perf-sample ${className}`,
      },
      h('span', {
        className: 'dsh-perf-sample-label',
        tabIndex: 0,
        ...tipProps(tipCtx, [t('hint.samples'), t('hint.rangeNote')]),
      }, t('perf.samples')),
      sampleParts(t, sample, includeSkipped).map((part, index) => h('span', {
        key: index,
        className: 'dsh-perf-sample-pill',
      }, part)));
    }

    function ExecutionTimeSplit({ t, composition, title }) {
      const tipCtx = useContext(TooltipContext);
      const prefill = Math.max(0, composition?.totalPrefillMs ?? 0);
      const decode = Math.max(0, composition?.totalDecodeMs ?? 0);
      const tool = Math.max(0, composition?.totalToolMs ?? 0);
      const total = prefill + decode + tool;
      const parts = [
        { key: 'prefill', label: t('comp.prefill'), ms: prefill, color: 'var(--perf-c-prefill)' },
        { key: 'decode', label: t('comp.decode'), ms: decode, color: 'var(--perf-c-decode)' },
        { key: 'tool', label: t('comp.tool'), ms: tool, color: 'var(--perf-c-tool)' },
      ];
      return h('div', null,
        title ? h('div', { className: 'dsh-perf-comp-subtitle' }, title) : null,
        h('div', { className: 'dsh-perf-split-bar' },
          total > 0
            ? parts.filter((item) => item.ms > 0).map((item) => {
              const pct = `${((item.ms / total) * 100).toFixed(1)}%`;
              return h('div', {
                key: item.key,
                className: 'dsh-perf-stat-bar-seg',
                style: { width: `${(item.ms / total) * 100}%`, backgroundColor: item.color },
                ...tipProps(tipCtx, t('tip.timeSeg', { label: item.label, duration: formatMs(item.ms), percent: pct })),
              });
            })
            : null),
        h('div', { className: 'dsh-perf-split-legend' },
          parts.map((item) => {
            const pct = total > 0 ? `${((item.ms / total) * 100).toFixed(0)}%` : '—';
            return h('div', { key: item.key, className: 'dsh-perf-split-item' },
              h('div', { className: 'dsh-perf-legend-item' },
                h('span', { className: 'dsh-perf-dot', style: { backgroundColor: item.color } }),
                h('span', null, item.label)),
              h('div', { className: 'dsh-perf-split-item-val' },
                total > 0 ? `${formatMs(item.ms)} · ${pct}` : '—'));
          })));
    }

    function TrendCard({ t, trend }) {
      const tipCtx = useContext(TooltipContext);
      const [metric, setMetric] = useState('tokens');
      const [hoveredIndex, setHoveredIndex] = useState(null);
      const points = Array.isArray(trend?.points) ? trend.points : [];
      const granularity = trend?.granularity || 'day';

      useEffect(() => {
        setHoveredIndex(null);
      }, [points.length, granularity, metric]);

      const width = 640;
      const height = 184;
      const padL = 52;
      const padR = 14;
      const padT = 12;
      const padB = 24;
      const plotW = width - padL - padR;
      const plotH = height - padT - padB;

      const valueOf = (pt) => {
        if (metric === 'tokens') return pt.totalTokens || 0;
        if (metric === 'requests') return pt.requests || 0;
        if (metric === 'ttft') return pt.avgTtftMs;
        if (metric === 'tpot') return pt.avgTpotMs;
        if (metric === 'speed') return pt.avgSpeedTps;
        return pt.cacheHitRate;
      };

      const isBarMetric = metric === 'tokens' || metric === 'requests';
      const numericVals = points.map(valueOf).filter((v) => v !== null && v !== undefined && Number.isFinite(v));
      const rawMax = metric === 'cache'
        ? 1
        : numericVals.length > 0
          ? Math.max(...numericVals)
          : 0;
      const yMax = metric === 'cache'
        ? 1
        : rawMax > 0
          ? rawMax * 1.15
          : 1;

      const formatY = (val) => {
        if (metric === 'tokens') return formatTokens(val);
        if (metric === 'requests') return val >= 1000 ? formatTokens(val) : String(Math.round(val));
        if (metric === 'ttft' || metric === 'tpot') return formatMs(val);
        if (metric === 'speed') return String(Math.round(val));
        return `${Math.round(val * 100)}%`;
      };

      const bucketTipLines = (pt) => {
        if (metric === 'tokens') {
          return [
            `${pt.label} · ${formatTokens(pt.totalTokens)}`,
            `${t('trend.legend.cacheRead')} ${formatTokens(pt.cacheReadTokens)} · ${t('trend.legend.uncached')} ${formatTokens(pt.uncachedInputTokens)} · ${t('trend.legend.output')} ${formatTokens(pt.outputTokens)}`,
          ];
        }
        if (metric === 'requests') {
          return [`${pt.label} · ${formatNumber(pt.requests)} ${t('trend.metric.requests')}`];
        }
        if (metric === 'ttft') {
          return [`${pt.label} · TTFT ${formatMs(pt.avgTtftMs)} (${formatNumber(pt.requests)})`];
        }
        if (metric === 'tpot') {
          return [`${pt.label} · TPOT ${formatMs(pt.avgTpotMs)} (${formatNumber(pt.requests)})`];
        }
        if (metric === 'speed') {
          return [`${pt.label} · ${formatSpeedWithUnit(t, pt.avgSpeedTps)} (${formatNumber(pt.requests)})`];
        }
        return [`${pt.label} · ${t('trend.metric.cache')} ${formatPercent(pt.cacheHitRate)} (${formatNumber(pt.requests)})`];
      };

      let summaryReadout = '';
      if (points.length > 0 && numericVals.length > 0) {
        if (metric === 'tokens') {
          const sum = numericVals.reduce((a, b) => a + b, 0);
          summaryReadout = `${t('trend.summary.total', { value: formatTokens(sum) })} · ${t('trend.summary.peak', { value: formatTokens(rawMax) })}`;
        } else if (metric === 'requests') {
          const sum = numericVals.reduce((a, b) => a + b, 0);
          summaryReadout = `${t('trend.summary.total', { value: formatNumber(sum) })} · ${t('trend.summary.peak', { value: formatNumber(rawMax) })}`;
        } else if (metric === 'ttft') {
          summaryReadout = t('trend.summary.peak', { value: formatMs(rawMax) });
        } else if (metric === 'tpot') {
          summaryReadout = t('trend.summary.peak', { value: formatMs(rawMax) });
        } else if (metric === 'speed') {
          summaryReadout = t('trend.summary.peak', { value: formatSpeedWithUnit(t, rawMax) });
        } else {
          summaryReadout = t('trend.hoverHint');
        }
      } else {
        summaryReadout = t('trend.hoverHint');
      }

      const xStep = points.length > 0 ? plotW / points.length : plotW;
      const xCenter = (index) => {
        if (isBarMetric || points.length <= 1) return padL + xStep * (index + 0.5);
        return padL + (index / (points.length - 1)) * plotW;
      };
      const yPos = (val) => padT + plotH - (Math.max(0, Math.min(yMax, val)) / yMax) * plotH;

      const labelIndices = [];
      if (points.length > 0) {
        const maxTicks = 7;
        const step = Math.max(1, Math.ceil(points.length / maxTicks));
        for (let i = 0; i < points.length; i += step) labelIndices.push(i);
        if (labelIndices[labelIndices.length - 1] !== points.length - 1) {
          if (points.length - 1 - labelIndices[labelIndices.length - 1] >= Math.max(1, Math.floor(step / 2))) {
            labelIndices.push(points.length - 1);
          }
        }
      }

      const yTicks = [0, 0.5, 1];
      const lineColor = metric === 'cache' ? '#0EA5E9' : 'var(--perf-c-prefill)';

      let chartInner = null;
      if (points.length === 0 || (numericVals.length === 0 && !isBarMetric)) {
        chartInner = h('div', { className: 'dsh-perf-chart-empty' }, t('trend.empty'));
      } else {
        const gridAndAxes = [
          ...yTicks.map((frac) => {
            const val = yMax * frac;
            const y = padT + plotH * (1 - frac);
            return h('g', { key: `y-${frac}` },
              h('line', {
                x1: padL,
                y1: y,
                x2: width - padR,
                y2: y,
                stroke: 'var(--dsw-alias-border-l1)',
                strokeDasharray: frac === 0 ? undefined : '3 3',
                strokeWidth: 1,
              }),
              h('text', {
                x: padL - 8,
                y: y + 4,
                textAnchor: 'end',
                fill: 'var(--dsw-alias-label-secondary)',
                fontSize: 10.5,
              }, formatY(val)));
          }),
          ...labelIndices.map((idx) => h('text', {
            key: `x-${idx}`,
            x: xCenter(idx),
            y: height - 6,
            textAnchor: idx === 0 ? 'start' : idx === points.length - 1 ? 'end' : 'middle',
            fill: 'var(--dsw-alias-label-secondary)',
            fontSize: 10.5,
          }, points[idx].label)),
        ];

        let seriesEls = [];
        if (metric === 'tokens') {
          const barW = Math.max(3, Math.min(26, xStep * 0.68));
          seriesEls = points.map((pt, idx) => {
            const cx = xCenter(idx);
            const x = cx - barW / 2;
            const cacheV = Math.max(0, pt.cacheReadTokens || 0);
            const uncachedV = Math.max(0, pt.uncachedInputTokens || 0);
            const outV = Math.max(0, pt.outputTokens || 0);
            const hCache = (cacheV / yMax) * plotH;
            const hUncached = (uncachedV / yMax) * plotH;
            const hOut = (outV / yMax) * plotH;
            let cursorY = padT + plotH;
            const rects = [];
            if (hCache > 0) {
              cursorY -= hCache;
              rects.push(h('rect', { key: 'c', x, y: cursorY, width: barW, height: Math.max(1, hCache), fill: 'var(--perf-c-cache)', rx: 1 }));
            }
            if (hUncached > 0) {
              cursorY -= hUncached;
              rects.push(h('rect', { key: 'u', x, y: cursorY, width: barW, height: Math.max(1, hUncached), fill: 'var(--perf-c-uncached)', rx: 1 }));
            }
            if (hOut > 0) {
              cursorY -= hOut;
              rects.push(h('rect', { key: 'o', x, y: cursorY, width: barW, height: Math.max(1, hOut), fill: 'var(--perf-c-output)', rx: 1 }));
            }
            return h('g', { key: pt.key, opacity: hoveredIndex === null || hoveredIndex === idx ? 1 : 0.45 }, rects);
          });
        } else if (metric === 'requests') {
          const barW = Math.max(3, Math.min(26, xStep * 0.68));
          seriesEls = points.map((pt, idx) => {
            const val = Math.max(0, pt.requests || 0);
            const barH = (val / yMax) * plotH;
            const x = xCenter(idx) - barW / 2;
            const y = padT + plotH - barH;
            if (barH <= 0) return null;
            return h('rect', {
              key: pt.key,
              x,
              y,
              width: barW,
              height: Math.max(2, barH),
              rx: 3,
              fill: 'var(--perf-c-cache)',
              opacity: hoveredIndex === null || hoveredIndex === idx ? 0.92 : 0.4,
            });
          });
        } else {
          const segments = [];
          let current = [];
          points.forEach((pt, idx) => {
            const val = valueOf(pt);
            if (val !== null && val !== undefined && Number.isFinite(val)) {
              current.push({ idx, x: xCenter(idx), y: yPos(val), val });
            } else if (current.length > 0) {
              segments.push(current);
              current = [];
            }
          });
          if (current.length > 0) segments.push(current);

          segments.forEach((seg, segIdx) => {
            if (seg.length >= 2) {
              const linePoints = seg.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
              const areaPoints = `${seg[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} ${linePoints} ${seg[seg.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)}`;
              seriesEls.push(h('polygon', {
                key: `area-${segIdx}`,
                points: areaPoints,
                fill: lineColor,
                fillOpacity: 0.13,
              }));
              seriesEls.push(h('polyline', {
                key: `line-${segIdx}`,
                points: linePoints,
                fill: 'none',
                stroke: lineColor,
                strokeWidth: 2,
                strokeLinecap: 'round',
                strokeLinejoin: 'round',
              }));
            }
            seg.forEach((p) => {
              const isHover = hoveredIndex === p.idx;
              if (points.length <= 35 || seg.length === 1 || isHover) {
                seriesEls.push(h('circle', {
                  key: `dot-${p.idx}`,
                  cx: p.x,
                  cy: p.y,
                  r: isHover ? 4.5 : 2.6,
                  fill: lineColor,
                  stroke: 'var(--dsw-alias-bg-layer-1)',
                  strokeWidth: 1.5,
                }));
              }
            });
          });
        }

        const hitColumns = points.map((pt, idx) => {
          const cx = xCenter(idx);
          const colW = isBarMetric || points.length <= 1
            ? xStep
            : plotW / Math.max(1, points.length - 1);
          const x = Math.max(padL, cx - colW / 2);
          const rightEdge = Math.min(width - padR, cx + colW / 2);
          let pointTopY = padT + plotH * 0.5;
          if (metric === 'tokens') {
            pointTopY = yPos(pt.totalTokens || 0);
          } else if (metric === 'requests') {
            pointTopY = yPos(pt.requests || 0);
          } else {
            const v = valueOf(pt);
            if (v !== null && v !== undefined && Number.isFinite(v)) pointTopY = yPos(v);
          }
          return h('rect', {
            key: `hit-${pt.key}`,
            x,
            y: padT,
            width: Math.max(2, rightEdge - x),
            height: plotH,
            fill: 'transparent',
            onMouseEnter: (event) => {
              setHoveredIndex(idx);
              const rect = event.currentTarget?.getBoundingClientRect?.();
              const svgRect = event.currentTarget?.ownerSVGElement?.getBoundingClientRect?.();
              if (tipCtx && rect) {
                let anchorRect = rect;
                if (svgRect && svgRect.height > 0) {
                  const screenY = svgRect.top + (pointTopY / height) * svgRect.height;
                  const clampedTop = Math.max(svgRect.top + 8, Math.min(svgRect.bottom - 10, screenY));
                  anchorRect = {
                    left: rect.left,
                    right: rect.right,
                    width: rect.width,
                    top: clampedTop,
                    bottom: clampedTop + 10,
                  };
                }
                tipCtx.show(anchorRect, bucketTipLines(pt));
              }
            },
          });
        });

        const hoverGuide = hoveredIndex !== null && points[hoveredIndex]
          ? h('line', {
            x1: xCenter(hoveredIndex),
            y1: padT,
            x2: xCenter(hoveredIndex),
            y2: padT + plotH,
            stroke: 'var(--dsw-alias-border-l2, var(--dsw-alias-border-l1))',
            strokeDasharray: '2 2',
            strokeWidth: 1,
            pointerEvents: 'none',
          })
          : null;

        chartInner = h('div', {
          className: 'dsh-perf-chart-wrap',
          onMouseLeave: () => {
            setHoveredIndex(null);
            if (tipCtx) tipCtx.hide();
          },
        },
        h('svg', {
          className: 'dsh-perf-chart-svg',
          viewBox: `0 0 ${width} ${height}`,
          role: 'img',
          'aria-label': t('trend.title'),
        },
        gridAndAxes,
        hoverGuide,
        seriesEls,
        hitColumns));
      }

      return h('section', { className: 'dsh-perf-card' },
        h('div', { className: 'dsh-perf-card-head' },
          h('div', { className: 'dsh-perf-card-head-left' },
            h('h2', null, t('trend.title')),
            h('span', { className: 'dsh-perf-badge' }, translate(t, `trend.granularity.${granularity}`) || granularity)),
          h('div', { className: 'dsh-perf-seg dsh-perf-seg--compact', role: 'group', 'aria-label': t('trend.title') },
            TREND_METRICS.map((id) => h('button', {
              key: id,
              type: 'button',
              'aria-pressed': metric === id,
              onClick: () => setMetric(id),
            }, t(`trend.metric.${id}`))))),
        h('div', { className: 'dsh-perf-card-body' },
          h('div', { className: 'dsh-perf-trend-strip' },
            h('span', { className: 'dsh-perf-trend-readout' }, summaryReadout),
            metric === 'tokens'
              ? h('div', { className: 'dsh-perf-trend-legend' },
                h('span', { className: 'dsh-perf-legend-item' },
                  h('span', { className: 'dsh-perf-dot', style: { backgroundColor: 'var(--perf-c-cache)' } }),
                  t('trend.legend.cacheRead')),
                h('span', { className: 'dsh-perf-legend-item' },
                  h('span', { className: 'dsh-perf-dot', style: { backgroundColor: 'var(--perf-c-uncached)' } }),
                  t('trend.legend.uncached')),
                h('span', { className: 'dsh-perf-legend-item' },
                  h('span', { className: 'dsh-perf-dot', style: { backgroundColor: 'var(--perf-c-output)' } }),
                  t('trend.legend.output')))
              : null),
          chartInner));
    }

    function CompositionCard({ t, composition }) {
      const tipCtx = useContext(TooltipContext);
      const [hoveredSlice, setHoveredSlice] = useState(null);
      const cacheRead = Math.max(0, composition?.cacheReadTokens ?? 0);
      const uncached = Math.max(0, (composition?.uncachedInputTokens ?? 0) + (composition?.cacheWriteTokens ?? 0));
      const output = Math.max(0, composition?.outputTokens ?? 0);
      const reasoning = Math.max(0, composition?.reasoningTokens ?? 0);
      const totalTokens = cacheRead + uncached + output;

      const slices = [
        { key: 'cache', label: t('comp.cacheRead'), value: cacheRead, color: 'var(--perf-c-cache)' },
        { key: 'uncached', label: t('comp.uncached'), value: uncached, color: 'var(--perf-c-uncached)' },
        { key: 'output', label: t('comp.output'), value: output, color: 'var(--perf-c-output)' },
      ];

      const radius = 38;
      const circumference = 2 * Math.PI * radius;
      let offset = 0;
      const arcs = totalTokens > 0
        ? slices.filter((s) => s.value > 0).map((slice) => {
          const length = (slice.value / totalTokens) * circumference;
          const pct = `${((slice.value / totalTokens) * 100).toFixed(1)}%`;
          const isActive = hoveredSlice === slice.key;
          const el = h('circle', {
            key: slice.key,
            className: 'dsh-perf-donut-slice',
            cx: 51,
            cy: 51,
            r: radius,
            fill: 'none',
            stroke: slice.color,
            strokeWidth: isActive ? 15 : 12,
            opacity: hoveredSlice !== null && !isActive ? 0.5 : 1,
            strokeDasharray: `${length.toFixed(2)} ${circumference.toFixed(2)}`,
            strokeDashoffset: (-offset).toFixed(2),
            transform: 'rotate(-90 51 51)',
            onMouseEnter: (event) => {
              setHoveredSlice(slice.key);
              const rect = event.currentTarget?.getBoundingClientRect?.();
              if (tipCtx && rect) {
                tipCtx.show(rect, [t('tip.tokenSeg', { label: slice.label, value: formatTokens(slice.value), percent: pct })]);
              }
            },
            onMouseLeave: () => {
              setHoveredSlice(null);
              if (tipCtx) tipCtx.hide();
            },
          });
          offset += length;
          return el;
        })
        : [];

      return h('section', { className: 'dsh-perf-card' },
        h('div', { className: 'dsh-perf-card-head' },
          h('div', { className: 'dsh-perf-card-head-left' },
            h('h2', null, t('comp.title')))),
        h('div', { className: 'dsh-perf-card-body' },
          h('div', { className: 'dsh-perf-comp-top' },
            h('div', { className: 'dsh-perf-donut-wrap' },
              h('svg', { width: 102, height: 102, viewBox: '0 0 102 102', 'aria-hidden': true },
                h('circle', {
                  cx: 51,
                  cy: 51,
                  r: radius,
                  fill: 'none',
                  stroke: 'var(--dsw-alias-bg-layer-2)',
                  strokeWidth: 12,
                }),
                arcs),
              h('div', { className: 'dsh-perf-donut-center' },
                h('div', { className: 'dsh-perf-donut-val' }, totalTokens > 0 ? formatTokens(totalTokens) : '—'),
                h('div', { className: 'dsh-perf-donut-sub' }, t('comp.tokensTitle')))),
            h('div', { className: 'dsh-perf-comp-list' },
              slices.map((slice) => {
                const share = totalTokens > 0 ? `${((slice.value / totalTokens) * 100).toFixed(1)}%` : '—';
                return h('div', { key: slice.key, className: 'dsh-perf-comp-row' },
                  h('span', { className: 'dsh-perf-comp-name' },
                    h('span', { className: 'dsh-perf-dot', style: { backgroundColor: slice.color } }),
                    slice.label),
                  h('span', { className: 'dsh-perf-comp-nums' },
                    formatTokens(slice.value),
                    h('span', { className: 'dsh-perf-comp-pct' }, share)));
              }),
              reasoning > 0
                ? h('div', { className: 'dsh-perf-comp-note' }, t('comp.reasoning', { count: formatTokens(reasoning) }))
                : null)),
          h('div', { className: 'dsh-perf-comp-split' },
            h(ExecutionTimeSplit, { t, composition, title: t('comp.timeTitle') }))));
    }

    function RangeBar({ t, p50, p90, p95, sampleCount }) {
      const tipCtx = useContext(TooltipContext);
      if (p95 === null || p95 === undefined || !Number.isFinite(p95) || p95 <= 0) {
        return h('div', { className: 'dsh-perf-range-track', 'aria-hidden': true });
      }
      const v95 = p95;
      const v50 = (p50 !== null && Number.isFinite(p50)) ? Math.max(0, Math.min(v95, p50)) : 0;
      const v90 = (p90 !== null && Number.isFinite(p90)) ? Math.max(v50, Math.min(v95, p90)) : v50;
      const segments = [
        { key: 'p50', pct: (v50 / v95) * 100, color: '#38BDF8' },
        { key: 'p90', pct: ((v90 - v50) / v95) * 100, color: '#3B82F6' },
        { key: 'p95', pct: ((v95 - v90) / v95) * 100, color: '#F59E0B' },
      ].filter((seg) => seg.pct > 0);
      const tip = t('tip.rangeSpread', {
        p50: formatMs(p50),
        p90: formatMs(p90),
        p95: formatMs(p95),
        count: formatNumber(sampleCount ?? 0),
      });
      return h('div', {
        className: 'dsh-perf-range-track',
        tabIndex: 0,
        'aria-label': tip,
        ...tipProps(tipCtx, tip),
      },
      segments.map((seg) => h('div', {
        key: seg.key,
        className: 'dsh-perf-range-seg',
        style: { flexGrow: seg.pct, flexBasis: 0, backgroundColor: seg.color },
      })));
    }

    function AnalysisTabCard({
      t,
      activeTab,
      onTabChange,
      latency,
      comparison,
      compareLabel,
      sample,
      models,
      modelEfforts,
      reliability,
      slowRequests,
      projects,
      promptBuckets,
      configChanges,
      onOpenSlowRequest,
      onOpenConfigSession,
      activeModelKey,
      onToggleModel,
      colorMap,
      cardRef,
    }) {
      const tipCtx = useContext(TooltipContext);
      const [modelSort, setModelSort] = useState('requests');
      const [modelDimension, setModelDimension] = useState('model');
      const slowList = Array.isArray(slowRequests) ? slowRequests : [];
      const projectList = Array.isArray(projects) ? projects : [];
      const promptBucketList = Array.isArray(promptBuckets) ? promptBuckets : [];
      const configChangeList = Array.isArray(configChanges) ? configChanges : [];
      const [selectedChangeId, setSelectedChangeId] = useState(null);
      const selectedConfigChange = configChangeList.find((item) => item.id === selectedChangeId)
        ?? configChangeList[0]
        ?? null;

      const sortedModels = useMemo(() => {
        const items = Array.isArray(models) ? [...models] : [];
        return items.sort((left, right) => {
          if (modelSort === 'tokens') return (right.totalTokens ?? 0) - (left.totalTokens ?? 0);
          if (modelSort === 'ttft') return (left.avgTtftMs ?? Infinity) - (right.avgTtftMs ?? Infinity);
          if (modelSort === 'speed') return (right.avgSpeedTps ?? -1) - (left.avgSpeedTps ?? -1);
          if (modelSort === 'cache') return (right.cacheHitRate ?? -1) - (left.cacheHitRate ?? -1);
          return (right.requests ?? 0) - (left.requests ?? 0);
        });
      }, [models, modelSort]);

      const sortedEfforts = useMemo(() => {
        const items = Array.isArray(modelEfforts) ? [...modelEfforts] : [];
        return items.sort((left, right) => {
          if (modelSort === 'tokens') return (right.totalTokens ?? 0) - (left.totalTokens ?? 0);
          if (modelSort === 'ttft') return (left.avgTtftMs ?? Infinity) - (right.avgTtftMs ?? Infinity);
          if (modelSort === 'speed') return (right.avgSpeedTps ?? -1) - (left.avgSpeedTps ?? -1);
          if (modelSort === 'cache') return (right.cacheHitRate ?? -1) - (left.cacheHitRate ?? -1);
          return (right.requests ?? 0) - (left.requests ?? 0);
        });
      }, [modelEfforts, modelSort]);

      const effortView = modelDimension === 'effort' && sortedEfforts.length > 0;
      const shownModels = effortView ? sortedEfforts : sortedModels;
      const shownModelKey = (item) => item.modelKey ?? item.key;
      const shownModelLabel = (item) => {
        const base = modelLabel(t, item.model);
        if (!effortView) return base;
        return `${base} · ${item.reasoningEffort ?? t('models.effortDefault')}`;
      };
      const shareByTokens = modelSort === 'tokens';
      const totalShareWeight = shownModels.reduce(
        (sum, item) => sum + (shareByTokens ? (item.totalTokens || 0) : (item.requests || 0)),
        0,
      );

      const percentileRows = [
        { key: 'ttft', label: t('perf.row.ttft'), format: formatMs },
        { key: 'tpot', label: t('perf.row.tpot'), format: formatMs },
        { key: 'model', label: t('perf.row.model'), format: formatMs },
        { key: 'e2e', label: t('perf.row.e2e'), format: formatMs },
      ];

      const modelShareTip = (item) => {
        const usageRate = item.requests > 0 ? item.usageRequests / item.requests : null;
        return t('tip.modelShare', {
          model: modelLabel(t, item.model),
          provider: item.provider ? ` (${item.provider})` : '',
          requests: formatNumber(item.requests),
          reqPct: formatPercent(item.requestShare),
          tokens: formatTokens(item.totalTokens),
          tokPct: formatPercent(item.tokenShare),
          usagePct: formatPercent(usageRate),
        });
      };

      const latencyCompareTip = (curText, prevText) => (compareLabel && prevText && prevText !== '—'
        ? t('compare.tip', { current: curText, previous: prevText, label: compareLabel })
        : undefined);
      const cmpLatency = comparison?.latency;
      const cmpDeltas = comparison?.deltas;

      const slowRows = slowList.map((item, index) => h('tr', {
        key: `${item.sessionId}-${item.turn}-${item.step}-${index}`,
        className: 'dsh-perf-session-row',
        onClick: () => onOpenSlowRequest(item),
      },
      h('td', null, h(ModelChip, {
        t,
        model: item.model,
        provider: item.provider,
        modelKey: item.modelKey,
        colorMap,
        extraCount: 0,
      })),
      h('td', null,
        h('button', {
          type: 'button',
          className: 'dsh-perf-session-link',
          onClick: (event) => {
            event.stopPropagation();
            onOpenSlowRequest(item);
          },
        }, item.sessionTitle || t('sessions.untitled')),
        h('div', { className: 'dsh-perf-session-sub' },
          t('slow.turnStep', { turn: item.turn, step: item.step }))),
      h('td', { className: 'dsh-perf-num' }, formatLocalTime(item.startTime)),
      h('td', { className: 'dsh-perf-num' }, formatMs(item.ttftMs)),
      h('td', { className: 'dsh-perf-num' }, formatMs(item.modelMs)),
      h('td', { className: 'dsh-perf-num' }, formatTokens(item.outputTokens)),
      h('td', { className: 'dsh-perf-num' }, formatPercent(item.cacheHitRate)),
      h('td', { className: 'dsh-perf-num' }, formatNumber(item.retries))));

      const slowTab = slowList.length === 0
        ? h('div', { className: 'dsh-perf-card-body dsh-perf-empty-cell' }, t('slow.empty'))
        : h(React.Fragment, null,
          h('div', {
            className: 'dsh-perf-card-body dsh-perf-empty-cell',
            style: { fontSize: '12px', padding: '10px 16px 2px' },
          }, t('slow.hint')),
          h('div', { className: 'dsh-perf-table-scroll' },
            h('table', { className: 'dsh-perf-table dsh-perf-slow-table' },
              h('thead', null,
                h('tr', null,
                  h('th', { scope: 'col' }, t('slow.col.model')),
                  h('th', { scope: 'col' }, t('slow.col.session')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('slow.col.start')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('slow.col.ttft')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('slow.col.modelMs')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('slow.col.output')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('slow.col.cache')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('slow.col.retries')))),
              h('tbody', null, slowRows))));

      const projectRows = projectList.map((item) => h('tr', { key: item.cwd ?? '__unknown_project__' },
        h('td', null,
          h('div', { className: 'dsh-perf-model-cell' },
            h('span', {
              className: 'dsh-perf-dot',
              style: { backgroundColor: colorForModel(`project::${item.cwd ?? ''}`, colorMap) },
            }),
            h('div', { className: 'dsh-perf-model-stack' },
              h('div', {
                className: 'dsh-perf-model-name',
                title: item.cwd || t('projects.unknown'),
                ...tipProps(tipCtx, item.cwd || t('projects.unknown')),
              }, item.cwd ? pathBasename(item.cwd) : t('projects.unknown')),
              item.cwd
                ? h('div', { className: 'dsh-perf-model-sub' },
                  h('span', { className: 'dsh-perf-provider-tag dsh-perf-project-path' }, item.cwd))
                : null))),
        h('td', { className: 'dsh-perf-num' }, formatNumber(item.sessions)),
        h('td', { className: 'dsh-perf-num' },
          `${formatNumber(item.requests)}${item.requestShare !== null && item.requestShare !== undefined ? ` · ${(item.requestShare * 100).toFixed(1)}%` : ''}`),
        h('td', { className: 'dsh-perf-num' }, formatTokens(item.totalTokens)),
        h('td', { className: 'dsh-perf-num' },
          h('span', { className: `dsh-perf-tone--${cacheTone(item.cacheHitRate)}` }, formatPercent(item.cacheHitRate))),
        h('td', { className: 'dsh-perf-num' }, formatMs(item.avgTtftMs)),
        h('td', { className: 'dsh-perf-num' }, formatMs(item.avgE2eMs))));

      const projectsTab = projectList.length === 0
        ? h('div', { className: 'dsh-perf-card-body dsh-perf-empty-cell' }, t('projects.empty'))
        : h('div', { className: 'dsh-perf-table-scroll' },
          h('table', { className: 'dsh-perf-table dsh-perf-project-table' },
            h('thead', null,
              h('tr', null,
                h('th', { scope: 'col' }, t('projects.col.project')),
                h('th', { scope: 'col', className: 'dsh-perf-num' }, t('projects.col.sessions')),
                h('th', { scope: 'col', className: 'dsh-perf-num' }, t('projects.col.requests')),
                h('th', { scope: 'col', className: 'dsh-perf-num' }, t('projects.col.tokens')),
                h('th', { scope: 'col', className: 'dsh-perf-num' }, t('projects.col.cache')),
                h('th', { scope: 'col', className: 'dsh-perf-num' }, t('projects.col.ttft')),
                h('th', { scope: 'col', className: 'dsh-perf-num' }, t('projects.col.e2e')))),
            h('tbody', null, projectRows)));

      const promptBucketRows = promptBucketList.map((item) => h('tr', { key: item.key },
        h('td', null, t(`promptBucket.${item.key}`)),
        h('td', { className: 'dsh-perf-num' },
          `${formatNumber(item.requests)}${item.requestShare !== null && item.requestShare !== undefined ? ` · ${(item.requestShare * 100).toFixed(1)}%` : ''}`),
        h('td', { className: 'dsh-perf-num' }, formatMs(item.avgTtftMs)),
        h('td', { className: 'dsh-perf-num' }, formatMs(item.avgTpotMs)),
        h('td', { className: 'dsh-perf-num' }, formatSpeedWithUnit(t, item.avgSpeedTps)),
        h('td', { className: 'dsh-perf-num' }, formatPercent(item.cacheHitRate))));

      const promptBucketTab = promptBucketList.length === 0
        ? h('div', { className: 'dsh-perf-card-body dsh-perf-empty-cell' }, t('promptBucket.empty'))
        : h(React.Fragment, null,
          h('div', {
            className: 'dsh-perf-card-body dsh-perf-empty-cell',
            style: { fontSize: '12px', padding: '10px 16px 2px' },
          }, t('promptBucket.note')),
          h('div', { className: 'dsh-perf-table-scroll' },
            h('table', { className: 'dsh-perf-table dsh-perf-bucket-table' },
              h('thead', null,
                h('tr', null,
                  h('th', { scope: 'col' }, t('promptBucket.col.bucket')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('promptBucket.col.requests')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('promptBucket.col.ttft')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('promptBucket.col.tpot')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('promptBucket.col.speed')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('promptBucket.col.cache')))),
              h('tbody', null, promptBucketRows))));

      const configModelValue = (value) => (
        value === null || value === undefined ? '—' : String(value).replace('::', ' · ')
      );
      const describeConfigDiff = (diff) => {
        if (diff.kind === 'model') {
          return `${configModelValue(diff.from)} → ${configModelValue(diff.to)}`;
        }
        if (diff.kind === 'tools') {
          const added = Array.isArray(diff.added) ? diff.added : [];
          const removed = Array.isArray(diff.removed) ? diff.removed : [];
          if (added.length === 0 && removed.length === 0) {
            return t('changes.tools.definitions', { count: formatNumber(diff.to) });
          }
          return t('changes.tools.list', {
            from: formatNumber(diff.from),
            to: formatNumber(diff.to),
            added: added.join(', ') || '—',
            removed: removed.join(', ') || '—',
          });
        }
        if (diff.kind === 'prompt') {
          return t('changes.prompt', { from: formatNumber(diff.from), to: formatNumber(diff.to) });
        }
        if (diff.kind === 'maxTokens') {
          return `${formatNumber(diff.from)} → ${formatNumber(diff.to)}`;
        }
        return `${diff.from ?? '—'} → ${diff.to ?? '—'}`;
      };

      const configChangeMetrics = [
        { key: 'avgTtftMs', label: t('perf.ttft'), format: formatMs, polarity: 'lower-better' },
        { key: 'avgTpotMs', label: t('perf.tpot'), format: formatMs, polarity: 'lower-better' },
        { key: 'cacheHitRate', label: t('models.col.cache'), format: formatPercent, polarity: 'higher-better' },
        { key: 'avgIsl', label: t('tip.isl'), format: formatTokens, polarity: 'neutral' },
        { key: 'avgE2eMs', label: t('perf.e2e'), format: formatMs, polarity: 'lower-better' },
      ];

      const configChangeRows = configChangeList.map((change) => {
        const isSelected = selectedConfigChange !== null && selectedConfigChange.id === change.id;
        const impact = change.impact ?? null;
        const smallSample = impact !== null
          && ((impact.before?.requests ?? 0) < 20 || (impact.after?.requests ?? 0) < 20);

        const head = h('button', {
          type: 'button',
          className: 'dsh-perf-change-head',
          'aria-expanded': isSelected,
          onClick: () => setSelectedChangeId(change.id),
        },
        h('span', { className: 'dsh-perf-change-time' }, formatLocalTime(change.time)),
        h('span', { className: 'dsh-perf-badge' }, t(`changes.scope.${change.scope}`)),
        h('span', { className: 'dsh-perf-change-kinds' },
          change.kinds.map((kind) => t(`changes.kind.${kind}`)).join(' · ')),
        h('span', { className: 'dsh-perf-change-session' }, change.sessionTitle || change.sessionId));

        if (!isSelected) {
          return h('div', { key: change.id, className: 'dsh-perf-change' }, head);
        }

        const diffNodes = change.diffs.map((diff, index) => h('div', {
          key: index,
          className: 'dsh-perf-change-diff',
        },
        h('span', { className: 'dsh-perf-change-difflabel' }, t(`changes.kind.${diff.kind}`)),
        h('span', { className: 'dsh-perf-change-diffval' }, describeConfigDiff(diff))));

        const promptDiffNodes = change.diffs.flatMap((diff, diffIndex) => {
          if (diff.kind !== 'prompt' || !Array.isArray(diff.sections)) return [];
          return diff.sections.map((section, sectionIndex) => {
            const lineNodes = [
              ...(section.removedLines ?? []).map((line, index) => h('div', {
                key: `r-${index}`,
                className: 'dsh-perf-prompt-diff-line dsh-perf-prompt-diff-line--removed',
              }, `- ${line}`)),
              ...(section.addedLines ?? []).map((line, index) => h('div', {
                key: `a-${index}`,
                className: 'dsh-perf-prompt-diff-line dsh-perf-prompt-diff-line--added',
              }, `+ ${line}`)),
            ];
            const sectionName = section.name === '__system__'
              ? t('changes.prompt.fallbackName')
              : section.name;
            return h('div', {
              key: `${diffIndex}-${sectionIndex}`,
              className: 'dsh-perf-prompt-diff-section',
            },
            h('div', { className: 'dsh-perf-prompt-diff-head' },
              h('span', { className: 'dsh-perf-badge' },
                t(`changes.prompt.change.${section.change}`)),
              h('span', { className: 'dsh-perf-prompt-diff-name' }, sectionName),
              h('span', { className: 'dsh-perf-prompt-diff-counts' },
                t('changes.prompt.lineCounts', {
                  added: formatNumber(section.addedCount),
                  removed: formatNumber(section.removedCount),
                }))),
            lineNodes.length > 0
              ? h('div', { className: 'dsh-perf-prompt-diff-lines' }, lineNodes)
              : null,
            section.truncated
              ? h('div', { className: 'dsh-perf-subval' }, t('changes.prompt.more'))
              : null);
          });
        });

        const metricNodes = impact === null
          ? null
          : configChangeMetrics.map((spec) => h('div', {
            key: spec.key,
            className: 'dsh-perf-change-metric',
          },
          h('span', { className: 'dsh-perf-change-metric-label' }, spec.label),
          h('span', { className: 'dsh-perf-change-metric-values' },
            `${spec.format(impact.before?.[spec.key])} → ${spec.format(impact.after?.[spec.key])}`),
          h(DeltaTag, { delta: impact.deltas?.[spec.key], polarity: spec.polarity })));

        const impactNode = impact === null
          ? h('div', { className: 'dsh-perf-change-noimpact' }, t('changes.noImpact'))
          : h('div', { className: 'dsh-perf-change-impact' },
            h('div', { className: 'dsh-perf-change-impact-head' },
              h('span', { className: 'dsh-perf-change-impact-title' }, t('changes.impactTitle')),
              h('span', { className: 'dsh-perf-badge' },
                t('changes.window', { duration: formatMs(impact.durationMs) })),
              smallSample
                ? h('span', { className: 'dsh-perf-pill dsh-perf-pill--warn' }, t('changes.smallSample'))
                : null),
            h('div', { className: 'dsh-perf-change-samples' },
              `${t('changes.before')} ${t('changes.sample', {
                sessions: formatNumber(impact.before?.sessions ?? 0),
                requests: formatNumber(impact.before?.requests ?? 0),
              })}`,
              ' → ',
              `${t('changes.after')} ${t('changes.sample', {
                sessions: formatNumber(impact.after?.sessions ?? 0),
                requests: formatNumber(impact.after?.requests ?? 0),
              })}`),
            h('div', { className: 'dsh-perf-change-metrics' }, metricNodes));

        return h('div', {
          key: change.id,
          className: 'dsh-perf-change dsh-perf-change--selected',
        },
        head,
        h('div', { className: 'dsh-perf-change-detail' },
          h('div', { className: 'dsh-perf-change-diffs' }, diffNodes),
          promptDiffNodes.length > 0
            ? h('div', { className: 'dsh-perf-change-promptdiff' },
              h('div', { className: 'dsh-perf-subval' }, t('changes.prompt.normalized')),
              promptDiffNodes)
            : null,
          impactNode,
          h('button', {
            type: 'button',
            className: 'dsh-perf-insight-link',
            onClick: () => onOpenConfigSession?.(change),
          }, t('changes.openSession'))));
      });

      const configChangeTab = configChangeList.length === 0
        ? h('div', { className: 'dsh-perf-card-body dsh-perf-empty-cell' }, t('changes.empty'))
        : h('div', { className: 'dsh-perf-changes-body' },
          h('div', { className: 'dsh-perf-changes-hint' }, t('changes.hint')),
          h('div', { className: 'dsh-perf-change-list' }, configChangeRows));

      const qualitySummary = (label, value, sub) => h('div', { className: 'dsh-perf-quality-card' },
        h('div', { className: 'dsh-perf-quality-label' }, label),
        h('div', { className: 'dsh-perf-quality-value' }, value),
        h('div', { className: 'dsh-perf-quality-sub' }, sub));

      const qualityModels = Array.isArray(models) ? models : [];
      const qualityTab = reliability === null || reliability === undefined
        ? h('div', { className: 'dsh-perf-card-body dsh-perf-empty-cell' }, t('quality.empty'))
        : h('div', { className: 'dsh-perf-quality-body' },
          h('div', { className: 'dsh-perf-quality-hint' }, t('quality.hint')),
          h('div', { className: 'dsh-perf-quality-grid' },
            qualitySummary(
              t('quality.completion'),
              formatPercent(reliability.completionRate),
              t('quality.completion.sub', {
                completed: formatNumber(reliability.completedRequests),
                attempts: formatNumber(reliability.attempts),
              }),
            ),
            qualitySummary(
              t('quality.retries'),
              formatNumber(reliability.retries),
              t('quality.retries.sub', { rate: formatPercent(reliability.retryRate) }),
            ),
            qualitySummary(
              t('quality.incomplete'),
              formatNumber((reliability.unfinishedSteps ?? 0) + (reliability.interruptedSteps ?? 0)),
              t('quality.incomplete.sub', {
                unfinished: formatNumber(reliability.unfinishedSteps),
                interrupted: formatNumber(reliability.interruptedSteps),
              }),
            ),
            qualitySummary(
              t('quality.turns'),
              formatPercent(reliability.turnCompletionRate),
              t('quality.turns.sub', {
                completed: formatNumber(reliability.completedTurns),
                ended: formatNumber((reliability.completedTurns ?? 0) + (reliability.otherEndedTurns ?? 0)),
                running: formatNumber(reliability.runningTurns),
              }),
            )),
          h('div', { className: 'dsh-perf-table-scroll' },
            h('table', { className: 'dsh-perf-table dsh-perf-quality-table' },
              h('thead', null,
                h('tr', null,
                  h('th', { scope: 'col' }, t('quality.col.model')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('quality.col.attempts')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('quality.col.completion')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('quality.col.retries')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('quality.col.unfinished')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('quality.col.interrupted')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('quality.col.sessions')))),
              h('tbody', null, qualityModels.map((item) => h('tr', { key: item.key },
                h('td', null,
                  h('div', { className: 'dsh-perf-model-name' }, modelLabel(t, item.model)),
                  h('div', { className: 'dsh-perf-subval' }, item.provider || t('common.unknownProvider'))),
                h('td', { className: 'dsh-perf-num' }, formatNumber(item.attempts)),
                h('td', { className: 'dsh-perf-num' },
                  h('div', null, formatPercent(item.completionRate)),
                  h('div', { className: 'dsh-perf-subval' },
                    t('quality.completion.sub', {
                      completed: formatNumber(item.requests),
                      attempts: formatNumber(item.attempts),
                    }))),
                h('td', { className: 'dsh-perf-num' }, formatNumber(item.retries)),
                h('td', { className: 'dsh-perf-num' }, formatNumber(item.unfinishedSteps)),
                h('td', { className: 'dsh-perf-num' }, formatNumber(item.interruptedSteps)),
                h('td', { className: 'dsh-perf-num' }, formatNumber(item.sessions))))))));

      return h('section', { className: 'dsh-perf-card dsh-perf-analysis-card', ref: cardRef },
        h('div', { className: 'dsh-perf-card-head' },
          h('div', { className: 'dsh-perf-tabs', role: 'tablist', 'aria-label': t('tabs.label') },
            h('button', {
              type: 'button',
              role: 'tab',
              className: 'dsh-perf-tab',
              'aria-selected': activeTab === 'latency',
              onClick: () => onTabChange('latency'),
            }, t('tabs.latency')),
            h('button', {
              type: 'button',
              role: 'tab',
              className: 'dsh-perf-tab',
              'aria-selected': activeTab === 'models',
              onClick: () => onTabChange('models'),
            }, t('tabs.models', { count: formatNumber(sortedModels.length) })),
            h('button', {
              type: 'button',
              role: 'tab',
              className: 'dsh-perf-tab',
              'aria-selected': activeTab === 'requests',
              onClick: () => onTabChange('requests'),
            }, t('tabs.requests', { count: formatNumber(slowList.length) })),
            h('button', {
              type: 'button',
              role: 'tab',
              className: 'dsh-perf-tab',
              'aria-selected': activeTab === 'projects',
              onClick: () => onTabChange('projects'),
            }, t('tabs.projects', { count: formatNumber(projectList.length) })),
            h('button', {
              type: 'button',
              role: 'tab',
              className: 'dsh-perf-tab',
              'aria-selected': activeTab === 'promptBuckets',
              onClick: () => onTabChange('promptBuckets'),
            }, t('tabs.promptBuckets')),
            h('button', {
              type: 'button',
              role: 'tab',
              className: 'dsh-perf-tab',
              'aria-selected': activeTab === 'quality',
              onClick: () => onTabChange('quality'),
            }, t('tabs.quality')),
            h('button', {
              type: 'button',
              role: 'tab',
              className: 'dsh-perf-tab',
              'aria-selected': activeTab === 'changes',
              onClick: () => onTabChange('changes'),
            }, t('tabs.changes', { count: formatNumber(configChangeList.length) }))),
          activeTab === 'models' && sortedModels.length > 0
            ? h('div', { className: 'dsh-perf-model-controls' },
              sortedEfforts.length > 0
                ? h('div', { className: 'dsh-perf-seg dsh-perf-seg--compact', role: 'group', 'aria-label': t('models.group.label') },
                  [['model', 'models.group.model'], ['effort', 'models.group.effort']].map(([id, key]) => h('button', {
                    key: id,
                    type: 'button',
                    'aria-pressed': modelDimension === id,
                    onClick: () => setModelDimension(id),
                  }, t(key))))
                : null,
              h('div', { className: 'dsh-perf-seg dsh-perf-seg--compact', role: 'group', 'aria-label': t('models.title') },
                MODEL_SORTS.map((id) => h('button', {
                  key: id,
                  type: 'button',
                  'aria-pressed': modelSort === id,
                  onClick: () => setModelSort(id),
                }, t(`models.sort.${id}`)))))
            : null),
        activeTab === 'latency'
          ? h(React.Fragment, null,
            h('div', { className: 'dsh-perf-perf-grid' },
              h('div', { className: 'dsh-perf-perf-metrics' },
                h(MetricBlock, {
                  title: t('perf.ttft'),
                  hint: t('hint.ttft'),
                  value: formatMs(latency.avgTtftMs),
                  unit: t('perf.units.ttft'),
                  delta: cmpDeltas?.avgTtftMs,
                  deltaPolarity: 'lower-better',
                  deltaTip: latencyCompareTip(formatMs(latency.avgTtftMs), formatMs(cmpLatency?.avgTtftMs)),
                  compareLabel,
                  compareValue: compareLabel ? formatMs(cmpLatency?.avgTtftMs) : undefined,
                }),
                h(MetricBlock, {
                  title: t('perf.tpot'),
                  hint: t('hint.tpot'),
                  value: formatMs(latency.avgTpotMs),
                  unit: t('perf.units.tpot'),
                  delta: cmpDeltas?.avgTpotMs,
                  deltaPolarity: 'lower-better',
                  deltaTip: latencyCompareTip(formatMs(latency.avgTpotMs), formatMs(cmpLatency?.avgTpotMs)),
                  compareLabel,
                  compareValue: compareLabel ? formatMs(cmpLatency?.avgTpotMs) : undefined,
                }),
                h(MetricBlock, {
                  title: t('perf.speed'),
                  hint: t('hint.speed'),
                  value: formatSpeedWithUnit(t, latency.avgSpeedTps),
                  unit: t('perf.units.speed'),
                  delta: cmpDeltas?.avgSpeedTps,
                  deltaPolarity: 'higher-better',
                  deltaTip: latencyCompareTip(
                    formatSpeedWithUnit(t, latency.avgSpeedTps),
                    formatSpeedWithUnit(t, cmpLatency?.avgSpeedTps),
                  ),
                  compareLabel,
                  compareValue: compareLabel ? formatSpeedWithUnit(t, cmpLatency?.avgSpeedTps) : undefined,
                }),
                h(MetricBlock, {
                  title: t('perf.e2e'),
                  hint: t('hint.e2e'),
                  value: formatMs(latency.avgE2eMs),
                  unit: t('perf.units.e2e'),
                  delta: cmpDeltas?.avgE2eMs,
                  deltaPolarity: 'lower-better',
                  deltaTip: latencyCompareTip(formatMs(latency.avgE2eMs), formatMs(cmpLatency?.avgE2eMs)),
                  compareLabel,
                  compareValue: compareLabel ? formatMs(cmpLatency?.avgE2eMs) : undefined,
                })),
              h('div', { className: 'dsh-perf-perf-dist' },
                h('table', { className: 'dsh-perf-table dsh-perf-dist-table' },
                  h('thead', null,
                    h('tr', null,
                      h('th', { scope: 'col' }, t('perf.percentiles')),
                      h('th', { scope: 'col', className: 'dsh-perf-num' }, t('perf.p50')),
                      h('th', { scope: 'col', className: 'dsh-perf-num' }, t('perf.p90')),
                      h('th', { scope: 'col', className: 'dsh-perf-num' }, t('perf.p95')),
                      h('th', { scope: 'col', className: 'dsh-perf-num' }, t('perf.spread')))),
                  h('tbody', null,
                    percentileRows.map((row) => {
                      const q = latency.quantiles?.[row.key] || {};
                      return h('tr', { key: row.key },
                        h('td', null, row.label),
                        h('td', { className: 'dsh-perf-num' }, row.format(q.p50)),
                        h('td', { className: 'dsh-perf-num' }, row.format(q.p90)),
                        h('td', { className: 'dsh-perf-num' }, row.format(q.p95)),
                        h('td', { className: 'dsh-perf-num' },
                          h(RangeBar, {
                            t,
                            p50: q.p50,
                            p90: q.p90,
                            p95: q.p95,
                            sampleCount: latency.samples?.[row.key],
                          })));
                    }))),
                h('div', { className: 'dsh-perf-dist-legend' },
                  h('span', { className: 'dsh-perf-dist-legend-item' },
                    h('span', { className: 'dsh-perf-dot', style: { backgroundColor: '#38BDF8' } }),
                    t('perf.spread.p50')),
                  h('span', { className: 'dsh-perf-dist-legend-item' },
                    h('span', { className: 'dsh-perf-dot', style: { backgroundColor: '#3B82F6' } }),
                    t('perf.spread.p90')),
                  h('span', { className: 'dsh-perf-dist-legend-item' },
                    h('span', { className: 'dsh-perf-dot', style: { backgroundColor: '#F59E0B' } }),
                    t('perf.spread.p95'))))),
            h(SampleLine, { t, sample, includeSkipped: true }))
          : activeTab === 'requests'
            ? slowTab
            : activeTab === 'projects'
              ? projectsTab
              : activeTab === 'promptBuckets'
                ? promptBucketTab
                : activeTab === 'changes'
                  ? configChangeTab
                  : activeTab === 'quality'
                    ? qualityTab
                    : sortedModels.length === 0
                ? h('div', { className: 'dsh-perf-card-body dsh-perf-empty-cell' }, t('models.empty'))
                : h(React.Fragment, null,
              totalShareWeight > 0
                ? h('div', { className: 'dsh-perf-share-wrap' },
                  h('div', { className: 'dsh-perf-share-head' },
                    h('span', null, shareByTokens ? t('models.share.tokens') : t('models.share.requests'))),
                  h('div', { className: 'dsh-perf-share-bar' },
                    shownModels.map((item) => {
                      const weight = shareByTokens ? (item.totalTokens || 0) : (item.requests || 0);
                      if (weight <= 0) return null;
                      const pct = (weight / totalShareWeight) * 100;
                      const color = colorForModel(shownModelKey(item), colorMap);
                      const selected = activeModelKey === shownModelKey(item);
                      return h('button', {
                        key: item.key,
                        type: 'button',
                        className: 'dsh-perf-share-seg',
                        style: {
                          width: `${pct}%`,
                          backgroundColor: color,
                          opacity: activeModelKey !== null && !selected ? 0.32 : 1,
                        },
                        'aria-label': `${shownModelLabel(item)} ${pct.toFixed(1)}%`,
                        onClick: () => onToggleModel(shownModelKey(item)),
                        ...tipProps(tipCtx, modelShareTip(item)),
                      });
                    })),
                  h('div', { className: 'dsh-perf-share-chips' },
                    shownModels.slice(0, 6).map((item) => {
                      const weight = shareByTokens ? (item.totalTokens || 0) : (item.requests || 0);
                      const pct = totalShareWeight > 0 ? (weight / totalShareWeight) * 100 : 0;
                      return h('button', {
                        key: item.key,
                        type: 'button',
                        className: `dsh-perf-model-chip dsh-perf-model-chip--btn ${activeModelKey === shownModelKey(item) ? 'dsh-perf-model-chip--active' : ''}`,
                        onClick: () => onToggleModel(shownModelKey(item)),
                        ...tipProps(tipCtx, modelShareTip(item)),
                      },
                      h('span', { className: 'dsh-perf-dot', style: { backgroundColor: colorForModel(shownModelKey(item), colorMap) } }),
                      h('span', { className: 'dsh-perf-model-name' }, shownModelLabel(item)),
                      h('span', { className: 'dsh-perf-provider-tag' }, `${pct.toFixed(1)}%`));
                    })))
                : null,
              h('div', { className: 'dsh-perf-table-scroll' },
                h('table', { className: 'dsh-perf-table dsh-perf-model-table' },
                  h('thead', null,
                    h('tr', null,
                      h('th', { scope: 'col' }, t('models.col.model')),
                      h('th', { scope: 'col', className: 'dsh-perf-num' }, t('models.col.requests')),
                      h('th', { scope: 'col', className: 'dsh-perf-num' }, t('models.col.tokens')),
                      h('th', { scope: 'col', className: 'dsh-perf-num' }, t('models.col.cache')),
                      h('th', { scope: 'col', className: 'dsh-perf-num' }, t('models.col.coverage')),
                      h('th', { scope: 'col', className: 'dsh-perf-num' }, t('models.col.ttft')),
                      h('th', { scope: 'col', className: 'dsh-perf-num' }, t('models.col.tpot')),
                      h('th', { scope: 'col', className: 'dsh-perf-num' }, t('models.col.speed')),
                      h('th', { scope: 'col', className: 'dsh-perf-num' }, t('models.col.sessions')),
                      h('th', { scope: 'col', className: 'dsh-perf-num' }, t('models.col.action')))),
                  h('tbody', null, shownModels.map((item) => {
                    const selected = activeModelKey === shownModelKey(item);
                    const color = colorForModel(shownModelKey(item), colorMap);
                    const reqPct = item.requestShare !== null && item.requestShare !== undefined
                      ? `${(item.requestShare * 100).toFixed(1)}%`
                      : '—';
                    const cachePct = item.cacheHitRate !== null && item.cacheHitRate !== undefined
                      ? Math.max(0, Math.min(100, item.cacheHitRate * 100))
                      : 0;
                    const cacheTip = t('tip.modelCache', {
                      cached: formatTokens(item.cacheReadTokens),
                      prompt: formatTokens(item.promptTokens),
                      percent: formatPercent(item.cacheHitRate),
                    });
                    return h('tr', {
                      key: item.key,
                      className: `dsh-perf-model-row ${selected ? 'dsh-perf-model-row--active' : ''}`,
                      onClick: () => onToggleModel(shownModelKey(item)),
                    },
                    h('td', null,
                      h('div', { className: 'dsh-perf-model-cell' },
                        h('span', { className: 'dsh-perf-dot', style: { backgroundColor: color } }),
                        h('div', { className: 'dsh-perf-model-stack' },
                          h('div', { className: 'dsh-perf-model-name', title: shownModelLabel(item) }, shownModelLabel(item)),
                          h('div', { className: 'dsh-perf-model-sub' },
                            h('span', { className: 'dsh-perf-provider-tag' }, item.provider || t('common.unknownProvider')),
                            effortView
                              ? h('span', { className: 'dsh-perf-badge' },
                                t('models.effortTag', { effort: item.reasoningEffort ?? t('models.effortDefault') }))
                              : null)))),
                    h('td', { className: 'dsh-perf-num' },
                      h('div', null, `${formatNumber(item.requests)} · ${reqPct}`),
                      h('div', { className: 'dsh-perf-mini-bar-wrap', ...tipProps(tipCtx, modelShareTip(item)) },
                        h('span', { className: 'dsh-perf-mini-track' },
                          h('span', {
                            className: 'dsh-perf-mini-fill',
                            style: {
                              width: `${Math.max(2, (item.requestShare || 0) * 100)}%`,
                              backgroundColor: color,
                              display: 'block',
                            },
                          })))),
                    h('td', { className: 'dsh-perf-num' },
                      h('div', null, formatTokens(item.totalTokens)),
                      h('div', { className: 'dsh-perf-subval' }, t('models.inOut', {
                        in: formatTokens(item.promptTokens),
                        out: formatTokens(item.outputTokens),
                      }))),
                    h('td', { className: 'dsh-perf-num' },
                      h('div', { className: 'dsh-perf-mini-bar-wrap', ...tipProps(tipCtx, cacheTip) },
                        h('span', { className: 'dsh-perf-mini-track' },
                          h('span', {
                            className: 'dsh-perf-mini-fill',
                            style: {
                              width: `${cachePct}%`,
                              backgroundColor: cacheColorVar(item.cacheHitRate),
                              display: 'block',
                            },
                          })),
                        h('span', { className: `dsh-perf-tone--${cacheTone(item.cacheHitRate)}` },
                          formatPercent(item.cacheHitRate)))),
                    h('td', { className: 'dsh-perf-num', ...tipProps(tipCtx, t('models.coverage.tip', {
                      usage: formatNumber(item.usageRequests),
                      ttft: formatNumber(item.ttftSamples),
                      total: formatNumber(item.requests),
                    })) },
                      h('div', { className: item.usageCoverage !== null && item.usageCoverage !== undefined && item.usageCoverage < 0.8 ? 'dsh-perf-tone--bad' : '' },
                        t('models.coverage.usage', { value: formatPercent(item.usageCoverage) })),
                      h('div', { className: 'dsh-perf-subval' },
                        t('models.coverage.ttft', { value: formatPercent(item.ttftCoverage) }))),
                    h('td', { className: 'dsh-perf-num' },
                      h('div', null, formatMs(item.avgTtftMs)),
                      h('div', { className: 'dsh-perf-subval' }, `P95 ${formatMs(item.p95TtftMs)}`)),
                    h('td', { className: 'dsh-perf-num' }, formatMs(item.avgTpotMs)),
                    h('td', { className: 'dsh-perf-num' }, formatSpeedWithUnit(t, item.avgSpeedTps)),
                    h('td', { className: 'dsh-perf-num' }, formatNumber(item.sessions)),
                    h('td', { className: 'dsh-perf-num' },
                      h('button', {
                        type: 'button',
                        className: 'dsh-perf-view-button',
                        'aria-pressed': selected,
                        onClick: (event) => {
                          event.stopPropagation();
                          onToggleModel(shownModelKey(item));
                        },
                      }, selected ? t('models.action.selected') : t('models.action.filter'))));
                  }))))));
    }

    function pageItems(current, total) {
      if (total <= 7) {
        return Array.from({ length: total }, (_, i) => i + 1);
      }
      const items = [1];
      const start = Math.max(2, current - 1);
      const end = Math.min(total - 1, current + 1);
      if (start > 2) items.push('...');
      for (let i = start; i <= end; i += 1) items.push(i);
      if (end < total - 1) items.push('...');
      items.push(total);
      return items;
    }

    function InsightsCard({ t, data, compareLabel, onShowSlowest }) {
      const { latency, sample, models, comparison } = data;
      const items = [];
      const ttftDelta = comparison?.deltas?.avgTtftMs;
      if (
        compareLabel
        && ttftDelta
        && ttftDelta.pct !== null
        && ttftDelta.pct !== undefined
        && Number.isFinite(ttftDelta.pct)
      ) {
        items.push(t('insights.ttftTrend', {
          current: formatMs(latency.avgTtftMs),
          previous: formatMs(comparison?.latency?.avgTtftMs),
          label: compareLabel,
          change: formatDeltaPct(ttftDelta),
        }));
      } else if (latency.avgTtftMs !== null && latency.avgTtftMs !== undefined) {
        items.push(t('insights.ttftOnly', { current: formatMs(latency.avgTtftMs) }));
      }

      if (Array.isArray(models) && models.length > 1) {
        let slowestModel = null;
        for (const item of models) {
          if (item.avgTtftMs === null || item.avgTtftMs === undefined) continue;
          if (slowestModel === null || item.avgTtftMs > slowestModel.avgTtftMs) slowestModel = item;
        }
        if (slowestModel !== null) {
          items.push(t('insights.slowestModel', {
            model: modelLabel(t, slowestModel.model),
            ttft: formatMs(slowestModel.avgTtftMs),
            p95: formatMs(slowestModel.p95TtftMs),
          }));
        }
      }

      const incomplete = (sample.unfinishedSteps ?? 0) + (sample.interruptedSteps ?? 0);
      if ((sample.retries ?? 0) + incomplete > 0) {
        items.push(t('insights.quality', {
          retries: formatNumber(sample.retries ?? 0),
          incomplete: formatNumber(incomplete),
          usage: formatPercent(sample.usageCoverage),
        }));
      }

      const subagentSplit = data.subagents?.subagent;
      if (subagentSplit && subagentSplit.sessions > 0) {
        items.push(t('insights.subagent', {
          sessions: formatNumber(subagentSplit.sessions),
          reqShare: formatPercent(subagentSplit.requestShare),
          tokShare: formatPercent(subagentSplit.tokenShare),
        }));
      }

      const slowestRequest = Array.isArray(data.slowRequests) ? data.slowRequests[0] : null;
      if (items.length === 0 && slowestRequest === null) return null;

      return h('section', { className: 'dsh-perf-card dsh-perf-insights' },
        h('span', { className: 'dsh-perf-insights-title' }, t('insights.title')),
        h('ul', { className: 'dsh-perf-insights-list' },
          items.map((text, index) => h('li', { key: index, className: 'dsh-perf-insight' },
            h('span', { className: 'dsh-perf-insight-dot', 'aria-hidden': true }),
            h('span', null, text))),
          slowestRequest !== null
            ? h('li', { className: 'dsh-perf-insight' },
              h('span', { className: 'dsh-perf-insight-dot', 'aria-hidden': true }),
              h('span', null, t('insights.slowestRequest', {
                model: modelLabel(t, slowestRequest.model),
                modelMs: formatMs(slowestRequest.modelMs),
                ttft: formatMs(slowestRequest.ttftMs),
              })),
              h('button', {
                type: 'button',
                className: 'dsh-perf-insight-link',
                onClick: onShowSlowest,
              }, t('insights.viewSlowest')))
            : null));
    }

    function HeatmapCard({ t, heatmap }) {
      const tipCtx = useContext(TooltipContext);
      const [metric, setMetric] = useState('requests');
      const cells = Array.isArray(heatmap?.cells) ? heatmap.cells : [];
      if (cells.length === 0) return null;

      const cellAt = new Map(cells.map((cell) => [`${cell.weekday}:${cell.hour}`, cell]));
      const valueOf = (cell) => (metric === 'ttft' ? cell.avgTtftMs : cell.requests);
      const maxValue = Math.max(1, ...cells.map((cell) => {
        const value = valueOf(cell);
        return value !== null && value !== undefined && Number.isFinite(value) ? value : 0;
      }));
      let peak = null;
      for (const cell of cells) {
        if (peak === null || (cell.requests ?? 0) > (peak.requests ?? 0)) peak = cell;
      }
      const dayLabel = (weekday) => t(`heatmap.day.${weekday}`);
      const hourLabel = (hour) => String(hour).padStart(2, '0');

      const grid = [
        h('span', { key: 'corner', className: 'dsh-perf-heatmap-corner' }),
      ];
      for (let hour = 0; hour < 24; hour += 1) {
        grid.push(h('span', { key: `h-${hour}`, className: 'dsh-perf-heatmap-hour' }, hourLabel(hour)));
      }
      for (let weekday = 0; weekday < 7; weekday += 1) {
        grid.push(h('span', { key: `d-${weekday}`, className: 'dsh-perf-heatmap-day' }, dayLabel(weekday)));
        for (let hour = 0; hour < 24; hour += 1) {
          const cell = cellAt.get(`${weekday}:${hour}`) ?? { weekday, hour, requests: 0, avgTtftMs: null };
          const value = valueOf(cell);
          const hasValue = value !== null && value !== undefined && Number.isFinite(value);
          const ratio = hasValue && maxValue > 0 ? Math.max(0, Math.min(1, value / maxValue)) : 0;
          const tip = t('heatmap.tip', {
            day: dayLabel(weekday),
            hour: hourLabel(hour),
            requests: formatNumber(cell.requests ?? 0),
            ttft: formatMs(cell.avgTtftMs),
          });
          grid.push(h('div', {
            key: `c-${weekday}-${hour}`,
            className: 'dsh-perf-heatmap-cell',
            role: 'img',
            'aria-label': tip,
            style: hasValue
              ? {
                backgroundColor: `color-mix(in srgb, ${metric === 'ttft' ? '#F59E0B' : 'var(--perf-accent)'} ${Math.round(12 + ratio * 88)}%, var(--dsw-alias-bg-layer-2))`,
              }
              : undefined,
            ...tipProps(tipCtx, tip),
          }));
        }
      }

      return h('section', { className: 'dsh-perf-card dsh-perf-heatmap-card' },
        h('div', { className: 'dsh-perf-card-head' },
          h('div', { className: 'dsh-perf-card-head-left' },
            h('h2', null, t('heatmap.title')),
            h('span', { className: 'dsh-perf-badge' }, t('heatmap.subtitle'))),
          h('div', { className: 'dsh-perf-seg dsh-perf-seg--compact', role: 'group', 'aria-label': t('heatmap.title') },
            ['requests', 'ttft'].map((id) => h('button', {
              key: id,
              type: 'button',
              'aria-pressed': metric === id,
              onClick: () => setMetric(id),
            }, t(`heatmap.metric.${id}`))))),
        h('div', { className: 'dsh-perf-card-body' },
          h('div', { className: 'dsh-perf-heatmap-hint' },
            t('heatmap.hint'),
            peak !== null && (peak.requests ?? 0) > 0
              ? ` · ${t('heatmap.peak', {
                day: dayLabel(peak.weekday),
                hour: hourLabel(peak.hour),
                requests: formatNumber(peak.requests),
              })}`
              : null),
          h('div', { className: 'dsh-perf-heatmap-area' },
            h('div', { className: 'dsh-perf-heatmap-grid' }, grid))));
    }

    function Overview({
      data,
      t,
      range,
      onOpenSession,
      query,
      onQueryChange,
      sortBy,
      onSortChange,
      hideSubagents,
      onHideSubagentsChange,
      modelKey,
      onToggleModel,
      analysisTab,
      onAnalysisTabChange,
      page,
      onPageChange,
      pageSize,
      onPageSizeChange,
      colorMap,
    }) {
      const tipCtx = useContext(TooltipContext);
      const analysisCardRef = useRef(null);
      const { cards, latency, sample } = data;
      const comparison = data.comparison ?? null;
      const compareLabel = range !== 'all' && comparison !== null
        ? (translate(t, `compare.label.${range}`) || null)
        : null;
      const cmpCards = comparison?.cards;
      const cmpDeltas = comparison?.deltas;
      const models = Array.isArray(data.models) ? data.models : [];

      const sessions = useMemo(() => {
        const needle = query.trim().toLowerCase();
        const list = data.sessions.filter((session) => {
          if (hideSubagents && session.isSubagent) return false;
          if (needle === '') return true;
          const title = (session.title || '').toLowerCase();
          const cwd = (session.cwd || '').toLowerCase();
          const modelNames = Array.isArray(session.models)
            ? session.models.map((m) => `${m.model || ''} ${m.provider || ''}`).join(' ').toLowerCase()
            : '';
          return title.includes(needle) || cwd.includes(needle) || modelNames.includes(needle);
        });
        const value = (session, key) => session[key] ?? 0;
        return [...list].sort((left, right) => {
          if (sortBy === 'tokens') return value(right, 'totalTokens') - value(left, 'totalTokens');
          if (sortBy === 'requests') return value(right, 'requests') - value(left, 'requests');
          if (sortBy === 'ttft') return (left.avgTtftMs ?? Infinity) - (right.avgTtftMs ?? Infinity);
          if (sortBy === 'e2e') return (left.avgE2eMs ?? Infinity) - (right.avgE2eMs ?? Infinity);
          if (sortBy === 'cache') return (right.cacheHitRate ?? -1) - (left.cacheHitRate ?? -1);
          return value(right, 'lastActivityAt') - value(left, 'lastActivityAt');
        });
      }, [data.sessions, query, sortBy, hideSubagents]);

      const totalSessions = sessions.length;
      const totalPages = Math.max(1, Math.ceil(totalSessions / pageSize));
      const safePage = Math.min(page, totalPages);
      const startIndex = (safePage - 1) * pageSize;
      const visibleSessions = sessions.slice(startIndex, startIndex + pageSize);

      const maxSessionTokens = useMemo(
        () => sessions.reduce((max, item) => Math.max(max, item.totalTokens || 0), 0),
        [sessions],
      );

      const totalTokensDenom = Math.max(
        1,
        (cards.cacheReadTokens ?? 0) + (cards.uncachedInputTokens ?? 0) + (cards.cacheWriteTokens ?? 0) + (cards.outputTokens ?? 0),
      );
      const uncachedCombined = (cards.uncachedInputTokens ?? 0) + (cards.cacheWriteTokens ?? 0);
      const islOslTotal = (cards.avgIsl ?? 0) + (cards.avgOsl ?? 0);

      const compareTip = (curText, prevText) => (compareLabel && prevText && prevText !== '—'
        ? t('compare.tip', { current: curText, previous: prevText, label: compareLabel })
        : undefined);
      const cacheCompareTip = (() => {
        if (!compareLabel || cmpDeltas?.cacheHitRate?.diff === null || cmpDeltas?.cacheHitRate?.diff === undefined) {
          return undefined;
        }
        const ppVal = (cmpDeltas.cacheHitRate.diff * 100).toFixed(1);
        const ppSigned = cmpDeltas.cacheHitRate.diff > 0 ? `+${ppVal}` : ppVal;
        return t('compare.tipPp', {
          current: formatPercent(cards.cacheHitRate),
          previous: formatPercent(cmpCards?.cacheHitRate),
          pp: ppSigned,
          label: compareLabel,
        });
      })();

      const kpis = h('div', { className: 'dsh-perf-kpis' },
        h(StatCard, {
          title: t('card.tokens'),
          hint: t('hint.tokens'),
          iconKind: 'tokens',
          iconTone: 'brand',
          value: formatTokens(cards.totalTokens),
          delta: cmpDeltas?.totalTokens,
          deltaPolarity: 'neutral',
          deltaTip: compareTip(formatTokens(cards.totalTokens), formatTokens(cmpCards?.totalTokens)),
          compareLabel,
          compareValue: compareLabel ? formatTokens(cmpCards?.totalTokens) : undefined,
          barSegments: [
            {
              value: cards.cacheReadTokens,
              color: 'var(--perf-c-cache)',
              tip: t('tip.tokenSeg', {
                label: t('comp.cacheRead'),
                value: formatTokens(cards.cacheReadTokens),
                percent: formatPercent((cards.cacheReadTokens ?? 0) / totalTokensDenom),
              }),
            },
            {
              value: uncachedCombined,
              color: 'var(--perf-c-uncached)',
              tip: t('tip.tokenSeg', {
                label: t('comp.uncached'),
                value: formatTokens(uncachedCombined),
                percent: formatPercent(uncachedCombined / totalTokensDenom),
              }),
            },
            {
              value: cards.outputTokens,
              color: 'var(--perf-c-output)',
              tip: t('tip.tokenSeg', {
                label: t('comp.output'),
                value: formatTokens(cards.outputTokens),
                percent: formatPercent((cards.outputTokens ?? 0) / totalTokensDenom),
              }),
            },
          ],
          sub: [
            t('card.tokens.sub', { input: formatTokens(cards.promptTokens), output: formatTokens(cards.outputTokens) }),
            t('card.sessions', {
              count: formatNumber(cards.sessions),
              turns: formatNumber(cards.turns),
              models: formatNumber(cards.models ?? models.length),
            }),
          ],
        }),
        h(StatCard, {
          title: t('card.requests'),
          hint: t('hint.requests'),
          iconKind: 'requests',
          iconTone: 'indigo',
          value: formatNumber(cards.requests),
          delta: cmpDeltas?.requests,
          deltaPolarity: 'neutral',
          deltaTip: compareTip(formatNumber(cards.requests), formatNumber(cmpCards?.requests)),
          compareLabel,
          compareValue: compareLabel ? formatNumber(cmpCards?.requests) : undefined,
          badge: t('card.usageBadge', { percent: formatPercent(sample.usageCoverage) }),
          badgeTip: t('tip.usageDetail', {
            reported: formatNumber(sample.usageRequests ?? 0),
            total: formatNumber(sample.completedRequests ?? 0),
          }),
          sub: t('card.requests.sub'),
        }),
        h(StatCard, {
          title: t('card.cache'),
          hint: t('hint.cache'),
          iconKind: 'cache',
          iconTone: 'sky',
          value: formatPercent(cards.cacheHitRate),
          valueTone: cacheTone(cards.cacheHitRate),
          delta: cmpDeltas?.cacheHitRate,
          deltaPolarity: 'higher-better',
          deltaTip: cacheCompareTip,
          compareLabel,
          compareValue: compareLabel ? formatPercent(cmpCards?.cacheHitRate) : undefined,
          barSegments: [
            {
              value: cards.cacheReadTokens,
              color: cacheColorVar(cards.cacheHitRate),
              tip: t('tip.cacheHitBar', {
                cached: formatTokens(cards.cacheReadTokens),
                prompt: formatTokens(cards.promptTokens),
                percent: formatPercent(cards.cacheHitRate),
              }),
            },
            {
              value: Math.max(0, (cards.promptTokens ?? 0) - (cards.cacheReadTokens ?? 0)),
              color: 'transparent',
              tip: t('tip.cacheMissBar', {
                uncached: formatTokens(Math.max(0, (cards.promptTokens ?? 0) - (cards.cacheReadTokens ?? 0))),
                prompt: formatTokens(cards.promptTokens),
                percent: cards.promptTokens > 0
                  ? formatPercent(Math.max(0, cards.promptTokens - (cards.cacheReadTokens ?? 0)) / cards.promptTokens)
                  : '—',
              }),
            },
          ],
          sub: t('card.cache.sub', { cached: formatTokens(cards.cacheReadTokens), input: formatTokens(cards.promptTokens) }),
        }),
        h(StatCard, {
          title: t('card.islOsl'),
          hint: t('hint.islOsl'),
          iconKind: 'ratio',
          iconTone: 'violet',
          value: `${formatTokens(cards.avgIsl)} / ${formatTokens(cards.avgOsl)}`,
          delta: cmpDeltas?.avgIsl,
          deltaPolarity: 'neutral',
          deltaTip: compareTip(
            `${formatTokens(cards.avgIsl)} / ${formatTokens(cards.avgOsl)}`,
            `${formatTokens(cmpCards?.avgIsl)} / ${formatTokens(cmpCards?.avgOsl)}`,
          ),
          compareLabel,
          compareValue: compareLabel ? `${formatTokens(cmpCards?.avgIsl)} / ${formatTokens(cmpCards?.avgOsl)}` : undefined,
          barSegments: islOslTotal > 0
            ? [
              {
                value: cards.avgIsl,
                color: 'var(--perf-c-prefill)',
                tip: t('tip.islOsl', {
                  label: t('tip.isl'),
                  value: formatTokens(cards.avgIsl),
                  percent: formatPercent((cards.avgIsl ?? 0) / islOslTotal),
                }),
              },
              {
                value: cards.avgOsl,
                color: 'var(--perf-c-output)',
                tip: t('tip.islOsl', {
                  label: t('tip.osl'),
                  value: formatTokens(cards.avgOsl),
                  percent: formatPercent((cards.avgOsl ?? 0) / islOslTotal),
                }),
              },
            ]
            : [],
          sub: t('card.islOsl.sub'),
        }));

      const vizRow = h('div', { className: 'dsh-perf-viz-row' },
        h(TrendCard, { t, trend: data.trend }),
        h(CompositionCard, { t, composition: data.composition }));

      const heatmapCard = h(HeatmapCard, { t, heatmap: data.heatmap });

      const openSlowRequest = (item) => {
        const session = data.sessions.find((entry) => entry.sessionId === item.sessionId);
        if (session) onOpenSession(session, item.turn);
      };

      const openConfigSession = (change) => {
        const session = data.sessions.find((entry) => entry.sessionId === change.sessionId);
        if (session) onOpenSession(session);
      };

      const showSlowestRequests = () => {
        onAnalysisTabChange('requests');
        requestAnimationFrame(() => {
          analysisCardRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
        });
      };

      const insightsCard = h(InsightsCard, {
        t,
        data,
        compareLabel,
        onShowSlowest: showSlowestRequests,
      });

      const analysisTabs = h(AnalysisTabCard, {
        t,
        activeTab: analysisTab,
        onTabChange: onAnalysisTabChange,
        latency,
        comparison,
        compareLabel,
        sample,
        models,
        modelEfforts: data.modelEfforts,
        reliability: data.reliability,
        slowRequests: data.slowRequests,
        projects: data.projects,
        promptBuckets: data.promptBuckets,
        configChanges: data.configChanges,
        onOpenSlowRequest: openSlowRequest,
        onOpenConfigSession: openConfigSession,
        activeModelKey: modelKey,
        onToggleModel,
        colorMap,
        cardRef: analysisCardRef,
      });

      const sessionRows = visibleSessions.map((session) => {
        const title = session.title || t('sessions.untitled');
        const meta = [];
        if (session.running) {
          meta.push(h('span', { className: 'dsh-perf-badge dsh-perf-badge-running', key: 'running' },
            h('span', { className: 'dsh-perf-pulse', 'aria-hidden': true }),
            t('sessions.running')));
        }
        if (session.isSubagent) meta.push(h('span', { className: 'dsh-perf-badge', key: 'subagent' }, t('sessions.subagent')));
        if (session.cwd) {
          meta.push(h('span', {
            className: 'dsh-perf-session-path',
            key: 'cwd',
            ...tipProps(tipCtx, session.cwd),
          }, pathBasename(session.cwd)));
        }
        const sessionModels = Array.isArray(session.models) ? session.models : [];
        const primary = sessionModels[0] ?? (
          session.primaryModel
            ? { key: session.primaryModelKey, model: session.primaryModel, provider: session.primaryProvider, requests: session.requests }
            : null
        );
        const extraModels = Math.max(0, sessionModels.length - 1);
        const modelTipLines = sessionModels.length > 0
          ? sessionModels.map((m) => `${modelLabel(t, m.model)}${m.provider ? ` (${m.provider})` : ''}: ${formatNumber(m.requests)}`)
          : undefined;
        const tokenBarPct = maxSessionTokens > 0 ? Math.max(2, ((session.totalTokens || 0) / maxSessionTokens) * 100) : 0;
        const tokenTip = t('tip.sessionTokens', {
          total: formatTokens(session.totalTokens),
          in: formatTokens(session.promptTokens),
          out: formatTokens(session.outputTokens),
          cached: formatTokens(session.cacheReadTokens),
        });
        const cacheTip = t('tip.modelCache', {
          cached: formatTokens(session.cacheReadTokens),
          prompt: formatTokens(session.promptTokens),
          percent: formatPercent(session.cacheHitRate),
        });

        return h('tr', {
          key: session.sessionId,
          className: 'dsh-perf-session-row',
          onClick: () => onOpenSession(session),
        },
        h('td', null,
          h('button', {
            type: 'button',
            className: 'dsh-perf-session-link',
            title,
            'aria-label': t('sessions.open', { title }),
            onClick: (event) => {
              event.stopPropagation();
              onOpenSession(session);
            },
          }, title),
          meta.length > 0 ? h('div', { className: 'dsh-perf-session-sub' }, meta) : null),
        h('td', null,
          primary
            ? h(ModelChip, {
              t,
              model: primary.model,
              provider: primary.provider,
              modelKey: primary.key,
              colorMap,
              extraCount: extraModels,
              tipLines: modelTipLines,
            })
            : h('span', { className: 'dsh-perf-empty-cell' }, '—')),
        h('td', { className: 'dsh-perf-num' }, formatLocalTime(session.lastActivityAt)),
        h('td', { className: 'dsh-perf-num' }, formatNumber(session.turns)),
        h('td', { className: 'dsh-perf-num' }, formatNumber(session.requests)),
        h('td', { className: 'dsh-perf-num' },
          h('div', { className: 'dsh-perf-mini-bar-wrap', ...tipProps(tipCtx, tokenTip) },
            maxSessionTokens > 0
              ? h('span', { className: 'dsh-perf-mini-track' },
                h('span', {
                  className: 'dsh-perf-mini-fill',
                  style: {
                    width: `${tokenBarPct}%`,
                    backgroundColor: 'var(--perf-c-cache)',
                    display: 'block',
                  },
                }))
              : null,
            h('span', null, formatTokens(session.totalTokens)))),
        h('td', { className: 'dsh-perf-num' },
          h('span', {
            className: `dsh-perf-tone--${cacheTone(session.cacheHitRate)}`,
            ...tipProps(tipCtx, cacheTip),
          }, formatPercent(session.cacheHitRate))),
        h('td', { className: 'dsh-perf-num' }, formatMs(session.avgTtftMs)),
        h('td', { className: 'dsh-perf-num' }, formatMs(session.avgE2eMs)),
        h('td', { className: 'dsh-perf-num dsh-perf-chevron-cell', 'aria-hidden': true }, '›'));
      });

      const fromRow = totalSessions === 0 ? 0 : startIndex + 1;
      const toRow = Math.min(totalSessions, startIndex + visibleSessions.length);
      const pagination = totalSessions > 0
        ? h('div', { className: 'dsh-perf-pagination' },
          h('span', null, t('sessions.page.summary', {
            from: formatNumber(fromRow),
            to: formatNumber(toRow),
            total: formatNumber(totalSessions),
          })),
          h('div', { className: 'dsh-perf-page-controls' },
            h('select', {
              className: 'dsh-perf-page-select',
              value: String(pageSize),
              'aria-label': t('sessions.page.sizeLabel'),
              onChange: (event) => onPageSizeChange(Number(event.target.value) || 10),
            }, PAGE_SIZES.map((sz) => h('option', { key: sz, value: String(sz) },
              t('sessions.page.sizeOption', { count: sz })))),
            h('button', {
              type: 'button',
              className: 'dsh-perf-page-btn',
              disabled: safePage <= 1,
              onClick: () => onPageChange(safePage - 1),
            }, t('sessions.page.prev')),
            pageItems(safePage, totalPages).map((item, idx) => (
              item === '...'
                ? h('span', { key: `el-${idx}`, className: 'dsh-perf-page-ellipsis' }, '…')
                : h('button', {
                  key: `p-${item}`,
                  type: 'button',
                  className: 'dsh-perf-page-btn',
                  'aria-current': item === safePage ? 'page' : undefined,
                  'aria-label': t('sessions.page.pageN', { page: item }),
                  onClick: () => onPageChange(item),
                }, String(item))
            )),
            h('button', {
              type: 'button',
              className: 'dsh-perf-page-btn',
              disabled: safePage >= totalPages,
              onClick: () => onPageChange(safePage + 1),
            }, t('sessions.page.next'))))
        : null;

      const sessionsSection = h('section', null,
        h('div', { className: 'dsh-perf-section-head' },
          h('h2', null, t('sessions.title')),
          h('span', { className: 'dsh-perf-section-count' }, t('sessions.count', { count: formatNumber(totalSessions) }))),
        h('div', { className: 'dsh-perf-sessions-tools' },
          h('input', {
            className: 'dsh-perf-search',
            type: 'search',
            value: query,
            placeholder: t('sessions.search'),
            'aria-label': t('sessions.search'),
            onChange: (event) => onQueryChange(event.target.value),
          }),
          models.length > 0 || modelKey !== null
            ? h('select', {
              className: 'dsh-perf-select',
              value: modelKey || '',
              'aria-label': t('filter.model.label'),
              onChange: (event) => onToggleModel(event.target.value || null, true),
            }, renderModelOptions(t, models, modelKey, false))
            : null,
          h('select', {
            className: 'dsh-perf-select',
            value: sortBy,
            'aria-label': t('sessions.sort'),
            onChange: (event) => onSortChange(event.target.value),
          },
          h('option', { value: 'activity' }, t('sessions.sort.activity')),
          h('option', { value: 'tokens' }, t('sessions.sort.tokens')),
          h('option', { value: 'requests' }, t('sessions.sort.requests')),
          h('option', { value: 'ttft' }, t('sessions.sort.ttft')),
          h('option', { value: 'e2e' }, t('sessions.sort.e2e')),
          h('option', { value: 'cache' }, t('sessions.sort.cache'))),
          h('button', {
            type: 'button',
            className: 'dsh-perf-toggle-chip',
            'aria-pressed': hideSubagents,
            onClick: () => onHideSubagentsChange(!hideSubagents),
          }, t('sessions.hideSubagents'))),
        totalSessions === 0
          ? h('div', { className: 'dsh-perf-state' },
            h('div', { className: 'dsh-perf-state-body' }, t('sessions.empty')))
          : h('div', { className: 'dsh-perf-table-card' },
            h('div', { className: 'dsh-perf-table-scroll' },
              h('table', { className: 'dsh-perf-table dsh-perf-session-table' },
                h('thead', null,
                  h('tr', null,
                    h('th', { scope: 'col' }, t('sessions.col.session')),
                    h('th', { scope: 'col' }, t('sessions.col.model')),
                    h('th', { scope: 'col', className: 'dsh-perf-num' }, t('sessions.col.activity')),
                    h('th', { scope: 'col', className: 'dsh-perf-num' }, t('sessions.col.turns')),
                    h('th', { scope: 'col', className: 'dsh-perf-num' }, t('sessions.col.requests')),
                    h('th', { scope: 'col', className: 'dsh-perf-num' }, t('sessions.col.tokens')),
                    h('th', { scope: 'col', className: 'dsh-perf-num' }, t('sessions.col.cache')),
                    h('th', { scope: 'col', className: 'dsh-perf-num' }, t('sessions.col.ttft')),
                    h('th', { scope: 'col', className: 'dsh-perf-num' }, t('sessions.col.e2e')),
                    h('th', { scope: 'col', className: 'dsh-perf-num' }, ''))),
                h('tbody', null, sessionRows))),
            pagination));

      return h(React.Fragment, null,
        kpis,
        insightsCard,
        vizRow,
        heatmapCard,
        analysisTabs,
        sessionsSection);
    }

    function SessionDetail({ data, t, expanded, onToggleTurn, showAll, onShowAll, showAllAvailable, colorMap }) {
      const tipCtx = useContext(TooltipContext);
      const { summary } = data;
      const sessionModels = Array.isArray(data.models) ? data.models : [];
      const turns = useMemo(() => [...data.turns].sort((left, right) => right.turn - left.turn), [data.turns]);
      const kpis = [
        { key: 'turns', label: t('detail.kpi.turns'), value: formatNumber(summary.turns) },
        { key: 'requests', label: t('detail.kpi.requests'), value: formatNumber(summary.requests) },
        { key: 'tokens', label: t('detail.kpi.tokens'), value: formatTokens(summary.totalTokens) },
        { key: 'cache', label: t('detail.kpi.cache'), value: formatPercent(summary.cacheHitRate), tone: cacheTone(summary.cacheHitRate) },
        { key: 'ttft', label: t('detail.kpi.ttft'), value: formatMs(summary.avgTtftMs) },
        { key: 'tpot', label: t('detail.kpi.tpot'), value: formatMs(summary.avgTpotMs) },
        { key: 'speed', label: t('detail.kpi.speed'), value: formatSpeedWithUnit(t, summary.avgSpeedTps) },
        { key: 'e2e', label: t('detail.kpi.e2e'), value: formatMs(summary.avgE2eMs) },
      ];
      const sample = detailSample(summary);
      const rows = [];
      for (const turn of turns) {
        const open = expanded.has(turn.turn);
        const status = turn.status || (turn.ended ? 'unknown' : 'running');
        const prompt = turn.prompt || '—';
        const turnModels = Array.isArray(turn.models) ? turn.models : [];
        const primaryTurnModel = turnModels[0] ?? null;
        const turnModelTipLines = turnModels.length > 0
          ? turnModels.map((m) => `${modelLabel(t, m.model)}${m.provider ? ` (${m.provider})` : ''}: ${formatNumber(m.requests)}`)
          : undefined;
        const expandLabel = open
          ? t('detail.collapseTurn', { turn: turn.turn })
          : t('detail.expandTurn', { turn: turn.turn });

        rows.push(h('tr', { key: `turn-${turn.turn}` },
          h('td', null,
            h('button', {
              type: 'button',
              className: 'dsh-perf-expand',
              'aria-expanded': open,
              'aria-label': expandLabel,
              title: expandLabel,
              onClick: () => onToggleTurn(turn.turn),
            }, h(Chevron, { open }))),
          h('td', null, formatNumber(turn.turn)),
          h('td', null,
            h('span', { className: 'dsh-perf-prompt', title: prompt }, prompt),
            turn.partial
              ? h('span', { className: 'dsh-perf-badge', ...tipProps(tipCtx, t('detail.partialHint')) }, t('detail.partial'))
              : null),
          h('td', null,
            primaryTurnModel
              ? h(ModelChip, {
                t,
                model: primaryTurnModel.model,
                provider: primaryTurnModel.provider,
                modelKey: primaryTurnModel.key,
                colorMap,
                extraCount: Math.max(0, turnModels.length - 1),
                tipLines: turnModelTipLines,
              })
              : h('span', { className: 'dsh-perf-empty-cell' }, '—')),
          h('td', { className: 'dsh-perf-num' }, formatLocalTime(turn.startTime)),
          h('td', { className: 'dsh-perf-num' }, formatMs(turn.e2eMs)),
          h('td', { className: 'dsh-perf-num' }, formatMs(turn.ttftMs)),
          h('td', { className: 'dsh-perf-num' }, formatMs(turn.modelMs)),
          h('td', { className: 'dsh-perf-num' }, formatMs(turn.toolMs)),
          h('td', { className: 'dsh-perf-num' }, formatSpeedValue(turn.speedTps)),
          h('td', { className: 'dsh-perf-num' }, formatTokens(turn.outputTokens)),
          h('td', { className: 'dsh-perf-num' }, formatPercent(turn.cacheHitRate)),
          h('td', { className: 'dsh-perf-num' }, formatNumber(turn.steps.length)),
          h('td', null,
            h('span', { className: `dsh-perf-pill dsh-perf-pill--${turnStatusTone(status)}` },
              turnStatusLabel(t, status)))));

        if (!open) continue;
        const stepRows = turn.steps.map((step) => h('tr', { key: `step-${turn.turn}-${step.step}` },
          h('td', null, formatNumber(step.step)),
          h('td', null,
            step.model || step.provider
              ? h(ModelChip, {
                t,
                model: step.model,
                provider: step.provider,
                modelKey: step.modelKey,
                colorMap,
                extraCount: 0,
              })
              : h('span', { className: 'dsh-perf-empty-cell' }, '—')),
          h('td', { className: 'dsh-perf-num' }, formatMs(step.ttftMs)),
          h('td', { className: 'dsh-perf-num' }, formatMs(step.tpotMs)),
          h('td', { className: 'dsh-perf-num' }, formatMs(step.modelMs)),
          h('td', { className: 'dsh-perf-num' }, formatMs(step.decodeMs)),
          h('td', { className: 'dsh-perf-num' }, formatSpeedValue(step.speedTps)),
          h('td', { className: 'dsh-perf-num' }, formatTokens(step.outputTokens)),
          h('td', { className: 'dsh-perf-num' }, formatTokens(step.promptTokens)),
          h('td', { className: 'dsh-perf-num' }, formatPercent(step.cacheHitRate)),
          h('td', { className: 'dsh-perf-num' }, formatMs(step.toolMs)),
          h('td', { className: 'dsh-perf-num' }, formatNumber(step.retries)),
          h('td', null,
            h('span', { className: `dsh-perf-pill dsh-perf-pill--${stepStatusTone(step.status)}` },
              stepStatusLabel(t, step.status)))));

        rows.push(h('tr', { key: `turn-steps-${turn.turn}` },
          h('td', { colSpan: 14, className: 'dsh-perf-turn-open' },
            h('div', { className: 'dsh-perf-steps-panel' },
              h('div', { className: 'dsh-perf-steps-caption' }, t('detail.steps.title')),
              turn.steps.length === 0
                ? h('div', { className: 'dsh-perf-empty-cell' }, t('detail.steps.empty'))
                : h('div', { className: 'dsh-perf-subtable-scroll' },
                  h('table', { className: 'dsh-perf-table dsh-perf-subtable' },
                    h('thead', null,
                      h('tr', null,
                        h('th', { scope: 'col' }, t('detail.steps.step')),
                        h('th', { scope: 'col' }, t('detail.steps.modelName')),
                        h('th', { scope: 'col', className: 'dsh-perf-num' }, t('detail.steps.ttft')),
                        h('th', { scope: 'col', className: 'dsh-perf-num' }, t('detail.steps.tpot')),
                        h('th', { scope: 'col', className: 'dsh-perf-num' }, t('detail.steps.model')),
                        h('th', { scope: 'col', className: 'dsh-perf-num' }, t('detail.steps.decode')),
                        h('th', { scope: 'col', className: 'dsh-perf-num' }, t('detail.steps.speed')),
                        h('th', { scope: 'col', className: 'dsh-perf-num' }, t('detail.steps.output')),
                        h('th', { scope: 'col', className: 'dsh-perf-num' }, t('detail.steps.input')),
                        h('th', { scope: 'col', className: 'dsh-perf-num' }, t('detail.steps.cache')),
                        h('th', { scope: 'col', className: 'dsh-perf-num' }, t('detail.steps.tool')),
                        h('th', { scope: 'col', className: 'dsh-perf-num' }, t('detail.steps.retries')),
                        h('th', { scope: 'col' }, t('detail.steps.status')))),
                    h('tbody', null, stepRows)))))));
      }

      const sessionModelsCard = sessionModels.length > 1
        ? h('section', { className: 'dsh-perf-card dsh-perf-analysis-card' },
          h('div', { className: 'dsh-perf-card-head' },
            h('div', { className: 'dsh-perf-card-head-left' },
              h('h2', null, t('detail.modelsTitle')),
              h('span', { className: 'dsh-perf-badge' }, t('models.count', { count: formatNumber(sessionModels.length) })))),
          h('div', { className: 'dsh-perf-table-scroll' },
            h('table', { className: 'dsh-perf-table dsh-perf-model-table' },
              h('thead', null,
                h('tr', null,
                  h('th', { scope: 'col' }, t('models.col.model')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('models.col.requests')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('models.col.tokens')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('models.col.cache')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('detail.kpi.ttft')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('models.col.tpot')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('models.col.speed')))),
              h('tbody', null, sessionModels.map((item) => h('tr', { key: item.key },
                h('td', null,
                  h('div', { className: 'dsh-perf-model-cell' },
                    h('span', { className: 'dsh-perf-dot', style: { backgroundColor: colorForModel(item.key, colorMap) } }),
                    h('div', { className: 'dsh-perf-model-stack' },
                      h('div', { className: 'dsh-perf-model-name' }, modelLabel(t, item.model)),
                      h('div', { className: 'dsh-perf-model-sub' },
                        h('span', { className: 'dsh-perf-provider-tag' }, item.provider || t('common.unknownProvider')))))),
                h('td', { className: 'dsh-perf-num' },
                  `${formatNumber(item.requests)}${item.requestShare !== null ? ` (${(item.requestShare * 100).toFixed(1)}%)` : ''}`),
                h('td', { className: 'dsh-perf-num' }, formatTokens(item.totalTokens)),
                h('td', { className: 'dsh-perf-num' },
                  h('span', { className: `dsh-perf-tone--${cacheTone(item.cacheHitRate)}` },
                    formatPercent(item.cacheHitRate))),
                h('td', { className: 'dsh-perf-num' }, formatMs(item.avgTtftMs)),
                h('td', { className: 'dsh-perf-num' }, formatMs(item.avgTpotMs)),
                h('td', { className: 'dsh-perf-num' }, formatSpeedWithUnit(t, item.avgSpeedTps))))))))
        : null;

      return h(React.Fragment, null,
        h('div', { className: 'dsh-perf-detail-kpis' },
          kpis.map((item) => h('div', { key: item.key, className: 'dsh-perf-card dsh-perf-kpi-tile' },
            h('div', { className: 'dsh-perf-kpi-label' }, item.label),
            h('div', { className: `dsh-perf-kpi-value ${item.tone ? `dsh-perf-tone--${item.tone}` : ''}` }, item.value)))),
        data.composition
          ? h('div', { className: 'dsh-perf-card dsh-perf-detail-split' },
            h(ExecutionTimeSplit, { t, composition: data.composition, title: t('comp.timeTitle') }))
          : null,
        h(SampleLine, { t, sample, includeSkipped: false, className: 'dsh-perf-detail-sample' }),
        sessionModelsCard,
        h('div', { className: 'dsh-perf-detail-bar' },
          h('h2', { style: { margin: 0, fontSize: '15px', fontWeight: 600 } }, t('detail.turns')),
          showAllAvailable
            ? h('div', { className: 'dsh-perf-seg', role: 'group', 'aria-label': t('detail.turns') },
              h('button', {
                type: 'button',
                'aria-pressed': !showAll,
                onClick: () => onShowAll(false),
              }, t('detail.rangeTurns')),
              h('button', {
                type: 'button',
                'aria-pressed': showAll,
                onClick: () => onShowAll(true),
              }, t('detail.allTurns')))
            : null),
        h('div', { className: 'dsh-perf-table-card' },
          h('div', { className: 'dsh-perf-table-scroll' },
            h('table', { className: 'dsh-perf-table dsh-perf-turn-table' },
              h('thead', null,
                h('tr', null,
                  h('th', { scope: 'col' }, ''),
                  h('th', { scope: 'col' }, t('detail.col.turn')),
                  h('th', { scope: 'col' }, t('detail.col.prompt')),
                  h('th', { scope: 'col' }, t('detail.col.modelName')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('detail.col.start')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('detail.col.e2e')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('detail.col.ttft')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('detail.col.model')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('detail.col.tool')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('detail.col.speed')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('detail.col.output')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('detail.col.cache')),
                  h('th', { scope: 'col', className: 'dsh-perf-num' }, t('detail.col.steps')),
                  h('th', { scope: 'col' }, t('detail.col.status')))),
              h('tbody', null, rows.length > 0
                ? rows
                : h('tr', null, h('td', { colSpan: 14, className: 'dsh-perf-empty-cell' }, t('detail.noTurns'))))))));
    }

    function PerformancePage(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => key;
      const [range, setRange] = useState(readStoredRange);
      const [modelKey, setModelKey] = useState(null);
      const [analysisTab, setAnalysisTab] = useState('latency');
      const [query, setQuery] = useState('');
      const [sortBy, setSortBy] = useState('activity');
      const [hideSubagents, setHideSubagents] = useState(false);
      const [page, setPage] = useState(1);
      const [pageSize, setPageSize] = useState(10);
      const [refreshTick, setRefreshTick] = useState(0);
      const [overview, setOverview] = useState(null);
      const [overviewLoading, setOverviewLoading] = useState(true);
      const [overviewError, setOverviewError] = useState(null);
      const [selectedSession, setSelectedSession] = useState(null);
      const [showAll, setShowAll] = useState(false);
      const [detail, setDetail] = useState(null);
      const [detailLoading, setDetailLoading] = useState(false);
      const [detailError, setDetailError] = useState(null);
      const [expanded, setExpanded] = useState(() => new Set());
      const [tooltip, setTooltip] = useState(null);
      const scrollRef = useRef(null);
      const selectedId = selectedSession === null ? null : selectedSession.sessionId;

      const showTooltip = useCallback((rect, lines) => {
        if (!rect || !Array.isArray(lines) || lines.length === 0) return;
        setTooltip({
          cx: rect.left + rect.width / 2,
          top: rect.top,
          bottom: rect.bottom,
          lines,
        });
      }, []);

      const hideTooltip = useCallback(() => {
        setTooltip(null);
      }, []);

      const tipValue = useMemo(() => ({ show: showTooltip, hide: hideTooltip }), [showTooltip, hideTooltip]);

      useEffect(() => {
        setTooltip(null);
      }, [selectedId, analysisTab, page, range, modelKey]);

      useEffect(() => {
        if (selectedId !== null) return undefined;
        let alive = true;
        const controller = new AbortController();
        setOverviewLoading(true);
        setOverviewError(null);
        const win = rangeWindow(range);
        requestJson(
          'api/dsh-model-performance/overview',
          {
            from: win.from,
            to: win.to,
            ...(win.compareFrom !== null ? { compareFrom: win.compareFrom, compareTo: win.compareTo } : {}),
            modelKey,
            tzOffsetMinutes: new Date().getTimezoneOffset(),
          },
          controller.signal,
        )
          .then(async (value) => {
            if (!alive || controller.signal.aborted) return;
            let resolved = value;
            if (win.compareFrom !== null && value && value.comparison === undefined) {
              try {
                const prevValue = await requestJson(
                  'api/dsh-model-performance/overview',
                  {
                    from: win.compareFrom,
                    to: win.compareTo,
                    modelKey,
                    tzOffsetMinutes: new Date().getTimezoneOffset(),
                  },
                  controller.signal,
                );
                if (!alive || controller.signal.aborted) return;
                resolved = {
                  ...value,
                  comparison: buildClientComparison(
                    value,
                    prevValue,
                    { from: win.compareFrom, to: win.compareTo },
                  ),
                };
              } catch {
                if (!alive || controller.signal.aborted) return;
              }
            }
            if (!alive || controller.signal.aborted) return;
            setOverview(resolved);
            setOverviewLoading(false);
          })
          .catch((error) => {
            if (!alive || controller.signal.aborted) return;
            setOverviewError(error);
            setOverviewLoading(false);
          });
        return () => {
          alive = false;
          controller.abort();
        };
      }, [selectedId, range, modelKey, refreshTick]);

      useEffect(() => {
        try {
          window.localStorage.setItem(RANGE_STORAGE_KEY, range);
        } catch {
          // Storage is optional.
        }
      }, [range]);

      useEffect(() => {
        if (selectedId === null) {
          setDetail(null);
          setDetailError(null);
          setDetailLoading(false);
          return undefined;
        }
        let alive = true;
        const controller = new AbortController();
        setDetailLoading(true);
        setDetailError(null);
        const win = showAll ? { from: null, to: null } : rangeWindow(range);
        requestJson('api/dsh-model-performance/session', { sessionId: selectedId, from: win.from, to: win.to }, controller.signal)
          .then((value) => {
            if (!alive || controller.signal.aborted) return;
            setDetail(value);
            setDetailLoading(false);
          })
          .catch((error) => {
            if (!alive || controller.signal.aborted) return;
            setDetailError(error);
            setDetailLoading(false);
          });
        return () => {
          alive = false;
          controller.abort();
        };
      }, [selectedId, range, showAll, refreshTick]);

      useEffect(() => {
        const node = scrollRef.current;
        if (node !== null) node.scrollTop = 0;
      }, [selectedId]);

      useEffect(() => {
        const onKeyDown = (event) => {
          if (event.key === 'Escape') setTooltip(null);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
      }, []);

      const colorMap = useMemo(() => {
        const list = [];
        if (Array.isArray(overview?.models)) list.push(...overview.models);
        if (Array.isArray(detail?.models)) {
          for (const item of detail.models) {
            if (!list.some((existing) => existing.key === item.key)) list.push(item);
          }
        }
        return createColorMap(list);
      }, [overview?.models, detail?.models]);

      const openSession = useCallback((session, expandTurn = null) => {
        setSelectedSession(session);
        setDetail(null);
        setDetailError(null);
        setShowAll(false);
        setExpanded(expandTurn === null ? new Set() : new Set([expandTurn]));
      }, []);

      const backToOverview = useCallback(() => {
        setSelectedSession(null);
        setDetail(null);
        setDetailError(null);
        setDetailLoading(false);
        setShowAll(false);
        setExpanded(new Set());
      }, []);

      const toggleTurn = useCallback((turn) => {
        setExpanded((previous) => {
          const next = new Set(previous);
          if (next.has(turn)) next.delete(turn);
          else next.add(turn);
          return next;
        });
      }, []);

      const changeShowAll = useCallback((value) => {
        setShowAll(value);
        setDetail(null);
        setDetailError(null);
        setExpanded(new Set());
      }, []);

      const toggleModel = useCallback((nextKey, forceExact = false) => {
        setOverviewError(null);
        setPage(1);
        setModelKey((prev) => {
          if (forceExact) return nextKey || null;
          if (!nextKey) return null;
          return prev === nextKey ? null : nextKey;
        });
      }, []);

      const changeQuery = useCallback((next) => {
        setQuery(next);
        setPage(1);
      }, []);

      const changeSortBy = useCallback((next) => {
        setSortBy(next);
        setPage(1);
      }, []);

      const changeHideSubagents = useCallback((next) => {
        setHideSubagents(next);
        setPage(1);
      }, []);

      const changePageSize = useCallback((next) => {
        setPageSize(next);
        setPage(1);
      }, []);

      const changeRange = (next) => {
        if (next === range) {
          if (showAll) changeShowAll(false);
          return;
        }
        setRange(next);
        setPage(1);
        setOverviewError(null);
        setDetail(null);
        setDetailError(null);
        setShowAll(false);
        setExpanded(new Set());
      };

      const refresh = () => setRefreshTick((value) => value + 1);
      const loading = selectedId === null ? overviewLoading : detailLoading;

      const activeModelInfo = useMemo(() => {
        if (!modelKey || !Array.isArray(overview?.models)) return null;
        return overview.models.find((m) => m.key === modelKey) ?? null;
      }, [modelKey, overview?.models]);

      let headingMain;
      if (selectedId === null) {
        headingMain = h('div', { className: 'dsh-perf-heading-main' },
          h('h1', { className: 'dsh-perf-title' }, t('page.title')),
          h('p', { className: 'dsh-perf-subtitle' }, t('page.subtitle')));
      } else {
        const meta = detail?.session ?? selectedSession;
        const title = meta?.title || t('sessions.untitled');
        const bits = [];
        if (meta?.cwd) bits.push(meta.cwd);
        if (meta?.isSubagent) bits.push(t('sessions.subagent'));
        if (meta?.running) bits.push(t('sessions.running'));
        if (meta?.updatedAt) bits.push(t('detail.updatedAt', { time: formatLocalTime(meta.updatedAt) }));
        if ((meta?.modelSwitchCount ?? 0) > 0) bits.push(t('detail.switches', { count: formatNumber(meta.modelSwitchCount) }));
        const headModels = Array.isArray(detail?.models) && detail.models.length > 0
          ? detail.models
          : Array.isArray(selectedSession?.models)
            ? selectedSession.models
            : [];
        headingMain = h('div', { className: 'dsh-perf-heading-main' },
          h('div', { className: 'dsh-perf-backline' },
            h('button', { type: 'button', className: 'dsh-perf-back', onClick: backToOverview },
              h('span', { 'aria-hidden': true }, '←'),
              ' ',
              t('detail.back'))),
          h('h1', { className: 'dsh-perf-title', title }, title),
          bits.length > 0 ? h('p', { className: 'dsh-perf-subtitle' }, bits.join(' · ')) : null,
          headModels.length > 0
            ? h('div', { className: 'dsh-perf-detail-models-head' },
              headModels.map((item) => h(ModelChip, {
                key: item.key,
                t,
                model: item.model,
                provider: item.provider,
                modelKey: item.key,
                colorMap,
                extraCount: 0,
              })))
            : null);
      }

      let content;
      if (selectedId === null) {
        if (overviewError && overview === null) {
          content = h(ErrorState, { t, error: overviewError, onRetry: refresh });
        } else if (overview === null) {
          content = h(LoadingState, { label: t('common.loading') });
        } else if (
          overview.sessions.length === 0
          && overview.cards.requests === 0
          && overview.sample.turns === 0
          && overview.sample.turnsStarted === 0
          && (overview.models?.length ?? 0) === 0
        ) {
          content = h(EmptyState, { t });
        } else {
          content = h(Overview, {
            data: overview,
            t,
            range,
            onOpenSession: openSession,
            query,
            onQueryChange: changeQuery,
            sortBy,
            onSortChange: changeSortBy,
            hideSubagents,
            onHideSubagentsChange: changeHideSubagents,
            modelKey,
            onToggleModel: toggleModel,
            analysisTab,
            onAnalysisTabChange: setAnalysisTab,
            page,
            onPageChange: setPage,
            pageSize,
            onPageSizeChange: changePageSize,
            colorMap,
          });
        }
      } else if (detailError !== null && detail === null) {
        content = h(ErrorState, { t, error: detailError, onRetry: refresh });
      } else if (detail === null) {
        content = h(LoadingState, { label: t('common.loading.session') });
      } else {
        content = h(SessionDetail, {
          data: detail,
          t,
          expanded,
          onToggleTurn: toggleTurn,
          showAll,
          onShowAll: changeShowAll,
          showAllAvailable: range !== 'all',
          colorMap,
        });
      }

      const inlineError = selectedId === null
        ? (overview !== null ? overviewError : null)
        : (detail !== null ? detailError : null);

      const filterBanner = selectedId === null && modelKey !== null && overview !== null
        ? h('div', { className: 'dsh-perf-filter-banner' },
          h('div', { className: 'dsh-perf-filter-banner-info' },
            h('span', null, t('filter.model.banner')),
            h(ModelChip, {
              t,
              model: activeModelInfo?.model || modelKey.split('::')[1] || modelKey,
              provider: activeModelInfo?.provider || modelKey.split('::')[0] || '',
              modelKey,
              colorMap,
              extraCount: 0,
            }),
            activeModelInfo?.provider
              ? h('span', { className: 'dsh-perf-provider-tag' }, activeModelInfo.provider)
              : null),
          h('button', {
            type: 'button',
            className: 'dsh-perf-filter-clear',
            onClick: () => toggleModel(null, true),
          }, t('filter.model.clear')))
        : null;

      return h(TooltipContext.Provider, { value: tipValue },
        h('div', { className: 'dsh-perf-page' },
          h('style', null, CSS),
          h('div', { className: 'dsh-perf-scroll', ref: scrollRef, onScroll: hideTooltip },
            h('div', { className: 'dsh-perf-content' },
              h('div', { className: 'dsh-perf-heading' },
                headingMain,
                h('div', { className: 'dsh-perf-heading-actions' },
                  h(RangeControls, {
                    t,
                    range,
                    onChange: changeRange,
                    onRefresh: refresh,
                    loading,
                    models: overview?.models,
                    modelKey,
                    onModelChange: (next) => toggleModel(next, true),
                    showModelFilter: selectedId === null && ((overview?.models?.length ?? 0) > 0 || modelKey !== null),
                  }))),
              filterBanner,
              loading
                ? h('div', {
                  className: 'dsh-perf-progress',
                  role: 'progressbar',
                  'aria-label': selectedId === null ? t('common.loading') : t('common.loading.session'),
                })
                : null,
              inlineError !== null
                ? h('div', { className: 'dsh-perf-inline-error', role: 'alert' },
                  h('span', null, t('error.title')),
                  h('button', {
                    className: 'dsh-perf-view-button',
                    type: 'button',
                    onClick: refresh,
                  }, t('error.retry')))
                : null,
              content,
              h('p', { className: 'dsh-perf-note' },
                t('note.local'),
                selectedId === null
                && overview?.diagnostics
                && Number.isFinite(overview.diagnostics.elapsedMs)
                  ? ` ${t('note.scanTiming', {
                    sessions: formatNumber(overview.diagnostics.sessionsRead ?? 0),
                    considered: formatNumber(overview.diagnostics.sessionsConsidered ?? 0),
                    elapsed: formatMs(overview.diagnostics.elapsedMs),
                  })}`
                  : null))),
          h(TooltipLayer, { tooltip })));
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const t = ctx.locale.bind(NS);
        ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), 'dsh-model-performance: dictionaries');
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
        }, PerformancePage));
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 30,
          locale: NS,
          label: () => t('nav.label'),
        }, PerfIcon));
      },
    };
  },
});
