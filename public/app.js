import { saveMinutes } from "./minutes.js";

import { landing, emblem, roundTable } from "./hall.js";

const app = {
  seating: new Map(),
  seats: [],
  memberQuery: "",
  returnProjectId: null,
  viewProjectId: null,
  search: "",
  messageDrafts: new Map(),
  feedbackDrafts: new Map(),
  state: null,
  activeTab: "discussion",
  activeSection: "home",
  selectedAgents: new Set(),
  chairId: null,
  pendingSelection: null,
  scanResults: [],
  scanReport: null,
  busy: false,
  executorBusy: null,
  executors: null,
  executorScanResults: [],
  executorScanReport: null,
  executorSupportedTypes: [],
  executorScanBusy: false,
  manualExecutorPath: "",
  manualExecutorAdapter: "",
  manualExecutorCandidate: null,
  executorTypeOverrides: {},
  manualExecutorBusy: false,
  activeArtifactPreview: null,
  artifactPreviewBusy: false,
  pollTimer: null
};

const elements = {
  projectTitle: document.querySelector("#project-title"),
  phaseTrack: document.querySelector("#phase-track"),
  contentView: document.querySelector("#content-view"),
  discussionCount: document.querySelector("#discussion-count"),
  charterBadge: document.querySelector("#charter-badge"),
  resultsBadge: document.querySelector("#results-badge"),
  roomStack: document.querySelector("#room-stack"),
  agentRoster: document.querySelector("#agent-roster"),
  gateSection: document.querySelector("#gate-section"),
  deleteProjectButton: document.querySelector("#delete-project-button"),
  messageForm: document.querySelector("#message-form"),
  messageInput: document.querySelector("#message-input"),
  roomTabs: document.querySelector(".room-tabs"),
  mobileNav: document.querySelector("#mobile-nav"),
  newTaskDialog: document.querySelector("#new-task-dialog"),
  taskFlowNote: document.querySelector("#task-flow-note"),
  agentDialog: document.querySelector("#agent-dialog"),
  toast: document.querySelector("#toast")
};

const phaseOrder = ["briefing", "deliberation", "voting", "staffing", "chair_review", "execution"];
const fastPhaseOrder = ["briefing", "deliberation", "chair_review", "execution"];
const phaseLabels = {
  briefing: "选择成员",
  deliberation: "思想碰撞",
  voting: "方案表决",
  staffing: "执行组队",
  chair_review: "会长审批",
  execution: "实施与验收"
};

function phaseOrderFor(project) {
  return project?.collaborationMode === "fast" ? fastPhaseOrder : phaseOrder;
}

const kindLabels = {
  analysis: "任务分析",
  role_bid: "角色申报",
  risk: "风险提醒",
  proposal: "方案提议",
  challenge: "异议",
  consensus: "形成共识",
  vote: "方案投票",
  report: "议长上报",
  discussion: "讨论",
  real_turn: "真实发言",
  position: "独立想法",
  objection_registration: "异议报名",
  rebuttal: "有序反驳",
  moderation: "主持人归纳",
  staffing_vote: "组队建议",
  quick_contribution: "快速建议",
  implementation: "真实实施"
};

const meetingStageLabels = {
  opening: "正在准备会议",
  independent: "成员并行形成独立想法",
  registration: "成员自主报名异议",
  rebuttal: "报名成员按序讨论",
  quick: "成员正在一次提交协作建议",
  closing: "主持人归纳最终方案",
  idle: "本轮已完成",
  ended: "会议已结束"
};

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function currentProject() {
  if (!app.state) return null;
  return app.state.projects.find(p => p.id === app.viewProjectId)
    || app.state.projects.find(p => p.id === app.state.activeProjectId) || app.state.projects[0];
}

function proposalItems(proposal, key) {
  return Array.isArray(proposal?.[key]) ? proposal[key].filter(Boolean) : [];
}

function proposalLedgerCountsHtml(proposal) {
  const counts = [
    ["事实", proposalItems(proposal, "facts").length],
    ["假设", proposalItems(proposal, "assumptions").length],
    ["未知", proposalItems(proposal, "unknowns").length],
    ["验证", proposalItems(proposal, "verificationSteps").length],
    ["退出", proposalItems(proposal, "failureConditions").length]
  ];
  return `<div class="ledger-counts" aria-label="候选方案决议账本">${counts.map(([label, count]) => `<span>${label} ${count}</span>`).join("")}</div>`;
}

function proposalLedgerHtml(proposal) {
  const sections = [
    ["facts", "已确认事实", "只记录有来源的信息", "fact"],
    ["assumptions", "待验证假设", "方案暂时依赖，但尚未证实", "assumption"],
    ["unknowns", "当前未知", "仍可能改变结论的事项", "unknown"],
    ["verificationSteps", "验证步骤", "用什么证据证明方案成立", "verification"],
    ["failureConditions", "失败与退出条件", "何时停止、回退或重新开会", "failure"]
  ];
  return `
    <section class="decision-ledger">
      <div class="decision-ledger-head">
        <div><span class="eyebrow">Decision ledger</span><h3>决议账本</h3></div>
        <p>事实不等于共识；假设和未知项必须保留到被证据解决。</p>
      </div>
      <div class="decision-ledger-grid">
        ${sections.map(([key, title, description, tone]) => {
          const items = proposalItems(proposal, key);
          return `
            <article class="ledger-section ${tone}">
              <div><strong>${title}</strong><small>${description}</small></div>
              ${items.length ? `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : '<p>无已记录项</p>'}
            </article>
          `;
        }).join("")}
      </div>
    </section>
  `;
}

function proposalLedgerDetailsHtml(proposal) {
  return `
    <details class="candidate-ledger-details">
      <summary>查看完整决议账本</summary>
      ${proposalLedgerHtml(proposal)}
    </details>
  `;
}

function agentById(id) {
  if (id === "human") {
    return { id: "human", name: "会长", shortName: "会长", initials: "会", color: "#e7c987" };
  }
  return app.state.agents.find((agent) => agent.id === id) || {
    id,
    name: "未知成员",
    shortName: "Agent",
    initials: "AI",
    color: "#77837d"
  };
}

function executorConnection(agent) {
  if (!agent?.imported) return { available: false, label: "尚未导入" };
  const adapter = executorAdapterForAgent(agent);
  const status = executorStatusForSource(adapter);
  if (status) {
    const label = adapter === "codex" ? "Codex" : adapter === "claude-code" ? "Claude Code" : adapter === "openclaw" ? "OpenClaw" : "Hermes Agent";
    return {
      available: Boolean(status.available),
      registered: Boolean(status.registered),
      label: status.available ? `${label} 真实收发已验证` : status.registered ? `${label} 仅登记程序，待验证` : `未登记 ${label} 程序`
    };
  }
  return { available: false, label: "尚无真实执行适配器" };
}

function formatTime(value) {
  const date = new Date(value);
  return date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
}

function formatDateTime(value) {
  return new Date(value).toLocaleString("zh-CN", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
}

function formatElapsed(startedAt, completedAt = null) {
  if (!startedAt) return "刚刚开始";
  const milliseconds = Math.max(0, new Date(completedAt || Date.now()).getTime() - new Date(startedAt).getTime());
  const seconds = Math.floor(milliseconds / 1000);
  if (seconds < 60) return `${seconds} 秒`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes} 分 ${seconds % 60} 秒`;
}

function workProgressHtml({ completed = 0, total = 0, stage = "处理中", activeNames = "", startedAt = null }) {
  const safeTotal = Math.max(0, Number(total) || 0);
  const safeCompleted = Math.min(safeTotal, Math.max(0, Number(completed) || 0));
  const percent = safeTotal ? Math.round((safeCompleted / safeTotal) * 100) : 0;
  return `
    <div class="work-progress" aria-label="真实执行进度">
      <div class="work-progress-copy"><strong>${escapeHtml(stage)}</strong><span>${safeCompleted} / ${safeTotal} 名成员完成 · 已用 ${formatElapsed(startedAt)}</span></div>
      <div class="work-progress-bar"><i style="width:${percent}%"></i></div>
      ${activeNames ? `<small>当前：${escapeHtml(activeNames)}</small>` : ""}
    </div>
  `;
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "操作失败");
  return payload;
}

function showToast(text) {
  (document.querySelector("dialog[open]") || document.body).append(elements.toast);
  elements.toast.textContent = text;
  elements.toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => elements.toast.classList.remove("show"), 2400);
}

function executorStatusForSource(sourceType) {
  if (sourceType === "codex") return app.executors?.codex;
  if (sourceType === "claude-code") return app.executors?.claudeCode;
  if (sourceType === "openclaw") return app.executors?.openclaw;
  if (sourceType === "hermes") return app.executors?.hermes;
  return null;
}

function executorAdapterForAgent(agent) {
  if (agent?.sourceType === "codex" || agent?.adapter === "codex") return "codex";
  if (agent?.sourceType === "claude-code" || agent?.adapter === "claude-code") return "claude-code";
  if (agent?.sourceType === "openclaw" || agent?.adapter === "openclaw") return "openclaw";
  if (agent?.sourceType === "hermes" || agent?.adapter === "hermes") return "hermes";
  return "";
}

function executorCandidateForSource(sourceType) {
  return app.executorScanResults.find((item) => item.suggestedAdapter === sourceType && item.connectable) || null;
}

function executorCandidateByToken(scanToken) {
  if (app.manualExecutorCandidate?.scanToken === scanToken) return app.manualExecutorCandidate;
  return app.executorScanResults
    .flatMap((item) => [item, ...(item.alternatives || [])])
    .find((item) => item.scanToken === scanToken);
}

function adoptExecutorPayload(payload, { forceInventory = false } = {}) {
  app.executors = payload;
  if (Array.isArray(payload?.supportedTypes)) app.executorSupportedTypes = payload.supportedTypes;
  const inventory = payload?.inventory;
  if (inventory && (forceInventory || app.executorScanResults.length === 0)) {
    app.executorScanResults = Array.isArray(inventory.results) ? inventory.results : [];
    app.executorScanReport = inventory.report || null;
  }
}

function executorRegistrationButton(item, label = "登记这个程序", className = "text-button") {
  if (!item?.connectable || item.confidence === "possible") return "";
  if (item.present === false) return '<span class="executor-coming">路径已失效 · 请重新扫描</span>';
  if (item.scanToken) {
    return `<button class="${className}" data-action="confirm-executor" data-scan-token="${escapeHtml(item.scanToken)}">${escapeHtml(label)}</button>`;
  }
  const inputPath = item.shortcutPath || item.executable || "";
  if (!inputPath) return "";
  return `<button class="${className}" data-action="register-discovered-executor" data-adapter="${escapeHtml(item.suggestedAdapter)}" data-path="${escapeHtml(inputPath)}">${escapeHtml(label)}</button>`;
}

function executorTypeControl(item, { forceEdit = false } = {}) {
  const token = String(item?.scanToken || "");
  const hasOverride = token && Object.prototype.hasOwnProperty.call(app.executorTypeOverrides, token);
  const editing = forceEdit || hasOverride;
  if (editing) {
    const value = hasOverride ? app.executorTypeOverrides[token] : "";
    return `<div class="executor-type-control editing"><label class="executor-type-field executor-custom-type">手动填写类型
        <input list="executor-type-suggestions" data-executor-type-input-for="${escapeHtml(token)}" value="${escapeHtml(value)}" placeholder="例如 Claude Code 或 openclaw">
        <small>可自由填写；只有平台已支持的调用协议才能登记为真实执行器。</small>
      </label></div>`;
  }
  return `<div class="executor-type-control"><span class="executor-detected-type"><small>自动识别</small><strong>${escapeHtml(item.label)}</strong></span>
    ${token ? `<button class="text-button executor-edit-type" data-action="edit-executor-type" data-scan-token="${escapeHtml(token)}">手动填写类型</button>` : ""}</div>`;
}

function renderScanResults() {
  const container = document.querySelector("#scan-results");
  const summary = app.scanReport?.summary || {};
  const reportRoots = app.scanReport?.roots || [];
  const validResults = app.scanResults.filter((agent) => !agent.error);
  const executorSummary = [
    ...app.executorSupportedTypes.map((type) => {
      const item = app.executorScanResults.find((candidate) => candidate.suggestedAdapter === type.value);
      const status = executorStatusForSource(type.value);
      return `<span class="unified-executor-chip ${item ? "found" : "missing"}"><b>${escapeHtml(type.label)}</b>${status?.available ? "真实验证通过" : status?.registered ? "仅登记，待验证" : item ? "发现程序，未登记" : "未发现"}</span>`;
    }),
    ...app.executorScanResults.filter((item) => !item.supported).map((item) => `<span class="unified-executor-chip unsupported"><b>${escapeHtml(item.label)}</b>已找到但暂不支持</span>`)
  ].join("") || '<span class="unified-executor-chip missing"><b>真实执行器</b>没有发现</span>';
  const resultMarkup = app.scanResults.length
    ? app.scanResults.map((agent, index) => {
      const executor = executorCandidateForSource(agent.sourceType);
      const status = executorStatusForSource(agent.sourceType);
      const needsImport = !agent.alreadyImported;
      const actionLabel = agent.error ? "无法添加" : needsImport ? "添加" : "已在名册";
      const connectionState = status?.available
        ? { className: "connected", label: "程序已验证，可参会" }
        : status?.registered
          ? { className: "pending", label: "程序已登记，仍需验证" }
          : executor
            ? { className: "pending", label: "发现程序线索，仍需确认" }
            : { className: "neutral", label: "可先加入，稍后连接程序" };
      return `
      <div class="scan-result ${agent.error ? "invalid" : ""}">
        <div class="scan-result-copy">
          <div class="scan-result-title">
            <strong>${escapeHtml(agent.name || agent.fileName)}</strong>
            <span class="source-chip source-${escapeHtml(agent.sourceType)}">${escapeHtml(agent.sourceLabel || agent.sourceType)}</span>
            ${agent.discoveryKind === "runtime-profile" ? '<span class="profile-chip">主配置</span>' : ""}
          </div>
          <small>${escapeHtml(agent.error || agent.description || "发现一份可加入名册的员工配置")}</small>
          <div class="scan-result-state ${connectionState.className}">${escapeHtml(connectionState.label)}</div>
          <details class="scan-result-details">
            <summary>查看来源与连接依据</summary>
            ${agent.localPath ? `<code title="${escapeHtml(agent.localPath)}">${escapeHtml(agent.localPath)}</code>` : ""}
            <div class="agent-executor-match ${status?.available ? "connected" : executor ? "found" : "missing"}">${status?.available ? "对应执行器已通过真实收发验证" : status?.registered ? "只登记了程序位置，尚未通过真实收发验证" : executor ? `发现 ${escapeHtml(executor.label)} 程序线索；添加员工不会自动登记或授权` : "没有发现对应执行器；这不影响先把配置加入名册"}</div>
          </details>
        </div>
        <button type="button" data-import-scan-index="${index}" ${agent.error || !needsImport || !agent.scanToken ? "disabled" : ""}>
          ${actionLabel}
        </button>
      </div>
    `;
    }).join("")
    : `<div class="scan-empty"><strong>暂时没有找到员工配置</strong><span>这不代表电脑里一定没有。你可以补充文件夹后重试，或者直接从文件导入。</span></div>`;
  const rootMarkup = reportRoots.map((root) => `
    <div class="scan-root-row">
      <span class="root-status ${escapeHtml(root.status)}">${root.status === "scanned" ? "已扫描" : root.status === "partial" ? "部分扫描" : root.status === "blocked" ? "已跳过" : "不存在"}</span>
      <span><b>${escapeHtml(root.label)}</b><code title="${escapeHtml(root.path)}">${escapeHtml(root.path)}</code></span>
      <em>${Number(root.found || 0)}</em>
    </div>
  `).join("");
  container.className = "scan-results visible";
  container.innerHTML = `
    <div class="scan-result-summary ${validResults.length ? "found" : "empty"}">
      <div><strong>${validResults.length ? `找到 ${validResults.length} 个员工配置` : "没有找到可直接添加的配置"}</strong><small>${validResults.length ? "确认名称后逐个加入名册" : "可以补充文件夹或改用文件导入"}</small></div>
      ${summary.truncated ? '<span class="warning">扫描未覆盖全部位置</span>' : ""}
    </div>
    <div class="scan-result-list">${resultMarkup}</div>
    <details class="scan-technical-details">
      <summary>高级：查看扫描范围与程序线索</summary>
      <div class="scan-summary">
        <span>检查 ${Number(summary.directoriesVisited || 0)} 个目录</span>
        <span>用时 ${Number(summary.durationMs || 0)}ms</span>
        ${summary.truncated ? '<span class="warning">达到扫描上限</span>' : ""}
      </div>
      <div class="unified-executor-summary"><strong>程序线索</strong>${executorSummary}</div>
      <details class="scan-report">
        <summary>查看具体扫描位置（${reportRoots.length} 项）</summary>
        <div class="scan-root-list">${rootMarkup}</div>
      </details>
    </details>
  `;
}

function parseScanRoots(value) {
  return [...new Set(String(value || "").split(/[；;\r\n]+/).map((item) => item.trim()).filter(Boolean))].slice(0, 8);
}

function adoptImportedAgent(previousIds, nextState) {
  app.state = nextState;
  const created = app.state.agents.find((agent) => agent.imported && !previousIds.has(agent.id));
  return created;
}

function avatar(agent, className = "agent-avatar") {
  return `<div class="${className}" aria-hidden="true">${escapeHtml(agent.initials)}</div>`;
}

function renderPhaseTrack(project) {
  const order = phaseOrderFor(project);
  const activePhase = project.proposalVote?.status === "running" ? "voting" : project.executionPlan?.status === "running" ? "staffing" : project.phase;
  const currentIndex = order.indexOf(activePhase);
  elements.phaseTrack.innerHTML = order
    .map((phase, index) => {
      const status = index < currentIndex ? "done" : index === currentIndex ? "current" : "";
      const label = project.collaborationMode === "fast" && phase === "deliberation" ? "快速协作" : phase === "execution" && phase === project.phase ? projectStatus(project) : phaseLabels[phase];
      return `<div class="phase-step ${status}"><span>${index < currentIndex ? "✓" : index + 1}</span><b>${label}</b></div>`;
    })
    .join("");
}

function renderRooms(project) {
  const order = phaseOrderFor(project);
  const currentIndex = order.indexOf(project.phase);
  const rooms = project.collaborationMode === "fast" ? [
    { name: "成员席位", detail: "会长选择协作成员", phase: "briefing", icon: "□" },
    { name: "快速协作", detail: "一次建议并同时形成分工", phase: "deliberation", icon: "○" },
    { name: "会长审批", detail: "方案与分工直接上报", phase: "chair_review", icon: "⌁" },
    { name: "实施与成果", detail: "受控生成、交付和验收", phase: "execution", icon: "✓" }
  ] : [
    { name: "成员席位", detail: "会长选择参会成员", phase: "briefing", icon: "□" },
    { name: "思想碰撞", detail: "议长主持方案交锋", phase: "deliberation", icon: "○" },
    { name: "方案表决", detail: "赞成票须严格超过八成", phase: "voting", icon: "◇" },
    { name: "执行组队", detail: "决定单人或多人实施", phase: "staffing", icon: "▦" },
    { name: "会长审批", detail: "决议上报并等待批准", phase: "chair_review", icon: "⌁" },
    { name: "实施与成果", detail: "受控生成、交付和验收", phase: "execution", icon: "✓" }
  ];
  const visibleRooms = rooms.slice(Math.max(0, currentIndex), Math.min(rooms.length, currentIndex + 2));
  elements.roomStack.innerHTML = visibleRooms
    .map((room) => {
      const index = order.indexOf(room.phase);
      const active = room.phase === project.phase;
      return `
        <div class="room-card ${active ? "active" : ""}">
          <div class="room-icon">${room.icon}</div>
          <div><strong>${room.name}</strong><small>${room.detail}</small></div>
          <span class="room-lock">${active ? "当前" : index === currentIndex + 1 ? "下一步" : ""}</span>
        </div>
      `;
    })
    .join("");
}

function renderRoster() {
  const project = currentProject();
  const participantIds = project?.participants?.length ? project.participants : [];
  const visibleAgents = participantIds.map((id) => app.state.agents.find((agent) => agent.id === id)).filter(Boolean);
  document.querySelector("#roster-count").textContent = visibleAgents.length;
  elements.agentRoster.innerHTML = visibleAgents
    .map((agent) => {
      const verified = executorConnection(agent).available;
      return `
      <div class="agent-row">
        ${avatar(agent)}
        <div>
          <strong>${escapeHtml(agent.name)}</strong>
          <small>${escapeHtml((agent.strengths || []).slice(0, 2).join(" · "))}${agent.id === project?.meetingChairId ? " · 议长" : ""}</small>
        </div>
        <span class="presence ${verified ? "" : "pending"}" title="${verified ? "真实收发验证通过" : "未通过真实收发验证"}"></span>
      </div>
    `; })
    .join("");
}

function projectStatus(project) {
  if (project.phase === "execution") return implementationStatusLabel(project.implementation?.status || "awaiting-start");
  if (project.phase === "chair_review") return "待会长审批";
  if (project.executionPlan?.status === "error") return "组队暂停";
  if (project.proposalVote?.status === "running") return "正在表决";
  if (project.proposalVote?.status === "error") return "表决暂停";
  if (project.proposalVote?.status === "rejected") return "待重新讨论";
  if (project.phase === "voting") return "执行组队";
  if (project.meetingSession?.status === "error") return "讨论暂停";
  if (project.meetingSession?.status === "running") return "讨论中";
  if (project.meetingSession?.status === "active") return "本轮待确认";
  if (project.candidateProposal && !project.proposalVote) return "待表决";
  if (project.phase === "deliberation") return "等待开会";
  return phaseLabels[project.phase] || "待处理";
}

function drawTaskList() {
  const panel = document.querySelector("#home-tasks");
  if (!panel) return;
  const query = app.search.trim().toLowerCase();
  const matches = app.state.projects.filter(p => [p.title, p.brief, p.deliverable].some(t => t?.toLowerCase().includes(query)));
  panel.innerHTML = matches.map(p => `
    <button class="agenda-row" data-action="open-project" data-id="${escapeHtml(p.id)}">
      <span class="agenda-mode">${p.collaborationMode === "fast" ? "快速协作" : "正式圆桌"}</span>
      <span class="agenda-copy"><strong>${escapeHtml(p.title)}</strong><small>${escapeHtml(p.brief)}</small></span>
      <span class="agenda-status">${p.phase === "briefing" ? "选择参会员工" : projectStatus(p)}</span>
      <span aria-hidden="true">↗</span>
    </button>`).join("") || '<p class="no-match">没有找到匹配的任务，试试其他关键词。</p>';
}

function renderLanding() {
  elements.contentView.innerHTML = landing();
}

function renderTasks() {
  const count = app.state.projects.length;
  elements.contentView.innerHTML = `<section class="tasks-page folio">
    <div class="view-intro">
      <div><div class="eyebrow">The agenda</div><h1>会议任务</h1></div>
      <button class="primary-button" data-action="new-task">＋ 发起会议</button>
    </div>
    ${count ? `<div class="list-toolbar"><span>共 ${count} 项会议</span>
      <input type="search" id="task-search" aria-label="搜索会议" placeholder="搜索会议名称、目标或交付物" value="${escapeHtml(app.search)}">
    </div><div id="home-tasks"></div>` :
      `<div class="empty-hall">${emblem("scroll")}<h2>还没有会议任务</h2><p>先写下要解决的问题，再进入会议选择参会员工。</p></div>`}
  </section>`;
  if (count) drawTaskList();
}

function canAssemble(project) {
  return ["briefing","deliberation"].includes(project.phase)
    && !["running","active"].includes(project.meetingSession?.status)
    && project.proposalVote?.status !== "running";
}

function readSeating(project) {
  const cached = app.seating.get(project.id);
  if (cached) return cached;
  if (project.phase !== "briefing") return null;
  try {
    const draft = JSON.parse(sessionStorage.getItem("council-seats/" + project.id));
    if (!Array.isArray(draft?.seats)) return null;
    const ids = draft.seats.filter(Boolean);
    const allowed = new Set(app.state.agents.filter(a => a.imported).map(a => a.id));
    if (ids.length !== new Set(ids).size || ids.some(id => !allowed.has(id))
        || draft.seats.length > allowed.size + 12) return null;
    return draft;
  } catch { return null; }
}

function saveSeating(project, draft) {
  if (draft) app.seating.set(project.id, draft);
  else app.seating.delete(project.id);
  // Session storage holds only IDs. A disabled storage API must not prevent a meeting.
  try {
    const key = "council-seats/" + project.id;
    if (draft && project.phase === "briefing") sessionStorage.setItem(key, JSON.stringify(draft));
    else sessionStorage.removeItem(key);
  } catch {}
}

function enterAssembly(project) {
  const draft = readSeating(project);
  app.state.activeProjectId = project.id;
  app.viewProjectId = null;
  app.activeSection = "assemble";
  app.activeTab = "discussion";
  app.seats = draft?.seats.slice() || [...(project.seatOrder || project.participants || [])];
  app.selectedAgents = new Set(app.seats.filter(Boolean));
  app.chairId = draft?.chairId || project.meetingChairId || null;
  app.pendingSelection = null;
  app.targetSeat = null;
  app.memberQuery = "";
  app.returnProjectId = null;
  render();
}

function addToTable(id) {
  const vacant = app.targetSeat ?? app.seats.findIndex(slot => !slot);
  app.seats[vacant < 0 ? app.seats.length : vacant] = id;
  app.selectedAgents.add(id);
  app.targetSeat = null;
}

function drawSeats() {
  const selected = [...app.selectedAgents].map(agentById);
  const fast = currentProject().collaborationMode === "fast";
  const count = selected.length;
  const ready = count && selected.every(agent => executorConnection(agent).available);
  if (!app.selectedAgents.has(app.chairId)) app.chairId = selected[0]?.id || null;
  saveSeating(currentProject(), { seats: app.seats.slice(), chairId: app.chairId });
  document.querySelector("#seats").innerHTML = roundTable(app.seats.map(id => id && agentById(id)), app.chairId, app.targetSeat, escapeHtml);
  document.querySelector("#seat-caption").textContent = app.targetSeat !== null
    ? "已选中空席，请从名册中选择员工" : count ? "点击已入席的员工，可指定议长" : "从名册点选员工，或先指定空席";
  document.querySelector("#member-count").textContent = `已选 ${count} 人`;
  const select = document.querySelector("#chair-select");
  select.disabled = !count;
  select.innerHTML = selected.map(agent => `<option value="${escapeHtml(agent.id)}" ${agent.id === app.chairId ? "selected" : ""}>${escapeHtml(agent.name)}</option>`).join("") || "<option>请先选择员工</option>";
  const button = document.querySelector('[data-action="create-group"]');
  button.disabled = app.busy || !ready;
  button.textContent = app.busy ? "正在确认…" : "确认名单，进入会议 →";
  const discussionOnly = count && selected.every(a => !["codex","claude-code"].includes(executorAdapterForAgent(a)));
  const notice = !count ? "确认名单后，由你决定何时开始会议。" : !ready ? "有员工待接入，请先验证或取消选择。" :
    (fast ? `开会预计调用 ${count + 1} 次，含议长汇总。` : `首轮预计调用 ${count * 2 + 1}～${count * 3 + 1} 次，表决和组队另计。`);
  document.querySelector("#seat-note").textContent = notice + (discussionOnly ? " 当前人员只能参会。需要交付文件时，请加入 Codex 或 Claude Code 员工。" : "");
  for (const item of document.querySelectorAll("[data-select-agent]")) {
    const active = app.selectedAgents.has(item.dataset.selectAgent);
    item.setAttribute("aria-pressed", active);
    item.querySelector(".tick").textContent = active ? "✓" : "＋";
  }
}

function staffSearch(agent) {
  return [agent.name, agent.description, agent.adapter, agent.sourceType, ...(agent.strengths || [])].join(" ").toLowerCase();
}

function drawMembers() {
  const members = app.state.agents.filter(a => a.imported);
  const list = document.querySelector(".member-list");
  const query = app.memberQuery.toLowerCase().trim();
  list.innerHTML = members.filter(a => staffSearch(a).includes(query)).map(a => {
    const connection = executorConnection(a);
    const selected = app.selectedAgents.has(a.id);
    return `<button data-select-agent="${escapeHtml(a.id)}" aria-pressed="${selected}" title="${escapeHtml(a.description || a.name)}">
      ${avatar(a)}<span><b>${escapeHtml(a.name)}</b>
      <small class="${connection.available ? "" : "pending"}">${escapeHtml(provider(a.sourceType))} · ${connection.available ? "可参会" : "去接入 →"}</small></span>
      <span class="tick">${selected ? "✓" : "＋"}</span></button>`;
  }).join("") || (members.length ? '<p class="no-match">没有找到这名员工</p>' :
    '<p class="no-match">名册还是空的。先到「全部员工」添加一名员工，回来后再安排入席。</p>');
}

function renderAssembly(project) {
  const fast = project.collaborationMode === "fast";
  const details = [project.deliverable, ...(project.successCriteria || []), ...(project.constraints || [])].filter(Boolean);
  elements.contentView.innerHTML = `<section class="assemble-page folio">
    <div class="assembly-heading">
      <button class="crumb" data-section="tasks">‹ 会议任务</button>
      <span> / </span>${fast ? "快速协作" : "正式圆桌"}
      ${project.phase !== "briefing" ? '<button class="text-button cancel-seating" data-action="cancel-seating">取消调整</button>' : ""}
      <h1>${escapeHtml(project.title)}</h1>
      <details><summary>${escapeHtml(project.brief)}</summary>
        <p>${escapeHtml(project.brief)}</p>
        ${details.length ? `<ul>${details.map(t => `<li>${escapeHtml(t)}</li>`).join("")}</ul>` : ""}
        <button class="danger-ghost-button" data-action="delete-task">删除任务</button>
      </details>
    </div>
    <div class="seating">
      <div class="table-stage">
        <div id="seats"></div>
        <p class="inscription" id="seat-caption"></p>
      </div>
      <section class="pick-panel">
        <div class="pick-heading"><h2>选择参会员工</h2><span id="member-count" aria-live="polite"></span></div>
        <input type="search" id="member-search" aria-label="搜索参会员工" placeholder="搜索姓名、职责或程序" value="${escapeHtml(app.memberQuery)}">
        <div class="member-list"></div>
        <button class="text-button add-from-room" data-action="staff-from-room">＋ 到全部员工添加新员工</button>
        <div class="pick-confirm">
        <label class="chair-line">${emblem("crown")} 议长 <select id="chair-select"></select></label>
        <button class="primary-button" data-action="create-group" disabled></button>
        </div>
        <small id="seat-note"></small>
      </section>
    </div>
  </section>`;
  drawMembers();
  drawSeats();
}

function renderGate(project) {
  const implementationStatus = project.implementation?.status;
  const permissions = {
    briefing: ["参会成员：待选择", "会议发言：锁定", "实施权限：锁定"],
    deliberation: ["思想碰撞：允许", "方案提议：允许", "实施权限：锁定"],
    voting: ["成员投票：已记录", "通过门槛：超过80%", "实施权限：锁定"],
    staffing: ["执行方式：已确定", "实施成员：已确定", "实施权限：锁定"],
    chair_review: ["圆桌决议：待审批", "会长决定：等待", "实施权限：锁定"],
    execution: ["会长批准：已记录", `交付状态：${implementationStatusLabel(implementationStatus)}`, "任意终端：锁定", "浏览器与外部操作：锁定"]
  }[project.phase] || ["当前阶段：处理中", "实施权限：锁定"];
  const gateClass = project.phase === "chair_review" ? "review" : project.phase === "execution" ? "approved" : "";
  const title = project.phase === "chair_review" ? "等待会长决定" : project.phase === "execution" ? "会长已批准" : "当前权限";
  const text = project.phase === "chair_review"
    ? (project.collaborationMode === "fast" ? "议长已汇总建议和分工，快速协作无需投票。" : "方案已获超过八成赞成票，分工已确定。") + "请会长审批，实施前需再次确认。"
    : project.phase === "execution"
      ? "圆桌决议已经生效。成果中心只开放平台管理的任务目录；每次实施仍需会长单独确认。"
      : "会议阶段只允许思考、讨论与投票，不会自动操作电脑。";
  elements.gateSection.innerHTML = `
    <div class="gate-card ${gateClass}">
      <div class="gate-title"><span>${project.phase === "chair_review" ? "!" : "⌾"}</span>${title}</div>
      <p>${text}</p>
      <div class="permission-list">
        ${permissions.map((item) => {
          const [name, status] = item.split("：");
          const statusClass = ["允许", "可读", "已记录", "受控写入"].includes(status) ? "allowed" : "locked";
          return `<div class="permission-item"><span>${name}</span><b class="${statusClass}">${status}</b></div>`;
        }).join("")}
      </div>
    </div>
  `;
}

function messageHtml(item) {
  if (item.sender === "system") {
    return `<div class="system-message">${escapeHtml(item.content)}</div>`;
  }
  const agent = agentById(item.sender);
  const isHuman = item.sender === "human";
  return `
    <article class="message ${isHuman ? "human" : ""} ${item.real ? "real-message" : ""}">
      ${avatar(agent, "message-avatar")}
      <div class="message-body">
        <div class="message-meta">
          <strong>${escapeHtml(agent.name)}</strong>
          ${item.kind && kindLabels[item.kind] ? `<span class="message-kind">${kindLabels[item.kind]}</span>` : ""}
          ${item.real ? `<span class="real-badge">${escapeHtml(provider(item.executor))} · ${item.kind === "implementation" ? "实施" : "参会"}</span>` : ""}
          <time>${formatTime(item.createdAt)}</time>
        </div>
        <div class="message-content">${escapeHtml(item.content)}</div>
      </div>
    </article>
  `;
}

function meetingRoundHtml(round, items) {
  const stages = [
    ["independent", "1 · 独立想法", "所有成员并行思考，彼此看不到尚未提交的内容"],
    ["registration", "2 · 自主报名", "每名成员阅读完整观点后自行决定，主持人不筛选"],
    ["rebuttal", "3 · 有序讨论", "所有报名者按入席顺序发言，后发言者会看到前序反驳"],
    ["closing", "4 · 最终方案", "主持人只负责吸收全部内容并归纳一套候选方案"]
  ];
  return `
    <section class="meeting-round">
      <div class="meeting-round-title"><span>真实会议</span><strong>第 ${round} 轮</strong></div>
      ${stages.map(([stage, title, description]) => {
        const stageItems = items.filter((item) => item.meetingStage === stage);
        if (!stageItems.length) return "";
        return `<div class="meeting-stage-block ${stage}">
          <div class="meeting-stage-heading"><strong>${title}</strong><small>${description}</small></div>
          <div class="meeting-stage-content">${stageItems.map(messageHtml).join("")}</div>
        </div>`;
      }).join("")}
    </section>
  `;
}

function discussionTimelineHtml(project) {
  const hiddenLegacyCount = project.messages.filter((item) => !item.real && !["human", "system"].includes(item.sender)).length;
  const visibleMessages = project.messages.filter((item) => item.real || ["human", "system"].includes(item.sender));
  const renderedRounds = new Set();
  const timeline = visibleMessages.map((item) => {
    if (!item.meetingRound) return messageHtml(item);
    if (renderedRounds.has(item.meetingRound)) return "";
    renderedRounds.add(item.meetingRound);
    return meetingRoundHtml(item.meetingRound, visibleMessages.filter((candidate) => candidate.meetingRound === item.meetingRound));
  }).join("");
  return `${hiddenLegacyCount ? `<div class="legacy-hidden-note">已隐藏 ${hiddenLegacyCount} 条旧版演示发言；从现在起只显示真实执行器发言。</div>` : ""}${timeline}`;
}

function discussionActions(project) {
  if (app.busy) {
    return '<div class="discussion-actions running"><button class="action-button real-action" disabled>正在更新会议状态…</button></div>';
  }
  if (project.phase === "briefing") {
    return `<div class="discussion-actions"><button class="action-button primary" data-action="choose-members">选择参会成员</button></div>`;
  }
  if (project.phase === "deliberation") {
    const session = project.meetingSession || { status: "ready", stage: "idle", usage: {} };
    const activeNames = (session.activeAgentIds || []).map((id) => agentById(id).name).join("、");
    const usage = session.usage || {};
    const usageLine = `<div class="meeting-usage">已调用 ${usage.invocations || 0} 次 · 输入 ${usage.inputTokens || 0} · 输出 ${usage.outputTokens || 0}${usage.totalCostUsd ? ` · $${Number(usage.totalCostUsd).toFixed(4)}` : ""}</div>`;
    if (session.status === "running") {
      const stageTotal = session.stage === "rebuttal"
        ? session.rebuttalQueue?.length || 0
        : session.stage === "closing" ? 1 : project.participants?.length || 0;
      const progress = workProgressHtml({
        completed: session.completedAgentIds?.length || 0,
        total: stageTotal,
        stage: meetingStageLabels[session.stage] || "真实会议进行中",
        activeNames,
        startedAt: session.startedAt
      });
      return `
        <div class="meeting-control-card running">
          <div><span class="live-dot"></span><strong>${escapeHtml(meetingStageLabels[session.stage] || "真实会议进行中")}</strong><small>${activeNames ? `${escapeHtml(activeNames)} 正在处理` : "主持人正在切换环节"}</small></div>
          <button class="action-button danger" data-action="${project.collaborationMode === "fast" ? "quick-stop" : "meeting-end"}">会长立即结束</button>
        </div>
        ${progress}
        ${usageLine}
      `;
    }
    const disconnectedNames = (project.participants || [])
      .map((id) => app.state.agents.find((agent) => agent.id === id))
      .filter((agent) => agent && !executorConnection(agent).available)
      .map((agent) => agent.name);
    if (disconnectedNames.length && project.proposalVote?.status !== "running") {
      return `<div class="meeting-control-card error"><div><strong>有成员尚未通过真实收发验证</strong><small>${escapeHtml(disconnectedNames.join("、"))} 不能用模拟发言替代。可以前往执行器页面完成登记和验证，或调整参会成员。</small></div><div class="inline-actions"><button class="action-button" data-action="choose-members">调整成员</button><button class="action-button primary" data-action="open-tools">登记并验证执行器</button></div></div>${usageLine}`;
    }
    if (project.collaborationMode === "fast") {
      if (session.status === "error") {
        return `<div class="meeting-control-card error"><div><strong>快速协作未完成</strong><small>${escapeHtml(session.lastError || "请重试")}</small></div><button class="action-button primary" data-action="quick-start">重新开始快速协作</button></div>${usageLine}`;
      }
      return `<div class="meeting-control-card quick-ready"><div><strong>一次建议，直接形成方案与分工</strong><small>所有成员各提交一次建议，议长综合后直接交给会长审批；不会显示成全员表决。</small></div><button class="action-button primary" data-action="quick-start">会长开始快速协作</button></div>${usageLine}`;
    }
    if (project.proposalVote?.status === "running") {
      return `<div class="meeting-control-card running"><div><span class="live-dot"></span><strong>全员正在真实投票</strong><small>结果必须严格超过 80%，失败或缺票不会模拟补足</small></div></div>${workProgressHtml({ completed: project.proposalVote.completedAgentIds?.length || 0, total: project.proposalVote.totalVotes || 0, stage: "成员独立投票", activeNames: (project.proposalVote.activeAgentIds || []).map((id) => agentById(id).name).join("、"), startedAt: project.proposalVote.startedAt })}${usageLine}`;
    }
    if (project.proposalVote?.status === "error") {
      return `<div class="meeting-control-card error"><div><strong>真实表决未完成</strong><small>${escapeHtml(project.proposalVote.error || "请重试")}</small></div><button class="action-button primary" data-action="vote">重新发起真实表决</button></div>${usageLine}`;
    }
    if (project.proposalVote?.status === "rejected") {
      return `<div class="meeting-control-card error"><div><strong>方案未超过八成</strong><small>该方案已经被否决，必须重新讨论并形成修订方案，不能直接重投。</small></div><button class="action-button primary" data-action="meeting-round">会长开始新一轮讨论</button></div>${usageLine}`;
    }
    if (session.status === "ended" && project.candidateProposal && !project.proposalVote?.passed) {
      return `
        <div class="candidate-card"><span>待表决候选方案</span><strong>${escapeHtml(project.candidateProposal.title)}</strong><p>${escapeHtml(project.candidateProposal.summary)}</p>${proposalLedgerCountsHtml(project.candidateProposal)}${proposalLedgerDetailsHtml(project.candidateProposal)}</div>
        <div class="discussion-actions"><button class="action-button" data-action="meeting-round">再开一轮讨论</button><button class="action-button primary" data-action="vote">发起全员真实表决</button></div>
        ${usageLine}
      `;
    }
    if (session.status === "active") {
      return `
        <div class="candidate-card"><span>本轮已形成候选方案</span><strong>${escapeHtml(project.candidateProposal?.title || "等待方案归纳")}</strong><p>${escapeHtml(project.candidateProposal?.summary || "")}</p>${proposalLedgerCountsHtml(project.candidateProposal)}${proposalLedgerDetailsHtml(project.candidateProposal)}</div>
        <div class="discussion-actions"><button class="action-button" data-action="meeting-round">会长开始下一轮</button><button class="action-button primary" data-action="meeting-end">会长结束会议并准备表决</button></div>
        ${usageLine}
      `;
    }
    const errorText = session.status === "error" ? `<div class="meeting-error">${escapeHtml(session.lastError || "上一轮真实会议暂停")}</div>` : "";
    return `${errorText}<div class="discussion-actions"><button class="action-button" data-action="choose-members">调整参会成员</button><button class="action-button primary" data-action="meeting-start">${session.status === "error" || session.status === "ended" ? "会长重新开始真实会议" : "会长开始真实会议"}</button></div>${usageLine}`;
  }
  if (project.phase === "voting") {
    if (project.executionPlan?.status === "running") return `<div class="meeting-control-card running"><div><span class="live-dot"></span><strong>表决已通过，正在自动组建执行团队</strong><small>成员正在判断单人执行或多人协作；完成后会自动上报会长</small></div></div>${workProgressHtml({ completed: project.executionPlan.completedAgentIds?.length || 0, total: project.participants?.length || 0, stage: "真实组队", activeNames: (project.executionPlan.activeAgentIds || []).map((id) => agentById(id).name).join("、"), startedAt: project.executionPlan.startedAt })}`;
    if (project.executionPlan?.status === "error") return `<div class="meeting-control-card error"><div><strong>真实组队未完成</strong><small>${escapeHtml(project.executionPlan.error || "请重试")}</small></div><button class="action-button primary" data-action="staffing">重新发起组队</button></div>`;
    return `<div class="meeting-control-card running"><div><span class="live-dot"></span><strong>方案已超过八成，正在衔接执行组队</strong><small>无需会长重复点击；系统正在启动成员真实推荐</small></div></div>`;
  }
  if (project.phase === "staffing") {
    return `<div class="meeting-control-card running"><div><span class="live-dot"></span><strong>执行团队已形成，正在自动上报会长</strong><small>实施权限保持锁定，必须等待会长正式批准</small></div></div>`;
  }
  if (project.phase === "chair_review") {
    return `<div class="discussion-actions"><button class="action-button primary" data-tab-target="charter">查看决议并作出决定</button></div>`;
  }
  if (project.phase === "execution") {
    return `<div class="discussion-actions"><button class="action-button primary" data-tab-target="results">会长批准已记录 · 前往成果中心</button></div>`;
  }
  return "";
}

function renderDiscussion(project) {
  elements.contentView.innerHTML = `
    <div class="brief-card">
      <span class="eyebrow">任务简报</span>
      <h3>${escapeHtml(project.title)}</h3>
      <p>${escapeHtml(project.brief)}</p>
      <details class="mobile-roster"><summary>参会名单（${project.participants.length}）</summary>
        <p>${project.participants.map(id => escapeHtml(agentById(id).name) + (id === project.meetingChairId ? "（议长）" : "")).join("、")}</p>
      </details>
      <div class="constraint-row">
        <span>交付：${escapeHtml(project.deliverable)}</span>
        ${(project.successCriteria || []).length
          ? project.successCriteria.map((criterion) => `<span class="success-criterion">完成：${escapeHtml(criterion)}</span>`).join("")
          : '<span class="success-criterion pending">完成标准待会议确认</span>'}
        ${(project.constraints || []).map((constraint) => `<span>${escapeHtml(constraint)}</span>`).join("")}
      </div>
    </div>
    <div class="chat-stream">
      <div class="date-divider">圆桌会议发言记录</div>
      ${discussionTimelineHtml(project)}
      ${discussionActions(project)}
    </div>
  `;
  requestAnimationFrame(() => {
    elements.contentView.scrollTop = elements.contentView.scrollHeight;
  });
}

function chairDecisionDockHtml(project, proposal, plan, vote = null) {
  if (project.phase === "execution") return `<section class="approval-box approved-box">
    <div><h3>会长已批准方案与分工</h3><p>已生成的文件可在成果中心查看。开始实施需单独确认。</p></div>
    <button class="primary-button" data-tab-target="results">进入成果中心 →</button></section>`;
  if (project.phase !== "chair_review" || !plan) return "";
  const unknownCount = proposalItems(proposal, "unknowns").length;
  const evidence = vote
    ? `${vote.approvalPercent}% 赞成 · ${plan.executors?.length || 0} 名实施成员 · ${unknownCount} 项未知`
    : `议长综合 · ${plan.executors?.length || 0} 名实施成员 · ${unknownCount} 项未知`;
  return `
    <section class="chair-decision-dock" aria-label="会长最终审批">
      <div><span class="eyebrow">会长最终决定</span><strong>${escapeHtml(evidence)}</strong></div>
      <input id="approval-feedback" placeholder="可选：批准条件或退回原因" />
      <div class="approval-actions">
        <button class="secondary-button" data-decision="revise">退回重议</button>
        <button class="primary-button" data-decision="approve">批准方案与分工</button>
      </div>
    </section>
  `;
}

function renderCharter(project) {
  const vote = project.proposalVote;
  const plan = project.executionPlan;
  const quickProposal = project.collaborationMode === "fast" ? project.candidateProposal : null;
  if (!vote && quickProposal && plan) {
    const approved = plan.status === "chair-approved";
    elements.contentView.innerHTML = `
      <div class="charter-view">
        <div class="view-intro">
          <div><span class="eyebrow">Fast collaboration</span><h2>${escapeHtml(quickProposal.title)}</h2><p>${escapeHtml(quickProposal.summary)}</p></div>
          <span class="status-pill ${approved ? "approved" : ""}">${approved ? "会长已批准" : "等待会长审批"}</span>
        </div>
        <div class="quick-mode-notice">本次采用快速协作。议长已汇总建议和分工，无需全员表决。</div>
        ${chairDecisionDockHtml(project, quickProposal, plan)}
        ${proposalLedgerHtml(quickProposal)}
        <div class="resolution-grid">
          <article class="summary-card"><h3>实施流程</h3><ol>${quickProposal.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol></article>
          <article class="summary-card"><h3>议长组队理由</h3><p>${escapeHtml(plan.reason)}</p></article>
        </div>
        <div class="execution-decision">
          <div class="decision-heading"><div><span class="eyebrow">Execution team</span><h3>${escapeHtml(plan.modeLabel)}</h3></div><span>议长综合建议</span></div>
          <div class="role-grid">
            ${plan.executors.map((role) => {
              const agent = agentById(role.agentId);
              return `<article class="role-card"><div class="role-head">${avatar(agent)}<div><strong>${escapeHtml(role.role)}</strong><span>${escapeHtml(agent.name)}</span></div></div><p>${escapeHtml(role.owns)}</p></article>`;
            }).join("")}
          </div>
        </div>
      </div>
    `;
    return;
  }
  if (!vote) {
    elements.contentView.innerHTML = `
      <div class="charter-view">
        <div class="view-intro">
          <div><span class="eyebrow">Resolution</span><h2>圆桌决议尚未形成</h2><p>成员需要先进行思想碰撞，提出反例并收敛方案；之后每名成员独立投票，赞成票必须严格超过 80%。</p></div>
        </div>
        <div class="empty-card">
          当前已完成 ${project.discussionRound} 轮会议发言。<br><br>
          ${project.phase === "deliberation" && project.meetingSession?.status === "ended" && project.candidateProposal ? `<button class="action-button primary" data-action="vote">发起全员真实表决</button>` : "请先由会长启动真实会议，并在形成候选方案后结束会议。"}
        </div>
      </div>
    `;
    return;
  }
  if (vote.status === "running" || vote.status === "error") {
    elements.contentView.innerHTML = `
      <div class="charter-view">
        <div class="view-intro"><div><span class="eyebrow">Real vote</span><h2>${escapeHtml(vote.title)}</h2><p>${escapeHtml(vote.summary)}</p></div></div>
        <div class="empty-card">${vote.status === "running" ? `所有成员正在通过各自真实执行器独立投票，请稍候。${workProgressHtml({ completed: vote.completedAgentIds?.length || 0, total: vote.totalVotes || 0, stage: "成员独立投票", activeNames: (vote.activeAgentIds || []).map((id) => agentById(id).name).join("、"), startedAt: vote.startedAt })}` : `真实表决未完成：${escapeHtml(vote.error || "未知错误")}<br><br><button class="action-button primary" data-action="vote">重新发起真实表决</button>`}</div>
      </div>`;
    return;
  }
  const finishedPlan = plan && !["running", "error"].includes(plan.status);
  const approved = plan?.status === "chair-approved";
  const statusLabel = !vote.passed ? "未超过八成" : approved ? "会长已批准" : project.phase === "chair_review" ? "等待会长审批" : project.phase === "staffing" ? "待上报会长" : "方案表决通过";
  elements.contentView.innerHTML = `
    <div class="charter-view">
      <div class="view-intro">
        <div>
          <span class="eyebrow">Resolution</span>
          <h2>${escapeHtml(vote.title)}</h2>
          <p>${escapeHtml(vote.summary)}</p>
        </div>
        <span class="status-pill ${approved ? "approved" : ""}">${statusLabel}</span>
      </div>
      <div class="vote-overview">
        <div class="vote-score"><strong>${vote.approvalPercent}%</strong><span>赞成</span></div>
        <div class="vote-bar"><i style="width:${Math.min(100, vote.approvalPercent)}%"></i><b style="left:80%">80%</b></div>
        <p>${vote.yesVotes} / ${vote.totalVotes} 票赞成；至少需要 ${vote.requiredYes} 票。规则是“严格超过八成”，恰好 80% 不通过。</p>
      </div>
      ${chairDecisionDockHtml(project, vote, plan, vote)}
      ${proposalLedgerHtml(vote)}
      <div class="resolution-grid">
        <article class="summary-card">
          <h3>最优方案实施流程</h3>
          <ol>${vote.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>
        </article>
        <article class="summary-card">
          <h3>成员投票</h3>
          <div class="vote-list">${vote.votes.map((item) => {
            const agent = agentById(item.agentId);
            return `<div class="vote-item">${avatar(agent)}<span><strong>${escapeHtml(agent.name)}</strong><small>${escapeHtml(item.reason)}</small></span><b class="${item.choice === "approve" ? "" : "reject"}">${item.choice === "approve" ? "赞成" : "反对"}</b></div>`;
          }).join("")}</div>
        </article>
      </div>
      ${finishedPlan ? `
        <div class="execution-decision">
          <div class="decision-heading"><div><span class="eyebrow">Execution team</span><h3>${escapeHtml(plan.modeLabel)}</h3></div><span>${plan.approvalPercent}% 成员支持</span></div>
          <p>${escapeHtml(plan.reason)}</p>
          <div class="role-grid">
            ${plan.executors.map((role) => {
              const agent = agentById(role.agentId);
              return `
                <article class="role-card">
                  <div class="role-head">
                    ${avatar(agent)}
                    <div><strong>${escapeHtml(role.role)}</strong><span>${escapeHtml(agent.name)}</span></div>
                  </div>
                  <p>${escapeHtml(role.owns)}</p>
                </article>
              `;
            }).join("")}
          </div>
        </div>
      ` : ""}
      ${project.phase === "voting" && plan?.status === "running" ? '<div class="empty-card">成员正在真实推荐实施方式与具体成员，请稍候。</div>' : ""}
      ${project.phase === "voting" && plan?.status === "error" ? `<div class="resolution-action"><button class="primary-button" data-action="staffing">真实组队失败，重新发起</button></div>` : ""}
      ${project.phase === "voting" && !plan ? `<div class="empty-card">方案已通过，系统正在自动衔接真实执行组队。</div>` : ""}
      ${project.phase === "deliberation" && !vote.passed ? `<div class="resolution-action"><button class="primary-button" data-tab-target="discussion">未通过，返回圆桌继续碰撞</button></div>` : ""}
      ${project.phase === "staffing" ? `<div class="empty-card">执行团队已经形成，系统正在自动上报会长。</div>` : ""}
    </div>
  `;
}

function implementationStatusLabel(status) {
  return {
    "awaiting-start": "等待会长开始",
    running: "正在实施",
    "awaiting-acceptance": "等待会长验收",
    accepted: "验收通过",
    "revision-requested": "需要修订",
    cancelled: "已停止",
    error: "实施暂停"
  }[status] || "尚未开始";
}

function artifactPreviewHtml(project, artifacts) {
  if (!artifacts.length) return "";
  const preview = app.activeArtifactPreview?.projectId === project.id ? app.activeArtifactPreview : null;
  if (!preview) return '<section class="artifact-preview loading"><span class="live-dot"></span> 正在载入第一个交付文件…</section>';
  return `
    <section class="artifact-preview ${preview.error ? "error" : ""}" aria-live="polite">
      <div class="artifact-preview-head">
        <div><span class="eyebrow">Inline preview</span><h3>${escapeHtml(preview.path)}</h3></div>
        <span>${preview.loading ? "载入中" : preview.error ? "无法预览" : "安全文本预览"}</span>
      </div>
      ${preview.loading ? '<div class="artifact-preview-loading"><span class="live-dot"></span> 正在读取真实成果文件…</div>' : preview.error ? `<p>${escapeHtml(preview.error)}</p>` : `<pre>${escapeHtml(preview.content)}</pre>`}
    </section>
  `;
}

async function loadArtifactPreview(projectId, artifact) {
  if (!artifact || app.artifactPreviewBusy) return;
  const path = artifact.path;
  const runId = currentProject()?.implementation?.runId;
  if (app.activeArtifactPreview?.projectId === projectId && app.activeArtifactPreview.path === path && !app.activeArtifactPreview.error) return;
  app.artifactPreviewBusy = true;
  app.activeArtifactPreview = { projectId, runId, path, content: "", error: "", loading: true };
  render();
  try {
    const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/artifacts/${encodeURIComponent(path)}`);
    if (!response.ok) throw new Error((await response.json()).error || `读取失败（HTTP ${response.status}）`);
    const content = await response.text();
    app.activeArtifactPreview = { projectId, runId, path, content, error: "", loading: false };
  } catch (error) {
    app.activeArtifactPreview = { projectId, runId, path, content: "", error: error.message || "无法读取成果文件", loading: false };
  } finally {
    app.artifactPreviewBusy = false;
    render();
  }
}

function renderResults(project) {
  const implementation = project.implementation;
  const status = implementation?.status || "awaiting-start";
  if (project.phase !== "execution") {
    elements.contentView.innerHTML = `
      <div class="results-view">
        <div class="view-intro"><div><span class="eyebrow">Deliverables</span><h2>尚未到实施阶段</h2><p>方案和实施成员需要先获得会长批准。审批之前不会生成文件。</p></div></div>
        <div class="empty-card">当前阶段：${escapeHtml(phaseLabels[project.phase] || project.phase)}</div>
      </div>`;
    return;
  }

  const artifacts = implementation?.artifacts || [];
  const versions = implementation?.versions || [];
  if (app.activeArtifactPreview?.projectId === project.id && app.activeArtifactPreview.runId !== implementation?.runId) {
    app.activeArtifactPreview = null;
  }
  const checks = implementation?.checks || [];
  const reports = implementation?.memberReports || [];
  const openIssues = implementation?.openIssues || [];
  const canStart = ["awaiting-start", "revision-requested", "cancelled", "error"].includes(status);
  const implementationProgress = implementation?.progress || {};
  elements.contentView.innerHTML = `
    <div class="results-view">
      <div class="view-intro">
        <div><span class="eyebrow">Deliverables</span><h2>任务成果中心</h2><p>这里只展示真实执行器返回并由平台写入当前任务独立目录的成果。成员自报检查结果不等于独立验证。</p></div>
        <span class="status-pill ${status === "accepted" ? "approved" : ""}">${implementationStatusLabel(status)}</span>
      </div>

      ${canStart ? `
        <div class="implementation-start-card">
          <div><strong>${status === "revision-requested" ? "根据会长意见重新实施" : "开始受控成果生成"}</strong><p>仅调用已批准的 Codex / Claude Code 成员。Agent 返回文本 JSON，平台只写入本任务的 deliverables 目录；不开放任意终端、网络、邮件或生产部署。</p></div>
          ${implementation?.acceptanceFeedback ? `<blockquote>${escapeHtml(implementation.acceptanceFeedback)}</blockquote>` : ""}
          ${implementation?.error ? `<div class="implementation-error">${escapeHtml(implementation.error)}</div>` : ""}
          <button class="primary-button" data-action="implementation-start">${status === "revision-requested" ? "确认重新实施" : "会长确认开始"}</button>
        </div>` : ""}

      ${status === "running" ? `<div class="implementation-running"><span class="live-dot"></span><div><strong>批准成员正在生成成果</strong><small>页面会自动更新；本次最长等待 ${Math.ceil((implementation.timeoutMs || 600_000) / 60_000)} 分钟，会长可以随时终止真实调用。</small></div><button class="action-button danger" data-action="implementation-stop">停止实施</button></div>${workProgressHtml({ completed: implementationProgress.completedAgentIds?.length || 0, total: implementationProgress.total || project.executionPlan?.executors?.length || 0, stage: implementationProgress.stage || "准备真实实施", activeNames: (implementationProgress.activeAgentIds || []).map((id) => agentById(id).name).join("、"), startedAt: implementation.startedAt })}` : ""}

      ${artifacts.length ? `
        <section class="deliverable-section">
          ${implementation?.summary ? `<p class="delivery-summary">${escapeHtml(implementation.summary)}</p>` : ""}
          <div class="section-heading"><div><span class="eyebrow">Artifacts</span><h3>交付文件</h3></div><span>${artifacts.length} 个</span></div>
          <div class="artifact-list">${artifacts.map((artifact) => {
            const href = `/api/projects/${encodeURIComponent(project.id)}/artifacts/${encodeURIComponent(artifact.path)}`;
            const active = app.activeArtifactPreview?.projectId === project.id && app.activeArtifactPreview.path === artifact.path;
            return `<article class="artifact-card ${active ? "active" : ""}"><div><strong>${escapeHtml(artifact.path)}</strong><small>${Math.max(1, Math.round(artifact.bytes / 1024))}KB · SHA-256 ${escapeHtml(artifact.checksum.slice(0, 12))}</small></div><div><button type="button" data-action="preview-artifact" data-artifact-path="${escapeHtml(artifact.path)}">${active ? "正在查看" : "预览"}</button><a href="${href}?download=1">保存</a></div></article>`;
          }).join("")}</div>
          ${artifactPreviewHtml(project, artifacts)}
        </section>` : ""}

      ${versions.length ? `<details class="member-report-details past-versions"><summary>历史交付与修订意见（${versions.length} 版）</summary>
        ${versions.map((version, i) => `<section><strong>第 ${i + 1} 版 · ${formatDateTime(version.completedAt)}</strong>
          <p>${escapeHtml(version.feedback || "未填写修订意见")}</p>
          ${version.artifacts.map(file => `<a href="/api/projects/${encodeURIComponent(project.id)}/artifacts/${encodeURIComponent(file.path)}?version=${encodeURIComponent(version.id)}&amp;download=1">下载 ${escapeHtml(file.path)}</a>`).join("")}
        </section>`).join("")}</details>` : ""}
      ${checks.length ? `
        <section class="deliverable-section">
          <div class="section-heading"><div><span class="eyebrow">Acceptance evidence</span><h3>成功标准与检查报告</h3></div><span>成员自报 · 待会长核对</span></div>
          <div class="check-list">${checks.map((check) => `<article class="check-item ${check.status}"><span>${check.status === "passed" ? "✓" : check.status === "failed" ? "!" : "?"}</span><div><strong>${escapeHtml(check.criterion)}</strong><small>${escapeHtml(check.evidence)}</small></div><b>${check.status === "passed" ? "成员称通过" : check.status === "failed" ? "成员称失败" : "尚未验证"}</b></article>`).join("")}</div>
        </section>` : ""}

      ${openIssues.length ? `<section class="deliverable-section warning"><div class="section-heading"><div><span class="eyebrow">Open issues</span><h3>仍待处理</h3></div></div><ul>${openIssues.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul></section>` : ""}

      ${reports.length ? `<details class="member-report-details"><summary>查看真实实施成员报告（${reports.length}）</summary><div>${reports.map((report) => { const agent = agentById(report.agentId); return `<article>${avatar(agent)}<span><strong>${escapeHtml(agent.name)} · ${escapeHtml(report.role)}</strong><small>${escapeHtml(report.summary)}</small></span><b>${report.artifactCount} 个草案</b></article>`; }).join("")}</div></details>` : ""}

      ${status === "awaiting-acceptance" ? `
        <div class="acceptance-box">
          <span class="eyebrow">会长验收</span><h3>这些成果是否达到任务成功标准？</h3>
          <p>请先打开交付文件并核对检查证据。平台不会仅凭成员自报自动判定成功。</p>
          <textarea id="acceptance-feedback" placeholder="写下验收结论，或需要修订的具体内容…"></textarea>
          <div class="approval-actions"><button class="secondary-button" data-acceptance="revise">要求修订</button><button class="primary-button" data-acceptance="accept">确认验收通过</button></div>
        </div>` : ""}

      ${status === "accepted" ? `<div class="acceptance-box accepted"><span class="eyebrow">Accepted</span><h3>会长已确认本次成果</h3><p>${escapeHtml(implementation.acceptanceFeedback || "成果已通过验收")}</p></div>` : ""}
    </div>
  `;
  if (artifacts.length && app.activeArtifactPreview?.projectId !== project.id && !app.artifactPreviewBusy) {
    queueMicrotask(() => loadArtifactPreview(project.id, artifacts[0]));
  }
}

function renderHistory(project) {
  elements.contentView.innerHTML = `
    <div class="history-view">
      <div class="view-intro"><div><span class="eyebrow">Audit trail</span><h2>阶段与决策记录</h2><p>纪要包含当前方案、分工、会长决定和会议发言，保存在本机。</p></div><button class="primary-button" data-action="export-minutes">导出纪要</button></div>
      <div class="timeline">
        ${[...project.history].reverse().map((event) => `
          <div class="timeline-item"><strong>${escapeHtml(event.label)}</strong><span>${escapeHtml(event.detail)}</span><time>${formatDateTime(event.createdAt)}</time></div>
        `).join("")}
      </div>
    </div>
  `;
}

function employeeCapabilityHtml(agent) {
  const manifest = agent.capabilityManifest;
  const enabledPlugins = manifest?.plugins?.filter((plugin) => plugin.enabled) || [];
  const mcpNames = [...new Set([
    ...(manifest?.mcpServers?.filter((server) => server.enabled).map((server) => server.id) || []),
    ...enabledPlugins.flatMap((plugin) => plugin.mcpServers || [])
  ])];
  const configRead = Boolean(manifest?.configLoaded);
  const statusLabel = configRead ? "配置已读取" : "仅有身份快照";
  const statusClass = configRead ? "complete" : "partial";
  const skillNames = manifest?.skills?.map((skill) => skill.name).filter(Boolean) || [];
  const pluginNames = enabledPlugins.map((plugin) => plugin.name || plugin.id).filter(Boolean);
  return `
    <div class="capability-summary">
      <span class="connection-badge ${statusClass}">${statusLabel}</span>
      <span>规则 ${manifest?.guidance?.loaded ? "1" : "0"}</span>
      <span>Skills ${skillNames.length}</span>
      <span>Plugins ${pluginNames.length}</span>
      <span>MCP 线索 ${mcpNames.length}</span>
    </div>
    <details class="capability-details">
      <summary>查看从配置中发现的线索</summary>
      <dl>
        <dt>身份与规则</dt><dd>${manifest?.guidance?.loaded ? "扫描到 AGENTS.md 与身份配置" : "扫描到身份配置"}</dd>
        <dt>Skills</dt><dd>${skillNames.length ? escapeHtml(skillNames.join("、")) : "未发现"}</dd>
        <dt>Plugins</dt><dd>${pluginNames.length ? escapeHtml(pluginNames.join("、")) : "未发现"}</dd>
        <dt>MCP / 外部工具</dt><dd>${mcpNames.length ? `${escapeHtml(mcpNames.join("、"))}（仅表示配置中出现，不代表可用）` : "未发现"}</dd>
        <dt>验证说明</dt><dd>${manifest?.hasHooks ? "检测到 Hooks；平台尚未验证这些能力是否可用，也不会据此自动授权" : "配置线索不等于执行器已接入，仍需单独完成真实收发验证"}</dd>
      </dl>
      ${manifest?.fingerprint ? `<small>配置指纹 ${escapeHtml(manifest.fingerprint)}</small>` : ""}
    </details>
  `;
}

function employeeTrackRecordHtml(agent) {
  const projects = app.state.projects || [];
  const meetingProjects = projects.filter((project) => project.messages?.some((item) => item.sender === agent.id && item.real));
  const implementationProjects = projects.filter((project) => project.implementation?.memberReports?.some((report) => report.agentId === agent.id));
  const acceptedProjects = implementationProjects.filter((project) => project.implementation?.status === "accepted");
  const records = projects.flatMap((project) => {
    const report = project.implementation?.memberReports?.find((item) => item.agentId === agent.id);
    const realMessages = project.messages?.filter((item) => item.sender === agent.id && item.real).length || 0;
    if (!report && !realMessages) return [];
    return [{
      project,
      report,
      realMessages,
      accepted: project.implementation?.status === "accepted"
    }];
  }).slice(0, 5);
  return `
    <details class="employee-record">
      <summary>真实项目履历</summary>
      <div class="employee-record-stats">
        <span><strong>${meetingProjects.length}</strong><small>真实参与任务</small></span>
        <span><strong>${implementationProjects.length}</strong><small>实际生成成果</small></span>
        <span><strong>${acceptedProjects.length}</strong><small>会长验收通过</small></span>
      </div>
      ${records.length ? `<div class="employee-record-list">${records.map(({ project, report, realMessages, accepted }) => `<article><div><strong>${escapeHtml(project.title)}</strong><small>${report ? `${escapeHtml(report.role)} · ${escapeHtml(report.summary)}` : `${realMessages} 条真实会议发言`}</small></div><b class="${accepted ? "accepted" : ""}">${accepted ? "已验收" : report ? "待验收/未通过" : "仅参会"}</b></article>`).join("")}</div>` : '<p class="employee-record-empty">还没有真实任务记录。这里不会根据配置名称生成虚构履历。</p>'}
    </details>
  `;
}

function provider(type) {
  return { codex: "Codex", "claude-code": "Claude Code", openclaw: "OpenClaw", hermes: "Hermes Agent" }[type] || type || "通用配置";
}

function returnToRoom() {
  const project = app.state.projects.find(p => p.id === app.returnProjectId);
  return project ? `<button class="back-room" data-action="resume-room">‹ 返回「${escapeHtml(project.title)}」${app.returnToMeeting ? "会议" : "选人"}</button>` : "";
}

function renderDirectory() {
  const employees = app.state.agents.filter(a => a.imported);
  const ready = employees.filter(a => executorConnection(a).available).length;
  elements.contentView.innerHTML = `<section class="directory-view folio">
    ${returnToRoom()}
    <div class="view-intro">
      <div><div class="eyebrow">The fellowship</div><h1>全部员工</h1></div>
      <button class="primary-button" data-action="add-agent">＋ 添加新员工</button>
    </div>
    ${employees.length ? `<div class="list-toolbar">
      <span>共 ${employees.length} 名 · ${ready} 名可参会</span>
      <input type="search" id="staff-search" aria-label="搜索员工" placeholder="搜索姓名、职责或程序">
    </div>
    <div class="directory-grid">
      ${employees.map(agent => {
        const connection = executorConnection(agent);
        const status = executorStatusForSource(agent.sourceType);
        return `<article class="directory-card" data-agent-id="${escapeHtml(agent.id)}" data-auto-imported="${Boolean(agent.autoImported)}">
          <div class="directory-head">${avatar(agent)}<div><h3>${escapeHtml(agent.name)}</h3>
            <small>${escapeHtml(provider(agent.sourceType))} · ${agent.autoImported ? "自动同步" : agent.profileKind === "manual-profile" ? "手动新建" : "已导入"}</small></div></div>
          <p>${escapeHtml(agent.description || "尚未填写职责")}</p>
          <div class="employee-executor-row ${connection.available ? "connected" : "missing"}">
            <span>${escapeHtml(connection.label)}</span>
            ${!connection.available && executorAdapterForAgent(agent) ? `<button class="text-button" data-action="open-tools" data-adapter="${escapeHtml(agent.sourceType)}">去接入 →</button>` : ""}
          </div>
          ${agent.capabilityManifest ? employeeCapabilityHtml(agent) : ""}
          ${employeeTrackRecordHtml(agent)}
          ${status?.managedBy === "user" && status.registered ? `<details><summary>程序设置</summary><button class="danger-ghost-button" data-action="disconnect-executor" data-adapter="${escapeHtml(agent.sourceType)}">删除程序登记</button></details>` : ""}
        </article>`;
      }).join("")}
    </div><p class="no-match" id="staff-empty" hidden>没有找到匹配的员工</p>` :
      `<div class="empty-hall">${emblem("knight")}<h2>名册还是空的</h2><p>添加新员工时，可以直接写下姓名与职责，也可以从本机导入配置。</p></div>`}
  </section>`;
}

function renderTools() {
  const adapterHint = app.manualExecutorAdapter;
  const pendingMember = app.pendingSelection && agentById(app.pendingSelection.id);
  const target = executorStatusForSource(adapterHint);
  const setup = adapterHint && !target?.available ? `<div class="setup-help">
    <strong>${pendingMember ? "为 " + escapeHtml(pendingMember.name) + " " : ""}接入 ${escapeHtml(provider(adapterHint))}</strong>
    <p>${target?.registered ? "已登记程序，点击下方「验证真实收发」。" : "选择已发现的本机程序，或填写启动命令。先核对路径，再登记并验证收发。"}${pendingMember ? "验证通过后会自动返回本次会议并入席。" : ""}</p>
    ${target?.registered ? "" : '<button class="text-button" data-action="locate-command">手动指定程序 →</button>'}
  </div>` : "";
  const policies = [
    { title: "项目成果文件", text: "会长批准并再次确认后，平台只允许实施成员提交任务成果目录内的文本文件；不会向员工开放任意文件系统。", items: [["会议阶段", "已限制"], ["会长审批前", "已限制"], ["任务成果目录", "受控开放"]] },
    { title: "终端与进程（规划）", text: "目标：命令按风险分级审批。当前版本没有通用终端授权层。", items: [["安全命令", "尚未实现"], ["未知命令", "尚未实现"], ["危险命令", "不开放"]] },
    { title: "浏览器与网络（规划）", text: "目标：读取与提交分权。当前版本没有向员工开放登录态浏览器。", items: [["网页读取", "尚未实现"], ["登录态浏览器", "不开放"], ["外部写操作", "不开放"]] },
    { title: "外部服务（规划）", text: "目标：凭据与项目隔离。当前版本没有邮件、日历、消息或部署连接器。", items: [["凭据读取", "不开放"], ["发送消息", "不开放"], ["生产部署", "不开放"]] }
  ];
  const executorCardDefinitions = [
    ["codex", "OpenAI Codex", app.executors?.codex],
    ["claude-code", "Claude Code", app.executors?.claudeCode],
    ["openclaw", "OpenClaw", app.executors?.openclaw],
    ["hermes", "Hermes Agent", app.executors?.hermes]
  ];
  const scannedExecutorItems = app.executorScanResults
    .flatMap((item) => [item, ...(item.alternatives || [])])
    .filter((item) => item.present !== false);
  const visibleExecutorCards = executorCardDefinitions
    .map(([adapter, label, status]) => ({
      adapter,
      label,
      status,
      discovered: scannedExecutorItems.find((item) => item.suggestedAdapter === adapter) || null
    }))
    .filter((item) => item.status?.registered || item.discovered)
    .sort((a,b) => Number(b.adapter === adapterHint) - Number(a.adapter === adapterHint));
  const connectionCards = visibleExecutorCards.map(({ adapter, label, status, discovered }) => {
    const registered = Boolean(status?.registered);
    const displayPath = registered
      ? status.displayPath || status.executable || ""
      : discovered?.displayPath || discovered?.executable || "";
    const discoveryLabel = discovered?.kind === "configuration" ? "扫描发现配置线索" : "扫描发现程序线索";
    return `
    <article class="executor-connection-card ${status?.available ? "connected" : registered ? "confirmed" : ""}">
      <div class="executor-connection-head">
        <span class="executor-logo">${adapter === "codex" ? "CX" : adapter === "claude-code" ? "CL" : adapter === "openclaw" ? "OC" : "HE"}</span>
        <div><strong>${label}</strong><small>${status?.liveVerified ? "真实收发校验已通过" : registered ? "只登记了程序位置" : discoveryLabel}</small></div>
        <b>${status?.available ? "可用于会议" : registered ? "不可参会 · 待验证" : "已发现 · 尚未登记"}</b>
      </div>
      ${registered ? `
        <code title="${escapeHtml(displayPath)}">${escapeHtml(displayPath || "已由系统配置")}</code>
        ${status.shortcutPath ? `<small class="shortcut-target">实际启动：${escapeHtml(status.executable)}</small>` : ""}
        <div class="executor-connection-foot">
          <span>${status.liveVerifiedAt ? `真实收发验证于 ${formatDateTime(status.liveVerifiedAt)}` : status.managedBy === "environment" ? "系统环境提供路径 · 尚未验证收发" : `路径登记于 ${formatDateTime(status.registeredAt)}`}</span>
          <span class="executor-card-actions">
            ${!status.liveVerified ? `<button class="text-button verify" data-action="live-check-executor" data-adapter="${adapter}">验证真实收发</button>` : ""}
            ${status.managedBy === "user" ? `<button class="text-button" data-action="disconnect-executor" data-adapter="${adapter}">删除登记</button>` : ""}
          </span>
        </div>
        <p>${escapeHtml(status.note || "")}</p>
      ` : `
        <code title="${escapeHtml(displayPath)}">${escapeHtml(displayPath)}</code>
        <div class="executor-connection-foot">
          <span>${escapeHtml(discovered?.evidence || "扫描名称匹配")} · ${discovered?.confidence === "possible" ? "需人工核对" : "强匹配"}</span>
          ${executorRegistrationButton(discovered, "登记这个程序", "text-button verify")}
        </div>
        <p>这里只表示本次扫描发现了线索；尚未保存路径，也不能参加会议。</p>
      `}
    </article>
  `; }).join("") || '<div class="executor-scan-empty"><strong>还没有发现或登记本地 Agent</strong><span>可填写本机程序路径，或扫描这台电脑。</span></div>';
  const scanReport = app.executorScanReport;
  const scanDiagnostics = scanReport ? `<div class="executor-safety-note">本次${scanReport.mode === "deep" ? "全盘深度" : "快速"}扫描检查了 ${Number(scanReport.directoriesVisited || 0)} 个目录、${Number(scanReport.filesChecked || 0)} 个文件名，用时 ${Math.max(1, Math.round(Number(scanReport.durationMs || 0) / 1000))} 秒。${scanReport.truncated ? `扫描达到安全上限（${escapeHtml(scanReport.limitReason || "范围过大")}），结果可能不完整。` : "已完成设定范围。"}扫描结果只是线索，不代表安装可用或已经接入。</div>` : "";
  const scanResults = app.executorScanBusy
    ? '<div class="executor-scan-empty"><span class="scan-spinner">⌕</span><strong>正在进行全盘深度扫描，可能需要几十秒…</strong><span>只读取文件名、目录名与快捷方式目标，不运行发现的程序。</span></div>'
    : app.executorScanResults.length
      ? app.executorScanResults.map((item) => `
        <article class="executor-result-card ${item.alreadyRegistered ? "connected" : ""} ${item.connectable ? "" : "unsupported"}">
          <div class="executor-result-main">
            <span class="scan-found-icon">${item.confidence === "strong" ? "✓" : "?"}</span>
            <div>
              <strong>${escapeHtml(item.label)}</strong>
              <code title="${escapeHtml(item.displayPath || item.executable)}">${escapeHtml(item.displayPath || item.executable)}</code>
              <small>${escapeHtml(item.source)} · ${escapeHtml(item.evidence || "名称匹配")}${item.confidence === "possible" ? " · 可能匹配，需人工核对" : ""}${item.matchedAgents?.length ? ` · 名册中有 ${item.matchedAgents.map((agent) => escapeHtml(agent.name)).join("、")}` : ""}</small>
            </div>
          </div>
          ${item.connectable && item.confidence !== "possible" ? `
            ${executorTypeControl(item)}
            ${executorRegistrationButton(item, item.alreadyRegistered ? "重新登记" : "登记这个程序", `action-button ${item.alreadyRegistered ? "" : "primary"}`)}
          ` : item.connectable ? `
            <span class="executor-coming">识别不确定 · 请用下方“手动添加本地 Agent”核对路径</span>
          ` : item.supported ? '<span class="executor-coming">请核对程序本体或使用下方路径登记</span>' : '<span class="executor-coming">已发现线索 · 当前没有真实调用适配器</span>'}
          ${item.alternatives?.length ? `<details class="executor-alternatives"><summary>另发现 ${item.alternatives.length} 个安装位置</summary><div>${item.alternatives.map((alternative) => `
            <div class="executor-alternative-row"><code title="${escapeHtml(alternative.displayPath || alternative.executable)}">${escapeHtml(alternative.displayPath || alternative.executable)}</code>${alternative.connectable && alternative.confidence !== "possible" ? executorRegistrationButton(alternative, "登记这个", "text-button") : `<span>${alternative.confidence === "possible" ? "可能匹配，需路径核对" : alternative.kind === "configuration" ? "配置线索" : "暂不支持"}</span>`}</div>
          `).join("")}</div></details>` : ""}
        </article>
      `).join("")
      : '<div class="executor-scan-empty"><strong>还没有扫描</strong><span>深度扫描会在本机磁盘中寻找 14 类 Agent 的程序、配置目录与快捷方式；没有找到时，可在下方按路径登记。</span></div>';
  const manualCandidate = app.manualExecutorCandidate;
  const manualResult = app.manualExecutorBusy
    ? '<div class="manual-executor-result checking"><span class="scan-spinner">⌕</span><div><strong>正在检查这个入口…</strong><small>只检查程序、快捷方式或命令名，此时不会向 Agent 发送消息。</small></div></div>'
    : manualCandidate
      ? `<div class="manual-executor-result ready">
          <span class="scan-found-icon">✓</span>
          <div class="manual-executor-result-copy">
            <strong>${manualCandidate.shortcutPath ? "快捷方式有效" : "程序路径有效"}</strong>
            <code title="${escapeHtml(manualCandidate.displayPath || manualCandidate.executable)}">${escapeHtml(manualCandidate.displayPath || manualCandidate.executable)}</code>
            ${manualCandidate.shortcutPath ? `<small>实际启动：${escapeHtml(manualCandidate.executable)}</small>` : "<small>路径已找到，登记时会核对程序版本。</small>"}
          </div>
          ${executorTypeControl(manualCandidate, { forceEdit: manualCandidate.requiresTypeSelection })}
          <button class="action-button primary" data-action="confirm-executor" data-scan-token="${escapeHtml(manualCandidate.scanToken)}">登记程序路径</button>
        </div>`
      : "";
  elements.contentView.innerHTML = `
    <div class="tools-view folio">
      ${returnToRoom() || (app.fromDirectory ? '<button class="back-room" data-section="employees">‹ 返回全部员工</button>' : "")}
      <datalist id="executor-type-suggestions">${app.executorSupportedTypes.flatMap((type) => [`<option value="${escapeHtml(type.label)}"></option>`, `<option value="${escapeHtml(type.value)}"></option>`]).join("")}</datalist>
      <div class="view-intro"><div><span class="eyebrow">Connections</span><h1>接入设置</h1><p>确认登记会启动程序检查版本。请先核对来源，再验证收发。</p></div></div>
      ${setup}
      <section class="executor-setup-section">
        <div class="executor-step-head"><span>01</span><div><strong>设备中发现或已登记</strong><small>同一程序只需验证一次，使用它的员工即可参会。</small></div></div>
        <div class="executor-connection-grid">${connectionCards}</div>
      </section>
      <section class="executor-setup-section scan-section">
        <div class="executor-step-head"><span>02</span><div><strong>全盘深度扫描</strong><small>扫描各磁盘的程序名、配置目录、快捷方式和常见安装记录</small></div><button class="primary-button compact" data-action="scan-executors" ${app.executorScanBusy ? "disabled" : ""}>${app.executorScanBusy ? "深度扫描中…" : "深度扫描整台电脑"}</button></div>
        <div class="scan-evidence-grid">
          <span><b>程序入口</b>exe / cmd / bat / js / mjs</span>
          <span><b>身份配置</b>.codex / .claude / .openclaw 等目录</span>
          <span><b>启动方式</b>桌面与开始菜单快捷方式</span>
          <span><b>安装线索</b>PATH、npm、pnpm、Scoop 与程序目录</span>
        </div>
        <div class="executor-results">${scanResults}</div>
        ${scanDiagnostics}
        <div class="executor-safety-note">扫描不启动候选程序。确认登记后才会启动程序检查版本，参会前还需单独验证真实收发。</div>
      </section>
      <section class="executor-setup-section manual-path-section">
        <div class="executor-step-head"><span>03</span><div><strong>手动添加本地 Agent</strong><small>适合 OpenClaw、Hermes Agent 等已经独立部署在电脑上的员工</small></div></div>
        <div class="manual-executor-form">
          <label for="manual-executor-path">程序、快捷方式或命令名</label>
          <div class="manual-executor-input-row">
            <input id="manual-executor-path" type="text" value="${escapeHtml(app.manualExecutorPath)}" placeholder="例如 D:\\桌面\\OpenClaw.lnk、C:\\工具\\hermes.exe 或 openclaw">
            <button class="secondary-button" data-action="inspect-executor-path" ${app.manualExecutorBusy ? "disabled" : ""}>${app.manualExecutorBusy ? "检测中…" : "检测入口"}</button>
          </div>
          <small>支持 <b>.exe/.cmd/.bat/.js/.mjs</b>、Windows <b>.lnk</b>，以及 <b>codex、claude、openclaw、hermes</b> 这类系统命令名。登记后仍不可参会，必须再完成真实收发验证。</small>
        </div>
        ${manualResult}
        <div class="executor-safety-note">快捷方式只读取目标程序；平台会先核对版本与命令接口，不会自动安装 Agent、下载模型或改写它的配置。</div>
      </section>
      <details class="permission-details">
        <summary>查看权限规划与当前实现边界</summary>
        <div class="tools-grid">
          ${policies.map((policy) => `
            <article class="tool-policy-card"><h3>${policy.title}</h3><p>${policy.text}</p><div class="permission-list">${policy.items.map(([name, status]) => `<div class="permission-item"><span>${name}</span><b>${status}</b></div>`).join("")}</div></article>
          `).join("")}
        </div>
      </details>
    </div>
  `;
}

function renderMainContent(project) {
  if (app.activeSection === "home") return renderLanding();
  if (app.activeSection === "tasks") return renderTasks();
  if (app.activeSection === "assemble") return renderAssembly(project);
  if (app.activeSection === "employees") return renderDirectory();
  if (app.activeSection === "tools") return renderTools();
  if (app.activeTab === "charter") return renderCharter(project);
  if (app.activeTab === "results") return renderResults(project);
  if (app.activeTab === "history") return renderHistory(project);
  return renderDiscussion(project);
}

function hasBackgroundWork() {
  return Boolean(app.state?.projects?.some((project) => (
    project.meetingSession?.status === "running"
    || project.proposalVote?.status === "running"
    || project.executionPlan?.status === "running"
    || project.implementation?.status === "running"
  )));
}

function syncBackgroundPolling() {
  if (app.pollTimer) {
    clearTimeout(app.pollTimer);
    app.pollTimer = null;
  }
  if (!hasBackgroundWork() || app.busy) return;
  app.pollTimer = setTimeout(async () => {
    app.pollTimer = null;
    try {
      const previous = app.state;
      const state = await api("/api/state");
      if (app.state === previous && !app.busy) {
        const currentId = currentProject()?.id;
        const previousProject = currentProject();
        app.state = state;
        // Avoid replacing a form just because another meeting progressed.
        if (app.activeSection !== "meeting" || (currentId === currentProject()?.id
          && JSON.stringify(previousProject) === JSON.stringify(currentProject()))) {
          if (app.activeSection === "tasks") drawTaskList();
          syncBackgroundPolling();
        } else {
          const view = elements.contentView;
          const keepScroll = view.scrollHeight - view.scrollTop - view.clientHeight > 80;
          const top = view.scrollTop;
          render();
          if (keepScroll && currentId === currentProject()?.id) requestAnimationFrame(() => { view.scrollTop = top; });
        }
      } else syncBackgroundPolling();
    } catch {
      syncBackgroundPolling();
    }
  }, 1200);
}

function updateTaskModeNote() {
  const mode = document.querySelector('#new-task-form input[name="collaborationMode"]:checked')?.value || "formal";
  elements.taskFlowNote.textContent = mode === "fast"
    ? "快速协作不进行全员投票。议长汇总建议后交你审批。"
    : "赞成票须严格超过八成。组队后交你审批，再单独确认实施。";
}

function openNewTaskDialog() {
  updateTaskModeNote();
  elements.newTaskDialog.showModal();
}

function render() {
  if (!app.state) return;
  const project = currentProject();
  if (!project && ["assemble","meeting"].includes(app.activeSection)) app.activeSection = "tasks";
  const inMeeting = app.activeSection === "meeting";
  const key = [app.activeSection, project?.id, app.activeTab].join("/");
  if (app.viewProjectId !== (project?.id || null)) {
    app.viewProjectId = project?.id || null;
    elements.messageInput.value = app.messageDrafts.get(app.viewProjectId) || "";
    elements.messageInput.style.height = "auto";
  }
  if (app.viewKey !== key) {
    window.scrollTo(0, 0);
    elements.contentView.scrollTop = 0;
    app.viewKey = key;
  }
  document.body.dataset.view = app.activeSection;
  const pageTitle = { home: "主厅", employees: "全部员工", tasks: "会议任务", tools: "接入设置" }[app.activeSection];
  document.title = (pageTitle || project.title) + " · 圆桌会议";
  document.querySelector("#invite-agent-button").hidden = !inMeeting || !canAssemble(project);
  elements.messageForm.hidden = !inMeeting || app.activeTab !== "discussion";
  if (inMeeting) {
    elements.projectTitle.textContent = project.title;
    renderRoster();
    renderRooms(project);
    renderGate(project);
    renderPhaseTrack(project);
    elements.discussionCount.textContent = project.messages.filter((item) => item.sender === "human" || item.real).length;
    elements.charterBadge.textContent = project.collaborationMode === "fast"
      ? project.candidateProposal ? (project.executionPlan?.status === "chair-approved" ? "已批准" : "待会长") : "待方案"
      : !project.proposalVote ? "待表决" : project.executionPlan?.status === "chair-approved" ? "已批准" : project.phase === "chair_review" ? "待会长" : `${project.proposalVote.approvalPercent}%`;
    elements.resultsBadge.textContent = implementationStatusLabel(project.implementation?.status);
  }

  const section = inMeeting || app.activeSection === "assemble" ? "tasks" : app.activeSection;
  document.querySelectorAll(".folio-nav button, .mobile-nav button").forEach(item => {
    item.classList.toggle("active", item.dataset.section === section);
    if (item.dataset.section === section) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  });
  document.querySelectorAll(".room-tab").forEach(tab => {
    const active = tab.dataset.tab === app.activeTab;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", active);
  });
  renderMainContent(project);
  if (inMeeting) {
    const feedback = elements.contentView.querySelector("#approval-feedback, #acceptance-feedback");
    if (feedback) feedback.value = app.feedbackDrafts.get(feedbackKey(project, feedback.id)) || "";
  }
  syncBackgroundPolling();
}

async function performProjectAction(action) {
  if (app.busy) return;
  const project = currentProject();
  if (["meeting-start", "meeting-round"].includes(action)) {
    const count = project.participants?.length || 0;
    const confirmed = window.confirm(`本轮将调用 ${count} 名成员并行提交独立想法，再调用 ${count} 名成员自主报名异议；所有报名者将按序反驳，最后由主持人归纳。\n\n预计至少 ${count * 2 + 1} 次、最多 ${count * 3 + 1} 次模型调用。会长可随时结束。\n\n是否开始？`);
    if (!confirmed) return;
  }
  if (action === "quick-start") {
    const count = project.participants?.length || 0;
    const confirmed = window.confirm(`将调用 ${count} 名成员各提交一次建议，再由议长综合方案与分工。\n\n快速模式不会进行异议反驳或全员投票，最终仍需会长审批。预计 ${count + 1} 次模型调用。\n\n是否开始？`);
    if (!confirmed) return;
  }
  if (action === "vote") {
    const count = project.participants.length;
    if (!window.confirm(`将调用 ${count} 名成员逐一表决，至少需要 ${Math.floor(count * 0.8) + 1} 票赞成。通过后会自动再调用 ${count} 名成员推荐分工。是否开始？`)) return;
  }
  if (action === "implementation-start") {
    const count = project.executionPlan?.executors?.length || 0;
    const confirmed = window.confirm(`将调用 ${count} 名已批准成员生成真实文本成果。\n\n平台只会把合法相对路径写入当前任务独立的 deliverables 目录；不开放任意终端、网络、消息或生产部署。生成后仍需会长逐项验收。\n\n是否开始？`);
    if (!confirmed) return;
  }
  if (action === "meeting-end" && !window.confirm("确定由会长现在结束会议吗？正在运行的成员调用会立即停止；只有已经形成候选方案时才能进入表决。")) return;
  if (action === "quick-stop" && !window.confirm("确定停止快速协作吗？未完成方案不会进入审批。")) return;
  if (action === "implementation-stop" && !window.confirm("确定停止正在运行的实施吗？已经返回但尚未归档的草案可能不会保存。")) return;
  app.busy = true;
  render();
  try {
    const authorized = ["meeting-start", "meeting-round", "meeting-end", "quick-start", "implementation-start"].includes(action);
    app.state = await api(`/api/projects/${project.id}/${action}`, { method: "POST", body: JSON.stringify(authorized ? { authorized: true } : {}) });
    const notices = {
      "meeting-start": "真实会议已开始",
      "meeting-round": "下一轮真实会议已开始",
      "meeting-end": "会长已结束会议",
      "quick-start": "快速协作已开始",
      "quick-stop": "快速协作已停止",
      vote: "全员真实投票已开始",
      staffing: "真实执行组队已开始",
      report: "圆桌决议已上报会长",
      "implementation-start": "受控实施已开始",
      "implementation-stop": "会长已停止实施"
    };
    showToast(notices[action] || "会议已更新");
    if (["vote", "staffing", "report"].includes(action)) app.activeTab = "charter";
    if (["implementation-start", "implementation-stop"].includes(action)) app.activeTab = "results";
  } catch (error) {
    showToast(error.message);
  } finally {
    app.busy = false;
    render();
  }
}

elements.contentView.addEventListener("click", async (event) => {
  const selectTarget = event.target.closest("[data-select-agent]");
  if (selectTarget) {
    if (app.busy) return;
    const id = selectTarget.dataset.selectAgent;
    if (app.selectedAgents.has(id)) {
      app.selectedAgents.delete(id);
      app.seats = app.seats.map(s => s === id ? null : s);
      app.seats = app.seats.slice(0,12).concat(app.seats.slice(12).filter(Boolean));
      while (app.seats.length && !app.seats.at(-1)) app.seats.pop();
    } else {
      const agent = agentById(id);
      if (!executorConnection(agent).available) {
        const adapter = executorAdapterForAgent(agent);
        if (!adapter) return showToast("这份配置缺少适配器，请在导入时指定程序类型。");
        navigate("tools", { adapter, pending: { id, projectId: currentProject().id } });
        document.querySelector(`[data-action="live-check-executor"][data-adapter="${adapter}"]`)?.focus();
        return;
      }
      addToTable(id);
    }
    return drawSeats();
  }
  const actionTarget = event.target.closest("[data-action]");
  if (actionTarget) {
    const action = actionTarget.dataset.action;
    if (action === "open-employees") return navigate("employees");
    if (action === "open-tasks") return navigate("tasks");
    if (action === "delete-task") return elements.deleteProjectButton.click();
    if (action === "cancel-seating") {
      const project = currentProject();
      saveSeating(project, null);
      return switchProject(project.id);
    }
    if (action === "staff-from-room" && !app.busy) {
      navigate("employees");
      return openEmployeeDialog();
    }
    if (action === "resume-room") {
      const project = app.state.projects.find(p => p.id === app.returnProjectId);
      if (!project) return navigate("tasks");
      app.pendingSelection = null;
      return app.returnToMeeting || !canAssemble(project) ? switchProject(project.id) : enterAssembly(project);
    }
    if (action === "seat" && !app.busy) {
      const index = Number(actionTarget.dataset.index);
      const id = app.seats[index];
      app.targetSeat = id || app.targetSeat === index ? null : index;
      if (id) app.chairId = id;
      drawSeats();
      if (!id && app.targetSeat !== null) document.querySelector("#member-search").focus();
      else document.querySelector('.seat[data-index="' + index + '"]')?.focus({ preventScroll: true });
      return;
    }
    if (action === "export-minutes") return saveMinutes(currentProject(), app.state.agents);
    if (action === "open-project") {
      const project = app.state.projects.find(p => p.id === actionTarget.dataset.id);
      if (!project) return;
      switchProject(project.id);
      return;
    }
    if (action === "preview-artifact") {
      const project = currentProject();
      const artifact = project?.implementation?.artifacts?.find((item) => item.path === actionTarget.dataset.artifactPath);
      if (!artifact) return showToast("没有找到这个成果文件");
      return loadArtifactPreview(project.id, artifact);
    }
    if (action === "scan-executors") {
      if (app.executorScanBusy) return;
      app.executorScanBusy = true;
      render();
      try {
        const result = await api("/api/executors/scan", { method: "POST", body: JSON.stringify({ mode: "deep" }) });
        app.executorTypeOverrides = {};
        app.executorScanResults = result.results || [];
        app.executorSupportedTypes = result.supportedTypes || [];
        app.executorScanReport = result.report || null;
        showToast(app.executorScanResults.length ? `发现 ${app.executorScanResults.length} 类 Agent 线索，请逐项核对` : "在本次扫描范围内没有发现 Agent 线索");
      } catch (error) {
        showToast(error.message);
      } finally {
        app.executorScanBusy = false;
        render();
      }
      return;
    }
    if (action === "edit-executor-type") {
      const scanToken = actionTarget.dataset.scanToken;
      const resultItem = executorCandidateByToken(scanToken);
      if (!resultItem) return showToast("这条扫描结果已经失效，请重新扫描");
      app.executorTypeOverrides[scanToken] = resultItem.label || resultItem.suggestedAdapter || "";
      render();
      setTimeout(() => elements.contentView.querySelector(`[data-executor-type-input-for="${CSS.escape(scanToken)}"]`)?.focus(), 0);
      return;
    }
    if (action === "locate-command") {
      const input = document.querySelector("#manual-executor-path");
      if (!input.value) {
        input.value = { codex: "codex", "claude-code": "claude", hermes: "hermes", openclaw: "openclaw" }[app.manualExecutorAdapter] || "";
        input.dispatchEvent(new Event("input", {bubbles:true}));
      }
      input.focus();
      input.select();
      return;
    }
    if (action === "inspect-executor-path") {
      const input = elements.contentView.querySelector("#manual-executor-path");
      const inputPath = String(input?.value || "").trim();
      app.manualExecutorPath = inputPath;
      app.manualExecutorCandidate = null;
      if (!inputPath) return showToast("请先粘贴程序或快捷方式路径");
      app.manualExecutorBusy = true;
      render();
      try {
        const inspected = await api("/api/executors/inspect-path", {
          method: "POST",
          body: JSON.stringify({ inputPath, adapterHint: app.manualExecutorAdapter })
        });
        app.manualExecutorCandidate = inspected.candidate;
        app.executorSupportedTypes = inspected.supportedTypes || app.executorSupportedTypes;
        showToast(inspected.candidate.requiresTypeSelection
          ? "入口有效，但名称无法判断类型，请补选员工类型"
          : `入口有效，已自动识别为 ${inspected.candidate.label}`);
      } catch (error) {
        showToast(error.message);
      } finally {
        app.manualExecutorBusy = false;
        render();
      }
      return;
    }
    if (action === "register-discovered-executor") {
      const adapter = actionTarget.dataset.adapter;
      const inputPath = actionTarget.dataset.path;
      const typeLabel = app.executorSupportedTypes.find((item) => item.value === adapter)?.label || adapter;
      if (!adapter || !inputPath) return showToast("这条扫描记录缺少可登记的程序路径，请重新扫描");
      if (!window.confirm(`确认把上次扫描发现的这个程序登记为 ${typeLabel} 吗？\n\n${inputPath}\n\n确认后将启动这个程序检查版本。请核对程序来源和路径。登记后仍需单独验证真实收发。`)) return;
      actionTarget.disabled = true;
      actionTarget.textContent = "重新检查中…";
      try {
        const inspected = await api("/api/executors/inspect-path", {
          method: "POST",
          body: JSON.stringify({ inputPath, adapterHint: adapter })
        });
        const connected = await api("/api/executors/connect", {
          method: "POST",
          body: JSON.stringify({ scanToken: inspected.candidate.scanToken, adapter, confirmed: true })
        });
        app.state = connected.state;
        app.executors = connected.executors;
        const pathKey = String(inspected.candidate.executable || inputPath).toLowerCase();
        app.executorScanResults = app.executorScanResults.map((item) => ({
          ...item,
          alreadyRegistered: item.suggestedAdapter === adapter ? String(item.executable || "").toLowerCase() === pathKey : item.alreadyRegistered,
          alreadyConnected: item.suggestedAdapter === adapter ? String(item.executable || "").toLowerCase() === pathKey : item.alreadyConnected,
          alternatives: (item.alternatives || []).map((alternative) => ({
            ...alternative,
            alreadyRegistered: alternative.suggestedAdapter === adapter ? String(alternative.executable || "").toLowerCase() === pathKey : alternative.alreadyRegistered,
            alreadyConnected: alternative.suggestedAdapter === adapter ? String(alternative.executable || "").toLowerCase() === pathKey : alternative.alreadyConnected
          }))
        }));
        showToast(`${typeLabel} 程序路径已登记，完成真实收发验证后才能参会`);
      } catch (error) {
        showToast(error.message);
      }
      render();
      return;
    }
    if (action === "confirm-executor") {
      const scanToken = actionTarget.dataset.scanToken;
      const resultItem = executorCandidateByToken(scanToken);
      const typeSelect = elements.contentView.querySelector(`[data-executor-type-for="${CSS.escape(scanToken)}"]`);
      const typeInput = elements.contentView.querySelector(`[data-executor-type-input-for="${CSS.escape(scanToken)}"]`);
      const enteredType = String(typeInput?.value || "").trim();
      if (typeInput && !enteredType) return showToast("请填写执行器类型，或重新检测入口使用自动识别结果");
      const matchedType = app.executorSupportedTypes.find((item) => [item.value, item.label].some((value) => String(value).toLowerCase() === enteredType.toLowerCase()));
      const adapter = matchedType?.value || typeSelect?.value || enteredType || resultItem?.suggestedAdapter;
      const typeLabel = matchedType?.label || app.executorSupportedTypes.find((item) => item.value === adapter)?.label || adapter;
      if (!resultItem || !window.confirm(`确认把这个程序登记为 ${typeLabel} 的启动入口吗？\n\n${resultItem.executable}\n\n${resultItem.launchArgs?.length ? "快捷方式参数 " + JSON.stringify(resultItem.launchArgs) + "\n\n" : ""}确认后将启动这个程序检查版本，请先核对路径和来源。通过后保存登记信息，仍需单独验证真实收发。`)) return;
      actionTarget.disabled = true;
      try {
        let effectiveScanToken = scanToken;
        const isManualCandidate = app.manualExecutorCandidate?.scanToken === scanToken;
        if (!isManualCandidate && enteredType && adapter !== resultItem.suggestedAdapter) {
          const inspected = await api("/api/executors/inspect-path", {
            method: "POST",
            body: JSON.stringify({ inputPath: resultItem.shortcutPath || resultItem.executable, adapterHint: adapter })
          });
          effectiveScanToken = inspected.candidate.scanToken;
        }
        const connected = await api("/api/executors/connect", {
          method: "POST",
          body: JSON.stringify({ scanToken: effectiveScanToken, adapter, confirmed: true })
        });
        app.state = connected.state;
        app.executors = connected.executors;
        app.executorScanResults = app.executorScanResults.map((item) => ({
          ...item,
          alreadyRegistered: item.scanToken === scanToken || item.alreadyRegistered,
          alreadyConnected: item.scanToken === scanToken || item.alreadyConnected,
          alternatives: (item.alternatives || []).map((alternative) => ({
            ...alternative,
            alreadyRegistered: alternative.scanToken === scanToken || alternative.alreadyRegistered,
            alreadyConnected: alternative.scanToken === scanToken || alternative.alreadyConnected
          }))
        }));
        if (app.manualExecutorCandidate?.scanToken === scanToken) {
          app.manualExecutorCandidate = null;
          app.manualExecutorPath = "";
        }
        delete app.executorTypeOverrides[scanToken];
        showToast(`${typeLabel} 程序已登记，请验证真实收发`);
        requestAnimationFrame(() => document.querySelector(`[data-action="live-check-executor"][data-adapter="${CSS.escape(adapter)}"]`)?.focus());
      } catch (error) {
        showToast(error.message);
      }
      render();
      return;
    }
    if (action === "live-check-executor") {
      const adapter = actionTarget.dataset.adapter;
      const typeLabel = app.executorSupportedTypes.find((item) => item.value === adapter)?.label
        || (adapter === "claude-code" ? "Claude Code" : adapter);
      if (!window.confirm(`将向本机 ${typeLabel} 发送一条只要求回复随机校验码的真实消息。\n\n这只能证明该程序此刻能够接收并返回消息，不证明它的名称、特长、工具或账号身份。可能产生少量本地算力或 API 费用。\n\n是否开始真实收发验证？`)) return;
      actionTarget.disabled = true;
      actionTarget.textContent = "正在真实自检…";
      const pending = app.pendingSelection;
      try {
        const checked = await api(`/api/executors/${adapter}/live-check`, {
          method: "POST",
          body: JSON.stringify({ confirmed: true })
        });
        app.state = checked.state;
        app.executors = checked.executors;
        if (pending && pending === app.pendingSelection && app.activeSection === "tools"
          && pending.projectId === currentProject()?.id && executorConnection(agentById(pending.id)).available) {
          addToTable(pending.id);
          app.returnProjectId = null;
          app.pendingSelection = null;
          app.activeSection = "assemble";
        }
        showToast(`${typeLabel} 已通过本次真实收发验证`);
      } catch (error) {
        showToast(error.message);
      }
      render();
      return;
    }
    if (action === "disconnect-executor") {
      const adapter = actionTarget.dataset.adapter;
      if (!window.confirm("删除登记后，同类型员工将不能参加真实会议。确定删除这个程序路径和验证记录吗？")) return;
      try {
        const disconnected = await api(`/api/executors/${adapter}`, { method: "DELETE" });
        app.state = disconnected.state;
        app.executors = disconnected.executors;
        app.executorScanResults = [];
        showToast("程序登记与验证记录已删除，可随时重新扫描");
      } catch (error) {
        showToast(error.message);
      }
      render();
      return;
    }
    if (action === "open-tools") {
      return navigate("tools", { adapter: actionTarget.dataset.adapter });
    }
    if (action === "new-task") return openNewTaskDialog();
    if (action === "choose-members") {
      if (!canAssemble(currentProject())) return showToast("请先结束当前轮次，再调整成员。");
      return enterAssembly(currentProject());
    }
    if (action === "create-group") {
      if (app.busy || app.selectedAgents.size === 0) return;
      if (currentProject().candidateProposal && !window.confirm("确认新名单后，本次会议将重新开始讨论，当前候选方案及相关表决会清空。继续吗？")) return;
      app.busy = true;
      render();
      try {
        const project = currentProject();
        app.state = await api(`/api/projects/${project.id}/assemble`, {
          method: "POST",
          body: JSON.stringify({ agentIds: [...app.selectedAgents], chairId: app.chairId, seatOrder: app.seats })
        });
        saveSeating(project, null);
        app.activeSection = "meeting";
        app.activeTab = "discussion";
        showToast("参会名单已确认，等待你开始会议");
      } catch (error) {
        showToast(error.message);
      } finally {
        app.busy = false;
        render();
      }
      return;
    }
    if (action === "run-real-agent") {
      if (app.busy) return;
      const agentId = actionTarget.dataset.agentId;
      const agent = app.state.agents.find((item) => item.id === agentId);
      if (!agent) return showToast("没有找到这名员工");
      const confirmed = window.confirm(`将允许“${agent.name}”调用一次本机 Codex 并在圆桌会议中发言。\n\n本轮使用只读沙箱，不修改项目文件，也不执行外部写操作；会消耗一次模型额度。当前网络首次响应可能需要约两分钟。\n\n会长是否允许继续？`);
      if (!confirmed) return;
      app.busy = true;
      app.executorBusy = agent.id;
      render();
      try {
        const project = currentProject();
        app.state = await api(`/api/projects/${project.id}/execute`, {
          method: "POST",
          body: JSON.stringify({ agentId: agent.id, authorized: true })
        });
        showToast(`${agent.name} 已通过真实 Codex 发言`);
      } catch (error) {
        showToast(error.message);
      } finally {
        app.busy = false;
        app.executorBusy = null;
        render();
      }
      return;
    }
    if (["quick-start", "quick-stop", "meeting-start", "meeting-round", "meeting-end", "vote", "staffing", "report", "implementation-start", "implementation-stop"].includes(action)) return performProjectAction(action);
    if (action === "add-agent") return openEmployeeDialog();
  }
  const tabTarget = event.target.closest("[data-tab-target]");
  if (tabTarget) {
    app.activeTab = tabTarget.dataset.tabTarget;
    return render();
  }
  const decisionTarget = event.target.closest("[data-decision]");
  if (decisionTarget) {
    const project = currentProject();
    const feedback = document.querySelector("#approval-feedback")?.value || "";
    try {
      app.state = await api(`/api/projects/${project.id}/decision`, {
        method: "POST",
        body: JSON.stringify({ decision: decisionTarget.dataset.decision, feedback })
      });
      app.feedbackDrafts.delete(feedbackKey(project, "approval-feedback"));
      if (project.id !== currentProject()?.id) return render();
      app.activeTab = decisionTarget.dataset.decision === "approve" ? "charter" : "discussion";
      showToast(decisionTarget.dataset.decision === "approve" ? "会长批准已记录；请前往成果中心单独开始实施" : "决议已退回重新讨论");
      render();
    } catch (error) {
      showToast(error.message);
    }
  }
  const acceptanceTarget = event.target.closest("[data-acceptance]");
  if (acceptanceTarget) {
    const project = currentProject();
    const feedback = document.querySelector("#acceptance-feedback")?.value.trim() || "";
    if (acceptanceTarget.dataset.acceptance === "revise" && !feedback) return showToast("请先写下需要修订的具体内容");
    if (acceptanceTarget.dataset.acceptance === "accept" && !window.confirm("确认已经打开成果文件并核对成功标准，正式验收通过吗？")) return;
    try {
      app.state = await api(`/api/projects/${project.id}/acceptance`, {
        method: "POST",
        body: JSON.stringify({ decision: acceptanceTarget.dataset.acceptance, feedback, runId: project.implementation.runId })
      });
      app.feedbackDrafts.delete(feedbackKey(project, "acceptance-feedback"));
      if (project.id !== currentProject()?.id) return render();
      app.activeTab = "results";
      showToast(acceptanceTarget.dataset.acceptance === "accept" ? "成果已由会长验收通过" : "修订要求已记录，可以重新实施");
      render();
    } catch (error) {
      showToast(error.message);
    }
  }
});

elements.contentView.addEventListener("change", (event) => {
  if (event.target.id === "chair-select") {
    app.chairId = event.target.value;
    drawSeats();
  }
});

function feedbackKey(project, field) {
  const revision = field === "acceptance-feedback" ? project.implementation?.runId : project.executionPlan?.createdAt;
  return [project.id, field, revision].join("/");
}

elements.contentView.addEventListener("input", (event) => {
  if (["approval-feedback","acceptance-feedback"].includes(event.target.id)) {
    app.feedbackDrafts.set(feedbackKey(currentProject(), event.target.id), event.target.value);
    return;
  }
  if (event.target.id === "staff-search") {
    const query = event.target.value.toLowerCase().trim();
    let found = false;
    for (const card of elements.contentView.querySelectorAll(".directory-card")) {
      card.hidden = !staffSearch(agentById(card.dataset.agentId)).includes(query);
      if (!card.hidden) found = true;
    }
    document.querySelector("#staff-empty").hidden = found;
    return;
  }
  if (event.target.id === "member-search") {
    app.memberQuery = event.target.value;
    return drawMembers();
  }
  if (event.target.id === "task-search") {
    app.search = event.target.value;
    return drawTaskList();
  }
  const typeToken = event.target.dataset.executorTypeInputFor;
  if (typeToken) {
    app.executorTypeOverrides[typeToken] = event.target.value;
    return;
  }
  if (event.target.id !== "manual-executor-path") return;
  const nextPath = event.target.value;
  if (nextPath !== app.manualExecutorPath) app.manualExecutorCandidate = null;
  app.manualExecutorPath = nextPath;
});

document.querySelectorAll(".room-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    app.activeTab = tab.dataset.tab;
    render();
  });
});

function navigate(section, { adapter = "", pending = null } = {}) {
  if (!app.state || app.busy) return;
  app.pendingSelection = pending;
  if (section === "tools") {
    if (adapter !== app.manualExecutorAdapter) app.manualExecutorCandidate = null;
    app.manualExecutorAdapter = adapter;
  }
  app.fromDirectory = section === "tools" && app.activeSection === "employees";
  if (["employees", "tools"].includes(section)) {
    if (["assemble", "meeting"].includes(app.activeSection)) {
      app.returnProjectId = currentProject()?.id;
      app.returnToMeeting = app.activeSection === "meeting";
    }
  } else {
    app.returnProjectId = null;
    app.search = "";
  }
  app.activeSection = section;
  render();
}

document.addEventListener("click", event => {
  const item = event.target.closest("button[data-section]");
  if (item) navigate(item.dataset.section);
});

function switchProject(id, tab) {
  const project = app.state.projects.find(p => p.id === id);
  if (!project) return;
  if (project.phase === "briefing" || (app.seating.has(id) && canAssemble(project))) return enterAssembly(project);
  app.state.activeProjectId = id;
  app.viewProjectId = null;
  app.returnProjectId = null;
  app.activeSection = "meeting";
  app.activeTab = tab || (project.phase === "execution" ? "results" : ["chair_review","voting","staffing"].includes(project.phase) ? "charter" : "discussion");
  render();
}

document.querySelector("#project-info-button").addEventListener("click", () => saveMinutes(currentProject(), app.state.agents));
document.querySelector("#quote-brief").addEventListener("click", () => {
  const field = elements.messageInput;
  field.setRangeText("「" + currentProject().brief + "」\n", field.selectionStart, field.selectionEnd, "end");
  field.dispatchEvent(new Event("input"));
  field.focus();
});

elements.messageForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const content = elements.messageInput.value.trim();
  if (elements.messageForm.dataset.sending) return;
  if (!content) return;
  const project = currentProject();
  try {
    elements.messageForm.dataset.sending = "true";
    app.state = await api(`/api/projects/${project.id}/message`, {
      method: "POST",
      body: JSON.stringify({ content })
    });
    if (app.messageDrafts.get(project.id)?.trim() === content) app.messageDrafts.delete(project.id);
    if (currentProject()?.id === project.id && elements.messageInput.value.trim() === content) {
      elements.messageInput.value = "";
      elements.messageInput.style.height = "auto";
    }
    render();
  } catch (error) {
    showToast(error.message);
  } finally {
    delete elements.messageForm.dataset.sending;
  }
});

elements.messageInput.addEventListener("input", () => {
  app.messageDrafts.set(currentProject()?.id, elements.messageInput.value);
  elements.messageInput.style.height = "auto";
  elements.messageInput.style.height = `${Math.min(elements.messageInput.scrollHeight, 100)}px`;
});

elements.messageInput.addEventListener("keydown", (event) => {
  if (!event.isComposing && event.keyCode !== 229 && event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    elements.messageForm.requestSubmit();
  }
});

document.querySelector("#new-task-button").addEventListener("click", openNewTaskDialog);
document.querySelector("#new-task-form").addEventListener("change", (event) => {
  if (event.target.name === "collaborationMode") updateTaskModeNote();
});
document.querySelector("#invite-agent-button").addEventListener("click", () => enterAssembly(currentProject()));

function chooseMethod(method) {
  elements.agentDialog.dataset.method = method;
  document.querySelectorAll(".import-methods button").forEach(b => b.setAttribute("aria-pressed", b.dataset.method === method));
  updateProfileStatus();
}

function updateProfileStatus() {
  const type = document.querySelector("#profile-form select").value;
  document.querySelector("#profile-status").textContent = executorStatusForSource(type)?.available
    ? `${provider(type)} 已验证。添加后可在会议中选用。`
    : `只保存员工资料。参会前需在「接入设置」验证 ${provider(type)}。`;
}

function openEmployeeDialog() {
  chooseMethod("create");
  elements.agentDialog.showModal();
}

document.querySelectorAll(".import-methods button").forEach(b => b.addEventListener("click", () => chooseMethod(b.dataset.method)));
document.querySelector("#profile-form select").addEventListener("change", updateProfileStatus);
document.querySelector("#profile-form").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector("button[type=submit]");
  if (submit.disabled) return;
  const { sourceType, name, instructions } = Object.fromEntries(new FormData(form));
  if (!name.trim() || !instructions.trim()) return showToast("请填写员工姓名和职责。");
  submit.disabled = true;
  try {
    const previousIds = new Set(app.state.agents.map(a => a.id));
    const next = await api("/api/agents/import", {
      method: "POST", body: JSON.stringify({ sourceType, profile: { name, instructions } })
    });
    const created = adoptImportedAgent(previousIds, next);
    form.reset();
    elements.agentDialog.close();
    render();
    showToast(`${created?.name || name} 已加入全部员工`);
  } catch (error) {
    showToast(error.message);
  } finally {
    submit.disabled = false;
  }
});

elements.deleteProjectButton.addEventListener("click", async () => {
  const project = currentProject();
  if (!project) return;
  const confirmed = window.confirm(`确定删除任务“${project.title}”吗？\n\n圆桌会议、投票和阶段记录都会删除，员工名册会保留。`);
  if (!confirmed) return;
  elements.deleteProjectButton.disabled = true;
  try {
    app.state = await api(`/api/projects/${project.id}`, { method: "DELETE" });
    saveSeating(project, null);
    app.activeSection = "tasks";
    app.search = "";
    app.activeTab = "discussion";
    app.selectedAgents = new Set();
    showToast(`任务“${project.title}”已删除`);
    render();
  } catch (error) {
    showToast(error.message);
  } finally {
    elements.deleteProjectButton.disabled = false;
  }
});
document.querySelectorAll("[data-close-dialog]").forEach((button) => {
  button.addEventListener("click", () => button.closest("dialog").close());
});

document.querySelector("#scan-codex-button").addEventListener("click", async () => {
  const button = document.querySelector("#scan-codex-button");
  const rootInput = document.querySelector("#agent-scan-roots");
  const roots = parseScanRoots(rootInput.value);
  localStorage.setItem("agent-roundtable-scan-roots", JSON.stringify(roots));
  button.disabled = true;
  button.querySelector("b").textContent = "查找中";
  try {
    const [result, executorResult] = await Promise.all([
      api("/api/agents/scan", { method: "POST", body: JSON.stringify({ roots }) }),
      api("/api/executors/scan", { method: "POST", body: JSON.stringify({ mode: "deep" }) })
    ]);
    app.scanResults = result.agents || [];
    app.scanReport = result;
    app.executorScanResults = executorResult.results || [];
    app.executorSupportedTypes = executorResult.supportedTypes || [];
    app.executorScanReport = executorResult.report || null;
    renderScanResults();
  } catch (error) {
    showToast(error.message);
  } finally {
    button.disabled = false;
    button.querySelector("b").textContent = "开始查找";
  }
});

document.querySelector("#scan-results").addEventListener("click", async (event) => {
  const target = event.target.closest("[data-import-scan-index]");
  if (!target || target.disabled) return;
  const candidate = app.scanResults[Number(target.dataset.importScanIndex)];
  if (!candidate) return;
  const shouldImport = !candidate.alreadyImported;
  if (!shouldImport) return;
  if (!window.confirm(`把“${candidate.name || candidate.fileName}”添加到员工名册吗？\n\n只会保存配置快照，不会启动程序或授予权限。`)) return;
  target.disabled = true;
  target.textContent = "添加中";
  const previousIds = new Set(app.state.agents.map((agent) => agent.id));
  try {
    const nextState = await api("/api/agents/import", {
      method: "POST",
      body: JSON.stringify({ scanToken: candidate.scanToken })
    });
    const created = adoptImportedAgent(previousIds, nextState);
    elements.agentDialog.close();
    showToast(`${created?.name || candidate.name || "员工"}已添加到名册`);
    render();
  } catch (error) {
    target.disabled = false;
    target.textContent = "添加到名册";
    showToast(error.message);
  }
});

const agentSourceLabels = {
  generic: "通用配置（类型未确定）",
  codex: "Codex Agent",
  "claude-code": "Claude Code Agent",
  openclaw: "OpenClaw Agent",
  hermes: "Hermes Agent"
};

function detectAgentSource(fileName, content) {
  const extension = String(fileName || "").split(".").pop()?.toLowerCase();
  const clue = `${fileName || ""}\n${String(content || "").slice(0, 12_000)}`.toLowerCase();
  if (extension === "toml") return { sourceType: "codex", evidence: "根据 .toml 文件格式识别" };
  if (/openclaw|open_claw/.test(clue)) return { sourceType: "openclaw", evidence: "配置内容中发现 OpenClaw 标识" };
  if (/hermes[\s_-]*(agent)?/.test(clue)) return { sourceType: "hermes", evidence: "配置内容中发现 Hermes 标识" };
  if (/claude[\s_-]*code/.test(clue)) return { sourceType: "claude-code", evidence: "配置内容中发现 Claude Code 标识" };
  return { sourceType: "generic", evidence: "未发现足以确认具体类型的标识" };
}

function updateManualAgentImportState(note = "") {
  const content = document.querySelector("#agent-config-content").value.trim();
  const fileName = document.querySelector("#agent-file-name-input").value.trim();
  const sourceType = document.querySelector("#agent-source-type").value || "generic";
  const status = document.querySelector("#agent-file-status");
  const submit = document.querySelector("#agent-import-submit");
  const ready = Boolean(content);
  submit.disabled = !ready;
  submit.textContent = ready ? "添加到员工名册" : "请先选择文件";
  status.className = `manual-file-status ${ready ? sourceType === "generic" ? "needs-review" : "ready" : ""}`;
  status.textContent = ready
    ? `${fileName || "粘贴的配置"} · ${agentSourceLabels[sourceType] || sourceType}${note ? ` · ${note}` : ""}`
    : "尚未选择文件";
}

function resetManualAgentImport(formElement) {
  formElement.reset();
  document.querySelector("#agent-source-type").value = "generic";
  document.querySelector("#agent-file-name-input").value = "";
  document.querySelector("#agent-file-name").textContent = "选择后会自动识别类型，不需要提前判断";
  updateManualAgentImportState();
}

document.querySelector("#agent-config-file").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) {
    document.querySelector("#agent-file-name-input").value = "";
    document.querySelector("#agent-config-content").value = "";
    document.querySelector("#agent-file-name").textContent = "选择后会自动识别类型，不需要提前判断";
    updateManualAgentImportState();
    return;
  }
  if (file.size > 500_000) {
    showToast("Agent 配置不能超过 500KB");
    event.target.value = "";
    document.querySelector("#agent-file-name-input").value = "";
    document.querySelector("#agent-config-content").value = "";
    updateManualAgentImportState();
    return;
  }
  const content = await file.text();
  document.querySelector("#agent-config-content").value = content;
  document.querySelector("#agent-file-name-input").value = file.name;
  document.querySelector("#agent-file-name").textContent = `${file.name} · ${Math.max(1, Math.round(file.size / 1024))}KB · 已读取`;
  const sourceSelect = document.querySelector("#agent-source-type");
  const detected = detectAgentSource(file.name, content);
  sourceSelect.value = detected.sourceType;
  updateManualAgentImportState(detected.evidence);
});

document.querySelector("#agent-source-type").addEventListener("change", (event) => {
  updateManualAgentImportState(`由你手动选择为 ${agentSourceLabels[event.target.value] || event.target.value}`);
});

document.querySelector("#agent-config-content").addEventListener("input", (event) => {
  const fileName = document.querySelector("#agent-file-name-input").value;
  if (!fileName) {
    const detected = detectAgentSource("agent.md", event.target.value);
    document.querySelector("#agent-source-type").value = detected.sourceType;
    updateManualAgentImportState(detected.evidence);
    return;
  }
  updateManualAgentImportState();
});

document.querySelector("#new-task-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const formElement = event.currentTarget;
  const submit = formElement.querySelector('[type="submit"]');
  if (submit.disabled) return;
  submit.disabled = true;
  const form = new FormData(formElement);
  const payload = {
    title: form.get("title"),
    brief: form.get("brief"),
    deliverable: form.get("deliverable"),
    collaborationMode: form.get("collaborationMode") === "fast" ? "fast" : "formal",
    successCriteria: String(form.get("successCriteria") || "").split(/[；;\n]/).map((item) => item.trim()).filter(Boolean),
    constraints: String(form.get("constraints") || "").split(/[，,；;\n]/).map((item) => item.trim()).filter(Boolean)
  };
  try {
    app.state = await api("/api/projects", { method: "POST", body: JSON.stringify(payload) });
    app.viewProjectId = null;
    elements.newTaskDialog.close();
    formElement.reset();
    document.querySelector("#task-details").open = false;
    updateTaskModeNote();
    enterAssembly(app.state.projects.find(p => p.id === app.state.activeProjectId));
  } catch (error) {
    showToast(error.message);
  } finally {
    submit.disabled = false;
  }
});

document.querySelector("#agent-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const formElement = event.currentTarget;
  const form = new FormData(formElement);
  const payload = Object.fromEntries(form.entries());
  const submit = document.querySelector("#agent-import-submit");
  if (!String(payload.content || "").trim()) return;
  submit.disabled = true;
  submit.textContent = "正在添加";
  try {
    const previousIds = new Set(app.state.agents.map((agent) => agent.id));
    const nextState = await api("/api/agents/import", { method: "POST", body: JSON.stringify(payload) });
    const created = adoptImportedAgent(previousIds, nextState);
    elements.agentDialog.close();
    resetManualAgentImport(formElement);
    showToast(`${created?.name || "员工"}已添加到名册`);
    render();
  } catch (error) {
    showToast(error.message);
    updateManualAgentImportState();
  }
});

async function init() {
  try {
    try {
      const savedRoots = JSON.parse(localStorage.getItem("agent-roundtable-scan-roots") || "[]");
      document.querySelector("#agent-scan-roots").value = Array.isArray(savedRoots) ? savedRoots.join("；") : "";
    } catch {}
    try {
      const [state, executorPayload] = await Promise.all([
        api("/api/agents/auto-sync", { method: "POST", body: "{}" }),
        api("/api/executors")
      ]);
      app.state = state;
      adoptExecutorPayload(executorPayload, { forceInventory: true });
    } catch {
      app.state = await api("/api/state");
      try { adoptExecutorPayload(await api("/api/executors"), { forceInventory: true }); } catch {}
    }
    if (!app.state.activeProjectId && app.state.projects[0]) app.state.activeProjectId = app.state.projects[0].id;
    render();
  } catch (error) {
    elements.contentView.innerHTML = `<div class="empty-card">无法连接本地服务：${escapeHtml(error.message)}</div>`;
  }
}

init();
