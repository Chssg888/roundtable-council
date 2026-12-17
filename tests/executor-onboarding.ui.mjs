import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import { launchBrowser } from "./playwright-env.mjs";

const root = path.resolve(import.meta.dirname, "..");
const node = process.execPath;
const port = 4195;
const runRoot = path.join(root, "tests", "tmp", crypto.randomUUID());
const statePath = path.join(runRoot, "state.json");
await mkdir(runRoot, { recursive: true });
await writeFile(statePath, `${JSON.stringify({ version: 3, activeProjectId: null, agents: [{
  id: "agent-codex", name: "测试 Codex", shortName: "Codex", initials: "CX", color: "#267d6c",
  strengths: ["测试"], tools: ["只读"], reputation: null, availability: "缺少执行器",
  imported: true, sourceType: "codex", adapter: "codex", configRef: { checksum: "test" }
}], projects: [] }, null, 2)}\n`, "utf8");

const codexHome = path.join(runRoot, ".codex");
await mkdir(codexHome, { recursive: true });
await writeFile(path.join(codexHome, "config.toml"), 'model = "fake"\n');
const server = spawn(node, [path.join(root, "server.mjs")], {
  cwd: root,
  env: {
    ...process.env,
    PORT: String(port),
    USERPROFILE: runRoot, HOME: runRoot, CODEX_HOME: codexHome,
    STATE_PATH: statePath,
    CODEX_EXECUTABLE: path.join(root, "tests", "fake-codex.mjs"),
    DEEP_SCAN_MAX_DIRECTORIES: "800",
    DEEP_SCAN_MAX_DURATION_MS: "3000"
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
  if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
  return payload;
};

for (let index = 0; index < 100; index += 1) {
  try {
    await api("/api/executors");
    break;
  } catch {
    if (index === 99) throw new Error(`服务启动超时\n${logs}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}
await api("/api/projects", { method: "POST", body: JSON.stringify({ title: "接线界面测试", brief: "验证自动扫描和人工确认" }) });

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (entry) => { if (entry.type() === "error") errors.push(entry.text()); });

try {
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });
  await page.locator('[data-action="open-employees"]').click();
  await page.locator('[data-action="add-agent"]').first().click();
  await page.locator("button[data-method=scan]").click();
  await page.locator("#scan-codex-button").click();
  const result = page.locator('.scan-result', { hasText: "我的 Codex" }).first();
  await result.waitFor();
  assert.match(await result.innerText(), /添加员工不会自动登记或授权|程序已登记，仍需验证/);
  page.once("dialog", (dialog) => dialog.accept());
  await result.locator('[data-import-scan-index]').click();
  const connection = page.locator('.directory-card', { hasText: "我的 Codex" });
  await connection.locator('.employee-executor-row.missing').waitFor();
  assert.match(await connection.innerText(), /仅登记程序，待验证/);

  await connection.locator('[data-action="open-tools"]').click();
  const codexStatus = page.locator('.executor-connection-card', { hasText: "OpenAI Codex" });
  assert.match(await codexStatus.innerText(), /只登记了程序位置[\s\S]*不可参会/);
  page.once("dialog", (dialog) => dialog.accept());
  await codexStatus.locator('[data-action="live-check-executor"]').click();
  await page.waitForFunction(() => [...document.querySelectorAll('.executor-connection-card')].some((item) => item.textContent.includes('OpenAI Codex') && item.textContent.includes('真实收发校验已通过')));
  assert.deepEqual(errors, []);
  console.log("PASS executor onboarding UI");
} finally {
  await browser.close();
  if (server.exitCode === null) {
    const closed = new Promise((resolve) => server.once("close", resolve));
    server.kill();
    await closed;
  }
}
