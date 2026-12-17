// Export the visible business record only. Never serialize runtime configuration or prompts.
export function meetingMinutes(project, agents) {
  const names = new Map(agents.map(a => [a.id, a.name]));
  const name = id => id === "human" ? "会长" : (names.get(id) || "未知成员");
  const clean = value => String(value ?? "").replace(/\s+/g, " ").trim()
    .replace(/([\\\x60*_[\]<>#!|])/g, "\\$1");
  const lines = [];
  const heading = text => lines.push("", "## " + text, "");
  const list = items => (items || []).forEach(item => lines.push("- " + clean(item)));
  const date = value => value ? new Date(value).toLocaleString("zh-CN", { hour12: false }) : "时间未记录";
  const fast = project.collaborationMode === "fast";
  const proposal = project.candidateProposal || project.proposalVote;
  const vote = project.proposalVote;
  const plan = project.executionPlan;
  const delivery = project.implementation;
  lines.push("# " + clean(project.title) + " · 会议纪要", "",
    (fast ? "快速协作" : "正式圆桌") + " · 导出于 " + date(Date.now()), "");
  list(["任务目标　" + project.brief, "期望交付　" + (project.deliverable || "待定"),
    "参会成员　" + ((project.participants || []).map(name).join("、") || "尚未选定")]);
  for (const [key, title] of [["successCriteria", "成功标准"], ["constraints", "限制条件"]]) {
    if (project[key]?.length) { heading(title); list(project[key]); }
  }
  if (proposal) {
    heading("候选方案");
    lines.push("### " + clean(proposal.title), "", clean(proposal.summary));
    for (const [key, title] of [["steps", "实施步骤"], ["facts", "事实"], ["assumptions", "假设"],
      ["unknowns", "未知项"], ["verificationSteps", "验证步骤"], ["failureConditions", "失败退出条件"]]) {
      lines.push("", "### " + title, "");
      if (proposal[key]?.length) list(proposal[key]);
      else lines.push("未记录");
    }
  }
  if (!fast && vote) {
    heading("表决记录");
    if (["passed", "rejected"].includes(vote.status)) {
      lines.push("赞成 " + vote.yesVotes + " / " + vote.totalVotes + " 票，须严格超过 80%。" + (vote.passed ? "已通过。" : "未通过。"));
      list((vote.votes || []).map(v => name(v.agentId) + " · " + (v.choice === "approve" ? "赞成" : "反对") + "　" + v.reason));
    } else lines.push("表决尚未完成。");
  }
  if (plan?.executors?.length) {
    heading("实施分工");
    lines.push(plan.status === "chair-approved" ? "会长已批准。" : "尚未获会长批准。");
    list(plan.executors.map(role => [name(role.agentId), role.role, role.owns].filter(Boolean).join(" · ")));
  }
  if (delivery?.artifacts?.length) {
    heading("本次交付");
    lines.push(clean(delivery.summary));
    list(delivery.artifacts.map(a => a.path + " · SHA-256 " + a.checksum));
    if (delivery.checks?.length) {
      heading("成员自报检查项");
      list(delivery.checks.map(c => [c.criterion, ({ passed: "称通过", failed: "称失败" })[c.status] || "未验证", c.evidence].join(" · ")));
    }
    if (delivery.openIssues?.length) { heading("待处理问题"); list(delivery.openIssues); }
    lines.push("", delivery.status === "accepted" ? "会长已验收通过。" : "尚未验收通过。");
  }
  heading("阶段记录");
  list((project.history || []).map(e => [date(e.createdAt), e.label, e.detail].filter(Boolean).join(" · ")));
  heading("会议发言");
  for (const m of project.messages || []) {
    if (m.sender !== "human" && !m.real) continue;
    lines.push("### " + clean(name(m.sender)) + " · " + date(m.createdAt), "");
    for (const line of String(m.content || "").split(/\r?\n/)) lines.push("> " + clean(line));
    lines.push("");
  }
  return lines.join("\n") + "\n";
}

export function saveMinutes(project, agents) {
  const url = URL.createObjectURL(new Blob([meetingMinutes(project, agents)], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = (project.title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 80) || "圆桌会议") + "-会议纪要.md";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
