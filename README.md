# 圆桌会议（AI Member Council）

一个本地 Web 平台：会长提出任务，选择已经导入且通过真实收发验证的成员。正式圆桌由议长组织独立观点、异议报名、有序反驳和方案归纳，方案赞成票必须严格超过 80%；快速协作则让每位成员提出一次建议，由议长直接整合方案与分工。两种模式最后都由会长批准，并在二次确认后进入受控成果交付与验收。

## 事实与证据规则

平台把本机 Agent 的状态严格分成三层：

1. **已发现**：扫描到名称、配置目录、程序文件或快捷方式，只能说明存在一条线索。
2. **已登记程序**：用户确认了执行器类型和启动路径；只能说明程序存在且版本接口匹配。
3. **真实收发已验证**：平台实际发送随机校验码并收到相同回复。只有这一层允许成员参加会议。

任何扫描结果都不会自动登记、自动授权或自动创建“在线员工”。首次启动没有预置员工、演示任务、演示发言、虚构信誉分或虚构能力评分。配置中提取的特长、Skills、Plugins、MCP 和工具名称都会标成线索，不代表实际可用。

## 当前已实现

- 首页提出任务和查看已有任务，任务可删除；发布时可补充可检验的成功标准。
- 新建任务可选择“正式圆桌”或“快速协作”；快速模式不会生成或显示正式投票记录。
- 员工必须由用户扫描后确认导入，或手动上传配置；导入只保存配置快照，不会自动接入执行器。
- 扫描 Codex、Claude Code、OpenClaw、Hermes Agent 的个人配置和项目配置。
- 全盘深度扫描通过程序名、配置目录、快捷方式、PATH、常见包管理器和安装目录识别 14 类本机 Agent 线索。
- 全盘扫描结果保存在 `data/device-inventory.json`；刷新或重启后仍可查看，登记前会重新检查路径和程序版本。
- 类型明确的扫描结果直接显示自动识别类型，不再要求重复下拉确认；用户也可按需展开“手动填写类型”。模糊匹配和未支持协议不会被登记成可用执行器。
- 除四个已适配执行器外，也可发现 OpenCode、GitHub Copilot CLI、Gemini CLI、Aider、Factory Droid、Pi Coding Agent、Goose、Cursor Agent、Continue 和 Cline；这些结果会明确显示“尚无真实调用适配器”。
- 支持手动登记 `.exe/.cmd/.bat/.js/.mjs`、Windows `.lnk` 和系统命令名。
- Codex 当前运行环境中的 `.codex/.sandbox-bin` 内部垫片会被排除，不能登记为独立员工执行器。
- Codex、Claude Code、OpenClaw、Hermes Agent 均须通过一次随机校验码真实收发验证后才能参会。
- 建房不调用模型；会长开始会议后才调用真实执行器。
- 每轮先并行收集独立观点，再由所有成员自主报名异议；报名者按顺序反驳，后发言者可看到此前反驳，议长最后归纳候选方案。
- 候选方案必须生成“事实、假设、未知项、验证步骤、失败退出条件”五格决议账本；缺少验证步骤或退出条件时不能发起投票。
- 每名成员表决前都会逐项检查事实依据、假设验证办法、阻断性未知项、成功标准和回退边界。
- 讨论、报名、反驳、归纳、投票或组队任一真实调用失败时暂停，不用模拟内容补位。
- 方案投票严格要求赞成率超过 80%；恰好 80% 不通过。
- 会长批准后不会自动实施；成果中心要求会长再次确认，才会调用已验证的实施成员。
- 受控实施只接收 Agent 返回的文本成果，并写入当前任务的独立成果目录；成果、成员回报、检查项和待处理问题均可在成果中心查看。
- 会长可验收通过或要求修订；员工履历只从真实会议消息、真实实施回报和会长验收记录生成，不创建虚构评分或业绩。
- 数据保存在本机 JSON 文件中。

## 深度扫描边界

深度扫描只读取目录名、文件名和快捷方式目标，不运行发现的程序，也不读取账号密码。默认最多检查 40,000 个目录或运行 45 秒；达到上限时页面会明确显示“结果可能不完整”。扫描可能产生同名误报，含糊名称会显示“可能匹配，需人工核对”。

可通过环境变量调整测试或受控部署中的扫描上限：

```powershell
$env:DEEP_SCAN_MAX_DIRECTORIES=40000
$env:DEEP_SCAN_MAX_DURATION_MS=45000
```

## 执行器边界

- Codex：会议调用使用只读沙箱。
- Claude Code：会议调用使用 plan 权限模式。
- OpenClaw 与 Hermes Agent：平台会发送无工具讨论指令，但无法独立证明其本地策略不会产生副作用，建议使用会议专用身份或额外沙箱。
- 当前实施能力仅开放“平台管理的任务成果目录”中的受控文本交付，不向 Agent 开放任意文件系统、通用终端、浏览器、邮件、日历、消息或生产部署连接器；相关扩展能力仍明确标成规划或不开放。

## 运行

需要 Node.js 20 或更高版本：

```powershell
npm install
node server.mjs
```

然后打开 `http://127.0.0.1:4173/`。

如需更换端口或显式指定执行器：

```powershell
$env:PORT=5173
$env:CODEX_EXECUTABLE='C:\\path\\to\\codex.exe'
$env:CLAUDE_EXECUTABLE='C:\\path\\to\\claude.exe'
$env:OPENCLAW_EXECUTABLE='C:\\path\\to\\openclaw.exe'
$env:HERMES_EXECUTABLE='C:\\path\\to\\hermes.exe'
node server.mjs
```

环境变量只提供程序位置，仍需在页面完成真实收发验证。

## 数据目录

```text
data/state.json                  任务、名册与会议状态
data/executor-connections.json   用户登记的程序路径和验证时间
data/device-inventory.json       最近一次全盘扫描清单、证据和扫描范围
data/imports/                    用户确认导入的配置快照
data/workspaces/                 会议调用的任务上下文
data/deliverables/               受控实施生成的任务成果
```

## 验证

```powershell
npm run check
npm run test
node tests/core-journey.e2e.mjs
node tests/device-inventory.integration.mjs
node tests/anti-hallucination.integration.mjs
node tests/executor-onboarding.integration.mjs
node tests/real-meeting.integration.mjs
node tests/fast-collaboration.integration.mjs
node tests/local-agent-adapters.integration.mjs
node tests/shortcut-path.integration.mjs
node tests/results-center.ui.mjs
node tests/executor-type-simplification.ui.mjs
```
