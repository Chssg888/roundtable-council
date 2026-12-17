import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import path from "node:path";
import { launchBrowser } from "./playwright-env.mjs";

const root = path.resolve(import.meta.dirname, "..");
const port = 4205;
const runRoot = path.join(root, "tests", "tmp", crypto.randomUUID());
const statePath = path.join(runRoot, "state.json");
await mkdir(runRoot, { recursive: true });

const proposal = {
  title: "证据驱动的分阶段实施方案",
  summary: "先验证最小闭环，再依据证据决定是否扩大范围。",
  steps: ["建立最小闭环", "核对成功标准", "通过后逐步扩大范围"],
  facts: ["会长要求核心流程能够在三分钟内完成（来源：会长任务原文）"],
  assumptions: ["小范围结果能够代表核心实施路径"],
  unknowns: ["扩大范围后的资源消耗尚未取得证据"],
  verificationSteps: ["计时运行核心流程并保存结果", "完成失败恢复演练"],
  failureConditions: ["任一核心验收项失败时停止扩大范围并回退"]
};

const agent = {
  id: "agent-ledger",
  name: "验证成员",
  shortName: "验证成员",
  initials: "验",
  color: "#2f7c66",
  strengths: ["验证"],
  tools: [],
  reputation: null,
  availability: "缺少执行器",
  imported: true,
  sourceType: "codex",
  adapter: "codex"
};

await writeFile(statePath, `${JSON.stringify({
  version: 3,
  activeProjectId: "project-ledger",
  agents: [agent],
  projects: [{
    id: "project-ledger",
    title: "决议账本界面验收",
    brief: "验证圆桌能够区分事实、假设与未知项",
    deliverable: "可审查决议",
    successCriteria: ["核心流程三分钟内完成", "失败后可以恢复"],
    constraints: ["不得把推测写成事实"],
    phase: "chair_review",
    participants: [agent.id],
    discussionRound: 1,
    meetingChairId: agent.id,
    meetingSession: { status: "ended", stage: "ended", usage: {} },
    candidateProposal: proposal,
    proposalVote: {
      id: "proposal-ledger",
      ...proposal,
      proposerId: agent.id,
      threshold: 80,
      requiredYes: 1,
      yesVotes: 1,
      totalVotes: 1,
      approvalPercent: 100,
      passed: true,
      votes: [{ agentId: agent.id, choice: "approve", reason: "验证与退出边界明确" }],
      status: "passed"
    },
    executionPlan: {
      id: "execution-plan-ledger",
      status: "submitted-to-chair",
      mode: "single",
      modeLabel: "单一成员执行",
      reason: "唯一参会成员负责实施并提交证据。",
      executors: [{ agentId: agent.id, role: "实施负责人", owns: "完成交付并提交验收证据" }],
      modeVotes: [],
      approvalPercent: 100,
      submittedAt: new Date().toISOString()
    },
    createdAt: new Date().toISOString(),
    charter: null,
    messages: [],
    history: []
  }]
}, null, 2)}\n`, "utf8");

const server = spawn(process.execPath, [path.join(root, "server.mjs")], {
  cwd: root,
  env: { ...process.env, PORT: String(port), STATE_PATH: statePath },
  windowsHide: true,
  stdio: ["ignore", "pipe", "pipe"]
});

let logs = "";
server.stdout.on("data", (chunk) => { logs += chunk; });
server.stderr.on("data", (chunk) => { logs += chunk; });

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1365, height: 1000 } });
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
  await page.locator(".agenda-row").first().click();
  await page.getByRole("heading", { name: "决议账本", exact: true }).waitFor();
  await page.locator(".chair-decision-dock").waitFor();
  assert.equal(await page.locator('[data-decision="approve"]').count(), 1);
  const approvalBox = await page.locator(".chair-decision-dock").boundingBox();
  assert.ok(approvalBox && approvalBox.y < 900, "会长审批入口应出现在首屏");

  const ledger = page.locator(".decision-ledger");
  const ledgerText = await ledger.innerText();
  assert.match(ledgerText, /已确认事实[\s\S]*待验证假设[\s\S]*当前未知/);
  assert.match(ledgerText, /验证步骤[\s\S]*失败与退出条件/);
  assert.match(ledgerText, /三分钟内完成/);
  assert.equal(await ledger.locator(".ledger-section").count(), 5);
  assert.deepEqual(errors, []);

  await page.screenshot({ path: path.join(runRoot, "decision-ledger.png"), fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.locator("#mobile-nav button:visible").count(), 4);
  assert.equal(await page.locator(".phase-step:visible").count(), 1);
  const viewportMetrics = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: window.innerWidth }));
  assert.ok(viewportMetrics.width <= viewportMetrics.viewport, "手机端不应产生页面横向溢出");

  await page.request.post(`http://127.0.0.1:${port}/api/projects`, {
    data: { title: "只看任务再选人", brief: "选人之前隐藏会议操作和完整阶段导航。", collaborationMode: "formal" }
  });
  await page.reload({ waitUntil: "networkidle" });
  await page.locator('[data-action="open-tasks"]').click();
  await page.locator(".agenda-row",{hasText:"只看任务再选人"}).click();
  await page.locator(".assemble-page").waitFor();
  assert.equal(await page.locator("#phase-track:visible").count(), 0);
  assert.equal(await page.locator(".room-tabs:visible").count(), 0);
  assert.equal(await page.locator("#message-form:visible").count(), 0);
  assert.equal(await page.locator('[data-action="create-group"]:visible').count(), 1);
  console.log("PASS decision ledger UI");
} finally {
  await browser.close();
  server.kill();
  if (logs.includes("EADDRINUSE")) throw new Error(logs);
}
