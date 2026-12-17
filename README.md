# 圆桌会议 · 0.4.0

本地运行的 AI 员工协作工具。会长负责提出任务、审批分工和验收交付物，议长负责主持讨论和汇总建议。首页只保留两个入口，分别是「全部员工」和「会议任务」。

## 第一次开会

1. Windows 下双击 `Start-Roundtable.cmd`。需有 Node.js 20.11 或更高版本。浏览器打开后保留命令窗口，结束使用时按 Ctrl+C。其他系统见下方「运行」。
2. **全部员工** → **添加新员工**。手动填写姓名、职责和使用的程序，或者选择「查找本机」「导入配置」。同一程序可用于多个职责不同的员工。新建员工只在本机保存角色指令，不会新建模型账号或安装程序。
3. **会议任务** → **发起会议**。填写任务名称、目标，选择正式圆桌或快速协作。可展开补充成功标准和限制条件。也可以先建会，再从选人页添加员工。
4. **在会议中选人**。从名册点选员工，或先点一个空席再选人。再次点名册中的同一人可取消。点击已入席的员工或使用下拉菜单指定议长。超过十二人的部分显示在桌下方。点击「确认名单，进入会议」只保存名单，不会调用模型。
5. **首次接入**。点选未验证的员工会打开接入设置。核对本机程序来源和路径后登记，登记会启动程序检查版本。点击「验证真实收发」会通过该程序发起随机校验码请求，可能产生费用。成功后返回正在选人的会议并入席。也可以提前从员工名册完成接入。
6. **开始讨论**。正式圆桌先独立发言、登记异议、依次反驳，再由议长归纳。会长结束会议并发起表决。赞成率严格超过 80% 后自动组队。快速协作由每名员工各提一次建议，议长汇总方案和分工后直接交会长审批。
7. **审批和验收**。在「方案决议」中批准方案与分工，到「成果中心」单独确认实施。Codex 和 Claude Code 可生成文本交付物。OpenClaw 与 Hermes Agent 仅支持讨论。预览交付文件并核对证据，需要修订时写明要求，再次确认实施。旧版文件可在「历史交付与修订意见」中下载。

## 继续已有会议

在「会议任务」按名称、目标或交付物搜索。待选人的会议会打开圆桌，进行中的会议会进入相应阶段。首次确认名单前，选人草稿按任务保存在当前标签页的会话存储中。刷新后从首页重新打开该任务即可恢复，关闭标签页可能丢失未确认的选择。已确认的名单、席位和议长保存在本机任务记录中。

点击「导出纪要」会生成 Markdown 文件，包含已有的任务、方案、分工、发言、表决和交付记录。快速协作没有表决记录。分享前请核对敏感信息。

界面截图使用测试名册。可查看[主厅](docs/home.png)、[选择参会员工](docs/assemble.png)、[手机主厅](docs/mobile.png)和[手机选人](docs/mobile-assemble.png)。背景及圆桌的生成记录见 [ARTWORK.md](ARTWORK.md)。

## 事实与证据规则

平台把本机 Agent 的状态严格分成三层：

1. **已发现**：扫描到名称、配置目录、程序文件或快捷方式，只能说明存在一条线索。
2. **已登记程序**：用户确认了执行器类型和启动路径；只能说明程序存在且版本接口匹配。
3. **真实收发已验证**：平台实际发送随机校验码并收到相同回复。只有这一层允许成员参加会议。

任何扫描结果都不会自动登记、自动授权或自动创建“在线员工”。首次启动没有预置员工、演示任务、演示发言、虚构信誉分或虚构能力评分。配置中提取的特长、Skills、Plugins、MCP 和工具名称都会标成线索，不代表实际可用。

## 当前已实现

- 会议任务列表支持搜索、新建和继续开会。议题详情中可以删除未入席的任务。
- 新建任务可选择“正式圆桌”或“快速协作”；快速模式不会生成或显示正式投票记录。
- 在全部员工中手动新建、扫描确认导入或上传配置。已关联的 Codex 配置可在启动时同步。名单和程序接入分别管理。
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

执行器扫描根据目录名、文件名、快捷方式目标、PATH 和常见安装位置查找线索。自动查找、深度扫描和手动查看入口都不会启动候选程序。Windows 下解析快捷方式会调用系统 PowerShell。确认登记时才会启动选定程序检查版本，快捷方式的固定参数也会传给程序。版本匹配不能证明程序可信或可以正常对话。

目录扫描默认最多检查 40,000 个目录或运行 45 秒。达到上限时页面会提示“结果可能不完整”。没有找到程序时可手动核对路径。员工配置查找会读取匹配的配置内容，和执行器扫描分开处理。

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

使用 Node.js 20.11 或更新版本。运行服务不需要安装第三方依赖。命令行启动方式如下。

```powershell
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
data/state.json.bak              最近一次保存前的完整状态
data/executor-connections.json   用户登记的程序路径和验证时间
data/device-inventory.json       最近一次全盘扫描清单、证据和扫描范围
data/imports/                    用户确认导入的配置快照
data/workspaces/                 会议调用的任务上下文
data/workspaces/<任务 ID>/deliverables/<实施批次>/  每版独立的文本交付物
```

## 保存、恢复与隐私

- 只在本机回环地址提供页面和接口。请勿让两个服务实例共用同一个数据目录。会议材料会传给所选执行器，是否发送到外部模型由执行器配置决定。
- 状态写入采用同目录临时文件替换。读取失败时停止覆盖原文件。服务重启会把上次未完成的调用标为中断，保留已有记录，等待会长手动重试。
- 恢复前先停止服务，复制整个 `data/` 目录留存。确认备份内容无误后，保留故障文件的副本，把 `state.json.bak` 复制为 `state.json`，再启动。备份只保留上一版状态，不包含员工快照或成果文件。
- 每版成果独立保存，兼容旧版直接位于 `deliverables/` 的文件。预览、下载和验收都会核对 SHA-256。内容改变或文件缺失时请核对原件或要求修订。修订时会向实施成员提供会长意见及上版交付内容，合计最多 24,000 字符的正文。
- 删除任务会从会议列表移除记录，磁盘中的成果、工作目录和上一版备份仍可能保留。

## 验证

完整测试在 Windows 下运行，使用 Playwright 和本机 Edge，或已安装的 Playwright Chromium。测试执行器仅用于验证协议和流程，测试不代表实际账号或模型已接入。

```powershell
npm install
npm test
```

也可单独运行下列测试。

```powershell
node tests/recovery.integration.mjs
node tests/ui-smoke.mjs
node tests/formal-selection.ui.mjs
node tests/home.ui.mjs
node tests/meeting-layout.ui.mjs
node tests/employee-onboarding.ui.mjs
node tests/executor-onboarding.ui.mjs
node tests/decision-ledger.ui.mjs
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
