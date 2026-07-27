import process from "node:process";
import { appendFile } from "node:fs/promises";

if (process.argv.includes("--version")) {
  process.stdout.write("codex-cli 1.0.0\n");
  process.exit(0);
}

let prompt = "";
for await (const chunk of process.stdin) prompt += chunk;
if (process.env.FAKE_LOG_PATH) await appendFile(process.env.FAKE_LOG_PATH, `\n--- PROMPT ---\n${prompt}\n`, "utf8");

const delay = Number(process.env.FAKE_DELAY_MS || 0);
if (delay) await new Promise((resolve) => setTimeout(resolve, delay));

const name = prompt.match(/名册显示名称为「([^」]+)」/)?.[1]
  || prompt.match(/你是圆桌会议中的真实 AI 员工「([^」]+)」/)?.[1]
  || prompt.match(/你是“([^”]+)”/)?.[1]
  || prompt.match(/你是圆桌会议主持人「([^」]+)」/)?.[1]
  || "测试成员";
const rosterIds = [...prompt.matchAll(/（(agent-[^）]+)）：/g)].map((match) => match[1]);

let output;
const liveCheckMarker = prompt.match(/ROUNDTABLE_OK_[a-fA-F0-9]+/)?.[0];
if (liveCheckMarker) {
  output = liveCheckMarker;
} else if (prompt.includes("这是平台受控成果生成")) {
  output = JSON.stringify({
    summary: `${name}已生成可供会长验收的真实文本成果。`,
    artifacts: [{ path: "deliverable.md", content: `# 测试交付\n\n由 ${name} 根据批准方案生成。\n` }],
    checks: [{ criterion: "生成可读取的交付文件", status: "passed", evidence: "本次响应包含 deliverable.md 的完整文本内容" }],
    openIssues: ["未运行外部命令，因此运行环境仍待会长独立验证"]
  });
} else if (prompt.includes("你是快速协作议长")) {
  output = JSON.stringify({
    summary: "议长已综合全部一次建议并完成快速分工。",
    proposal: {
      title: "快速最小交付方案",
      summary: "先生成最小成果，再由会长验收并决定是否扩大。",
      steps: ["生成最小成果", "核对成功标准"],
      facts: ["会长要求形成可交付成果（来源：会长任务原文）"],
      assumptions: ["最小成果足以验证核心方向"],
      unknowns: ["真实运行环境尚未独立验证"],
      verificationSteps: ["由会长打开成果并逐项核对成功标准"],
      failureConditions: ["成果不可读取或关键标准不满足时退回修订"]
    },
    staffing: { mode: rosterIds.length > 1 ? "collaboration" : "single", executorIds: rosterIds.slice(0, Math.max(1, Math.min(2, rosterIds.length))), reason: "由首位成员整合，第二位成员提供专项草案" }
  });
} else if (prompt.includes("这是快速协作模式")) {
  output = `${name}建议先生成最小可验收成果，我愿负责与自身配置方向一致的部分；未实际验证的运行结果必须保留为未知项。`;
} else if (prompt.includes("这是第") && prompt.includes("独立陈述阶段")) {
  output = `${name}的独立观点：先明确成功标准，再用可回退的小步验证保证稳定性。`;
} else if (prompt.includes("决定是否报名进入异议发言队列")) {
  if (!name.includes("Beta") && !name.includes("Gamma")) {
    output = JSON.stringify({ register: false, targetAgentId: "", issue: "当前没有影响可实施性的关键异议" });
  } else {
    output = JSON.stringify({ register: true, targetAgentId: rosterIds[0] || "", issue: `${name}认为验收和回退边界还需要明确` });
  }
} else if (prompt.includes("你已自主报名进入异议队列")) {
  if (name.includes("Beta")) output = "第一反驳：必须先写清失败退出条件和验收证据。";
  else output = prompt.includes("第一反驳")
    ? "已参考第一反驳：我补充数据一致性检查和回滚演练，避免只写条件不验证。"
    : "未看到前序反驳，这是测试失败。";
} else if (prompt.includes("主持人无权判断谁可以提出异议")) {
  output = JSON.stringify({
    summary: "主持人已吸收全部独立想法与报名反驳，形成稳定候选方案。",
    proposal: {
      title: "分阶段验证与可回退实施方案",
      summary: "先统一成功标准，再完成最小验证闭环，并通过回滚演练后逐步扩展。",
      steps: ["定义验收与退出条件", "完成最小闭环", "执行一致性与回滚验证"],
      facts: ["会长要求形成稳定且可回退的交付方案（来源：会长任务原文）"],
      assumptions: ["最小闭环可以代表核心实施路径"],
      unknowns: ["扩大实施范围后的资源消耗尚未验证"],
      verificationSteps: ["按成功标准验收最小闭环", "完成一致性检查和回滚演练"],
      failureConditions: ["任一核心验收项失败时停止扩大范围并回退"]
    }
  });
} else if (prompt.includes("现在进行正式方案表决")) {
  const rejectAtBoundary = prompt.includes("八成边界测试") && name.includes("Epsilon");
  output = JSON.stringify({
    choice: rejectAtBoundary ? "reject" : "approve",
    reason: rejectAtBoundary ? "仍有一个关键稳定性条件没有满足" : "关键风险、验收证据与回退条件都已明确"
  });
} else if (prompt.includes("现在请独立推荐更适合的实施方式")) {
  output = JSON.stringify({ mode: "collaboration", executorIds: rosterIds.slice(0, 2), reason: "需要主责实施与独立验证两种能力" });
} else {
  output = `${name}的真实测试发言`;
}

process.stdout.write(`${JSON.stringify({ type: "thread.started", thread_id: `fake-${name.replace(/\W/g, "-")}` })}\n`);
process.stdout.write(`${JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: output } })}\n`);
process.stdout.write(`${JSON.stringify({ type: "turn.completed", usage: { input_tokens: 10, cached_input_tokens: 2, output_tokens: 5 } })}\n`);
