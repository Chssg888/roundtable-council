import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import crypto from "node:crypto";

const root = path.resolve(import.meta.dirname, "..");
const port = 4206;
const runRoot = path.join(root, "tests", "tmp", crypto.randomUUID());
const statePath = path.join(runRoot, "state.json");
const promptLogPath = path.join(runRoot, "prompts.log");
await mkdir(runRoot, { recursive: true });

const agents = ["A", "B"].map((suffix) => ({
  id: `agent-fast-${suffix.toLowerCase()}`,
  name: `Fast Agent ${suffix}`,
  shortName: `Fast Agent ${suffix}`,
  initials: suffix,
  color: "#267d6c",
  strengths: ["快速形成可验收成果"],
  tools: [],
  reputation: null,
  availability: "缺少执行器",
  imported: true,
  sourceType: "codex",
  adapter: "codex",
  configRef: { checksum: `fast-${suffix}` },
  capabilityManifest: null
}));

await writeFile(statePath, `${JSON.stringify({ version: 3, activeProjectId: null, agents, projects: [] }, null, 2)}\n`, "utf8");
const server = spawn(process.execPath, [path.join(root, "server.mjs")], {
  cwd: root,
  env: {
    ...process.env,
    PORT: String(port),
    STATE_PATH: statePath,
    CODEX_EXECUTABLE: path.join(root, "tests", "fake-codex.mjs"),
    FAKE_LOG_PATH: promptLogPath,
    FAKE_DELAY_MS: "20"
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

const waitFor = async (check, timeoutMs = 20_000) => {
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
  await waitFor((state) => Array.isArray(state.projects));
  const liveCheck = await api("/api/executors/codex/live-check", {
    method: "POST",
    body: JSON.stringify({ confirmed: true })
  });
  assert.equal(liveCheck.executors.codex.available, true);

  let state = await api("/api/projects", {
    method: "POST",
    body: JSON.stringify({
      title: "快速协作完整闭环",
      brief: "让两名真实员工各给一次建议，再由议长合并为可交付方案。",
      deliverable: "可阅读的文本成果",
      successCriteria: ["产出成果文件", "由会长验收"],
      collaborationMode: "fast"
    })
  });
  const projectId = state.activeProjectId;
  state = await api(`/api/projects/${projectId}/assemble`, {
    method: "POST",
    body: JSON.stringify({ agentIds: agents.map((agent) => agent.id), chairId: agents[1].id })
  });
  assert.equal(state.projects[0].collaborationMode, "fast");
  assert.equal(state.projects[0].meetingChairId, agents[1].id);

  await api(`/api/projects/${projectId}/quick-start`, {
    method: "POST",
    body: JSON.stringify({ authorized: true })
  });
  state = await waitFor((next) => next.projects.find((item) => item.id === projectId)?.phase === "chair_review");
  let project = state.projects.find((item) => item.id === projectId);
  assert.ok(project.candidateProposal);
  assert.equal(project.proposalVote, null, "快速协作不能伪造正式投票");
  assert.equal(project.executionPlan.quickMode, true);
  assert.equal(project.messages.filter((item) => item.kind === "quick_contribution").length, 2);
  assert.ok(project.messages.filter((item) => item.kind === "quick_contribution").every((item) => item.real === true));

  state = await api(`/api/projects/${projectId}/decision`, {
    method: "POST",
    body: JSON.stringify({ decision: "revise", feedback: "请缩小成果范围后重新协作。" })
  });
  project = state.projects.find((item) => item.id === projectId);
  assert.equal(project.phase, "deliberation");
  assert.equal(project.proposalVote, null);
  assert.match(project.messages.at(-1).content, /重新提出建议/);

  await api(`/api/projects/${projectId}/quick-start`, {
    method: "POST",
    body: JSON.stringify({ authorized: true })
  });
  state = await waitFor((next) => next.projects.find((item) => item.id === projectId)?.phase === "chair_review");

  state = await api(`/api/projects/${projectId}/decision`, {
    method: "POST",
    body: JSON.stringify({ decision: "approve", feedback: "批准快速方案，等待实施二次确认。" })
  });
  project = state.projects.find((item) => item.id === projectId);
  assert.equal(project.implementation.status, "awaiting-start");

  await api(`/api/projects/${projectId}/implementation-start`, {
    method: "POST",
    body: JSON.stringify({ authorized: true })
  });
  state = await waitFor((next) => next.projects.find((item) => item.id === projectId)?.implementation?.status === "awaiting-acceptance");
  project = state.projects.find((item) => item.id === projectId);
  assert.equal(project.implementation.artifacts[0].path, "deliverable.md");
  assert.equal(project.implementation.memberReports.length, 2);
  assert.equal(project.implementation.progress.completedAgentIds.length, 2);
  assert.equal(project.implementation.progress.stage, "成果生成完成，等待会长验收");
  assert.ok(project.implementation.memberReports.every((item) => item.evidenceSource === "real-executor-response"));
  const promptLog = await readFile(promptLogPath, "utf8");
  assert.match(promptLog, /圆桌会议平台当前项目状态与审计记录/);
  assert.match(promptLog, /会长最近补充的要求，请在方案中逐项回应。\s*请缩小成果范围后重新协作。/);
  assert.match(promptLog, /"status":"chair-approved"/);
  assert.ok(project.implementation.checks.every((item) => ["passed", "failed", "unknown"].includes(item.status)));

  const originalRun = project.implementation.runId;
  const post = (action, body) => fetch(`http://127.0.0.1:${port}/api/projects/${projectId}/${action}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
  });
  assert.equal((await post("implementation-start", { authorized: true })).status, 409);
  assert.equal((await post("acceptance", { decision: "revise", feedback: "请在末尾增加实施检查清单。" })).status, 200);
  assert.equal((await post("implementation-start", { authorized: true })).status, 202);
  state = await waitFor(next => next.projects.find(item => item.id === projectId)?.implementation?.status === "awaiting-acceptance");
  const revised = state.projects.find(item => item.id === projectId).implementation;
  assert.equal(revised.versions[0].id, originalRun);
  assert.notEqual(revised.artifacts[0].folder, revised.versions[0].artifacts[0].folder);
  assert.match(await readFile(promptLogPath, "utf8"), /会长对上版交付的修订要求：请在末尾增加实施检查清单/);
  const artifactUrl = `http://127.0.0.1:${port}/api/projects/${projectId}/artifacts/deliverable.md`;
  assert.equal((await fetch(artifactUrl + "?version=" + originalRun)).status, 200);
  assert.equal((await post("acceptance", { decision: "accept", runId: originalRun })).status, 409);
  const currentFile = path.join(runRoot, "workspaces", projectId, "deliverables", revised.runId, "deliverable.md");
  const content = await readFile(currentFile);
  await writeFile(currentFile, "changed");
  assert.equal((await fetch(artifactUrl)).status, 409);
  assert.equal((await post("acceptance", { decision: "accept" })).status, 409);
  await writeFile(currentFile, content);

  state = await api(`/api/projects/${projectId}/acceptance`, {
    method: "POST",
    body: JSON.stringify({ decision: "accept", runId: revised.runId, feedback: "会长已阅读成果并验收。" })
  });
  project = state.projects.find((item) => item.id === projectId);
  assert.equal(project.implementation.status, "accepted");
  assert.equal(project.proposalVote, null);
  console.log("PASS fast collaboration and controlled delivery integration");
} finally {
  if (server.exitCode === null) server.kill();
}
