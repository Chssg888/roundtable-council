import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import crypto from "node:crypto";

const root = path.resolve(import.meta.dirname, "..");
const node = process.execPath;
const port = 4198;
const runRoot = path.join(root, "tests", "tmp", crypto.randomUUID());
const statePath = path.join(runRoot, "state.json");
const shortcutPath = path.join(runRoot, "我的 Codex 测试快捷方式.lnk");
const fakeCodexPath = path.join(root, "tests", "fake-codex.mjs");
await mkdir(runRoot, { recursive: true });

const createShortcutScript = [
  "$ErrorActionPreference='Stop'",
  "$shell=New-Object -ComObject WScript.Shell",
  "$shortcut=$shell.CreateShortcut($env:TEST_SHORTCUT_PATH)",
  "$shortcut.TargetPath=$env:TEST_TARGET_PATH",
  "$shortcut.Arguments='\"' + $env:TEST_FAKE_PATH + '\"'",
  "$shortcut.Save()"
].join("; ");
await new Promise((resolve, reject) => {
  const child = spawn("powershell.exe", [
    "-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", createShortcutScript
  ], {
    env: {
      ...process.env,
      TEST_SHORTCUT_PATH: shortcutPath,
      TEST_TARGET_PATH: node,
      TEST_FAKE_PATH: fakeCodexPath
    },
    windowsHide: true,
    stdio: ["ignore", "ignore", "pipe"]
  });
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => { stderr += chunk; });
  child.on("error", reject);
  child.on("close", (code) => code === 0 ? resolve() : reject(new Error(stderr || `创建快捷方式失败：${code}`)));
});

const agent = {
  id: "agent-shortcut",
  name: "快捷方式 Codex",
  shortName: "快捷方式 Codex",
  initials: "CX",
  color: "#267d6c",
  strengths: ["测试"],
  tools: ["Codex"],
  reputation: null,
  availability: "缺少执行器",
  imported: true,
  sourceType: "codex",
  adapter: "codex",
  configRef: { checksum: "shortcut-agent" }
};
await writeFile(statePath, `${JSON.stringify({ version: 3, activeProjectId: null, agents: [agent], projects: [] }, null, 2)}\n`, "utf8");

const server = spawn(node, [path.join(root, "server.mjs")], {
  cwd: root,
  env: { ...process.env, PORT: String(port), STATE_PATH: statePath, PATH: "" },
  windowsHide: true,
  stdio: ["ignore", "pipe", "pipe"]
});
let logs = "";
server.stdout.on("data", (chunk) => { logs += chunk; });
server.stderr.on("data", (chunk) => { logs += chunk; });
const request = async (pathname, options = {}) => {
  const response = await fetch(`http://127.0.0.1:${port}${pathname}`, {
    headers: { "Content-Type": "application/json; charset=utf-8" },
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
  const inspected = await api("/api/executors/inspect-path", {
    method: "POST",
    body: JSON.stringify({ inputPath: shortcutPath, adapterHint: "codex" })
  });
  assert.equal(inspected.candidate.shortcutPath, shortcutPath);
  assert.equal(path.normalize(inspected.candidate.executable), path.normalize(node));
  const connected = await api("/api/executors/connect", {
    method: "POST",
    body: JSON.stringify({ scanToken: inspected.candidate.scanToken, adapter: "codex", confirmed: true })
  });
  assert.equal(connected.executors.codex.registered, true);
  assert.equal(connected.executors.codex.available, false, "登记快捷方式不能直接视为可用");
  assert.equal(connected.executors.codex.displayPath, shortcutPath);
  assert.equal(connected.executors.codex.shortcutPath, shortcutPath);
  const verified = await api("/api/executors/codex/live-check", {
    method: "POST",
    body: JSON.stringify({ confirmed: true })
  });
  assert.equal(verified.executors.codex.available, true);

  let state = await api("/api/projects", {
    method: "POST",
    body: JSON.stringify({ title: "快捷方式真实调用", brief: "确认快捷方式目标与固定参数能驱动真实会议" })
  });
  const projectId = state.activeProjectId;
  await api(`/api/projects/${projectId}/assemble`, {
    method: "POST",
    body: JSON.stringify({ agentIds: [agent.id] })
  });
  await api(`/api/projects/${projectId}/meeting-start`, {
    method: "POST",
    body: JSON.stringify({ authorized: true })
  });
  state = await waitFor((next) => next.projects.find((item) => item.id === projectId)?.meetingSession?.status === "active");
  const project = state.projects.find((item) => item.id === projectId);
  assert.equal(project.messages.filter((item) => item.kind === "position").length, 1);
  assert.ok(project.candidateProposal);
  console.log("PASS shortcut path integration");
} finally {
  server.kill();
}
