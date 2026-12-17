import assert from "node:assert/strict";
import { copyFile, mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import crypto from "node:crypto";

const root = path.resolve(import.meta.dirname, "..");
const node = process.execPath;
const port = 4199;
const runRoot = path.join(root, "tests", "tmp", crypto.randomUUID());
const statePath = path.join(runRoot, "state.json");
const binDir = path.join(runRoot, "bin");
const internalDir = path.join(runRoot, ".codex", ".sandbox-bin");
await mkdir(binDir, { recursive: true });
await mkdir(internalDir, { recursive: true });
await copyFile(path.join(root, "tests", "fake-codex.mjs"), path.join(binDir, "fake-codex.mjs"));
const quote = (value) => `"${String(value).replaceAll('"', '""')}"`;
await writeFile(path.join(binDir, "codex.cmd"), `@echo off\r\necho started>>"%~dp0launches.txt"\r\n${quote(node)} "%~dp0fake-codex.mjs" %*\r\n`, "ascii");
await writeFile(path.join(binDir, "opencode.cmd"), "@echo off\r\necho OpenCode test\r\n", "ascii");
await writeFile(path.join(internalDir, "codex.exe"), "not an executor", "utf8");

const server = spawn(node, [path.join(root, "server.mjs")], {
  cwd: root,
  env: {
    ...process.env,
    PORT: String(port),
    STATE_PATH: statePath,
    PATH: binDir,
    DEEP_SCAN_MAX_DIRECTORIES: "500",
    DEEP_SCAN_MAX_DURATION_MS: "2000"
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

try {
  let state;
  for (let index = 0; index < 100; index += 1) {
    try {
      state = await api("/api/state");
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  assert.ok(state, `服务启动失败\n${logs}`);
  assert.equal(state.version, 3);
  assert.deepEqual(state.agents, [], "首次启动不得虚构预置员工");
  assert.deepEqual(state.projects, [], "首次启动不得虚构演示任务和会议消息");

  const internal = await request("/api/executors/inspect-path", {
    method: "POST",
    body: JSON.stringify({ inputPath: path.join(internalDir, "codex.exe"), adapterHint: "codex" })
  });
  assert.equal(internal.response.status, 400);
  assert.match(internal.payload.error, /内部启动垫片/);

  const wrongProgram = await request("/api/executors/inspect-path", {
    method: "POST",
    body: JSON.stringify({ inputPath: path.join(binDir, "opencode.cmd"), adapterHint: "codex" })
  });
  assert.equal(wrongProgram.response.status, 200, "仅查看路径不能启动候选程序");
  const refused = await request("/api/executors/connect", {
    method: "POST",
    body: JSON.stringify({ scanToken: wrongProgram.payload.candidate.scanToken, adapter: "codex", confirmed: true })
  });
  assert.equal(refused.response.status, 409);
  assert.match(refused.payload.error, /启动检测未通过/);

  state = await api("/api/agents/import", {
    method: "POST",
    body: JSON.stringify({
      sourceType: "codex",
      fileName: "truthful-agent.toml",
      content: 'name = "Truthful Agent"\ndescription = "Test imported configuration"\ndeveloper_instructions = "Only state verified facts."'
    })
  });
  const agent = state.agents.find((item) => item.name === "Truthful Agent");
  assert.ok(agent?.imported);
  assert.equal(agent.reputation, null, "不得生成无依据信誉分");
  assert.equal(agent.strengthsSource, "configuration-inference");

  const scan = await api("/api/executors/scan", { method: "POST", body: JSON.stringify({ mode: "deep" }) });
  const flattened = scan.results.flatMap((item) => [item, ...(item.alternatives || [])]);
  const codex = flattened.find((item) => item.suggestedAdapter === "codex" && item.executable.endsWith("codex.cmd"));
  const opencode = flattened.find((item) => item.suggestedAdapter === "opencode");
  assert.ok(codex?.connectable);
  assert.match(codex.evidence, /登记时检测版本/);
  await api("/api/executors/scan", { method: "POST", body: "{}" });
  await api("/api/executors/inspect-path", {
    method: "POST", body: JSON.stringify({ inputPath: codex.executable })
  });
  const marker = path.join(binDir, "launches.txt");
  await assert.rejects(readFile(marker), { code: "ENOENT" }, "扫描和路径检查均不得启动程序");
  assert.ok(opencode, "深度扫描应识别更多本地 Agent 线索");
  assert.equal(opencode.supported, false);
  assert.equal(opencode.connectable, false, "没有适配器的发现结果不得冒充可接入");
  assert.equal(scan.report.mode, "deep");

  let registered = await api("/api/executors/connect", {
    method: "POST",
    body: JSON.stringify({ scanToken: codex.scanToken, adapter: "codex", confirmed: true })
  });
  assert.equal((await readFile(marker, "utf8")).trim(), "started", "确认登记后只启动一次版本检查");
  assert.equal(registered.executors.codex.registered, true);
  assert.equal(registered.executors.codex.available, false, "程序存在和版本匹配仍不得冒充真实接入");
  assert.equal(registered.state.agents.find((item) => item.id === agent.id).availability, "程序已登记，待验证");

  state = await api("/api/projects", {
    method: "POST",
    body: JSON.stringify({ title: "Truth gate", brief: "Block unverified executors" })
  });
  const projectId = state.activeProjectId;
  const blocked = await request(`/api/projects/${projectId}/assemble`, {
    method: "POST",
    body: JSON.stringify({ agentIds: [agent.id] })
  });
  assert.equal(blocked.response.status, 409, "未完成真实收发验证不得参会");

  const verified = await api("/api/executors/codex/live-check", {
    method: "POST",
    body: JSON.stringify({ confirmed: true })
  });
  assert.equal(verified.executors.codex.available, true);
  assert.equal(verified.state.agents.find((item) => item.id === agent.id).availability, "真实验证通过");
  console.log("PASS anti hallucination integration");
} finally {
  if (server.exitCode === null) server.kill();
}
