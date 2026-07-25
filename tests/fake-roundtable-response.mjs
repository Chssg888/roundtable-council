export function fakeRoundtableResponse(prompt, fallbackName = "测试成员") {
  const marker = prompt.match(/ROUNDTABLE_OK_[A-Za-z0-9]+/)?.[0];
  if (marker) return marker;
  const name = prompt.match(/你是圆桌会议中的真实 AI 员工「([^」]+)」/)?.[1]
    || prompt.match(/你是圆桌会议主持人「([^」]+)」/)?.[1]
    || fallbackName;
  const rosterIds = [...prompt.matchAll(/（(agent-[^）]+)）：/g)].map((match) => match[1]);
  if (prompt.includes("独立陈述阶段")) {
    return `${name}的独立观点：先定义验收标准，再用最小闭环验证稳定性。`;
  }
  if (prompt.includes("决定是否报名进入异议发言队列")) {
    return JSON.stringify({ register: false, targetAgentId: "", issue: "当前没有阻断实施的关键异议" });
  }
  if (prompt.includes("你已自主报名进入异议队列")) {
    return "补充反驳：应明确失败退出条件和回滚证据。";
  }
  if (prompt.includes("主持人无权判断谁可以提出异议")) {
    return JSON.stringify({
      summary: "已吸收全部独立意见，形成可验证、可回退的稳定方案。",
      proposal: {
        title: "分阶段验证方案",
        summary: "先建立成功标准，再完成小范围验证与回滚演练。",
        steps: ["定义验收条件", "运行最小闭环", "完成回滚演练"],
        facts: ["会长要求方案可验证并保持稳定（来源：会长任务原文）"],
        assumptions: ["小范围验证能够覆盖核心链路"],
        unknowns: ["扩大范围后的边界负载尚未验证"],
        verificationSteps: ["对照成功标准验收最小闭环", "执行回滚演练并保存结果"],
        failureConditions: ["核心验收失败或无法回滚时停止实施"]
      }
    });
  }
  if (prompt.includes("现在进行正式方案表决")) {
    return JSON.stringify({ choice: "approve", reason: "验收、风险与回退条件均已明确" });
  }
  if (prompt.includes("现在请独立推荐更适合的实施方式")) {
    return JSON.stringify({ mode: "collaboration", executorIds: rosterIds.slice(0, 2), reason: "实施与复核需要不同成员负责" });
  }
  return `${name}的真实测试发言`;
}
