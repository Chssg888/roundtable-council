import assert from "node:assert/strict";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import crypto from "node:crypto";

const root = path.resolve(import.meta.dirname, "..");
const node = process.execPath;
const port = 4194;
const runRoot = path.join(root, "tests", "tmp", crypto.randomUUID());
const binDir = path.join(runRoot, "bin");
const broadAgentDir = path.join(runRoot, "agents");
const statePath = path.join(runRoot, "state.json");
await mkdir(binDir, { recursive: true });
await mkdir(broadAgentDir, { recursive: true });
const expandedAgentConfig = [
  'name = "Expanded Scan Agent"',
  'description = "Found in a generic agents directory"',
  'developer_instructions = "Inspect quality and report risks."'
].join("\n");
await writeFile(path.join(broadAgentDir, "expanded-scan.toml"), expandedAgentConfig, "utf8");
await writeFile(path.join(broadAgentDir, "expanded-scan-copy.toml"), expandedAgentConfig, "utf8");
const quote = (value) => `"${String(value).replaceAll('"', '""')}"`;
await copyFile(path.join(root, "tests", "fake-codex.mjs"), path.join(binDir, "fake-codex.mjs"));
await copyFile(path.join(root, "tests", "fake-claude.mjs"), path.join(binDir, "fake-claude.mjs"));
await copyFile(path.join(root, "tests", "fake-roundtable-response.mjs"), path.join(binDir, "fake-roundtable-response.mjs"));
await writeFile(path.join(binDir, "codex.cmd"), `@echo off\r\n${quote(node)} "%~dp0fake-codex.mjs" %*\r\n`, "ascii");
await writeFile(path.join(binDir, "claude.cmd"), `@echo off\r\n${quote(node)} "%~dp0fake-claude.mjs" %*\r\n`, "ascii");
await writeFile(path.join(binDir, "generic-agent.cmd"), `@echo off\r\n${quote(node)} "%~dp0fake-codex.mjs" %*\r\n`, "ascii");

const agents = [
  { id: "agent-codex", name: "我的 Codex", sourceType: "codex", adapter: "codex" },
  { id: "agent-claude", name: "我的 Claude", sourceType: "claude-code", adapter: "claude-code" }
].map((agent) => ({
  ...agent,
  shortName: agent.name,
  initials: "AI",
  color: "#267d6c",
  strengths: ["测试"],
  tools: ["只读"],
  reputation: null,
  availability: "缺少执行器",
  imported: true,
  configRef: { checksum: agent.id }
}));
await writeFile(statePath, `${JSON.stringify({ version: 3, activeProjectId: null, agents, projects: [] }, null, 2)}\n`, "utf8");

let server;
let logs = "";
const startServer = () => {
  server = spawn(node, [path.join(root, "server.mjs")], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(port),
      STATE_PATH: statePath,
      PATH: binDir
    },
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"]
  });
  server.stdout.on("data", (chunk) => { logs += chunk; });
  server.stderr.on("data", (chunk) => { logs += chunk; });
};
const stopServer = async () => {
  if (!server) return;
  if (server.exitCode === null) {
    const closed = new Promise((resolve) => server.once("close", resolve));
    server.kill();
    await closed;
  }
  server = null;
};
const request = async (pathname, options = {}) => {
  const response = await fetch(`http://127.0.0.1:${port}${pathname}`, {
    headers: { "Content-Type": "application/json" },
    ...options
  });
  const payload = await response.json();
  return { response, payload };
};
const waitReady = async () => {
  for (let index = 0; index < 100; index += 1) {
    try {
      const result = await request("/api/executors");
      if (result.response.ok) return result.payload;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`服务启动超时\n${logs}`);
};

try {
  startServer();
  let status = await waitReady();
  assert.equal(status.codex.available, false, "扫描到程序之前不能自动授权");
  assert.equal(status.claudeCode.available, false);

  let broadScan = await request("/api/agents/scan", { method: "POST", body: JSON.stringify({ roots: [runRoot] }) });
  assert.equal(broadScan.response.status, 200);
  assert.equal(broadScan.payload.agents.filter((item) => item.name === "Expanded Scan Agent").length, 1, "补充目录应发现通用 agents 配置，并按内容去重");
  assert.equal(broadScan.payload.summary.truncated, false);

  let { response, payload } = await request("/api/executors/scan", { method: "POST", body: "{}" });
  assert.equal(response.status, 200, JSON.stringify(payload));
  const allResults = payload.results.flatMap((item) => [item, ...(item.alternatives || [])]);
  const codex = allResults.find((item) => item.suggestedAdapter === "codex" && item.executable.endsWith("codex.cmd"));
  const claude = allResults.find((item) => item.suggestedAdapter === "claude-code" && item.executable.endsWith("claude.cmd"));
  assert.ok(codex?.executable.endsWith("codex.cmd"));
  assert.ok(claude?.executable.endsWith("claude.cmd"));
  assert.equal(codex.confidence, "strong");
  assert.equal(claude.confidence, "strong");
  assert.ok(codex.matchedAgents.some((item) => item.id === "agent-codex"));

  const customInspection = await request("/api/executors/inspect-path", {
    method: "POST",
    body: JSON.stringify({ inputPath: path.join(binDir, "generic-agent.cmd") })
  });
  assert.equal(customInspection.response.status, 200);
  assert.equal(customInspection.payload.candidate.requiresTypeSelection, true);
  const unsupportedCustom = await request("/api/executors/connect", {
    method: "POST",
    body: JSON.stringify({ scanToken: customInspection.payload.candidate.scanToken, adapter: "my-custom-agent", confirmed: true })
  });
  assert.equal(unsupportedCustom.response.status, 400, "自由填写的未知协议不得冒充已支持执行器");

  ({ response } = await request("/api/executors/connect", {
    method: "POST",
    body: JSON.stringify({ scanToken: codex.scanToken, adapter: "codex", confirmed: false })
  }));
  assert.equal(response.status, 403, "必须人工确认");

  ({ response } = await request("/api/executors/connect", {
    method: "POST",
    body: JSON.stringify({ scanToken: codex.scanToken, adapter: "claude-code", confirmed: true })
  }));
  assert.equal(response.status, 409, "类型不匹配必须拦截");

  ({ response, payload } = await request("/api/executors/connect", {
    method: "POST",
    body: JSON.stringify({ scanToken: codex.scanToken, adapter: "codex", confirmed: true })
  }));
  assert.equal(response.status, 200, JSON.stringify(payload));
  assert.equal(payload.executors.codex.registered, true);
  assert.equal(payload.executors.codex.available, false, "登记程序不能冒充真实接入");
  assert.equal(payload.state.agents.find((item) => item.id === "agent-codex").availability, "程序已登记，待验证");
  assert.equal(payload.state.agents.find((item) => item.id === "agent-claude").availability, "缺少执行器");

  ({ response, payload } = await request("/api/executors/codex/live-check", {
    method: "POST",
    body: JSON.stringify({ confirmed: true })
  }));
  assert.equal(response.status, 200, JSON.stringify(payload));
  assert.equal(payload.executors.codex.available, true);
  assert.equal(payload.state.agents.find((item) => item.id === "agent-codex").availability, "真实验证通过");

  ({ response, payload } = await request("/api/executors/connect", {
    method: "POST",
    body: JSON.stringify({ scanToken: claude.scanToken, adapter: "claude-code", confirmed: true })
  }));
  assert.equal(response.status, 200, JSON.stringify(payload));
  assert.equal(payload.executors.claudeCode.registered, true);
  assert.equal(payload.executors.claudeCode.available, false);

  ({ response, payload } = await request("/api/executors/claude-code/live-check", {
    method: "POST",
    body: JSON.stringify({ confirmed: true })
  }));
  assert.equal(response.status, 200, JSON.stringify(payload));
  assert.equal(payload.executors.claudeCode.available, true);

  await stopServer();
  startServer();
  status = await waitReady();
  assert.equal(status.codex.available, true, "真实收发验证结果必须在重启后保留");
  assert.equal(status.claudeCode.available, true);

  ({ response, payload } = await request("/api/executors/codex", { method: "DELETE" }));
  assert.equal(response.status, 200);
  assert.equal(payload.executors.codex.available, false);
  assert.equal(payload.state.agents.find((item) => item.id === "agent-codex").availability, "缺少执行器");
  console.log("PASS executor onboarding integration");
} finally {
  await stopServer();
}
