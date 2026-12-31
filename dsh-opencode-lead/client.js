window.__ModuleLoader__.load({
  id: 'dsh-opencode-lead',
  factory(require) {
    const React = require('react');
    const { useCallback, useEffect, useState } = React;
    const h = React.createElement;

    const NS = 'dshOpencodeLead';
    const PANEL_ID = 'opencode-lead';
    const SIDEBAR_TAB_ID = PANEL_ID;
    const SHORTCUT_OPEN_ID = 'dsh-opencode-lead.open';
    const API = '/api/dsh-opencode-lead';
    const ACTIVE = new Set(['running', 'settling', 'input_required']);

    const ZH = {
      'nav.label': 'OpenCode 监控',
      'section.label': 'OpenCode Lead',
      'tab.label': 'OpenCode',
      'sidebar.guideDescription': '在会话右侧实时监控 OpenCode 子任务、多角色协作、权限审批与验收。',
      'shortcut.open': '打开 OpenCode 监控抽屉',
      'page.title': 'OpenCode 监控总览',
      'page.subtitle': '跨工作区实时追踪 OpenCode 子任务、多角色协作、权限审批与验收。',
      'preflight.title': '全局运行时状态',
      'preflight.opencode': 'OpenCode CLI',
      'preflight.server': 'OpenCode 服务',
      'preflight.gh': 'GitHub CLI (gh)',
      'preflight.startServer': '启动 / 检测服务',
      'preflight.refresh': '刷新',
      'preflight.ghAuthenticated': '已登录',
      'preflight.ghOptional': '未登录（可选）',
      'preflight.serverError': 'OpenCode 服务未就绪：{error}',
      'config.title': '高级设置',
      'config.opencodeBin': 'opencode 可执行路径（留空自动探测）',
      'config.opencodeConfigDir': 'OpenCode 配置目录（如 ~/.config/opencode，留空沿用环境）',
      'config.serverHost': '服务地址 (Host)',
      'config.serverPort': '服务端口 (Port)',
      'config.serverPassword': '服务密码（连接已有带密码服务时填写，可用 OPENCODE_PASSWORD）',
      'config.serverPasswordKeep': '已设置密码（留空则保持不变）',
      'config.clearPassword': '清除已保存密码',
      'config.defaultAgent': '默认执行 Agent',
      'config.pollIntervalMs': '状态轮询间隔 (ms)',
      'config.idleSettleMs': '空闲确认时长 (ms)',
      'config.waitTimeoutSec': 'oc_wait 默认超时 (秒)',
      'config.autoStartServer': '派发或打开面板时自动拉起 opencode serve',
      'config.defaultDeepwork': 'dev 任务默认加载 deepwork 技能',
      'config.stopServerOnUnload': '卸载插件时强制停止托管服务',
      'config.save': '保存配置',
      'config.saved': '已保存',
      'config.advanced': '高级配置（一般不用改）',
      'config.quickHint': '这里是全局 OpenCode 运行时设置。单个项目的 Git 仓库与子任务请在对话右侧「OpenCode」抽屉查看，多工作区汇总请在左侧「OpenCode 监控」总览查看。',
      'header.leadShortOn': '编排: 开',
      'header.leadShortOff': '编排',
      'header.leadOn': '编排: 开',
      'header.leadOff': '编排: 关',
      'header.leadOnHint': '点击关闭当前会话的 OpenCode 编排模式',
      'header.leadOffHint': '点击开启当前会话的 OpenCode 编排模式',
      'header.waiting': '{count} 待审',
      'header.running': '{count} 运行',
      'header.openDrawerHint': '打开右侧 OpenCode 监控抽屉（Option+Cmd+O）',
      'kpi.workspaces': '工作区',
      'kpi.running': '运行中',
      'kpi.waiting': '待审批',
      'kpi.agents': '活跃角色',
      'kpi.diff': '代码变更',
      'drawer.serviceRunning': '运行中',
      'drawer.serviceStopped': '未启动',
      'drawer.multiRepo': '{count} 个仓库',
      'drawer.noGitShort': '只读目录',
      'drawer.noGitTip': '当前目录及其子目录下未检测到 Git 仓库，仅支持只读 verify 排查任务。',
      'drawer.emptyTitle': '当前工作区暂无子任务',
      'drawer.emptyDesc': '直接点「+ 新建任务」派发，或开启编排后在左侧对话中提出需求。',
      'overview.allWorkspaces': '全部工作区',
      'overview.filterAll': '全部',
      'overview.filterAttention': '需处理',
      'overview.filterActive': '执行中',
      'overview.filterDone': '已完成',
      'overview.emptyTitle': '所有工作区暂无 OpenCode 任务',
      'overview.emptyDesc': '点击右上角「+ 新建任务」发起第一个任务，或在任意对话中开启编排开关。',
      'overview.filterEmptyTitle': '当前筛选条件下暂无匹配任务',
      'overview.filterEmptyDesc': '可切换其他工作区/状态标签，或重置筛选查看全部任务。',
      'overview.resetFilter': '重置筛选',
      'overview.selectHint': '从左侧选择任意任务查看实时执行流、角色拓扑、改动与验收。',
      'panel.openDrawer': '打开抽屉',
      'panel.empty': '当前工作区暂无 OpenCode 子任务。',
      'panel.more': '还有 {count} 个任务，点击展开抽屉',
      'tab.timeline': '执行流',
      'tab.roles': '角色',
      'tab.diff': '改动',
      'tab.review': '验收',
      'board.approveOnce': '允许一次',
      'board.approveAlways': '始终允许',
      'board.reject': '拒绝',
      'board.abort': '中止',
      'board.cleanup': '清理 Worktree',
      'board.closeTask': '标记关闭',
      'board.deleteTask': '移除',
      'board.dispatch': '派发',
      'board.retryDispatch': '重试',
      'board.blockedBy': '等待 {deps}',
      'board.ok': '通过',
      'board.missing': '未就绪',
      'board.permissions': '待确认权限',
      'board.forms': '待回答问题',
      'board.review': '运行验收检查',
      'board.rework': '打回重修',
      'board.steerPlaceholder': '给正在运行的 OpenCode 发送提醒…',
      'board.reworkPlaceholder': '输入打回重修意见（最多 2 轮）…',
      'board.send': '发送',
      'board.submit': '提交',
      'board.external': 'Web',
      'board.copyWebPassword': '复制密码',
      'board.webPasswordCopied': '密码已复制（用户名 opencode）',
      'board.webPasswordShown': '用户名 opencode · 密码：{password}',
      'board.noWebPassword': '当前服务未启用托管密码',
      'board.noTimeline': '任务刚启动，稍等几秒会出现执行记录。',
      'board.noChildren': '当前由主角色独立执行，尚未派发子角色。',
      'board.noDiff': '暂无文件改动。',
      'board.reviewHint': '点击上方「运行验收检查」自动核对 Git 提交、Deepwork 隔离与 PR/CI 门禁。',
      'board.reviewGate': '验收门禁',
      'board.reviewPr': 'PR / CI 状态',
      'board.reviewHeartbeat': 'Git / Deepwork 心跳',
      'board.emptyField': '（空）',
      'board.startService': '启动服务',
      'board.starting': '启动中…',
      'board.step3Prompt': '请按 OpenCode 编排流程处理这个需求：先拆解任务 DAG 并确认依赖，再派发给 OpenCode 在独立 worktree 执行；需要权限审批或结论验收时告诉我。',
      'board.copyPrompt': '复制对话引导词',
      'board.copied': '已复制',
      'board.hideClosed': '隐藏已关闭',
      'board.clearClosed': '清空已关闭',
      'board.rawMetadata': '查看原始请求详情',
      'board.taskPrompt': '查看任务要求',
      'board.rolesTitle': '协作角色拓扑（oh-my-opencode-slim）',
      'board.primaryAgent': '主调度',
      'board.deepworkTitle': 'Deepwork 进度心跳',
      'composer.open': '新建任务',
      'composer.close': '取消',
      'composer.heading': '新建 OpenCode 任务',
      'composer.workspace': '所属工作区',
      'composer.repo': '目标 Git 仓库',
      'composer.kind': '任务类型',
      'composer.kind.dev': 'dev · 开发改动（独立 worktree）',
      'composer.kind.verify': 'verify · 只读调研 / 排查',
      'composer.kind.test': 'test · 测试与回归（独立 worktree）',
      'composer.kind.ops': 'ops · 运维 / 脚本（独立 worktree）',
      'composer.title': '任务标题',
      'composer.titlePlaceholder': '例如：重构权限审批卡片并补单测',
      'composer.prompt': '任务要求与验收标准',
      'composer.promptPlaceholder': '写清目标、改动范围与期望验证方式…',
      'composer.blockedBy': '前置依赖（可选）',
      'composer.dispatchNow': '创建并派发',
      'composer.queueOnly': '加入队列',
      'composer.noGitWarn': '当前工作区及其子目录均未找到 Git 仓库，仅可派发只读 verify 任务。',
      'review.gate.task_type_gate': '交付物门禁',
      'review.gate.deepwork_not_committed': 'Deepwork 隔离检查',
      'review.gate.ci': 'PR / CI 检查',
      'review.commits': '最近提交',
      'review.noCommits': '暂无提交记录',
      'review.workingTreeClean': '工作区干净',
      'review.workingTreeDirty': '存在未提交改动',
      'review.deepworkProgress': 'Deepwork 进度摘要',
      'review.deepworkTrackedWarn': '检测到已跟踪的 .slim/deepwork 文件：{files}',
      'review.prNoRef': '未关联 PR（本地验收可忽略，或通过 oc_task_update 绑定 prRef）',
      'review.prState': '状态 {state}',
      'review.prChecks': 'Checks：{passed}/{total} 通过',
      'review.prPending': '等待中：{items}',
      'review.prFailed': '失败项：{items}',
      'review.rawJson': '查看原始验收 JSON',
      'status.pending': '待派发',
      'status.running': '执行中',
      'status.settling': '收尾中',
      'status.input_required': '待处理',
      'status.completed': '已完成',
      'status.failed': '失败',
      'status.cancelled': '已中止',
      'status.closed': '已关闭',
    };

    const EN = {
      'nav.label': 'OpenCode Monitor',
      'section.label': 'OpenCode Lead',
      'tab.label': 'OpenCode',
      'sidebar.guideDescription': 'Monitor live OpenCode subtasks, agent roles, approvals, and acceptance right beside chat.',
      'shortcut.open': 'Open OpenCode Monitor drawer',
      'page.title': 'OpenCode Monitor',
      'page.subtitle': 'Track OpenCode subtasks, agent roles, approvals, and acceptance across all workspaces.',
      'preflight.title': 'Global Runtime Status',
      'preflight.opencode': 'OpenCode CLI',
      'preflight.server': 'OpenCode Server',
      'preflight.gh': 'GitHub CLI (gh)',
      'preflight.startServer': 'Start / Check Server',
      'preflight.refresh': 'Refresh',
      'preflight.ghAuthenticated': 'Signed in',
      'preflight.ghOptional': 'Not signed in (optional)',
      'preflight.serverError': 'OpenCode service not ready: {error}',
      'config.title': 'Advanced Settings',
      'config.opencodeBin': 'opencode binary path (blank = auto-detect)',
      'config.opencodeConfigDir': 'OpenCode config directory (e.g. ~/.config/opencode; blank = inherit)',
      'config.serverHost': 'Server Host',
      'config.serverPort': 'Server Port',
      'config.serverPassword': 'Server password (for existing authenticated server; OPENCODE_PASSWORD also works)',
      'config.serverPasswordKeep': 'Password saved (leave blank to keep)',
      'config.clearPassword': 'Clear saved password',
      'config.defaultAgent': 'Default Agent',
      'config.pollIntervalMs': 'Poll Interval (ms)',
      'config.idleSettleMs': 'Idle settle window (ms)',
      'config.waitTimeoutSec': 'Default oc_wait timeout (sec)',
      'config.autoStartServer': 'Auto-start opencode serve on dispatch or panel open',
      'config.defaultDeepwork': 'Load deepwork skill for dev tasks by default',
      'config.stopServerOnUnload': 'Force-stop managed server on plugin unload',
      'config.save': 'Save Settings',
      'config.saved': 'Saved',
      'config.advanced': 'Advanced settings (usually not needed)',
      'config.quickHint': 'These settings control the global OpenCode runtime. Inspect per-session repos and subtasks in the right-side "OpenCode" drawer, or view all workspaces in the left "OpenCode Monitor".',
      'header.leadShortOn': 'Lead: ON',
      'header.leadShortOff': 'Lead',
      'header.leadOn': 'Lead: ON',
      'header.leadOff': 'Lead: OFF',
      'header.leadOnHint': 'Click to turn off OpenCode orchestration for this conversation',
      'header.leadOffHint': 'Click to turn on OpenCode orchestration for this conversation',
      'header.waiting': '{count} input',
      'header.running': '{count} live',
      'header.openDrawerHint': 'Open the right-side OpenCode monitor drawer (Alt+Cmd/Ctrl+O)',
      'kpi.workspaces': 'Workspaces',
      'kpi.running': 'Running',
      'kpi.waiting': 'Needs Input',
      'kpi.agents': 'Active Roles',
      'kpi.diff': 'Code Diff',
      'drawer.serviceRunning': 'Running',
      'drawer.serviceStopped': 'Stopped',
      'drawer.multiRepo': '{count} repos',
      'drawer.noGitShort': 'Read-only',
      'drawer.noGitTip': 'No Git repository found in this workspace or its subdirectories. Read-only verify tasks are still supported.',
      'drawer.emptyTitle': 'No subtasks in this workspace',
      'drawer.emptyDesc': 'Click "+ New Task" to dispatch directly, or toggle Lead ON and describe your goal in chat.',
      'overview.allWorkspaces': 'All Workspaces',
      'overview.filterAll': 'All',
      'overview.filterAttention': 'Needs Action',
      'overview.filterActive': 'Running',
      'overview.filterDone': 'Completed',
      'overview.emptyTitle': 'No OpenCode tasks across workspaces',
      'overview.emptyDesc': 'Click "+ New Task" above to start one, or toggle Lead ON in any conversation.',
      'overview.filterEmptyTitle': 'No tasks match the current filter',
      'overview.filterEmptyDesc': 'Switch workspace/status filters or reset to view all tasks.',
      'overview.resetFilter': 'Reset Filters',
      'overview.selectHint': 'Select any task on the left to inspect its live timeline, agent roles, diff, and review gates.',
      'panel.openDrawer': 'Open Drawer',
      'panel.empty': 'No OpenCode subtasks in this workspace yet.',
      'panel.more': '{count} more tasks — open drawer',
      'tab.timeline': 'Timeline',
      'tab.roles': 'Roles',
      'tab.diff': 'Diff',
      'tab.review': 'Review',
      'board.approveOnce': 'Allow Once',
      'board.approveAlways': 'Allow Always',
      'board.reject': 'Reject',
      'board.abort': 'Abort',
      'board.cleanup': 'Cleanup Worktree',
      'board.closeTask': 'Close',
      'board.deleteTask': 'Remove',
      'board.dispatch': 'Dispatch',
      'board.retryDispatch': 'Retry',
      'board.blockedBy': 'Blocked by {deps}',
      'board.ok': 'Pass',
      'board.missing': 'Pending',
      'board.permissions': 'Permission Required',
      'board.forms': 'Question for You',
      'board.review': 'Run Acceptance Check',
      'board.rework': 'Request Rework',
      'board.steerPlaceholder': 'Send a live steer note to OpenCode…',
      'board.reworkPlaceholder': 'Describe rework feedback (max 2 outer rounds)…',
      'board.send': 'Send',
      'board.submit': 'Submit',
      'board.external': 'Web',
      'board.copyWebPassword': 'Copy Password',
      'board.webPasswordCopied': 'Password copied (user: opencode)',
      'board.webPasswordShown': 'User: opencode · Password: {password}',
      'board.noWebPassword': 'No managed server password',
      'board.noTimeline': 'Task just started; actions will appear in a few seconds.',
      'board.noChildren': 'Running on primary agent; no child sub-agents spawned yet.',
      'board.noDiff': 'No file changes yet.',
      'board.reviewHint': 'Click "Run Acceptance Check" to inspect Git commits, Deepwork isolation, and PR/CI gates.',
      'board.reviewGate': 'Acceptance Gates',
      'board.reviewPr': 'PR / CI Status',
      'board.reviewHeartbeat': 'Git / Deepwork Heartbeat',
      'board.emptyField': '(empty)',
      'board.startService': 'Start Server',
      'board.starting': 'Starting…',
      'board.step3Prompt': 'Please follow the OpenCode Lead flow: decompose this into a task DAG with dependencies, dispatch to OpenCode in isolated worktrees, and notify me for approvals or acceptance.',
      'board.copyPrompt': 'Copy starter prompt',
      'board.copied': 'Copied',
      'board.hideClosed': 'Hide closed',
      'board.clearClosed': 'Clear closed',
      'board.rawMetadata': 'Show raw request details',
      'board.taskPrompt': 'View task prompt',
      'board.rolesTitle': 'Agent Swarm Topology (oh-my-opencode-slim)',
      'board.primaryAgent': 'Primary',
      'board.deepworkTitle': 'Deepwork Progress',
      'composer.open': 'New Task',
      'composer.close': 'Cancel',
      'composer.heading': 'New OpenCode Task',
      'composer.workspace': 'Workspace',
      'composer.repo': 'Target Git Repository',
      'composer.kind': 'Kind',
      'composer.kind.dev': 'dev · Code changes (isolated worktree)',
      'composer.kind.verify': 'verify · Read-only investigation',
      'composer.kind.test': 'test · Tests & verification (isolated worktree)',
      'composer.kind.ops': 'ops · Scripts & ops (isolated worktree)',
      'composer.title': 'Title',
      'composer.titlePlaceholder': 'e.g. Refactor permission card and add tests',
      'composer.prompt': 'Instructions & Acceptance Criteria',
      'composer.promptPlaceholder': 'Describe the goal, scope, and verification plan…',
      'composer.blockedBy': 'Depends on (optional)',
      'composer.dispatchNow': 'Create & Dispatch',
      'composer.queueOnly': 'Add to Queue',
      'composer.noGitWarn': 'No Git repository detected in this workspace or its subdirectories; only read-only verify tasks can be dispatched.',
      'review.gate.task_type_gate': 'Deliverable Gate',
      'review.gate.deepwork_not_committed': 'Deepwork Isolation',
      'review.gate.ci': 'PR / CI Checks',
      'review.commits': 'Recent Commits',
      'review.noCommits': 'No commits yet',
      'review.workingTreeClean': 'Working tree clean',
      'review.workingTreeDirty': 'Uncommitted changes',
      'review.deepworkProgress': 'Deepwork Summary',
      'review.deepworkTrackedWarn': 'Tracked .slim/deepwork files: {files}',
      'review.prNoRef': 'No PR linked (optional for local review, or set prRef via oc_task_update)',
      'review.prState': 'State {state}',
      'review.prChecks': 'Checks: {passed}/{total} passing',
      'review.prPending': 'Pending: {items}',
      'review.prFailed': 'Failed: {items}',
      'review.rawJson': 'View raw review JSON',
      'status.pending': 'Pending',
      'status.running': 'Running',
      'status.settling': 'Finishing',
      'status.input_required': 'Needs input',
      'status.completed': 'Completed',
      'status.failed': 'Failed',
      'status.cancelled': 'Cancelled',
      'status.closed': 'Closed',
    };

    const CSS = `
      @keyframes dsh-oc-pulse {
        0%, 100% { opacity: 1; transform: scale(1); }
        50% { opacity: 0.45; transform: scale(0.85); }
      }
      .dsh-oc-root, .dsh-oc-root * { box-sizing: border-box; }
      .dsh-oc-root {
        color: var(--dsw-alias-label-primary, inherit);
        font-size: 12.5px;
        line-height: 1.45;
      }
      .dsh-oc-page {
        padding: 18px 20px;
        max-width: 1280px;
        margin: 0 auto;
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      .dsh-oc-drawer {
        padding: 10px 12px 14px;
        display: flex;
        flex-direction: column;
        gap: 10px;
        min-height: 100%;
      }
      .dsh-oc-settings {
        padding: 12px 0;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .dsh-oc-surface {
        border: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.18));
        border-radius: 10px;
        padding: 12px 14px;
        background: var(--dsw-alias-bg-layer-1, rgba(128,128,128,0.03));
      }
      .dsh-oc-subsurface {
        border: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.14));
        border-radius: 8px;
        padding: 10px 12px;
        background: var(--dsw-alias-bg-base, transparent);
      }
      .dsh-oc-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }
      .dsh-oc-inline {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }
      .dsh-oc-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
        gap: 10px;
      }
      .dsh-oc-kpi-bar {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(72px, 1fr));
        border: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.16));
        border-radius: 9px;
        background: var(--dsw-alias-bg-layer-1, rgba(128,128,128,0.03));
        overflow: hidden;
      }
      .dsh-oc-kpi {
        padding: 7px 10px;
        display: flex;
        flex-direction: column;
        gap: 2px;
        border-right: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.14));
        background: transparent;
        border-top: 0;
        border-bottom: 0;
        border-left: 0;
        text-align: left;
        color: inherit;
      }
      .dsh-oc-kpi:last-child { border-right: 0; }
      .dsh-oc-kpi-click { cursor: pointer; }
      .dsh-oc-kpi-click:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,0.06)); }
      .dsh-oc-kpi-label {
        font-size: 11px;
        color: var(--dsw-alias-label-tertiary, rgba(128,128,128,0.75));
      }
      .dsh-oc-kpi-val {
        font-size: 15px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }
      .dsh-oc-dot {
        width: 7px;
        height: 7px;
        border-radius: 999px;
        display: inline-block;
        flex-shrink: 0;
        background: var(--dsw-alias-label-tertiary, #94a3b8);
      }
      .dsh-oc-dot-ok { background: var(--dsw-alias-state-success-primary, #10b981); }
      .dsh-oc-dot-run { background: var(--color-blue-500, #3b82f6); animation: dsh-oc-pulse 1.6s ease-in-out infinite; }
      .dsh-oc-dot-warn { background: var(--dsw-alias-state-warn-primary, #f59e0b); animation: dsh-oc-pulse 1.4s ease-in-out infinite; }
      .dsh-oc-dot-err { background: var(--dsw-alias-state-error-primary, #ef4444); }
      .dsh-oc-btn {
        height: 26px;
        padding: 0 9px;
        border-radius: 6px;
        border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.22));
        background: var(--dsw-alias-bg-base, transparent);
        color: var(--dsw-alias-label-primary, inherit);
        cursor: pointer;
        font-size: 12px;
        font-weight: 500;
        text-decoration: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        transition: background 120ms ease, border-color 120ms ease;
      }
      .dsh-oc-btn:hover:not(:disabled) {
        background: var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,0.08));
      }
      .dsh-oc-btn:disabled { opacity: 0.45; cursor: default; }
      .dsh-oc-btn-ghost {
        border-color: transparent;
        background: transparent;
        color: var(--dsw-alias-label-secondary, inherit);
      }
      .dsh-oc-btn-ghost:hover:not(:disabled) {
        background: var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,0.08));
        color: var(--dsw-alias-label-primary, inherit);
      }
      .dsh-oc-btn-icon {
        width: 26px;
        padding: 0;
      }
      .dsh-oc-btn-primary {
        background: var(--dsw-alias-label-primary, #18181b);
        color: var(--dsw-alias-label-primary-foreground, #ffffff);
        border-color: transparent;
      }
      .dsh-oc-btn-primary:hover:not(:disabled) {
        opacity: 0.9;
        background: var(--dsw-alias-label-primary, #18181b);
      }
      .dsh-oc-btn-tint {
        background: rgba(59,130,246,0.11);
        color: var(--dsw-alias-brand-primary, #2563eb);
        border-color: rgba(59,130,246,0.22);
      }
      .dsh-oc-btn-warn {
        background: rgba(245,158,11,0.12);
        color: #b45309;
        border-color: rgba(245,158,11,0.3);
      }
      .dsh-oc-btn-danger {
        color: var(--dsw-alias-state-error-primary, #dc2626);
        border-color: rgba(239,68,68,0.25);
        background: transparent;
      }
      .dsh-oc-btn-danger:hover:not(:disabled) {
        background: rgba(239,68,68,0.08);
      }
      .dsh-oc-hdr-pill {
        display: inline-flex;
        align-items: center;
        height: 28px;
        border-radius: 999px;
        border: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.18));
        background: var(--dsw-alias-bg-layer-1, rgba(128,128,128,0.04));
        overflow: hidden;
        font-size: 12px;
      }
      .dsh-oc-hdr-seg {
        height: 100%;
        padding: 0 9px;
        border: 0;
        background: transparent;
        color: var(--dsw-alias-label-secondary, inherit);
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 12px;
        font-weight: 500;
        transition: background 120ms ease, color 120ms ease;
      }
      .dsh-oc-hdr-seg:hover:not(:disabled) {
        background: var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,0.08));
        color: var(--dsw-alias-label-primary, inherit);
      }
      .dsh-oc-hdr-seg-on {
        background: rgba(59,130,246,0.1);
        color: var(--dsw-alias-brand-primary, #2563eb);
      }
      .dsh-oc-hdr-seg-lead-on {
        background: rgba(16,185,129,0.09);
        color: var(--dsw-alias-label-primary, inherit);
      }
      .dsh-oc-hdr-seg-warn {
        background: rgba(245,158,11,0.13);
        color: #b45309;
      }
      .dsh-oc-hdr-div {
        width: 1px;
        height: 14px;
        background: var(--dsw-alias-border-l1, rgba(128,128,128,0.2));
      }
      .dsh-oc-switch {
        position: relative;
        display: inline-block;
        width: 26px;
        height: 15px;
        border-radius: 999px;
        flex-shrink: 0;
        background: rgba(128,128,128,0.34);
        box-shadow: inset 0 0 0 1px rgba(128,128,128,0.18);
        transition: background 150ms ease, box-shadow 150ms ease;
      }
      .dsh-oc-switch-thumb {
        position: absolute;
        top: 2px;
        left: 2px;
        width: 11px;
        height: 11px;
        border-radius: 999px;
        background: #ffffff;
        box-shadow: 0 1px 2px rgba(0,0,0,0.28);
        transition: transform 150ms ease;
      }
      .dsh-oc-switch-on {
        background: var(--dsw-alias-state-success-primary, #10b981);
        box-shadow: inset 0 0 0 1px rgba(0,0,0,0.06);
      }
      .dsh-oc-switch-on .dsh-oc-switch-thumb {
        transform: translateX(11px);
      }
      .dsh-oc-hdr-seg:hover:not(:disabled) .dsh-oc-switch:not(.dsh-oc-switch-on),
      .dsh-oc-switch-btn:hover:not(:disabled) .dsh-oc-switch:not(.dsh-oc-switch-on) {
        background: rgba(128,128,128,0.48);
      }
      .dsh-oc-switch-btn {
        height: 26px;
        padding: 0 6px 0 9px;
        border-radius: 999px;
        border: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.2));
        background: var(--dsw-alias-bg-layer-1, rgba(128,128,128,0.04));
        color: var(--dsw-alias-label-secondary, inherit);
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        font-weight: 500;
        transition: background 120ms ease, border-color 120ms ease, color 120ms ease;
      }
      .dsh-oc-switch-btn:hover:not(:disabled) {
        background: var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,0.08));
        color: var(--dsw-alias-label-primary, inherit);
      }
      .dsh-oc-switch-btn:disabled { opacity: 0.45; cursor: default; }
      .dsh-oc-switch-btn-on {
        background: rgba(16,185,129,0.09);
        border-color: rgba(16,185,129,0.28);
        color: var(--dsw-alias-label-primary, inherit);
      }
      .dsh-oc-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 1px 7px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 500;
        background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.1));
        color: var(--dsw-alias-label-secondary, inherit);
      }
      .dsh-oc-ok { background: rgba(16,185,129,0.12); color: var(--dsw-alias-state-success-primary, #059669); }
      .dsh-oc-err { background: rgba(239,68,68,0.12); color: var(--dsw-alias-state-error-primary, #dc2626); }
      .dsh-oc-warn { background: rgba(245,158,11,0.14); color: #b45309; }
      .dsh-oc-run { background: rgba(59,130,246,0.12); color: var(--dsw-alias-brand-primary, #2563eb); }
      .dsh-oc-rail {
        display: flex;
        flex-direction: column;
        gap: 2px;
        border: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.16));
        border-radius: 9px;
        padding: 4px;
        background: var(--dsw-alias-bg-layer-1, rgba(128,128,128,0.02));
      }
      .dsh-oc-rail-item {
        width: 100%;
        border: 1px solid transparent;
        border-left: 2px solid transparent;
        border-radius: 6px;
        padding: 6px 8px;
        background: transparent;
        color: inherit;
        cursor: pointer;
        text-align: left;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        transition: background 120ms ease;
      }
      .dsh-oc-rail-item:hover {
        background: var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,0.06));
      }
      .dsh-oc-rail-item-active {
        background: rgba(59,130,246,0.07);
        border-left-color: var(--dsw-alias-brand-primary, #2563eb);
      }
      .dsh-oc-callout-warn {
        border: 1px solid rgba(245,158,11,0.34);
        border-radius: 9px;
        padding: 10px 12px;
        background: rgba(245,158,11,0.07);
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .dsh-oc-tabs {
        display: flex;
        align-items: center;
        gap: 14px;
        border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.18));
        margin-top: 2px;
      }
      .dsh-oc-tab {
        padding: 6px 2px 7px;
        border: 0;
        border-bottom: 2px solid transparent;
        margin-bottom: -1px;
        background: transparent;
        color: var(--dsw-alias-label-tertiary, rgba(128,128,128,0.8));
        cursor: pointer;
        font-size: 12px;
        font-weight: 500;
        display: inline-flex;
        align-items: center;
        gap: 5px;
      }
      .dsh-oc-tab:hover { color: var(--dsw-alias-label-primary, inherit); }
      .dsh-oc-tab-active {
        color: var(--dsw-alias-label-primary, inherit);
        border-bottom-color: var(--dsw-alias-brand-primary, #2563eb);
        font-weight: 600;
      }
      .dsh-oc-timeline {
        display: flex;
        flex-direction: column;
        gap: 6px;
        max-height: 320px;
        overflow: auto;
        padding: 4px 0;
      }
      .dsh-oc-tl-row {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 8px;
        padding: 5px 8px;
        border-radius: 6px;
        border-left: 2px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.2));
        background: var(--dsw-alias-bg-layer-1, rgba(128,128,128,0.025));
      }
      .dsh-oc-tl-tool { border-left-color: var(--dsw-alias-brand-primary, #3b82f6); }
      .dsh-oc-swarm {
        display: flex;
        align-items: stretch;
        gap: 8px;
        flex-wrap: wrap;
      }
      .dsh-oc-swarm-node {
        flex: 1 1 130px;
        border: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.18));
        border-radius: 8px;
        padding: 8px 10px;
        background: var(--dsw-alias-bg-layer-1, rgba(128,128,128,0.03));
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .dsh-oc-field { display: flex; flex-direction: column; gap: 4px; }
      .dsh-oc-input, .dsh-oc-textarea {
        width: 100%;
        padding: 6px 9px;
        border-radius: 7px;
        border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.24));
        background: var(--dsw-alias-bg-base, transparent);
        color: var(--dsw-alias-label-primary, inherit);
        font-family: inherit;
        font-size: 12.5px;
      }
      .dsh-oc-textarea { min-height: 64px; resize: vertical; }
      .dsh-oc-sticky-bar {
        display: flex;
        align-items: center;
        gap: 6px;
        padding-top: 8px;
        border-top: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.16));
      }
      .dsh-oc-layout-wide {
        display: grid;
        grid-template-columns: minmax(280px, 340px) minmax(0, 1fr);
        gap: 14px;
        align-items: start;
      }
      @media (max-width: 820px) { .dsh-oc-layout-wide { grid-template-columns: 1fr; } }
      .dsh-oc-ws-group {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .dsh-oc-ws-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 2px 4px;
        font-size: 11.5px;
        font-weight: 600;
        color: var(--dsw-alias-label-secondary, rgba(128,128,128,0.85));
      }
      .dsh-oc-pill-filter {
        padding: 3px 10px;
        border-radius: 999px;
        border: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.2));
        background: transparent;
        color: var(--dsw-alias-label-secondary, inherit);
        cursor: pointer;
        font-size: 12px;
        display: inline-flex;
        align-items: center;
        gap: 5px;
      }
      .dsh-oc-pill-filter-active {
        background: var(--dsw-alias-interactive-bg-active, rgba(59,130,246,0.12));
        border-color: rgba(59,130,246,0.3);
        color: var(--dsw-alias-label-primary, inherit);
        font-weight: 600;
      }
      .dsh-oc-empty {
        border: 1px dashed var(--dsw-alias-border-l2, rgba(128,128,128,0.24));
        border-radius: 10px;
        padding: 24px 16px;
        text-align: center;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        background: var(--dsw-alias-bg-layer-1, rgba(128,128,128,0.02));
      }
      .dsh-oc-mono {
        font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace);
        font-size: 11.5px;
      }
      .dsh-oc-muted {
        color: var(--dsw-alias-label-tertiary, rgba(128,128,128,0.75));
        font-size: 11.5px;
      }
      .dsh-oc-trunc {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .dsh-oc-diff-add { color: var(--dsw-alias-state-success-primary, #059669); }
      .dsh-oc-diff-del { color: var(--dsw-alias-state-error-primary, #dc2626); }
      .dsh-oc-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 5px; }
      .dsh-oc-panel-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 6px 8px;
        border-radius: 7px;
        border: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.16));
        background: var(--dsw-alias-bg-layer-1, rgba(128,128,128,0.025));
        cursor: pointer;
        text-align: left;
        width: 100%;
        color: inherit;
        font-size: 12px;
      }
      .dsh-oc-panel-row:hover { border-color: rgba(59,130,246,0.45); }
      .dsh-oc-form-field { margin-bottom: 8px; }
    `;

    async function apiPost(endpoint, payload = {}) {
      const res = await fetch(`${API}${endpoint}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const text = await res.text();
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        // Non-JSON response (e.g. 404 "not found" when the host plugin hasn't restarted yet)
      }
      if (!json || typeof json !== 'object') {
        if (res.status === 404) {
          const isZh = typeof navigator !== 'undefined' && /^zh/i.test(navigator.language || '');
          throw new Error(isZh
            ? `后端接口 ${endpoint} 未就绪（404）：前端已更新但主进程仍是旧版本，请完全退出（Cmd+Q）并重新打开 DeepSeek Harness。`
            : `Backend route ${endpoint} not found (404): host plugin is still on an older version — fully quit (Cmd+Q) and relaunch DeepSeek Harness.`);
        }
        throw new Error(text ? `HTTP ${res.status}: ${text.slice(0, 160)}` : `HTTP ${res.status}`);
      }
      if (!json.ok) throw new Error(json?.error?.message || `HTTP ${res.status}`);
      return json.value;
    }

    async function copyText(text) {
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
      return false;
    }

    const pendingFocusBySession = new Map();
    const focusListeners = new Set();

    function requestFocusTask(sessionId, taskId) {
      if (!taskId) return;
      pendingFocusBySession.set(sessionId || '__global__', taskId);
      for (const listener of [...focusListeners]) {
        try { listener(sessionId || '__global__', taskId); } catch { /* ignore */ }
      }
    }

    function consumeFocusTask(sessionId) {
      const key = sessionId || '__global__';
      if (pendingFocusBySession.has(key)) {
        const id = pendingFocusBySession.get(key);
        pendingFocusBySession.delete(key);
        return id;
      }
      if (pendingFocusBySession.has('__global__')) {
        const id = pendingFocusBySession.get('__global__');
        pendingFocusBySession.delete('__global__');
        return id;
      }
      return null;
    }

    function subscribeFocusTask(listener) {
      focusListeners.add(listener);
      return () => { focusListeners.delete(listener); };
    }

    function openRightDrawer(ctx) {
      try {
        const sr = ctx?.get?.('sidebarRight');
        if (sr && typeof sr.openTab === 'function') {
          sr.openTab(SIDEBAR_TAB_ID);
          return true;
        }
      } catch {
        // Fallback silently when sidebarRight is unavailable
      }
      return false;
    }

    function basenameOf(filePath) {
      const value = String(filePath ?? '').replace(/[\\/]+$/, '');
      if (!value) return '';
      const parts = value.split(/[\\/]/);
      return parts[parts.length - 1] || value;
    }

    function formatDuration(startMs, endMs = null) {
      if (!startMs || !Number.isFinite(Number(startMs))) return '';
      const diffSec = Math.max(0, Math.round(((endMs || Date.now()) - Number(startMs)) / 1000));
      if (diffSec < 60) return `${diffSec}s`;
      const mins = Math.floor(diffSec / 60);
      const secs = diffSec % 60;
      if (mins < 60) return `${mins}m ${secs}s`;
      const hrs = Math.floor(mins / 60);
      return `${hrs}h ${mins % 60}m`;
    }

    function formatTime(ts) {
      if (!ts) return '';
      try {
        const d = new Date(ts);
        return d.toTimeString().slice(0, 8);
      } catch {
        return '';
      }
    }

    function computeDiffStats(tasks) {
      let files = 0;
      let additions = 0;
      let deletions = 0;
      for (const task of Array.isArray(tasks) ? tasks : []) {
        if (task.status === 'closed' || task.status === 'cancelled') continue;
        if (task.diffSummary) {
          files += Number(task.diffSummary.files ?? 0);
          additions += Number(task.diffSummary.additions ?? 0);
          deletions += Number(task.diffSummary.deletions ?? 0);
        } else if (Array.isArray(task.diffFiles)) {
          files += task.diffFiles.length;
          for (const f of task.diffFiles) {
            if (Number.isFinite(Number(f?.additions))) additions += Number(f.additions);
            if (Number.isFinite(Number(f?.deletions))) deletions += Number(f.deletions);
          }
        }
      }
      return { files, additions, deletions };
    }

    function sortTasksForAttention(tasks) {
      const rank = (status) => {
        if (status === 'input_required') return 0;
        if (status === 'running' || status === 'settling') return 1;
        if (status === 'failed') return 2;
        if (status === 'pending') return 3;
        if (status === 'completed') return 4;
        return 5;
      };
      return [...(Array.isArray(tasks) ? tasks : [])].sort((a, b) => {
        const diff = rank(a?.status) - rank(b?.status);
        if (diff !== 0) return diff;
        return Number(b?.updatedAt ?? 0) - Number(a?.updatedAt ?? 0);
      });
    }

    function useInjectStyles() {
      useEffect(() => {
        if (typeof document === 'undefined') return;
        let style = document.getElementById('dsh-opencode-lead-styles');
        if (!style) {
          style = document.createElement('style');
          style.id = 'dsh-opencode-lead-styles';
          document.head?.appendChild(style);
        }
        if (style.textContent !== CSS) {
          style.textContent = CSS;
        }
      }, []);
    }

    function subscribeStream({ url, eventName, onData, fallbackRefresh, fallbackIntervalMs = 8000 }) {
      let es = null;
      let timer = null;
      const startFallback = () => {
        if (timer !== null) return;
        timer = setInterval(() => { void fallbackRefresh(); }, fallbackIntervalMs);
      };
      const stopFallback = () => {
        if (timer !== null) {
          clearInterval(timer);
          timer = null;
        }
      };

      if (typeof EventSource === 'function') {
        try {
          es = new EventSource(url);
          es.addEventListener(eventName, (event) => {
            try {
              const parsed = JSON.parse(event.data);
              stopFallback();
              onData(parsed);
            } catch {
              // ignore malformed chunk
            }
          });
          es.onerror = () => startFallback();
        } catch {
          startFallback();
        }
      } else {
        startFallback();
      }

      return () => {
        stopFallback();
        try { es?.close(); } catch { /* ignore */ }
      };
    }

    function subscribeSnapshot({ cwd = '', sessionId = '', onSnapshot, fallbackRefresh, fallbackIntervalMs = 8000 }) {
      const params = new URLSearchParams();
      if (cwd) params.set('cwd', cwd);
      if (sessionId) params.set('sessionId', sessionId);
      const query = params.toString();
      return subscribeStream({
        url: `${API}/events${query ? `?${query}` : ''}`,
        eventName: 'snapshot',
        onData: onSnapshot,
        fallbackRefresh,
        fallbackIntervalMs,
      });
    }

    function subscribeOverview({ onOverview, fallbackRefresh, fallbackIntervalMs = 10000 }) {
      return subscribeStream({
        url: `${API}/events?scope=all`,
        eventName: 'overview',
        onData: onOverview,
        fallbackRefresh,
        fallbackIntervalMs,
      });
    }

    function StatusDot({ status }) {
      const cls = status === 'completed' || status === 'closed' || status === 'ok'
        ? 'dsh-oc-dot dsh-oc-dot-ok'
        : status === 'input_required' || status === 'warn'
          ? 'dsh-oc-dot dsh-oc-dot-warn'
          : status === 'failed' || status === 'cancelled' || status === 'err'
            ? 'dsh-oc-dot dsh-oc-dot-err'
            : status === 'running' || status === 'settling'
              ? 'dsh-oc-dot dsh-oc-dot-run'
              : 'dsh-oc-dot';
      return h('span', { className: cls });
    }

    function MiniSwitch({ checked }) {
      return h('span', {
        className: `dsh-oc-switch ${checked ? 'dsh-oc-switch-on' : ''}`,
        'aria-hidden': 'true',
      }, h('span', { className: 'dsh-oc-switch-thumb' }));
    }

    function StatusPill({ ok, label, warn }) {
      return h('span', { className: `dsh-oc-badge ${ok ? 'dsh-oc-ok' : warn ? 'dsh-oc-warn' : 'dsh-oc-err'}` }, label);
    }

    function statusLabel(t, status) {
      const key = `status.${status}`;
      const value = t(key);
      return value === key ? status : value;
    }

    function taskBadgeClass(status) {
      if (status === 'completed' || status === 'closed') return 'dsh-oc-ok';
      if (status === 'input_required') return 'dsh-oc-warn';
      if (status === 'failed' || status === 'cancelled') return 'dsh-oc-err';
      if (status === 'running' || status === 'settling') return 'dsh-oc-run';
      return '';
    }

    function unresolvedBlockers(task, allTasks) {
      const deps = Array.isArray(task?.blockedBy) ? task.blockedBy : [];
      if (deps.length === 0) return [];
      const byId = new Map((Array.isArray(allTasks) ? allTasks : []).map((item) => [item.id, item]));
      return deps.filter((id) => byId.get(id)?.status !== 'closed');
    }

    function defaultFormValues(fields) {
      const values = {};
      for (const field of Array.isArray(fields) ? fields : []) {
        if (!field || !field.key) continue;
        if (field.default !== undefined) values[field.key] = field.default;
        else if (field.type === 'boolean') values[field.key] = false;
        else if (field.type === 'multiselect') values[field.key] = [];
        else values[field.key] = '';
      }
      return values;
    }

    function SidebarIcon(props) {
      const size = Number(props?.size) > 0 ? Number(props.size) : 16;
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8 },
        h('circle', { cx: 6, cy: 6, r: 2.5 }),
        h('circle', { cx: 18, cy: 6, r: 2.5 }),
        h('circle', { cx: 12, cy: 18, r: 2.5 }),
        h('path', { d: 'M8.3 7.1 10.9 15.6M15.7 7.1 13.1 15.6M8.5 6h7' }),
      );
    }

    function PlusIcon({ size = 14 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2 },
        h('path', { d: 'M12 5v14M5 12h14' }),
      );
    }

    function RefreshIcon({ size = 13 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9 },
        h('path', { d: 'M21 12a9 9 0 1 1-2.64-6.36L21 8' }),
        h('path', { d: 'M21 3v5h-5' }),
      );
    }

    function FormCard({ form, t, busy, onSubmit }) {
      const fields = Array.isArray(form?.fields) ? form.fields : [];
      const [values, setValues] = useState(() => defaultFormValues(fields));
      const setValue = (key, value) => setValues((prev) => ({ ...prev, [key]: value }));
      const submit = async (event) => {
        event.preventDefault();
        const answer = {};
        for (const field of fields) {
          if (!field || !field.key || field.type === 'external') continue;
          const value = values[field.key];
          if (field.type === 'number' || field.type === 'integer') {
            if (value === '' || value === undefined || value === null) continue;
            const num = Number(value);
            if (Number.isFinite(num)) answer[field.key] = field.type === 'integer' ? Math.trunc(num) : num;
          } else if (field.type === 'boolean') {
            answer[field.key] = Boolean(value);
          } else if (field.type === 'multiselect') {
            answer[field.key] = Array.isArray(value) ? value : [];
          } else if (value !== '' && value !== undefined) {
            answer[field.key] = value;
          }
        }
        await onSubmit(form.id, answer);
      };

      return h('form', { className: 'dsh-oc-callout-warn', onSubmit: submit },
        h('strong', null, form.title || form.id || 'Question'),
        h('div', null,
          fields.map((field) => {
            if (!field || !field.key) return null;
            if (field.type === 'external') {
              return h('div', { key: field.key, className: 'dsh-oc-form-field' },
                h('a', { href: field.url, target: '_blank', rel: 'noreferrer' }, field.title || field.url),
              );
            }
            if (field.hidden) return null;
            const label = `${field.title || field.key}${field.required ? ' *' : ''}`;
            const value = values[field.key];
            if (field.type === 'boolean') {
              return h('label', { key: field.key, className: 'dsh-oc-form-field dsh-oc-inline' },
                h('input', { type: 'checkbox', checked: Boolean(value), onChange: (e) => setValue(field.key, e.target.checked) }),
                label,
              );
            }
            if (field.type === 'multiselect') {
              const options = Array.isArray(field.options) ? field.options : [];
              const selected = Array.isArray(value) ? value : [];
              return h('div', { key: field.key, className: 'dsh-oc-form-field' },
                h('div', { style: { marginBottom: 4 } }, label),
                options.map((opt) => h('label', { key: opt.value, className: 'dsh-oc-inline', style: { marginRight: 10 } },
                  h('input', {
                    type: 'checkbox',
                    checked: selected.includes(opt.value),
                    onChange: (e) => setValue(field.key, e.target.checked
                      ? [...selected, opt.value]
                      : selected.filter((item) => item !== opt.value)),
                  }),
                  opt.label || opt.value,
                )),
              );
            }
            if ((field.type === 'select' || field.type === 'radio' || Array.isArray(field.options)) && Array.isArray(field.options)) {
              return h('label', { key: field.key, className: 'dsh-oc-form-field dsh-oc-field' },
                h('span', null, label),
                h('select', {
                  className: 'dsh-oc-input',
                  value: value ?? '',
                  onChange: (e) => setValue(field.key, e.target.value),
                },
                  !field.required ? h('option', { value: '' }, t('board.emptyField')) : null,
                  field.options.map((opt) => {
                    const optVal = typeof opt === 'string' ? opt : opt.value;
                    const optLabel = typeof opt === 'string' ? opt : (opt.label || opt.value);
                    return h('option', { key: optVal, value: optVal }, optLabel);
                  }),
                ),
              );
            }
            const inputType = field.type === 'number' || field.type === 'integer' ? 'number' : 'text';
            return h('label', { key: field.key, className: 'dsh-oc-form-field dsh-oc-field' },
              h('span', null, label),
              h('input', {
                className: 'dsh-oc-input',
                type: inputType,
                placeholder: field.placeholder || field.description || '',
                value: value ?? '',
                onChange: (e) => setValue(field.key, e.target.value),
              }),
            );
          }),
        ),
        h('div', null,
          h('button', { type: 'submit', className: 'dsh-oc-btn dsh-oc-btn-primary', disabled: busy }, t('board.submit')),
        ),
      );
    }

    function PermissionSummary({ metadata }) {
      if (!metadata || typeof metadata !== 'object') return null;
      const entries = [];
      for (const key of ['command', 'cmd', 'path', 'filePath', 'cwd', 'description', 'reason', 'url']) {
        if (metadata[key] !== undefined && metadata[key] !== null && metadata[key] !== '') {
          entries.push([key, typeof metadata[key] === 'string' ? metadata[key] : JSON.stringify(metadata[key])]);
        }
      }
      if (entries.length === 0) return null;
      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 3 } },
        entries.map(([key, val]) => h('div', { key, className: 'dsh-oc-mono', style: { wordBreak: 'break-all' } }, `${key}: ${val}`)),
      );
    }

    function ReviewSection({ t, review }) {
      if (!review) {
        return h('div', { className: 'dsh-oc-muted', style: { padding: '8px 2px' } }, t('board.reviewHint'));
      }
      const gates = Array.isArray(review.gate) ? review.gate : [];
      const pr = review.pr ?? null;
      const hb = review.heartbeat ?? null;
      const commits = Array.isArray(hb?.commits) ? hb.commits : [];
      const trackedDeepwork = Array.isArray(hb?.deepworkTracked) ? hb.deepworkTracked : [];
      const gateLabel = (key) => {
        const i18nKey = `review.gate.${key}`;
        const translated = t(i18nKey);
        return translated === i18nKey ? key : translated;
      };

      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 6 } },
        h('div', { className: 'dsh-oc-subsurface' },
          h('strong', { style: { display: 'block', marginBottom: 8 } }, t('board.reviewGate')),
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
            gates.map((item) => h('div', { key: item.key, className: 'dsh-oc-row', style: { alignItems: 'flex-start' } },
              h('div', { className: 'dsh-oc-inline' },
                h(StatusPill, { ok: Boolean(item.ok), label: item.ok ? t('board.ok') : t('board.missing') }),
                h('span', { style: { fontWeight: 500 } }, gateLabel(item.key)),
              ),
              h('span', { className: 'dsh-oc-muted', style: { flex: 1, textAlign: 'right' } }, item.note || ''),
            )),
          ),
        ),
        h('div', { className: 'dsh-oc-grid' },
          h('div', { className: 'dsh-oc-subsurface' },
            h('strong', { style: { display: 'block', marginBottom: 6 } }, t('board.reviewPr')),
            !pr
              ? h('div', { className: 'dsh-oc-muted' }, t('review.prNoRef'))
              : pr.error
                ? h('div', { className: 'dsh-oc-badge dsh-oc-err' }, pr.error)
                : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
                    h('div', { className: 'dsh-oc-row' },
                      pr.url
                        ? h('a', { href: pr.url, target: '_blank', rel: 'noreferrer', className: 'dsh-oc-mono' }, `PR #${pr.number}`)
                        : h('span', { className: 'dsh-oc-mono' }, `PR #${pr.number}`),
                      h(StatusPill, {
                        ok: pr.checks?.state === 'passing',
                        warn: pr.checks?.state === 'pending' || pr.checks?.state === 'none',
                        label: pr.checks?.state || 'none',
                      }),
                    ),
                    pr.state ? h('div', { className: 'dsh-oc-muted' }, t('review.prState', { state: pr.state })) : null,
                    pr.checks ? h('div', { className: 'dsh-oc-muted' }, t('review.prChecks', {
                      passed: pr.checks.passed ?? 0,
                      total: pr.checks.total ?? 0,
                    })) : null,
                    pr.checks?.pending?.length ? h('div', { className: 'dsh-oc-muted' }, t('review.prPending', { items: pr.checks.pending.join(', ') })) : null,
                    pr.checks?.failed?.length ? h('div', { className: 'dsh-oc-badge dsh-oc-err' }, t('review.prFailed', {
                      items: pr.checks.failed.map((f) => f.name || f).join(', '),
                    })) : null,
                  ),
          ),
          hb ? h('div', { className: 'dsh-oc-subsurface' },
            h('strong', { style: { display: 'block', marginBottom: 6 } }, t('board.reviewHeartbeat')),
            h('div', { style: { marginBottom: 6 } },
              h(StatusPill, {
                ok: !hb.statusShort,
                warn: Boolean(hb.statusShort),
                label: hb.statusShort ? t('review.workingTreeDirty') : t('review.workingTreeClean'),
              }),
            ),
            trackedDeepwork.length > 0
              ? h('div', { className: 'dsh-oc-badge dsh-oc-err', style: { marginBottom: 6 } }, t('review.deepworkTrackedWarn', { files: trackedDeepwork.join(', ') }))
              : null,
            h('div', { className: 'dsh-oc-muted', style: { marginBottom: 4 } }, t('review.commits')),
            commits.length === 0
              ? h('div', { className: 'dsh-oc-muted' }, t('review.noCommits'))
              : h('ul', { className: 'dsh-oc-list' }, commits.map((line, idx) => h('li', { key: `${idx}-${line}`, className: 'dsh-oc-mono' }, line))),
            hb.statusShort
              ? h('pre', { className: 'dsh-oc-mono', style: { whiteSpace: 'pre-wrap', marginTop: 6, maxHeight: 110, overflow: 'auto', opacity: 0.85 } }, hb.statusShort)
              : null,
          ) : null,
        ),
        hb?.deepworkProgress?.preview ? h('div', { className: 'dsh-oc-subsurface' },
          h('strong', { style: { display: 'block', marginBottom: 6 } }, t('review.deepworkProgress')),
          h('pre', { className: 'dsh-oc-mono', style: { whiteSpace: 'pre-wrap', margin: 0, maxHeight: 160, overflow: 'auto' } }, hb.deepworkProgress.preview),
        ) : null,
        h('details', { className: 'dsh-oc-muted' },
          h('summary', { style: { cursor: 'pointer' } }, t('review.rawJson')),
          h('pre', { className: 'dsh-oc-mono', style: { whiteSpace: 'pre-wrap', maxHeight: 200, overflow: 'auto', marginTop: 6 } }, JSON.stringify(review, null, 2)),
        ),
      );
    }

    function SettingsPanel({ t }) {
      useInjectStyles();
      const [pre, setPre] = useState(null);
      const [form, setForm] = useState(null);
      const [clearPassword, setClearPassword] = useState(false);
      const [busy, setBusy] = useState(false);
      const [msg, setMsg] = useState('');
      const [err, setErr] = useState('');
      const [webAuthNotice, setWebAuthNotice] = useState('');

      const loadPreflight = useCallback(async ({ ensureServer = false, autoStartIfEnabled = false, force = true } = {}) => {
        setBusy(true);
        setErr('');
        try {
          const data = await apiPost('/preflight', { ensureServer, autoStartIfEnabled, force });
          setPre(data?.preflight ?? null);
          setForm(data?.preflight?.config ?? data?.defaultConfig ?? {});
          setClearPassword(false);
        } catch (e) {
          setErr(e instanceof Error ? e.message : String(e));
        } finally {
          setBusy(false);
        }
      }, []);

      useEffect(() => { void loadPreflight({ autoStartIfEnabled: true, force: true }); }, [loadPreflight]);

      const startServer = async () => {
        setBusy(true);
        setErr('');
        setMsg('');
        try {
          await apiPost('/action', { action: 'startServer' });
          await loadPreflight({ ensureServer: false, force: true });
        } catch (e) {
          setErr(e instanceof Error ? e.message : String(e));
          setBusy(false);
        }
      };

      const copyWebAuth = async () => {
        setWebAuthNotice('');
        try {
          const auth = await apiPost('/action', { action: 'getWebAuth' });
          if (!auth?.password) {
            setWebAuthNotice(t('board.noWebPassword'));
            return;
          }
          const copied = await copyText(auth.password);
          setWebAuthNotice(copied ? t('board.webPasswordCopied') : t('board.webPasswordShown', { password: auth.password }));
        } catch (e) {
          setErr(e instanceof Error ? e.message : String(e));
        }
      };

      const save = async (event) => {
        event.preventDefault();
        if (!form) return;
        setBusy(true);
        setErr('');
        setMsg('');
        try {
          const saved = await apiPost('/config', {
            ...form,
            clearServerPassword: clearPassword,
            serverPort: Number(form.serverPort),
            pollIntervalMs: Number(form.pollIntervalMs),
            idleSettleMs: Number(form.idleSettleMs),
            waitTimeoutSec: Number(form.waitTimeoutSec),
          });
          setForm(saved);
          setClearPassword(false);
          setMsg(t('config.saved'));
          await loadPreflight({ ensureServer: false, force: true });
        } catch (e) {
          setErr(e instanceof Error ? e.message : String(e));
          setBusy(false);
        }
      };

      return h('div', { className: 'dsh-oc-root dsh-oc-settings' },
        err ? h('div', { className: 'dsh-oc-badge dsh-oc-err' }, err) : null,
        h('div', { className: 'dsh-oc-muted' }, t('config.quickHint')),
        h('div', { className: 'dsh-oc-surface' },
          h('div', { className: 'dsh-oc-row', style: { marginBottom: 10 } },
            h('strong', null, t('preflight.title')),
            h('div', { className: 'dsh-oc-inline' },
              pre?.server?.running ? h('button', { type: 'button', className: 'dsh-oc-btn dsh-oc-btn-ghost', disabled: busy, onClick: copyWebAuth }, t('board.copyWebPassword')) : null,
              h('button', { type: 'button', className: 'dsh-oc-btn dsh-oc-btn-ghost', disabled: busy, onClick: () => loadPreflight({ ensureServer: false, force: true }) }, t('preflight.refresh')),
              h('button', { type: 'button', className: 'dsh-oc-btn dsh-oc-btn-primary', disabled: busy, onClick: startServer }, t('preflight.startServer')),
            ),
          ),
          webAuthNotice ? h('div', { className: 'dsh-oc-badge dsh-oc-ok', style: { marginBottom: 10 } }, webAuthNotice) : null,
          pre ? h('div', { className: 'dsh-oc-grid' },
            h('div', { className: 'dsh-oc-row dsh-oc-subsurface' },
              h('span', null, t('preflight.opencode')),
              h(StatusPill, { ok: pre.binary?.ok, label: pre.binary?.ok ? (pre.binary.version || t('board.ok')) : t('board.missing') }),
            ),
            h('div', { className: 'dsh-oc-row dsh-oc-subsurface' },
              h('span', null, t('preflight.server')),
              h(StatusPill, { ok: pre.server?.running, label: pre.server?.running ? pre.server.url : t('board.missing') }),
            ),
            h('div', { className: 'dsh-oc-row dsh-oc-subsurface' },
              h('span', null, t('preflight.gh')),
              h(StatusPill, {
                ok: pre.gh?.authenticated,
                warn: !pre.gh?.authenticated,
                label: pre.gh?.authenticated ? t('preflight.ghAuthenticated') : t('preflight.ghOptional'),
              }),
            ),
          ) : h('div', { className: 'dsh-oc-muted' }, '…'),
          pre && !pre.server?.running && pre.server?.error
            ? h('div', { className: 'dsh-oc-badge dsh-oc-err', style: { marginTop: 10, whiteSpace: 'pre-wrap', display: 'block' } }, t('preflight.serverError', { error: pre.server.error }))
            : null,
        ),
        form ? h('details', { className: 'dsh-oc-surface' },
          h('summary', { style: { cursor: 'pointer', fontWeight: 600 } }, t('config.advanced')),
          h('form', { onSubmit: save, style: { marginTop: 12 } },
            h('div', { className: 'dsh-oc-grid' },
              h('label', { className: 'dsh-oc-field' },
                h('span', null, t('config.opencodeBin')),
                h('input', { className: 'dsh-oc-input', value: form.opencodeBin ?? '', onChange: (e) => setForm({ ...form, opencodeBin: e.target.value }) }),
              ),
              h('label', { className: 'dsh-oc-field' },
                h('span', null, t('config.opencodeConfigDir')),
                h('input', { className: 'dsh-oc-input', value: form.opencodeConfigDir ?? '', onChange: (e) => setForm({ ...form, opencodeConfigDir: e.target.value }) }),
              ),
              h('label', { className: 'dsh-oc-field' },
                h('span', null, t('config.serverHost')),
                h('input', { className: 'dsh-oc-input', value: form.serverHost ?? '127.0.0.1', onChange: (e) => setForm({ ...form, serverHost: e.target.value }) }),
              ),
              h('label', { className: 'dsh-oc-field' },
                h('span', null, t('config.serverPort')),
                h('input', { className: 'dsh-oc-input', type: 'number', value: form.serverPort ?? 4096, onChange: (e) => setForm({ ...form, serverPort: e.target.value }) }),
              ),
              h('label', { className: 'dsh-oc-field' },
                h('span', null, t('config.serverPassword')),
                h('input', {
                  className: 'dsh-oc-input',
                  type: 'password',
                  placeholder: form.hasServerPassword && !clearPassword ? t('config.serverPasswordKeep') : '',
                  value: form.serverPassword ?? '',
                  onChange: (e) => {
                    setClearPassword(false);
                    setForm({ ...form, serverPassword: e.target.value });
                  },
                }),
                form.hasServerPassword ? h('label', { className: 'dsh-oc-inline dsh-oc-muted', style: { marginTop: 4 } },
                  h('input', { type: 'checkbox', checked: clearPassword, onChange: (e) => setClearPassword(e.target.checked) }),
                  t('config.clearPassword'),
                ) : null,
              ),
              h('label', { className: 'dsh-oc-field' },
                h('span', null, t('config.defaultAgent')),
                h('input', { className: 'dsh-oc-input', value: form.defaultAgent ?? 'orchestrator', onChange: (e) => setForm({ ...form, defaultAgent: e.target.value }) }),
              ),
              h('label', { className: 'dsh-oc-field' },
                h('span', null, t('config.pollIntervalMs')),
                h('input', { className: 'dsh-oc-input', type: 'number', value: form.pollIntervalMs ?? 5000, onChange: (e) => setForm({ ...form, pollIntervalMs: e.target.value }) }),
              ),
              h('label', { className: 'dsh-oc-field' },
                h('span', null, t('config.idleSettleMs')),
                h('input', { className: 'dsh-oc-input', type: 'number', value: form.idleSettleMs ?? 8000, onChange: (e) => setForm({ ...form, idleSettleMs: e.target.value }) }),
              ),
              h('label', { className: 'dsh-oc-field' },
                h('span', null, t('config.waitTimeoutSec')),
                h('input', { className: 'dsh-oc-input', type: 'number', value: form.waitTimeoutSec ?? 600, onChange: (e) => setForm({ ...form, waitTimeoutSec: e.target.value }) }),
              ),
            ),
            h('div', { className: 'dsh-oc-inline', style: { marginTop: 12, gap: 14 } },
              h('label', { className: 'dsh-oc-inline' },
                h('input', { type: 'checkbox', checked: Boolean(form.autoStartServer), onChange: (e) => setForm({ ...form, autoStartServer: e.target.checked }) }),
                t('config.autoStartServer'),
              ),
              h('label', { className: 'dsh-oc-inline' },
                h('input', { type: 'checkbox', checked: Boolean(form.defaultDeepwork), onChange: (e) => setForm({ ...form, defaultDeepwork: e.target.checked }) }),
                t('config.defaultDeepwork'),
              ),
              h('label', { className: 'dsh-oc-inline' },
                h('input', { type: 'checkbox', checked: Boolean(form.stopServerOnUnload), onChange: (e) => setForm({ ...form, stopServerOnUnload: e.target.checked }) }),
                t('config.stopServerOnUnload'),
              ),
            ),
            h('div', { className: 'dsh-oc-inline', style: { marginTop: 12 } },
              h('button', { type: 'submit', className: 'dsh-oc-btn dsh-oc-btn-primary', disabled: busy }, t('config.save')),
              msg ? h('span', { className: 'dsh-oc-badge dsh-oc-ok' }, msg) : null,
            ),
          ),
        ) : null,
      );
    }

    function TaskComposer({ t, tasks, repos, workspaces = null, defaultCwd = '', busy, onCreate, onCancel }) {
      const hasWorkspacePicker = Array.isArray(workspaces) && workspaces.length > 0;
      const [targetCwd, setTargetCwd] = useState(defaultCwd || (hasWorkspacePicker ? workspaces[0].cwd : ''));
      const activeWs = hasWorkspacePicker ? workspaces.find((w) => w.cwd === targetCwd) ?? workspaces[0] : null;
      const effectiveRepos = Array.isArray(activeWs?.git?.repos) ? activeWs.git.repos : (Array.isArray(repos) ? repos : []);
      const effectiveTasks = Array.isArray(activeWs?.tasks) ? activeWs.tasks : (Array.isArray(tasks) ? tasks : []);
      const hasGit = effectiveRepos.length > 0;

      const [kind, setKind] = useState(hasGit ? 'dev' : 'verify');
      const [repoDir, setRepoDir] = useState(effectiveRepos[0]?.root || '');
      const [title, setTitle] = useState('');
      const [prompt, setPrompt] = useState('');
      const [blockedBy, setBlockedBy] = useState([]);

      useEffect(() => {
        if (effectiveRepos.length > 0) {
          if (!effectiveRepos.some((r) => r.root === repoDir)) {
            setRepoDir(effectiveRepos[0].root);
          }
        } else {
          setRepoDir('');
        }
      }, [targetCwd, effectiveRepos.length, repoDir]);

      useEffect(() => {
        if (!hasGit && title === '' && prompt === '') {
          setKind('verify');
        }
      }, [targetCwd, hasGit]);

      const depCandidates = effectiveTasks.filter((item) => item.status !== 'closed');
      const needsGit = kind !== 'verify' && !hasGit;

      const submit = async (dispatchNow) => {
        if (!title.trim() || !prompt.trim()) return;
        const result = await onCreate({
          cwd: targetCwd || undefined,
          kind,
          repoDir: kind !== 'verify' && repoDir ? repoDir : undefined,
          title: title.trim(),
          prompt: prompt.trim(),
          blockedBy,
          dispatchNow: dispatchNow && blockedBy.length === 0,
        });
        if (result) {
          setTitle('');
          setPrompt('');
          setBlockedBy([]);
          onCancel();
        }
      };

      return h('div', { className: 'dsh-oc-surface', style: { borderColor: 'rgba(59,130,246,0.35)' } },
        h('div', { className: 'dsh-oc-row', style: { marginBottom: 10 } },
          h('strong', null, t('composer.heading')),
          h('button', { type: 'button', className: 'dsh-oc-btn dsh-oc-btn-ghost', onClick: onCancel }, t('composer.close')),
        ),
        h('div', { className: 'dsh-oc-grid', style: { marginBottom: 8 } },
          hasWorkspacePicker && workspaces.length > 1 ? h('label', { className: 'dsh-oc-field' },
            h('span', { className: 'dsh-oc-muted' }, t('composer.workspace')),
            h('select', { className: 'dsh-oc-input', value: targetCwd, onChange: (e) => { setTargetCwd(e.target.value); setBlockedBy([]); } },
              workspaces.map((ws) => h('option', { key: ws.cwd, value: ws.cwd }, `${ws.name} (${ws.cwd})`)),
            ),
          ) : null,
          h('label', { className: 'dsh-oc-field' },
            h('span', { className: 'dsh-oc-muted' }, t('composer.kind')),
            h('select', { className: 'dsh-oc-input', value: kind, onChange: (e) => setKind(e.target.value) },
              h('option', { value: 'dev' }, t('composer.kind.dev')),
              h('option', { value: 'verify' }, t('composer.kind.verify')),
              h('option', { value: 'test' }, t('composer.kind.test')),
              h('option', { value: 'ops' }, t('composer.kind.ops')),
            ),
          ),
          kind !== 'verify' && effectiveRepos.length > 1 ? h('label', { className: 'dsh-oc-field' },
            h('span', { className: 'dsh-oc-muted' }, t('composer.repo')),
            h('select', { className: 'dsh-oc-input', value: repoDir, onChange: (e) => setRepoDir(e.target.value) },
              effectiveRepos.map((repo) => h('option', { key: repo.root, value: repo.root }, `${repo.relativePath || repo.name} (${repo.branch || 'HEAD'})`)),
            ),
          ) : null,
          h('label', { className: 'dsh-oc-field' },
            h('span', { className: 'dsh-oc-muted' }, t('composer.title')),
            h('input', {
              className: 'dsh-oc-input',
              placeholder: t('composer.titlePlaceholder'),
              value: title,
              onChange: (e) => setTitle(e.target.value),
            }),
          ),
        ),
        needsGit ? h('div', { className: 'dsh-oc-badge dsh-oc-warn', style: { marginBottom: 8 } }, t('composer.noGitWarn')) : null,
        h('label', { className: 'dsh-oc-field', style: { marginBottom: 8 } },
          h('span', { className: 'dsh-oc-muted' }, t('composer.prompt')),
          h('textarea', {
            className: 'dsh-oc-textarea',
            placeholder: t('composer.promptPlaceholder'),
            value: prompt,
            onChange: (e) => setPrompt(e.target.value),
          }),
        ),
        depCandidates.length > 0 ? h('div', { style: { marginBottom: 10 } },
          h('div', { className: 'dsh-oc-muted', style: { marginBottom: 4 } }, t('composer.blockedBy')),
          h('div', { className: 'dsh-oc-inline' },
            depCandidates.map((item) => h('label', { key: item.id, className: 'dsh-oc-inline' },
              h('input', {
                type: 'checkbox',
                checked: blockedBy.includes(item.id),
                onChange: (e) => setBlockedBy((prev) => (e.target.checked
                  ? [...prev, item.id]
                  : prev.filter((id) => id !== item.id))),
              }),
              h('span', { className: 'dsh-oc-mono' }, `${item.id} ${item.title}`),
            )),
          ),
        ) : null,
        h('div', { className: 'dsh-oc-inline' },
          h('button', {
            type: 'button',
            className: 'dsh-oc-btn dsh-oc-btn-primary',
            disabled: busy || !title.trim() || !prompt.trim() || needsGit || blockedBy.length > 0,
            onClick: () => submit(true),
          }, t('composer.dispatchNow')),
          h('button', {
            type: 'button',
            className: 'dsh-oc-btn',
            disabled: busy || !title.trim() || !prompt.trim(),
            onClick: () => submit(false),
          }, t('composer.queueOnly')),
        ),
      );
    }

    function TaskInspector({ t, task, allTasks, cwd, webUrl, busy, act }) {
      const [activeTab, setActiveTab] = useState('timeline');
      const [noteText, setNoteText] = useState('');
      const [review, setReview] = useState(null);
      const [webAuthMsg, setWebAuthMsg] = useState('');

      const isActive = ACTIVE.has(task.status);
      const blockers = unresolvedBlockers(task, allTasks);
      const canDispatch = !isActive && (task.status === 'pending' || task.status === 'failed' || task.status === 'cancelled');
      const canCleanupWorktree = !isActive && task.directory && task.directory !== cwd && !task.worktreeRemoved && task.status !== 'closed';
      const canClose = !isActive && task.status !== 'closed' && task.status !== 'pending';
      const permissions = Array.isArray(task.pendingPermissions) ? task.pendingPermissions : [];
      const forms = Array.isArray(task.pendingForms) ? task.pendingForms : [];
      const timeline = Array.isArray(task.timeline) ? task.timeline : [];
      const children = Array.isArray(task.children) ? task.children : [];
      const diffFiles = Array.isArray(task.diffFiles) ? task.diffFiles : [];
      const diffStats = task.diffSummary ?? computeDiffStats([task]);
      const duration = formatDuration(task.dispatchedAt, isActive ? null : task.finishedAt || task.updatedAt);

      useEffect(() => {
        setReview(null);
        setNoteText('');
        setWebAuthMsg('');
      }, [cwd, task.id]);

      const runReview = async () => {
        setActiveTab('review');
        const result = await act({ action: 'review', taskId: task.id, cwd }, { refresh: false });
        if (result) setReview(result);
      };

      const copyWebPassword = async () => {
        setWebAuthMsg('');
        const auth = await act({ action: 'getWebAuth' }, { refresh: false });
        if (!auth) return;
        if (!auth.password) {
          setWebAuthMsg(t('board.noWebPassword'));
          return;
        }
        const copied = await copyText(auth.password);
        setWebAuthMsg(copied ? t('board.webPasswordCopied') : t('board.webPasswordShown', { password: auth.password }));
      };

      const sendSticky = async (event) => {
        event.preventDefault();
        if (!noteText.trim()) return;
        if (isActive) {
          await act({ action: 'steer', taskId: task.id, cwd, text: noteText.trim() });
        } else if (task.sessionId) {
          await act({ action: 'rework', taskId: task.id, cwd, feedback: noteText.trim() });
        }
        setNoteText('');
      };

      const rolesCount = (task.agent || task.sessionId ? 1 : 0) + children.length;

      return h('div', { className: 'dsh-oc-surface', style: { display: 'flex', flexDirection: 'column', gap: 10 } },
        h('div', { className: 'dsh-oc-row' },
          h('div', { className: 'dsh-oc-inline' },
            h(StatusDot, { status: task.status }),
            h('strong', null, `${task.id} · ${task.title}`),
            h('span', { className: 'dsh-oc-badge' }, task.kind),
            task.repoName ? h('span', { className: 'dsh-oc-badge dsh-oc-mono' }, task.repoName) : null,
            h('span', { className: `dsh-oc-badge ${taskBadgeClass(task.status)}` }, statusLabel(t, task.status)),
            duration ? h('span', { className: 'dsh-oc-muted dsh-oc-mono' }, duration) : null,
            task.reworkCount ? h('span', { className: 'dsh-oc-badge dsh-oc-warn' }, `rework ${task.reworkCount}/2`) : null,
          ),
          h('div', { className: 'dsh-oc-inline' },
            canDispatch ? h('button', {
              type: 'button',
              className: 'dsh-oc-btn dsh-oc-btn-primary',
              disabled: busy || blockers.length > 0,
              title: blockers.length > 0 ? t('board.blockedBy', { deps: blockers.join(', ') }) : '',
              onClick: () => act({ action: 'dispatch', taskId: task.id, cwd }),
            }, task.status === 'pending' ? t('board.dispatch') : t('board.retryDispatch')) : null,
            isActive ? h('button', {
              type: 'button',
              className: 'dsh-oc-btn dsh-oc-btn-warn',
              disabled: busy,
              onClick: () => act({ action: 'cleanup', taskId: task.id, cwd, interrupt: true, abort: true, removeWorktree: false }),
            }, t('board.abort')) : null,
            canCleanupWorktree ? h('button', {
              type: 'button',
              className: 'dsh-oc-btn',
              disabled: busy,
              onClick: () => act({ action: 'cleanup', taskId: task.id, cwd, removeWorktree: true }),
            }, t('board.cleanup')) : null,
            canClose && !canCleanupWorktree ? h('button', {
              type: 'button',
              className: 'dsh-oc-btn',
              disabled: busy,
              onClick: () => act({ action: 'cleanup', taskId: task.id, cwd, removeWorktree: false }),
            }, t('board.closeTask')) : null,
            webUrl ? h('a', { className: 'dsh-oc-btn dsh-oc-btn-ghost', href: webUrl, target: '_blank', rel: 'noreferrer' }, t('board.external')) : null,
            webUrl ? h('button', { type: 'button', className: 'dsh-oc-btn dsh-oc-btn-ghost', disabled: busy, onClick: copyWebPassword }, t('board.copyWebPassword')) : null,
            !isActive ? h('button', {
              type: 'button',
              className: 'dsh-oc-btn dsh-oc-btn-ghost dsh-oc-btn-danger',
              disabled: busy,
              onClick: () => act({ action: 'deleteTask', taskId: task.id, cwd }),
            }, t('board.deleteTask')) : null,
          ),
        ),
        webAuthMsg ? h('div', { className: 'dsh-oc-badge dsh-oc-ok', style: { alignSelf: 'flex-start' } }, webAuthMsg) : null,
        task.branch || task.directory
          ? h('div', { className: 'dsh-oc-muted dsh-oc-mono dsh-oc-trunc', title: task.directory || '' },
              `${task.branch ? `${task.branch} · ` : ''}${task.directory || ''}`)
          : null,
        task.lastPollError ? h('div', { className: 'dsh-oc-badge dsh-oc-err' }, task.lastPollError) : null,
        task.error ? h('div', { className: 'dsh-oc-badge dsh-oc-err', style: { whiteSpace: 'pre-wrap' } }, typeof task.error === 'string' ? task.error : JSON.stringify(task.error)) : null,

        permissions.map((perm) => h('div', { key: perm.id || perm.action, className: 'dsh-oc-callout-warn' },
          h('div', { className: 'dsh-oc-row' },
            h('span', { style: { fontWeight: 600 } }, `${t('board.permissions')} · ${perm.action || 'action'}${Array.isArray(perm.resources) && perm.resources.length ? ` (${perm.resources.join(', ')})` : ''}`),
          ),
          h(PermissionSummary, { metadata: perm.metadata }),
          perm.metadata ? h('details', { className: 'dsh-oc-muted' },
            h('summary', { style: { cursor: 'pointer' } }, t('board.rawMetadata')),
            h('pre', { className: 'dsh-oc-mono', style: { whiteSpace: 'pre-wrap', marginTop: 4, maxHeight: 110, overflow: 'auto' } }, JSON.stringify(perm.metadata, null, 2)),
          ) : null,
          h('div', { className: 'dsh-oc-inline' },
            h('button', { type: 'button', className: 'dsh-oc-btn dsh-oc-btn-primary', disabled: busy, onClick: () => act({ action: 'approvePermission', taskId: task.id, cwd, requestId: perm.id, decision: 'once' }) }, t('board.approveOnce')),
            h('button', { type: 'button', className: 'dsh-oc-btn', disabled: busy, onClick: () => act({ action: 'approvePermission', taskId: task.id, cwd, requestId: perm.id, decision: 'always' }) }, t('board.approveAlways')),
            h('button', { type: 'button', className: 'dsh-oc-btn dsh-oc-btn-ghost', disabled: busy, onClick: () => act({ action: 'approvePermission', taskId: task.id, cwd, requestId: perm.id, decision: 'reject' }) }, t('board.reject')),
          ),
        )),

        forms.map((form) => h(FormCard, {
          key: form.id,
          form,
          t,
          busy,
          onSubmit: (formId, answer) => act({ action: 'replyForm', taskId: task.id, cwd, formId, answer }),
        })),

        task.deepworkProgress?.preview ? h('details', { className: 'dsh-oc-subsurface' },
          h('summary', { style: { cursor: 'pointer', fontWeight: 500 } }, t('board.deepworkTitle')),
          h('pre', { className: 'dsh-oc-mono', style: { whiteSpace: 'pre-wrap', margin: '6px 0 0', maxHeight: 140, overflow: 'auto' } }, task.deepworkProgress.preview),
        ) : null,

        h('div', { className: 'dsh-oc-tabs' },
          h('button', { type: 'button', className: `dsh-oc-tab ${activeTab === 'timeline' ? 'dsh-oc-tab-active' : ''}`, onClick: () => setActiveTab('timeline') },
            `${t('tab.timeline')}${timeline.length ? ` (${timeline.length})` : ''}`),
          h('button', { type: 'button', className: `dsh-oc-tab ${activeTab === 'roles' ? 'dsh-oc-tab-active' : ''}`, onClick: () => setActiveTab('roles') },
            `${t('tab.roles')}${rolesCount ? ` (${rolesCount})` : ''}`),
          h('button', { type: 'button', className: `dsh-oc-tab ${activeTab === 'diff' ? 'dsh-oc-tab-active' : ''}`, onClick: () => setActiveTab('diff') },
            `${t('tab.diff')}${diffFiles.length ? ` (${diffFiles.length})` : ''}`),
          h('button', { type: 'button', className: `dsh-oc-tab ${activeTab === 'review' ? 'dsh-oc-tab-active' : ''}`, onClick: () => setActiveTab('review') },
            t('tab.review')),
        ),

        activeTab === 'timeline' ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
          task.lastAssistantPreview ? h('div', { className: 'dsh-oc-subsurface', style: { whiteSpace: 'pre-wrap' } }, task.lastAssistantPreview) : null,
          timeline.length === 0
            ? h('div', { className: 'dsh-oc-muted', style: { padding: '6px 2px' } }, t('board.noTimeline'))
            : h('div', { className: 'dsh-oc-timeline' },
                timeline.map((event) => h('div', { key: event.id, className: `dsh-oc-tl-row ${event.kind === 'tool' ? 'dsh-oc-tl-tool' : ''}` },
                  h('div', { style: { minWidth: 0, flex: 1 } },
                    event.kind === 'tool'
                      ? h('div', { className: 'dsh-oc-mono' },
                          `${event.agent ? `@${event.agent} · ` : ''}${event.name}${event.status ? ` (${event.status})` : ''}`)
                      : h('div', { className: 'dsh-oc-muted' }, event.agent ? `@${event.agent}` : 'assistant'),
                    event.kind === 'tool'
                      ? (event.input ? h('div', { className: 'dsh-oc-muted dsh-oc-mono', style: { wordBreak: 'break-all' } }, event.input) : null)
                      : h('div', { style: { whiteSpace: 'pre-wrap', marginTop: 2 } }, event.text),
                  ),
                  event.at ? h('span', { className: 'dsh-oc-muted dsh-oc-mono', style: { flexShrink: 0 } }, formatTime(event.at)) : null,
                )),
              ),
          task.prompt ? h('details', { className: 'dsh-oc-muted' },
            h('summary', { style: { cursor: 'pointer' } }, t('board.taskPrompt')),
            h('pre', { style: { whiteSpace: 'pre-wrap', marginTop: 6, fontSize: 12 } }, task.prompt),
          ) : null,
        ) : null,

        activeTab === 'roles' ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
          h('div', { className: 'dsh-oc-muted' }, t('board.rolesTitle')),
          h('div', { className: 'dsh-oc-swarm' },
            h('div', { className: 'dsh-oc-swarm-node' },
              h('div', { className: 'dsh-oc-row' },
                h('strong', { className: 'dsh-oc-mono' }, `@${task.agent || 'orchestrator'}`),
                h('span', { className: 'dsh-oc-badge' }, t('board.primaryAgent')),
              ),
              task.model?.id ? h('div', { className: 'dsh-oc-muted dsh-oc-mono' }, `${task.model.providerID ? `${task.model.providerID}/` : ''}${task.model.id}`) : null,
              h('div', { className: 'dsh-oc-inline' },
                h(StatusDot, { status: task.status }),
                h('span', { className: 'dsh-oc-muted' }, statusLabel(t, task.status)),
              ),
            ),
            children.map((child) => h('div', { key: child.id, className: 'dsh-oc-swarm-node' },
              h('div', { className: 'dsh-oc-row' },
                h('strong', { className: 'dsh-oc-mono' }, `@${child.agent || 'agent'}`),
                child.outcome ? h('span', { className: `dsh-oc-badge ${child.outcome === 'succeeded' ? 'dsh-oc-ok' : 'dsh-oc-warn'}` }, child.outcome) : null,
              ),
              child.model ? h('div', { className: 'dsh-oc-muted dsh-oc-mono' }, `${child.provider ? `${child.provider}/` : ''}${child.model}`) : null,
              child.title ? h('div', { className: 'dsh-oc-muted dsh-oc-trunc', title: child.title }, child.title) : null,
            )),
          ),
          children.length === 0 ? h('div', { className: 'dsh-oc-muted' }, t('board.noChildren')) : null,
        ) : null,

        activeTab === 'diff' ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
          diffFiles.length > 0 ? h('div', { className: 'dsh-oc-inline dsh-oc-mono' },
            h('span', { className: 'dsh-oc-muted' }, `${diffStats.files} files`),
            h('span', { className: 'dsh-oc-diff-add' }, `+${diffStats.additions}`),
            h('span', { className: 'dsh-oc-diff-del' }, `-${diffStats.deletions}`),
          ) : null,
          diffFiles.length === 0
            ? h('div', { className: 'dsh-oc-muted', style: { padding: '6px 2px' } }, t('board.noDiff'))
            : h('ul', { className: 'dsh-oc-list' },
                diffFiles.map((file) => h('li', { key: file.path, className: 'dsh-oc-row dsh-oc-subsurface dsh-oc-mono' },
                  h('span', { className: 'dsh-oc-trunc', title: file.path }, `${file.status ? `[${file.status}] ` : ''}${file.path}`),
                  file.additions !== null && file.additions !== undefined
                    ? h('span', { className: 'dsh-oc-inline', style: { flexShrink: 0 } },
                        h('span', { className: 'dsh-oc-diff-add' }, `+${file.additions}`),
                        h('span', { className: 'dsh-oc-diff-del' }, `-${file.deletions ?? 0}`),
                      )
                    : null,
                )),
              ),
        ) : null,

        activeTab === 'review' ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
          h('div', { className: 'dsh-oc-row' },
            h('button', { type: 'button', className: 'dsh-oc-btn dsh-oc-btn-primary', disabled: busy || !task.sessionId, onClick: runReview }, t('board.review')),
          ),
          h(ReviewSection, { t, review }),
        ) : null,

        task.sessionId && task.status !== 'closed' && !task.worktreeRemoved ? h('form', { className: 'dsh-oc-sticky-bar', onSubmit: sendSticky },
          h('input', {
            className: 'dsh-oc-input',
            placeholder: isActive ? t('board.steerPlaceholder') : t('board.reworkPlaceholder'),
            value: noteText,
            onChange: (e) => setNoteText(e.target.value),
          }),
          h('button', {
            type: 'submit',
            className: `dsh-oc-btn ${isActive ? '' : 'dsh-oc-btn-primary'}`,
            disabled: busy || noteText.trim() === '',
          }, isActive ? t('board.send') : t('board.rework')),
        ) : null,
      );
    }

    function TaskRailRow({ t, task, selected, onSelect, showRepo }) {
      const duration = formatDuration(task.dispatchedAt, ACTIVE.has(task.status) ? null : task.finishedAt || task.updatedAt);
      return h('button', {
        type: 'button',
        className: `dsh-oc-rail-item ${selected ? 'dsh-oc-rail-item-active' : ''}`,
        onClick: onSelect,
      },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, flex: 1 } },
          h(StatusDot, { status: task.status }),
          h('div', { style: { minWidth: 0, flex: 1 } },
            h('div', { className: 'dsh-oc-trunc', style: { fontWeight: 500 } }, `${task.id} · ${task.title}`),
            h('div', { className: 'dsh-oc-muted dsh-oc-trunc' },
              `${task.kind}${showRepo && task.repoName ? ` · ${task.repoName}` : ''}${task.agent ? ` · @${task.agent}` : ''}${task.blockedBy?.length ? ` · ${t('board.blockedBy', { deps: task.blockedBy.join(', ') })}` : ''}`),
          ),
        ),
        h('div', { className: 'dsh-oc-inline', style: { flexShrink: 0 } },
          duration ? h('span', { className: 'dsh-oc-muted dsh-oc-mono' }, duration) : null,
          h('span', { className: `dsh-oc-badge ${taskBadgeClass(task.status)}` }, statusLabel(t, task.status)),
        ),
      );
    }

    function DrawerBoard({ t, sessionId = '' }) {
      useInjectStyles();
      const [data, setData] = useState(null);
      const [selectedId, setSelectedId] = useState(() => consumeFocusTask(sessionId));
      const [err, setErr] = useState('');
      const [busy, setBusy] = useState(false);
      const [composerOpen, setComposerOpen] = useState(false);
      const [hideClosed, setHideClosed] = useState(false);
      const [promptCopied, setPromptCopied] = useState(false);

      useEffect(() => {
        const pending = consumeFocusTask(sessionId);
        if (pending) setSelectedId(pending);
        return subscribeFocusTask((targetSession, taskId) => {
          if (!sessionId || targetSession === sessionId || targetSession === '__global__') {
            setSelectedId(taskId);
          }
        });
      }, [sessionId]);

      const applySnapshot = useCallback((next) => {
        if (!next || typeof next !== 'object') return;
        setData(next);
        setErr('');
        setSelectedId((current) => {
          const tasks = Array.isArray(next.tasks) ? next.tasks : [];
          if (current && tasks.some((task) => task.id === current)) return current;
          return sortTasksForAttention(tasks)[0]?.id ?? null;
        });
      }, []);

      const refresh = useCallback(async () => {
        try {
          const next = await apiPost('/state', sessionId ? { sessionId } : {});
          applySnapshot(next);
        } catch (e) {
          setErr(e instanceof Error ? e.message : String(e));
        }
      }, [sessionId, applySnapshot]);

      const loadPreflight = useCallback(async () => {
        try {
          const next = await apiPost('/preflight', {
            sessionId: sessionId || undefined,
            force: false,
            autoStartIfEnabled: true,
          });
          applySnapshot(next);
        } catch {
          // ignore initial preflight error; user can click start explicitly
        }
      }, [sessionId, applySnapshot]);

      useEffect(() => {
        void refresh();
        return subscribeSnapshot({
          sessionId,
          onSnapshot: applySnapshot,
          fallbackRefresh: refresh,
          fallbackIntervalMs: 8000,
        });
      }, [sessionId, refresh, applySnapshot]);

      useEffect(() => {
        void loadPreflight();
      }, [loadPreflight]);

      const cwd = data?.cwd || '';
      const preflight = data?.preflight ?? null;
      const serviceRunning = Boolean(preflight?.server?.running);
      const repos = Array.isArray(preflight?.git?.repos) ? preflight.git.repos : [];

      const act = async (payload, options = {}) => {
        setBusy(true);
        setErr('');
        try {
          const result = await apiPost('/action', {
            ...payload,
            cwd: payload.cwd || cwd || undefined,
            sessionId: sessionId || payload.sessionId || undefined,
          });
          if (options.refresh !== false) await refresh();
          return result;
        } catch (e) {
          setErr(e instanceof Error ? e.message : String(e));
          return null;
        } finally {
          setBusy(false);
        }
      };

      const startService = async () => {
        const result = await act({ action: 'startServer' }, { refresh: false });
        if (result) applySnapshot(result);
      };

      const toggleLead = async () => {
        if (!sessionId || busy) return;
        const result = await act({ action: 'toggleLead', sessionId, enabled: !data?.leadActive });
        if (result?.preflight?.server && !result.preflight.server.running) {
          setErr(result.preflight.server.error || 'OpenCode server not running');
        }
      };

      const createFromDrawer = async (payload) => {
        const result = await act({ action: 'createTask', ...payload });
        if (result?.task?.id) setSelectedId(result.task.id);
        return result;
      };

      const copyStarterPrompt = async () => {
        const copied = await copyText(t('board.step3Prompt'));
        if (copied) {
          setPromptCopied(true);
          setTimeout(() => setPromptCopied(false), 2000);
        }
      };

      const tasks = sortTasksForAttention(data?.tasks);
      const visibleTasks = hideClosed ? tasks.filter((item) => item.status !== 'closed' && item.status !== 'cancelled') : tasks;
      const selected = visibleTasks.find((task) => task.id === selectedId) ?? visibleTasks[0] ?? null;
      const activeCount = tasks.filter((item) => item.status === 'running' || item.status === 'settling').length;
      const waitingCount = tasks.filter((item) => item.status === 'input_required').length;
      const closedCount = tasks.filter((item) => item.status === 'closed' || item.status === 'cancelled').length;
      const activeAgents = tasks.reduce((sum, item) => (
        ACTIVE.has(item.status) ? sum + Math.max(1, (item.children?.filter((c) => !c.outcome).length ?? 0)) : sum
      ), 0);
      const diffStats = computeDiffStats(tasks);

      const repoStatusText = repos.length === 1
        ? (repos[0].branch || repos[0].name)
        : repos.length > 1
          ? t('drawer.multiRepo', { count: repos.length })
          : t('drawer.noGitShort');

      return h('div', { className: 'dsh-oc-root dsh-oc-drawer' },
        h('div', { className: 'dsh-oc-row' },
          h('div', { className: 'dsh-oc-inline', style: { minWidth: 0 } },
            h(StatusDot, { status: serviceRunning ? 'ok' : 'warn' }),
            h('span', { style: { fontWeight: 500 } }, serviceRunning ? t('drawer.serviceRunning') : t('drawer.serviceStopped')),
            h('span', { className: 'dsh-oc-muted' }, '·'),
            h('span', {
              className: 'dsh-oc-muted dsh-oc-mono dsh-oc-trunc',
              title: repos.length === 0 ? t('drawer.noGitTip') : (cwd || repoStatusText),
            }, repoStatusText),
          ),
          h('div', { className: 'dsh-oc-inline' },
            sessionId ? h('button', {
              type: 'button',
              role: 'switch',
              'aria-checked': Boolean(data?.leadActive),
              className: `dsh-oc-switch-btn ${data?.leadActive ? 'dsh-oc-switch-btn-on' : ''}`,
              title: data?.leadActive ? t('header.leadOnHint') : t('header.leadOffHint'),
              disabled: busy,
              onClick: toggleLead,
            },
              h('span', null, t('header.leadShortOff')),
              h(MiniSwitch, { checked: Boolean(data?.leadActive) }),
            ) : null,
            !serviceRunning && preflight ? h('button', {
              type: 'button',
              className: 'dsh-oc-btn dsh-oc-btn-primary',
              disabled: busy,
              onClick: startService,
            }, busy ? t('board.starting') : t('board.startService')) : null,
            h('button', {
              type: 'button',
              className: 'dsh-oc-btn dsh-oc-btn-ghost dsh-oc-btn-icon',
              title: t('composer.open'),
              disabled: busy,
              onClick: () => setComposerOpen((open) => !open),
            }, h(PlusIcon, { size: 14 })),
            h('button', {
              type: 'button',
              className: 'dsh-oc-btn dsh-oc-btn-ghost dsh-oc-btn-icon',
              title: t('preflight.refresh'),
              onClick: refresh,
            }, h(RefreshIcon, { size: 13 })),
          ),
        ),
        err ? h('div', { className: 'dsh-oc-badge dsh-oc-err' }, err) : null,
        !err && preflight && !serviceRunning && preflight.server?.error
          ? h('div', { className: 'dsh-oc-badge dsh-oc-err', style: { whiteSpace: 'pre-wrap' } }, t('preflight.serverError', { error: preflight.server.error }))
          : null,
        composerOpen ? h(TaskComposer, {
          t,
          tasks,
          repos,
          busy,
          onCreate: createFromDrawer,
          onCancel: () => setComposerOpen(false),
        }) : null,
        tasks.length > 0 ? h('div', { className: 'dsh-oc-kpi-bar' },
          h('div', { className: 'dsh-oc-kpi' },
            h('span', { className: 'dsh-oc-kpi-label' }, t('kpi.running')),
            h('span', { className: 'dsh-oc-kpi-val', style: { color: activeCount > 0 ? 'var(--color-blue-500, #2563eb)' : undefined } }, String(activeCount)),
          ),
          h('div', { className: 'dsh-oc-kpi' },
            h('span', { className: 'dsh-oc-kpi-label' }, t('kpi.waiting')),
            h('span', { className: 'dsh-oc-kpi-val', style: { color: waitingCount > 0 ? '#d97706' : undefined } }, String(waitingCount)),
          ),
          h('div', { className: 'dsh-oc-kpi' },
            h('span', { className: 'dsh-oc-kpi-label' }, t('kpi.agents')),
            h('span', { className: 'dsh-oc-kpi-val' }, String(activeAgents)),
          ),
          h('div', { className: 'dsh-oc-kpi' },
            h('span', { className: 'dsh-oc-kpi-label' }, t('kpi.diff')),
            h('span', { className: 'dsh-oc-kpi-val dsh-oc-mono', style: { fontSize: 12 } },
              h('span', { className: 'dsh-oc-diff-add' }, `+${diffStats.additions}`),
              ' ',
              h('span', { className: 'dsh-oc-diff-del' }, `-${diffStats.deletions}`),
            ),
          ),
        ) : null,
        tasks.length > 0 ? h('div', { className: 'dsh-oc-row' },
          h('label', { className: 'dsh-oc-inline dsh-oc-muted', style: { cursor: 'pointer' } },
            h('input', { type: 'checkbox', checked: hideClosed, onChange: (e) => setHideClosed(e.target.checked) }),
            t('board.hideClosed'),
          ),
          closedCount > 0 ? h('button', {
            type: 'button',
            className: 'dsh-oc-btn dsh-oc-btn-ghost',
            disabled: busy,
            onClick: () => act({ action: 'clearClosed' }),
          }, t('board.clearClosed')) : null,
        ) : null,
        visibleTasks.length === 0
          ? h('div', { className: 'dsh-oc-empty' },
              h(SidebarIcon, { size: 22 }),
              h('strong', null, t('drawer.emptyTitle')),
              h('div', { className: 'dsh-oc-muted' }, t('drawer.emptyDesc')),
              h('div', { className: 'dsh-oc-inline', style: { marginTop: 4 } },
                h('button', { type: 'button', className: 'dsh-oc-btn dsh-oc-btn-primary', onClick: () => setComposerOpen(true) },
                  h(PlusIcon, { size: 12 }), t('composer.open')),
                h('button', { type: 'button', className: 'dsh-oc-btn', onClick: copyStarterPrompt },
                  promptCopied ? t('board.copied') : t('board.copyPrompt')),
              ),
            )
          : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
              h('div', { className: 'dsh-oc-rail' },
                visibleTasks.map((task) => h(TaskRailRow, {
                  key: task.id,
                  t,
                  task,
                  selected: Boolean(selected && selected.id === task.id),
                  showRepo: repos.length > 1,
                  onSelect: () => setSelectedId(task.id),
                })),
              ),
              selected ? h(TaskInspector, {
                t,
                task: selected,
                allTasks: tasks,
                cwd,
                webUrl: data?.webUrl,
                busy,
                act,
              }) : null,
            ),
      );
    }

    function OverviewBoard({ t }) {
      useInjectStyles();
      const [overview, setOverview] = useState(null);
      const [wsFilter, setWsFilter] = useState('all');
      const [statusFilter, setStatusFilter] = useState('all');
      const [hideClosed, setHideClosed] = useState(false);
      const [selectedKey, setSelectedKey] = useState('');
      const [composerOpen, setComposerOpen] = useState(false);
      const [busy, setBusy] = useState(false);
      const [err, setErr] = useState('');

      const applyOverview = useCallback((next) => {
        if (!next || typeof next !== 'object') return;
        setOverview(next);
        setErr('');
      }, []);

      const refresh = useCallback(async (opts = {}) => {
        try {
          const next = await apiPost('/overview', opts);
          applyOverview(next);
        } catch (e) {
          setErr(e instanceof Error ? e.message : String(e));
        }
      }, [applyOverview]);

      useEffect(() => {
        void refresh({ autoStartIfEnabled: true });
        return subscribeOverview({
          onOverview: applyOverview,
          fallbackRefresh: () => refresh(),
          fallbackIntervalMs: 10000,
        });
      }, [refresh, applyOverview]);

      const act = async (payload, options = {}) => {
        setBusy(true);
        setErr('');
        try {
          const result = await apiPost('/action', payload);
          if (options.refresh !== false) await refresh();
          return result;
        } catch (e) {
          setErr(e instanceof Error ? e.message : String(e));
          return null;
        } finally {
          setBusy(false);
        }
      };

      const startService = async () => {
        await act({ action: 'startServer' });
      };

      const createFromOverview = async (payload) => {
        const result = await act({ action: 'createTask', ...payload });
        if (result?.task?.id && payload.cwd) {
          setSelectedKey(`${payload.cwd}::${result.task.id}`);
        }
        return result;
      };

      const workspaces = Array.isArray(overview?.workspaces) ? overview.workspaces : [];
      const summary = overview?.summary ?? {
        totalWorkspaces: workspaces.length,
        totalTasks: 0,
        activeTasks: 0,
        waitingInput: 0,
        completedTasks: 0,
        closedTasks: 0,
        activeAgents: 0,
        diffAdditions: 0,
        diffDeletions: 0,
      };
      const serverRunning = Boolean(overview?.server?.running);

      const matchesStatus = (task) => {
        if (hideClosed && (task.status === 'closed' || task.status === 'cancelled')) return false;
        if (statusFilter === 'attention') return task.status === 'input_required' || task.status === 'failed';
        if (statusFilter === 'active') return task.status === 'running' || task.status === 'settling';
        if (statusFilter === 'done') return task.status === 'completed';
        return true;
      };

      const filteredGroups = workspaces
        .filter((ws) => wsFilter === 'all' || ws.cwd === wsFilter)
        .map((ws) => ({
          ...ws,
          visibleTasks: sortTasksForAttention(ws.tasks).filter(matchesStatus),
        }))
        .filter((ws) => ws.visibleTasks.length > 0);

      const flatVisible = [];
      for (const ws of filteredGroups) {
        for (const task of ws.visibleTasks) {
          flatVisible.push({ key: `${ws.cwd}::${task.id}`, ws, task });
        }
      }
      const selectedEntry = flatVisible.find((item) => item.key === selectedKey) ?? flatVisible[0] ?? null;

      return h('div', { className: 'dsh-oc-root dsh-oc-page' },
        h('div', { className: 'dsh-oc-row' },
          h('div', null,
            h('h2', { style: { margin: 0, fontSize: 18, fontWeight: 600 } }, t('page.title')),
            h('div', { className: 'dsh-oc-muted', style: { marginTop: 3 } }, t('page.subtitle')),
          ),
          h('div', { className: 'dsh-oc-inline' },
            h('span', { className: `dsh-oc-badge ${serverRunning ? 'dsh-oc-ok' : 'dsh-oc-warn'}` },
              h(StatusDot, { status: serverRunning ? 'ok' : 'warn' }),
              serverRunning ? t('drawer.serviceRunning') : t('drawer.serviceStopped'),
            ),
            !serverRunning ? h('button', {
              type: 'button',
              className: 'dsh-oc-btn',
              disabled: busy,
              onClick: startService,
            }, t('board.startService')) : null,
            h('button', {
              type: 'button',
              className: 'dsh-oc-btn dsh-oc-btn-primary',
              disabled: busy || workspaces.length === 0,
              onClick: () => setComposerOpen((open) => !open),
            }, h(PlusIcon, { size: 12 }), composerOpen ? t('composer.close') : t('composer.open')),
            h('button', {
              type: 'button',
              className: 'dsh-oc-btn dsh-oc-btn-ghost',
              onClick: () => refresh({ refreshServer: true, force: true }),
            }, h(RefreshIcon, { size: 13 }), t('preflight.refresh')),
          ),
        ),
        err ? h('div', { className: 'dsh-oc-badge dsh-oc-err' }, err) : null,
        !err && overview && !serverRunning && overview.server?.error
          ? h('div', { className: 'dsh-oc-badge dsh-oc-err', style: { whiteSpace: 'pre-wrap' } }, t('preflight.serverError', { error: overview.server.error }))
          : null,

        h('div', { className: 'dsh-oc-kpi-bar' },
          h('button', { type: 'button', className: 'dsh-oc-kpi dsh-oc-kpi-click', onClick: () => { setWsFilter('all'); setStatusFilter('all'); } },
            h('span', { className: 'dsh-oc-kpi-label' }, t('kpi.workspaces')),
            h('span', { className: 'dsh-oc-kpi-val' }, String(summary.totalWorkspaces)),
          ),
          h('button', { type: 'button', className: 'dsh-oc-kpi dsh-oc-kpi-click', onClick: () => setStatusFilter('active') },
            h('span', { className: 'dsh-oc-kpi-label' }, t('kpi.running')),
            h('span', { className: 'dsh-oc-kpi-val', style: { color: summary.activeTasks > 0 ? 'var(--color-blue-500, #2563eb)' : undefined } }, String(summary.activeTasks)),
          ),
          h('button', { type: 'button', className: 'dsh-oc-kpi dsh-oc-kpi-click', onClick: () => setStatusFilter('attention') },
            h('span', { className: 'dsh-oc-kpi-label' }, t('kpi.waiting')),
            h('span', { className: 'dsh-oc-kpi-val', style: { color: summary.waitingInput > 0 ? '#d97706' : undefined } }, String(summary.waitingInput)),
          ),
          h('div', { className: 'dsh-oc-kpi' },
            h('span', { className: 'dsh-oc-kpi-label' }, t('kpi.agents')),
            h('span', { className: 'dsh-oc-kpi-val' }, String(summary.activeAgents)),
          ),
          h('div', { className: 'dsh-oc-kpi' },
            h('span', { className: 'dsh-oc-kpi-label' }, t('kpi.diff')),
            h('span', { className: 'dsh-oc-kpi-val dsh-oc-mono', style: { fontSize: 13 } },
              h('span', { className: 'dsh-oc-diff-add' }, `+${summary.diffAdditions}`),
              ' ',
              h('span', { className: 'dsh-oc-diff-del' }, `-${summary.diffDeletions}`),
            ),
          ),
        ),

        composerOpen && workspaces.length > 0 ? h(TaskComposer, {
          t,
          workspaces,
          defaultCwd: wsFilter !== 'all' ? wsFilter : workspaces[0].cwd,
          busy,
          onCreate: createFromOverview,
          onCancel: () => setComposerOpen(false),
        }) : null,

        h('div', { className: 'dsh-oc-row' },
          h('div', { className: 'dsh-oc-inline' },
            h('button', {
              type: 'button',
              className: `dsh-oc-pill-filter ${wsFilter === 'all' ? 'dsh-oc-pill-filter-active' : ''}`,
              onClick: () => setWsFilter('all'),
            }, `${t('overview.allWorkspaces')} (${summary.totalTasks})`),
            workspaces.map((ws) => h('button', {
              key: ws.cwd,
              type: 'button',
              title: ws.cwd,
              className: `dsh-oc-pill-filter ${wsFilter === ws.cwd ? 'dsh-oc-pill-filter-active' : ''}`,
              onClick: () => setWsFilter(ws.cwd),
            },
              ws.tasks.some((item) => item.status === 'input_required')
                ? h(StatusDot, { status: 'input_required' })
                : ws.tasks.some((item) => ACTIVE.has(item.status))
                  ? h(StatusDot, { status: 'running' })
                  : null,
              `${ws.name} (${ws.tasks.length})`,
            )),
          ),
          h('div', { className: 'dsh-oc-inline' },
            ['all', 'attention', 'active', 'done'].map((key) => h('button', {
              key,
              type: 'button',
              className: `dsh-oc-pill-filter ${statusFilter === key ? 'dsh-oc-pill-filter-active' : ''}`,
              onClick: () => setStatusFilter(key),
            }, t(`overview.filter${key[0].toUpperCase()}${key.slice(1)}`))),
            h('label', { className: 'dsh-oc-inline dsh-oc-muted', style: { cursor: 'pointer', marginLeft: 4 } },
              h('input', { type: 'checkbox', checked: hideClosed, onChange: (e) => setHideClosed(e.target.checked) }),
              t('board.hideClosed'),
            ),
            summary.closedTasks > 0 ? h('button', {
              type: 'button',
              className: 'dsh-oc-btn dsh-oc-btn-ghost',
              disabled: busy,
              onClick: () => act({ action: 'clearAllClosed' }),
            }, t('board.clearClosed')) : null,
          ),
        ),

        flatVisible.length === 0
          ? (summary.totalTasks > 0
              ? h('div', { className: 'dsh-oc-empty' },
                  h(SidebarIcon, { size: 22 }),
                  h('strong', null, t('overview.filterEmptyTitle')),
                  h('div', { className: 'dsh-oc-muted' }, t('overview.filterEmptyDesc')),
                  h('button', {
                    type: 'button',
                    className: 'dsh-oc-btn',
                    style: { marginTop: 4 },
                    onClick: () => { setWsFilter('all'); setStatusFilter('all'); setHideClosed(false); },
                  }, t('overview.resetFilter')),
                )
              : h('div', { className: 'dsh-oc-empty' },
                  h(SidebarIcon, { size: 24 }),
                  h('strong', null, t('overview.emptyTitle')),
                  h('div', { className: 'dsh-oc-muted' }, t('overview.emptyDesc')),
                  workspaces.length > 0 ? h('button', {
                    type: 'button',
                    className: 'dsh-oc-btn dsh-oc-btn-primary',
                    style: { marginTop: 4 },
                    onClick: () => setComposerOpen(true),
                  }, h(PlusIcon, { size: 12 }), t('composer.open')) : null,
                ))
          : h('div', { className: 'dsh-oc-layout-wide' },
              h('div', { style: { display: 'flex', flexDirection: 'column', gap: 12 } },
                filteredGroups.map((ws) => {
                  const repos = Array.isArray(ws.git?.repos) ? ws.git.repos : [];
                  const repoTag = repos.length === 1
                    ? (repos[0].branch || repos[0].name)
                    : repos.length > 1
                      ? t('drawer.multiRepo', { count: repos.length })
                      : t('drawer.noGitShort');
                  return h('div', { key: ws.cwd, className: 'dsh-oc-ws-group' },
                    h('div', { className: 'dsh-oc-ws-hdr', title: ws.cwd },
                      h('span', { className: 'dsh-oc-trunc' }, ws.name),
                      h('span', { className: 'dsh-oc-muted dsh-oc-mono' }, repoTag),
                    ),
                    h('div', { className: 'dsh-oc-rail' },
                      ws.visibleTasks.map((task) => {
                        const entryKey = `${ws.cwd}::${task.id}`;
                        return h(TaskRailRow, {
                          key: entryKey,
                          t,
                          task,
                          selected: Boolean(selectedEntry && selectedEntry.key === entryKey),
                          showRepo: repos.length > 1,
                          onSelect: () => setSelectedKey(entryKey),
                        });
                      }),
                    ),
                  );
                }),
              ),
              h('div', null,
                selectedEntry
                  ? h(TaskInspector, {
                      t,
                      task: selectedEntry.task,
                      allTasks: selectedEntry.ws.tasks,
                      cwd: selectedEntry.ws.cwd,
                      webUrl: overview?.webUrl,
                      busy,
                      act,
                    })
                  : h('div', { className: 'dsh-oc-surface dsh-oc-muted' }, t('overview.selectHint')),
              ),
            ),
      );
    }

    function SessionPanelCard({ t, sessionId, ctx }) {
      useInjectStyles();
      const [data, setData] = useState(null);

      const refresh = useCallback(async () => {
        if (!sessionId) return;
        try {
          const next = await apiPost('/state', { sessionId });
          setData(next);
        } catch {
          // ignore transient session panel fetch errors
        }
      }, [sessionId]);

      useEffect(() => {
        if (!sessionId) return;
        void refresh();
        return subscribeSnapshot({
          sessionId,
          onSnapshot: setData,
          fallbackRefresh: refresh,
          fallbackIntervalMs: 10000,
        });
      }, [sessionId, refresh]);

      const tasks = sortTasksForAttention(data?.tasks);
      const running = tasks.filter((item) => item.status === 'running' || item.status === 'settling').length;
      const waiting = tasks.filter((item) => item.status === 'input_required').length;
      const topTasks = tasks.slice(0, 4);

      const openTask = (taskId = null) => {
        if (taskId) requestFocusTask(sessionId, taskId);
        openRightDrawer(ctx);
      };

      return h('div', { className: 'dsh-oc-root', style: { display: 'flex', flexDirection: 'column', gap: 8 } },
        h('div', { className: 'dsh-oc-row' },
          h('div', { className: 'dsh-oc-inline' },
            h('span', { className: `dsh-oc-badge ${data?.leadActive ? 'dsh-oc-ok' : ''}` },
              h(StatusDot, { status: data?.leadActive ? 'ok' : 'idle' }),
              data?.leadActive ? t('header.leadOn') : t('header.leadOff'),
            ),
            waiting > 0 ? h('span', { className: 'dsh-oc-badge dsh-oc-warn' }, t('header.waiting', { count: waiting })) : null,
            running > 0 ? h('span', { className: 'dsh-oc-badge dsh-oc-run' }, t('header.running', { count: running })) : null,
          ),
          h('button', { type: 'button', className: 'dsh-oc-btn dsh-oc-btn-ghost', onClick: () => openTask(null) }, t('panel.openDrawer')),
        ),
        topTasks.length === 0
          ? h('div', { className: 'dsh-oc-muted' }, t('panel.empty'))
          : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 5 } },
              topTasks.map((task) => h('button', {
                key: task.id,
                type: 'button',
                className: 'dsh-oc-panel-row',
                onClick: () => openTask(task.id),
              },
                h('span', { className: 'dsh-oc-inline dsh-oc-trunc', style: { flex: 1, minWidth: 0 } },
                  h(StatusDot, { status: task.status }),
                  h('span', { className: 'dsh-oc-trunc' }, `${task.id} · ${task.title}`),
                ),
                h('span', { className: `dsh-oc-badge ${taskBadgeClass(task.status)}` }, statusLabel(t, task.status)),
              )),
              tasks.length > topTasks.length
                ? h('button', { type: 'button', className: 'dsh-oc-btn dsh-oc-btn-ghost', style: { alignSelf: 'flex-start' }, onClick: () => openTask(null) },
                    t('panel.more', { count: tasks.length - topTasks.length }))
                : null,
            ),
      );
    }

    function HeaderAction({ t, sessionId, ctx }) {
      useInjectStyles();
      const [info, setInfo] = useState({ leadActive: false, running: 0, waiting: 0, total: 0 });
      const [busy, setBusy] = useState(false);
      const [err, setErr] = useState('');

      const applySnapshot = useCallback((data) => {
        const tasks = Array.isArray(data?.tasks) ? data.tasks : [];
        setInfo({
          leadActive: Boolean(data?.leadActive),
          running: tasks.filter((item) => item.status === 'running' || item.status === 'settling').length,
          waiting: tasks.filter((item) => item.status === 'input_required').length,
          total: tasks.length,
        });
      }, []);

      const refresh = useCallback(async () => {
        if (!sessionId) return;
        try {
          const data = await apiPost('/state', { sessionId });
          applySnapshot(data);
          setErr('');
        } catch (e) {
          setErr(e instanceof Error ? e.message : String(e));
        }
      }, [sessionId, applySnapshot]);

      useEffect(() => {
        if (!sessionId) return;
        void refresh();
        return subscribeSnapshot({
          sessionId,
          onSnapshot: (snap) => { applySnapshot(snap); setErr(''); },
          fallbackRefresh: refresh,
          fallbackIntervalMs: 10000,
        });
      }, [sessionId, refresh, applySnapshot]);

      const toggle = async () => {
        if (!sessionId || busy) return;
        setBusy(true);
        setErr('');
        try {
          const result = await apiPost('/action', { action: 'toggleLead', sessionId, enabled: !info.leadActive });
          setInfo((prev) => ({ ...prev, leadActive: Boolean(result?.leadActive) }));
          if (result?.preflight?.server && !result.preflight.server.running) {
            setErr(result.preflight.server.error || 'OpenCode server not running');
          }
        } catch (e) {
          setErr(e instanceof Error ? e.message : String(e));
        } finally {
          setBusy(false);
          await refresh();
        }
      };

      const drawerSegClass = info.waiting > 0
        ? 'dsh-oc-hdr-seg dsh-oc-hdr-seg-warn'
        : info.running > 0
          ? 'dsh-oc-hdr-seg dsh-oc-hdr-seg-on'
          : 'dsh-oc-hdr-seg';

      return h('div', { className: 'dsh-oc-root dsh-oc-hdr-pill', title: err || '' },
        h('button', {
          type: 'button',
          role: 'switch',
          'aria-checked': Boolean(info.leadActive),
          className: `dsh-oc-hdr-seg ${info.leadActive ? 'dsh-oc-hdr-seg-lead-on' : ''}`,
          style: { padding: '0 8px 0 10px', gap: 6 },
          disabled: busy,
          title: info.leadActive ? t('header.leadOnHint') : t('header.leadOffHint'),
          onClick: toggle,
        },
          h('span', null, t('header.leadShortOff')),
          h(MiniSwitch, { checked: Boolean(info.leadActive) }),
        ),
        h('span', { className: 'dsh-oc-hdr-div' }),
        h('button', {
          type: 'button',
          className: drawerSegClass,
          title: t('header.openDrawerHint'),
          onClick: () => openRightDrawer(ctx),
        },
          h(SidebarIcon, { size: 13 }),
          info.waiting > 0
            ? h('span', null, t('header.waiting', { count: info.waiting }))
            : info.running > 0
              ? h('span', null, t('header.running', { count: info.running }))
              : info.total > 0
                ? h('span', { className: 'dsh-oc-mono' }, String(info.total))
                : null,
        ),
        err ? h('span', { className: 'dsh-oc-badge dsh-oc-err', style: { marginRight: 4 } }, '!') : null,
      );
    }

    function registerRightSidebar(ctx, t) {
      if (typeof ctx.inject !== 'function') return () => {};
      const tabFork = ctx.inject(['sidebarRightTabs'], (scoped) => {
        const cleanups = [];
        const track = (fn) => { if (typeof fn === 'function') cleanups.push(fn); };
        try {
          const tabs = scoped?.sidebarRightTabs;
          if (!tabs || typeof tabs.register !== 'function') return;
          track(tabs.register({
            id: SIDEBAR_TAB_ID,
            kind: SIDEBAR_TAB_ID,
            title: () => t('tab.label'),
            guide: [{
              id: SIDEBAR_TAB_ID,
              order: 25,
              title: () => t('tab.label'),
              description: () => t('sidebar.guideDescription'),
              icon: SidebarIcon,
              commandId: SHORTCUT_OPEN_ID,
            }],
          }));
          track(scoped.slots.inject('sidebar.right.pane.tab', () => scoped.slots.register({
            name: 'sidebar.right.pane.tab',
            key: SIDEBAR_TAB_ID,
            locale: NS,
          }, (props) => h(DrawerBoard, {
            t,
            sessionId: props?.sessionId ?? '',
          }))));
          track(scoped.slots.inject('sidebar.right.pane.tab.title', () => scoped.slots.register({
            name: 'sidebar.right.pane.tab.title',
            key: SIDEBAR_TAB_ID,
          }, () => h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 5 } },
            h(SidebarIcon, { size: 14 }),
            h('span', null, t('tab.label')),
          ))));
        } catch {
          for (const fn of cleanups) { try { fn(); } catch { /* ignore */ } }
          return;
        }
        return () => {
          for (const fn of cleanups) { try { fn(); } catch { /* ignore */ } }
        };
      });

      const shortcutFork = ctx.inject(['shortcuts', 'sidebarRight'], (scoped) => {
        try {
          const shortcuts = scoped?.shortcuts;
          const sidebarRight = scoped?.sidebarRight;
          if (!shortcuts || typeof shortcuts.register !== 'function') return;
          if (!sidebarRight || typeof sidebarRight.commandTarget !== 'function' || typeof sidebarRight.openTabFromTarget !== 'function') return;
          const off = shortcuts.register({
            id: SHORTCUT_OPEN_ID,
            label: () => t('shortcut.open'),
            aliases: ['opencode', 'opencode tasks', 'opencode lead', 'dsh-opencode-lead'],
            defaults: {
              'desktop:windows': { code: 'KeyO', modifiers: ['primary', 'alt'] },
              'web:windows': { code: 'KeyO', modifiers: ['primary', 'alt'] },
              'desktop:macos': { code: 'KeyO', modifiers: ['primary', 'alt'] },
              'web:macos': { code: 'KeyO', modifiers: ['primary', 'alt'] },
            },
            regions: ['page', 'editable', 'terminal'],
            modals: [],
            resolve: ({ target }) => {
              let resolved;
              try { resolved = sidebarRight.commandTarget(target); } catch { return { status: 'pass' }; }
              if (resolved === undefined || resolved === null) return { status: 'pass' };
              return {
                status: 'handled',
                run: () => {
                  try { sidebarRight.openTabFromTarget(SIDEBAR_TAB_ID, resolved); } catch { /* ignore */ }
                },
              };
            },
          });
          return typeof off === 'function' ? off : undefined;
        } catch {
          return undefined;
        }
      });

      return () => {
        tabFork?.dispose?.();
        shortcutFork?.dispose?.();
      };
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const t = ctx.locale.bind(NS);
        ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), 'dsh-opencode-lead: dictionaries');

        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: PANEL_ID,
          order: 35,
          label: () => t('section.label'),
          locale: NS,
        }, () => h(SettingsPanel, { t })));

        ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
          name: 'plugins.row.config',
          key: 'dsh-opencode-lead#dsh-opencode-lead',
          locale: NS,
        }, (props) => props?.view === 'summary' ? null : h(SettingsPanel, { t })));

        ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
          name: 'conversation.session.header.actions',
          id: 'opencode-lead-toggle',
          order: 15,
          label: () => t('section.label'),
          locale: NS,
          inject: (sessionId) => ({ sessionId }),
        }, (props) => h(HeaderAction, { t, sessionId: props?.sessionId ?? '', ctx })));

        ctx.effect(() => {
          try {
            const off = ctx.slots.inject('conversation.session.panel.section', () => {
              try {
                return ctx.slots.register({
                  name: 'conversation.session.panel.section',
                  id: PANEL_ID,
                  order: 15,
                  locale: NS,
                  label: () => t('tab.label'),
                }, (props) => h(SessionPanelCard, { t, sessionId: props?.sessionId ?? '', ctx }));
              } catch {
                return () => {};
              }
            });
            return typeof off === 'function' ? off : () => {};
          } catch {
            return () => {};
          }
        }, 'dsh-opencode-lead: session panel card');

        ctx.effect(() => registerRightSidebar(ctx, t), 'dsh-opencode-lead: right sidebar drawer');

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
        }, () => h(OverviewBoard, { t })));

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 35,
          locale: NS,
          label: () => t('nav.label'),
        }, SidebarIcon));
      },
    };
  },
});
