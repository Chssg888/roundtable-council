import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import crypto from "node:crypto";

const root = path.resolve(import.meta.dirname, "..");
const node = process.execPath;
const port = 4197;
const runRoot = path.join(root, "tests", "tmp", crypto.randomUUID());
const statePath = path.join(runRoot, "state.json");
await mkdir(runRoot, { recursive: true });

const agents = [
  {
    id: "agent-openclaw",
    name: "OpenClaw 员工",
    sourceType: "openclaw",
    adapter: "openclaw",
    runtimeAgentId: "main",
    reputation: null
  },
  {
    id: "agent-hermes",
    name: "Hermes 员工",
    sourceType: "hermes",
    adapter: "hermes",
    reputation: null
  }
].map((agent) => ({
  ...agent,
  shortName: agent.name,
  initials: "AI",
  color: "#267d6c",
  strengths: ["测试"],
  tools: ["本机 Agent"],
  availability: "待真实验证",
  imported: true,
  configRef: { checksum: agent.id }
}));
await writeFile(statePath, `${JSON.stringify({ version: 3, activeProjectId: null, agents, projects: [] }, null, 2)}\n`, "utf8");

const server = spawn(node, [path.join(root, "server.mjs")], {
  cwd: root,
  env: {
    ...process.env,
    PORT: String(port),
    STATE_PATH: statePath,
    OPENCLAW_EXECUTABLE: path.join(root, "tests", "fake-openclaw.mjs"),
    HERMES_EXECUTABLE: path.join(root, "tests", "fake-hermes.mjs")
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
const waitFor = async (check, timeoutMs = 15_000) => {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const state = await api("/api/state");
      if (check(state)) return state;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  throw new Error(`等待超时\n${logs}`);
};

try {
  await waitFor((state) => Array.isArray(state.projects));
  let status = await api("/api/executors");
  assert.equal(status.openclaw.registered, true, "系统环境只表示已登记本机 OpenClaw 程序");
  assert.equal(status.openclaw.available, false, "真实对话自检前不得加入会议");
  assert.equal(status.hermes.registered, true, "系统环境只表示已登记本机 Hermes 程序");
  assert.equal(status.hermes.available, false, "真实对话自检前不得加入会议");

  const scan = await api("/api/executors/scan", { method: "POST", body: "{}" });
  assert.ok(scan.results.some((item) => item.suggestedAdapter === "openclaw" && item.supported));
  assert.ok(scan.results.some((item) => item.suggestedAdapter === "hermes" && item.supported));

  let state = await api("/api/projects", {
    method: "POST",
    body: JSON.stringify({ title: "本机 Agent 接入测试", brief: "验证 OpenClaw 与 Hermes 的真实会议适配协议" })
  });
  const projectId = state.activeProjectId;
  let blocked = await request(`/api/projects/${projectId}/assemble`, {
    method: "POST",
    body: JSON.stringify({ agentIds: agents.map((agent) => agent.id) })
  });
  assert.equal(blocked.response.status, 409, "未做真实对话自检时必须阻止建房");

  let checked = await api("/api/executors/openclaw/live-check", {
    method: "POST",
    body: JSON.stringify({ confirmed: true })
  });
  assert.equal(checked.executors.openclaw.available, true);
  checked = await api("/api/executors/hermes/live-check", {
    method: "POST",
    body: JSON.stringify({ confirmed: true })
  });
  assert.equal(checked.executors.hermes.available, true);
  assert.equal(checked.state.agents.find((agent) => agent.id === "agent-openclaw").availability, "真实验证通过");
  assert.equal(checked.state.agents.find((agent) => agent.id === "agent-hermes").availability, "真实验证通过");

  state = await api(`/api/projects/${projectId}/assemble`, {
    method: "POST",
    body: JSON.stringify({ agentIds: agents.map((agent) => agent.id) })
  });
  assert.equal(state.projects[0].meetingSession.status, "ready");
  await api(`/api/projects/${projectId}/meeting-start`, {
    method: "POST",
    body: JSON.stringify({ authorized: true })
  });
  state = await waitFor((next) => next.projects.find((item) => item.id === projectId)?.meetingSession?.status === "active");
  const project = state.projects.find((item) => item.id === projectId);
  assert.equal(project.messages.filter((item) => item.kind === "position").length, 2);
  assert.equal(project.messages.filter((item) => item.kind === "objection_registration").length, 2);
  assert.equal(project.candidateProposal.title, "分阶段验证方案");
  assert.ok(project.messages.filter((item) => ["agent-openclaw", "agent-hermes"].includes(item.sender)).every((item) => item.real === true));
  console.log("PASS local agent adapters integration");
} finally {
  server.kill();
}
