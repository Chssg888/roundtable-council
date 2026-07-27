import assert from "node:assert/strict";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import crypto from "node:crypto";

const root = path.resolve(import.meta.dirname, "..");
const node = process.execPath;
const port = 4201;
const runRoot = path.join(root, "tests", "tmp", crypto.randomUUID());
const statePath = path.join(runRoot, "state.json");
const binDir = path.join(runRoot, "bin");
const employeeDir = path.join(runRoot, "agents");
await mkdir(binDir, { recursive: true });
await mkdir(employeeDir, { recursive: true });
await copyFile(path.join(root, "tests", "fake-codex.mjs"), path.join(binDir, "fake-codex.mjs"));
const quote = (value) => `"${String(value).replaceAll('"', '""')}"`;
await writeFile(path.join(binDir, "codex.cmd"), `@echo off\r\n${quote(node)} "%~dp0fake-codex.mjs" %*\r\n`, "ascii");
await writeFile(path.join(employeeDir, "journey-agent.toml"), [
  'name = "Journey Agent"',
  'description = "负责形成稳定、可验证、可回退的方案"',
  'developer_instructions = "只陈述可验证事实；先提出独立观点，再参与异议、表决和组队。"'
].join("\n"), "utf8");

const server = spawn(node, [path.join(root, "server.mjs")], {
  cwd: root,
  env: {
    ...process.env,
    PORT: String(port),
    STATE_PATH: statePath,
    PATH: binDir,
    DEEP_SCAN_MAX_DIRECTORIES: "500",
    DEEP_SCAN_MAX_DURATION_MS: "2000",
    FAKE_DELAY_MS: "20"
  },
  windowsHide: true,
  stdio: ["ignore", "pipe", "pipe"]
});
let logs = "";
server.stdout.on("data", (chunk) => { logs += chunk; });
server.stderr.on("data", (chunk) => { logs += chunk; });

const request = async (pathname, options = {}) => {
  const response = await fetch(`http://127.0.0.1:${port}${pathname}`, {
    headers: { "Content-Type": "application/json" },
    ...options
  });
  const payload = await response.json();
  return { response, payload };
};
const api = async (pathname, options = {}) => {
  const result = await request(pathname, options);
  if (!result.response.ok) throw new Error(`${result.response.status}: ${result.payload.error}`);
  return result.payload;
};
const waitState = async (check, timeoutMs = 20_000) => {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const state = await api("/api/state");
      if (check(state)) return state;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 60));
  }
  throw new Error(`等待状态超时\n${logs}`);
};

try {
  let state = await waitState((value) => Array.isArray(value.projects));
  assert.equal(state.projects.length, 0);
  assert.equal(state.agents.length, 0);

  // 1. 会长提出任务。
  state = await api("/api/projects", {
    method: "POST",
    body: JSON.stringify({
      title: "四步核心流程验收",
      brief: "从空白状态扫描并添加一名本机员工，通过圆桌会议形成稳定方案",
      deliverable: "经过表决和会长批准的决议",
      successCriteria: ["真实执行器完成全部会议发言", "决议包含验证与退出条件"]
    })
  });
  const projectId = state.activeProjectId;
  let createdProject = state.projects.find((item) => item.id === projectId);
  assert.equal(createdProject.phase, "briefing");
  assert.deepEqual(createdProject.successCriteria, ["真实执行器完成全部会议发言", "决议包含验证与退出条件"]);

  // 2. 扫描员工配置和本机执行器。
  const agentScan = await api("/api/agents/scan", {
    method: "POST",
    body: JSON.stringify({ roots: [runRoot] })
  });
  const employeeCandidate = agentScan.agents.find((item) => item.name === "Journey Agent");
  assert.ok(employeeCandidate?.scanToken, "应扫描到员工配置");
  const executorScan = await api("/api/executors/scan", {
    method: "POST",
    body: JSON.stringify({ mode: "deep" })
  });
  const allExecutors = executorScan.results.flatMap((item) => [item, ...(item.alternatives || [])]);
  const codexCandidate = allExecutors.find((item) => item.suggestedAdapter === "codex" && item.executable.endsWith("codex.cmd"));
  assert.ok(codexCandidate?.scanToken, "应扫描到本机 Codex 程序");

  // 3. 添加员工；登记程序仍不可参会，真实收发验证后才可用。
  state = await api("/api/agents/import", {
    method: "POST",
    body: JSON.stringify({ scanToken: employeeCandidate.scanToken })
  });
  const employee = state.agents.find((item) => item.name === "Journey Agent");
  assert.ok(employee?.imported);
  let executorSetup = await api("/api/executors/connect", {
    method: "POST",
    body: JSON.stringify({ scanToken: codexCandidate.scanToken, adapter: "codex", confirmed: true })
  });
  assert.equal(executorSetup.executors.codex.available, false);
  executorSetup = await api("/api/executors/codex/live-check", {
    method: "POST",
    body: JSON.stringify({ confirmed: true })
  });
  assert.equal(executorSetup.executors.codex.available, true);

  // 4. 建房、开会、表决、组队并上报会长。
  state = await api(`/api/projects/${projectId}/assemble`, {
    method: "POST",
    body: JSON.stringify({ agentIds: [employee.id] })
  });
  assert.equal(state.projects.find((item) => item.id === projectId).meetingSession.status, "ready");
  await api(`/api/projects/${projectId}/meeting-start`, {
    method: "POST",
    body: JSON.stringify({ authorized: true })
  });
  state = await waitState((value) => value.projects.find((item) => item.id === projectId)?.meetingSession?.status === "active");
  let project = state.projects.find((item) => item.id === projectId);
  assert.ok(project.candidateProposal);
  assert.ok(project.candidateProposal.facts.length > 0);
  assert.ok(project.candidateProposal.assumptions.length > 0);
  assert.ok(project.candidateProposal.unknowns.length > 0);
  assert.ok(project.candidateProposal.verificationSteps.length > 0);
  assert.ok(project.candidateProposal.failureConditions.length > 0);
  assert.equal(project.messages.filter((item) => item.kind === "position").length, 1);
  assert.ok(project.messages.filter((item) => item.sender === employee.id).every((item) => item.real === true));

  await api(`/api/projects/${projectId}/meeting-end`, {
    method: "POST",
    body: JSON.stringify({ authorized: true })
  });
  await api(`/api/projects/${projectId}/vote`, { method: "POST", body: "{}" });
  state = await waitState((value) => value.projects.find((item) => item.id === projectId)?.proposalVote?.status === "passed");
  project = state.projects.find((item) => item.id === projectId);
  assert.equal(project.proposalVote.approvalPercent, 100);
  assert.deepEqual(project.proposalVote.verificationSteps, project.candidateProposal.verificationSteps);

  await api(`/api/projects/${projectId}/staffing`, { method: "POST", body: "{}" });
  state = await waitState((value) => value.projects.find((item) => item.id === projectId)?.executionPlan?.status === "team-approved");
  await api(`/api/projects/${projectId}/report`, { method: "POST", body: "{}" });
  state = await api(`/api/projects/${projectId}/decision`, {
    method: "POST",
    body: JSON.stringify({ decision: "approve", feedback: "批准该决议；等待后续实施接线。" })
  });
  project = state.projects.find((item) => item.id === projectId);
  assert.equal(project.phase, "execution");
  assert.equal(project.implementation.status, "awaiting-start");

  await api(`/api/projects/${projectId}/implementation-start`, {
    method: "POST",
    body: JSON.stringify({ authorized: true })
  });
  state = await waitState((value) => value.projects.find((item) => item.id === projectId)?.implementation?.status === "awaiting-acceptance");
  project = state.projects.find((item) => item.id === projectId);
  assert.equal(project.implementation.artifacts.length, 1);
  assert.equal(project.implementation.memberReports.length, 1);
  assert.equal(project.implementation.memberReports[0].evidenceSource, "real-executor-response");

  const artifact = await fetch(`http://127.0.0.1:${port}/api/projects/${projectId}/artifacts/deliverable.md`);
  assert.equal(artifact.status, 200);
  assert.match(await artifact.text(), /测试交付/);

  state = await api(`/api/projects/${projectId}/acceptance`, {
    method: "POST",
    body: JSON.stringify({ decision: "accept", feedback: "会长已核对成果文件，正式验收通过。" })
  });
  project = state.projects.find((item) => item.id === projectId);
  assert.equal(project.implementation.status, "accepted");
  console.log("PASS four-step core journey e2e");
} finally {
  if (server.exitCode === null) server.kill();
}
