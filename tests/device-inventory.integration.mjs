import assert from "node:assert/strict";
import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import crypto from "node:crypto";

const root = path.resolve(import.meta.dirname, "..");
const node = process.execPath;
const port = 4200;
const runRoot = path.join(root, "tests", "tmp", crypto.randomUUID());
const statePath = path.join(runRoot, "state.json");
const binDir = path.join(runRoot, "bin");
const codexPath = path.join(binDir, "codex.cmd");
const openCodePath = path.join(binDir, "opencode.cmd");
await mkdir(binDir, { recursive: true });
await copyFile(path.join(root, "tests", "fake-codex.mjs"), path.join(binDir, "fake-codex.mjs"));
const quote = (value) => `"${String(value).replaceAll('"', '""')}"`;
await writeFile(codexPath, `@echo off\r\n${quote(node)} "%~dp0fake-codex.mjs" %*\r\n`, "ascii");
await writeFile(openCodePath, "@echo off\r\necho OpenCode test\r\n", "ascii");

let server;
let logs = "";
const startServer = () => {
  server = spawn(node, [path.join(root, "server.mjs")], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(port),
      STATE_PATH: statePath,
      PATH: binDir,
      DEEP_SCAN_MAX_DIRECTORIES: "400",
      DEEP_SCAN_MAX_DURATION_MS: "1500"
    },
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"]
  });
  server.stdout.on("data", (chunk) => { logs += chunk; });
  server.stderr.on("data", (chunk) => { logs += chunk; });
};
const stopServer = async () => {
  if (!server || server.exitCode !== null) return;
  const closed = new Promise((resolve) => server.once("close", resolve));
  server.kill();
  await closed;
};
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
const waitReady = async () => {
  for (let index = 0; index < 100; index += 1) {
    try { return await api("/api/executors"); } catch {}
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`服务启动超时\n${logs}`);
};

try {
  startServer();
  await waitReady();
  const scan = await api("/api/executors/scan", {
    method: "POST",
    body: JSON.stringify({ mode: "deep" })
  });
  assert.ok(scan.results.some((item) => item.suggestedAdapter === "codex"));
  assert.ok(scan.results.some((item) => item.suggestedAdapter === "opencode"));

  let status = await api("/api/executors");
  assert.ok(status.inventory.scannedAt);
  assert.ok(status.inventory.results.some((item) => item.suggestedAdapter === "codex"));
  assert.equal(status.inventory.results.some((item) => item.scanToken), false, "持久清单不得保存短期授权令牌");

  await stopServer();
  startServer();
  status = await waitReady();
  const persistedCodex = status.inventory.results.find((item) => item.suggestedAdapter === "codex");
  assert.ok(persistedCodex, "重启后应保留设备扫描清单");
  assert.equal(persistedCodex.present, true);
  assert.equal(status.codex.registered, false, "扫描清单不得自动变成程序登记");

  const inspected = await api("/api/executors/inspect-path", {
    method: "POST",
    body: JSON.stringify({ inputPath: persistedCodex.executable, adapterHint: "codex" })
  });
  assert.equal(inspected.candidate.requiresTypeSelection, false, "名称明确的程序路径不应再要求确认类型");
  await api("/api/executors/connect", {
    method: "POST",
    body: JSON.stringify({ scanToken: inspected.candidate.scanToken, adapter: "codex", confirmed: true })
  });
  status = await api("/api/executors");
  assert.equal(status.codex.registered, true);
  assert.equal(status.codex.available, false);
  assert.equal(status.inventory.results.find((item) => item.suggestedAdapter === "codex").alreadyRegistered, true);

  await rm(openCodePath);
  status = await api("/api/executors");
  const staleOpenCode = status.inventory.results.find((item) => item.suggestedAdapter === "opencode");
  assert.equal(staleOpenCode.present, false);
  assert.match(staleOpenCode.staleReason, /路径已不存在/);
  console.log("PASS persistent device inventory integration");
} finally {
  await stopServer();
}
