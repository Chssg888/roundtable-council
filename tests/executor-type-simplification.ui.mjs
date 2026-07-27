import assert from "node:assert/strict";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import path from "node:path";
import { launchBrowser } from "./playwright-env.mjs";

const root = path.resolve(import.meta.dirname, "..");
const port = 4208;
const runRoot = path.join(root, "tests", "tmp", crypto.randomUUID());
const statePath = path.join(runRoot, "state.json");
const binDir = path.join(runRoot, "bin");
await mkdir(binDir, { recursive: true });
await copyFile(path.join(root, "tests", "fake-codex.mjs"), path.join(binDir, "fake-codex.mjs"));
await copyFile(path.join(root, "tests", "fake-claude.mjs"), path.join(binDir, "fake-claude.mjs"));
await copyFile(path.join(root, "tests", "fake-roundtable-response.mjs"), path.join(binDir, "fake-roundtable-response.mjs"));
const quote = (value) => `"${String(value).replaceAll('"', '""')}"`;
await writeFile(path.join(binDir, "codex.cmd"), `@echo off\r\n${quote(process.execPath)} "%~dp0fake-codex.mjs" %*\r\n`, "ascii");
await writeFile(path.join(binDir, "claude.cmd"), `@echo off\r\n${quote(process.execPath)} "%~dp0fake-claude.mjs" %*\r\n`, "ascii");

const agent = {
  id: "agent-type-ui",
  name: "我的 Codex",
  shortName: "我的 Codex",
  initials: "CX",
  color: "#267d6c",
  strengths: ["配置线索"],
  tools: [],
  reputation: null,
  availability: "缺少执行器",
  imported: true,
  sourceType: "codex",
  adapter: "codex",
  configRef: { checksum: "type-ui" }
};
const project = {
  id: "project-type-ui",
  title: "执行器界面核对",
  brief: "验证自动识别与手动填写类型入口。",
  deliverable: "界面验证",
  successCriteria: [],
  constraints: [],
  collaborationMode: "formal",
  phase: "deliberation",
  participants: [agent.id],
  discussionRound: 0,
  meetingChairId: agent.id,
  meetingSession: { status: "ready", stage: "idle", usage: {} },
  candidateProposal: null,
  proposalVote: null,
  executionPlan: null,
  implementation: null,
  createdAt: new Date().toISOString(),
  charter: null,
  messages: [],
  history: []
};
await writeFile(statePath, `${JSON.stringify({ version: 3, activeProjectId: project.id, agents: [agent], projects: [project] }, null, 2)}\n`, "utf8");

const server = spawn(process.execPath, [path.join(root, "server.mjs")], {
  cwd: root,
  env: {
    ...process.env,
    PORT: String(port),
    STATE_PATH: statePath,
    PATH: binDir,
    DEEP_SCAN_MAX_DIRECTORIES: "300",
    DEEP_SCAN_MAX_DURATION_MS: "2000"
  },
  windowsHide: true,
  stdio: ["ignore", "pipe", "pipe"]
});
let logs = "";
server.stdout.on("data", (chunk) => { logs += chunk; });
server.stderr.on("data", (chunk) => { logs += chunk; });

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1365, height: 900 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (entry) => { if (entry.type() === "error") errors.push(entry.text()); });

try {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/state`);
      if (response.ok) break;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });
  await page.locator('[data-action="open-tasks"]').click();
  await page.locator('[data-section="employees"]').click();
  await page.locator('[data-action="open-tools"]').click();
  await page.locator('[data-action="scan-executors"]').click();
  await page.locator(".executor-results .executor-detected-type").first().waitFor({ timeout: 15_000 });

  assert.equal(await page.locator(".executor-results .executor-type-field").count(), 0, "自动扫描结果不应再显示确认类型下拉框");
  const resultText = await page.locator(".executor-results").innerText();
  assert.match(resultText, /自动识别/);
  assert.match(resultText, /OpenAI Codex/);
  await page.locator('.executor-results [data-action="edit-executor-type"]').first().click();
  const customTypeInput = page.locator(".executor-results [data-executor-type-input-for]").first();
  await customTypeInput.fill("Claude Code");
  assert.equal(await customTypeInput.inputValue(), "Claude Code");
  assert.match(await page.locator(".executor-results").innerText(), /只有平台已支持的调用协议才能登记为真实执行器/);
  assert.deepEqual(errors, []);
  await page.screenshot({ path: path.join(runRoot, "executor-type-simplified.png"), fullPage: true });
  console.log("PASS executor type simplification UI");
} finally {
  await browser.close();
  server.kill();
  if (logs.includes("EADDRINUSE")) throw new Error(logs);
}
