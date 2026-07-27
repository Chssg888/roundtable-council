import assert from "node:assert/strict";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import crypto from "node:crypto";

const root = path.resolve(import.meta.dirname, "..");
const node = process.execPath;
const port = 4193;
const runRoot = path.join(root, "tests", "tmp", crypto.randomUUID());
const statePath = path.join(runRoot, "state.json");
await mkdir(runRoot, { recursive: true });

const agents = [
  ["agent-alpha", "Agent Alpha", 100],
  ["agent-beta", "Agent Beta", 90],
  ["agent-gamma", "Agent Gamma", 80],
  ["agent-delta", "Agent Delta", 70],
  ["agent-epsilon", "Agent Epsilon", 60]
].map(([id, name]) => ({
  id, name, shortName: name, initials: name.slice(-1), color: "#267d6c",
  strengths: ["测试能力"], tools: ["只读"], reputation: null, availability: "缺少执行器",
  imported: true, sourceType: "codex", adapter: "codex",
  configRef: { checksum: id }, capabilityManifest: null
}));

await writeFile(statePath, `${JSON.stringify({ version: 3, activeProjectId: null, agents, projects: [] }, null, 2)}\n`, "utf8");
const server = spawn(node, [path.join(root, "server.mjs")], {
  cwd: root,
  env: {
    ...process.env,
    PORT: String(port),
    STATE_PATH: statePath,
    CODEX_EXECUTABLE: path.join(root, "tests", "fake-codex.mjs"),
    FAKE_LOG_PATH: path.join(runRoot, "prompts.log"),
    FAKE_DELAY_MS: "120"
  },
  windowsHide: true,
  stdio: ["ignore", "pipe", "pipe"]
});

let logs = "";
server.stdout.on("data", (chunk) => { logs += chunk; });
server.stderr.on("data", (chunk) => { logs += chunk; });

const api = async (pathname, options = {}) => {
  const response = await fetch(`http://127.0.0.1:${port}${pathname}`, {
    headers: { "Content-Type": "application/json" },
    ...options
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(`${response.status}: ${payload.error}`);
  return payload;
};

const waitFor = async (check, timeoutMs = 15_000) => {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const state = await api("/api/state");
      const value = check(state);
      if (value) return state;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  throw new Error(`等待超时\n${logs}`);
};

try {
  await waitFor((state) => Array.isArray(state.projects));
  const initialExecutors = await api("/api/executors");
  assert.equal(initialExecutors.codex.registered, true);
  assert.equal(initialExecutors.codex.available, false, "环境变量路径也必须经过真实收发验证");
  const verifiedExecutors = await api("/api/executors/codex/live-check", {
    method: "POST",
    body: JSON.stringify({ confirmed: true })
  });
  assert.equal(verifiedExecutors.executors.codex.available, true);
  let state = await api("/api/projects", {
    method: "POST",
    body: JSON.stringify({
      title: "真实会议集成测试",
      brief: "形成稳定且可回退的交付方案",
      deliverable: "验证报告",
      successCriteria: ["最小闭环通过验收", "回滚演练成功"]
    })
  });
  const projectId = state.activeProjectId;
  state = await api(`/api/projects/${projectId}/assemble`, {
    method: "POST",
    body: JSON.stringify({ agentIds: agents.map((agent) => agent.id) })
  });
  assert.equal(state.projects[0].meetingSession.status, "ready");
  assert.equal(state.projects[0].messages.filter((item) => !["human", "system"].includes(item.sender)).length, 0, "建房时不应模拟成员发言");

  await api(`/api/projects/${projectId}/meeting-start`, { method: "POST", body: JSON.stringify({ authorized: true }) });
  state = await waitFor((next) => next.projects.find((item) => item.id === projectId)?.meetingSession?.status === "active");
  let project = state.projects.find((item) => item.id === projectId);
  const positions = project.messages.filter((item) => item.kind === "position");
  const registrations = project.messages.filter((item) => item.kind === "objection_registration");
  const rebuttals = project.messages.filter((item) => item.kind === "rebuttal");
  assert.equal(positions.length, 5);
  assert.equal(new Set(positions.map((item) => item.parallelGroupId)).size, 1);
  assert.equal(registrations.length, 5);
  assert.deepEqual(project.meetingSession.rebuttalQueue.map((item) => item.agentId), ["agent-beta", "agent-gamma"]);
  assert.equal(rebuttals.length, 2);
  assert.match(rebuttals[1].content, /已参考第一反驳/);
  assert.equal(project.meetingSession.usage.invocations, 13);
  assert.equal(project.candidateProposal.title, "分阶段验证与可回退实施方案");
  assert.deepEqual(project.successCriteria, ["最小闭环通过验收", "回滚演练成功"]);
  assert.deepEqual(project.candidateProposal.facts, ["会长要求形成稳定且可回退的交付方案（来源：会长任务原文）"]);
  assert.ok(project.candidateProposal.verificationSteps.length >= 2);
  assert.ok(project.candidateProposal.failureConditions.length >= 1);
  const promptLog = await readFile(path.join(runRoot, "prompts.log"), "utf8");
  assert.match(promptLog, /成功标准：最小闭环通过验收；回滚演练成功/);
  assert.match(promptLog, /每条都必须在末尾标注“（来源：会长任务原文）”/);
  assert.ok(project.messages.filter((item) => !["human", "system"].includes(item.sender)).every((item) => item.real === true), "所有成员消息都必须来自真实执行器");

  await api(`/api/projects/${projectId}/meeting-end`, { method: "POST", body: JSON.stringify({ authorized: true }) });
  await api(`/api/projects/${projectId}/vote`, { method: "POST", body: "{}" });
  state = await waitFor((next) => {
    const current = next.projects.find((item) => item.id === projectId);
    return current?.proposalVote?.status === "passed"
      && current?.executionPlan?.status === "submitted-to-chair"
      && current?.phase === "chair_review";
  });
  project = state.projects.find((item) => item.id === projectId);
  assert.equal(project.proposalVote.yesVotes, 5);
  assert.equal(project.proposalVote.requiredYes, 5);
  assert.ok(project.proposalVote.votes.every((item) => item.choice === "approve"));
  assert.deepEqual(project.proposalVote.failureConditions, project.candidateProposal.failureConditions);

  assert.equal(project.executionPlan.mode, "collaboration");
  assert.equal(project.executionPlan.modeVotes.length, 5);
  assert.ok(project.executionPlan.executors.length >= 2);
  assert.ok(project.executionPlan.submittedAt, "超过八成后应自动组队并上报会长");
  assert.ok(project.history.some((item) => item.label === "自动上报会长"));

  state = await api("/api/projects", {
    method: "POST",
    body: JSON.stringify({ title: "八成边界测试", brief: "验证恰好百分之八十不能通过" })
  });
  const thresholdProjectId = state.activeProjectId;
  await api(`/api/projects/${thresholdProjectId}/assemble`, { method: "POST", body: JSON.stringify({ agentIds: agents.map((agent) => agent.id) }) });
  await api(`/api/projects/${thresholdProjectId}/meeting-start`, { method: "POST", body: JSON.stringify({ authorized: true }) });
  await waitFor((next) => next.projects.find((item) => item.id === thresholdProjectId)?.meetingSession?.status === "active");
  await api(`/api/projects/${thresholdProjectId}/meeting-end`, { method: "POST", body: JSON.stringify({ authorized: true }) });
  await api(`/api/projects/${thresholdProjectId}/vote`, { method: "POST", body: "{}" });
  state = await waitFor((next) => next.projects.find((item) => item.id === thresholdProjectId)?.proposalVote?.status === "rejected");
  project = state.projects.find((item) => item.id === thresholdProjectId);
  assert.equal(project.proposalVote.yesVotes, 4);
  assert.equal(project.proposalVote.totalVotes, 5);
  assert.equal(project.proposalVote.approvalPercent, 80);
  assert.equal(project.proposalVote.passed, false);

  state = await api("/api/projects", {
    method: "POST",
    body: JSON.stringify({ title: "中止边界测试", brief: "验证会长能立即停止模型调用" })
  });
  const stopProjectId = state.activeProjectId;
  await api(`/api/projects/${stopProjectId}/assemble`, { method: "POST", body: JSON.stringify({ agentIds: agents.map((agent) => agent.id) }) });
  await api(`/api/projects/${stopProjectId}/meeting-start`, { method: "POST", body: JSON.stringify({ authorized: true }) });
  await api(`/api/projects/${stopProjectId}/meeting-end`, { method: "POST", body: JSON.stringify({ authorized: true }) });
  await new Promise((resolve) => setTimeout(resolve, 600));
  state = await api("/api/state");
  project = state.projects.find((item) => item.id === stopProjectId);
  assert.equal(project.meetingSession.status, "ended");
  assert.equal(project.messages.filter((item) => !["human", "system"].includes(item.sender)).length, 0, "会长中止后不应继续写入成员发言");

  console.log("PASS real meeting integration");
} finally {
  server.kill();
  await readFile(statePath, "utf8").catch(() => "");
}
