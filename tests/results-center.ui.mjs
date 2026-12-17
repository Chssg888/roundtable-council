import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import path from "node:path";
import { launchBrowser } from "./playwright-env.mjs";

const root = path.resolve(import.meta.dirname, "..");
const port = 4207;
const runRoot = path.join(root, "tests", "tmp", crypto.randomUUID());
const statePath = path.join(runRoot, "state.json");
const projectId = "project-results-ui";
const artifactContent = "# 已生成成果\n\n这是等待会长核对的文本交付。\n";
const artifactPath = path.join(runRoot, "workspaces", projectId, "deliverables", "deliverable.md");
await mkdir(path.dirname(artifactPath), { recursive: true });
await writeFile(artifactPath, artifactContent, "utf8");

const agent = {
  id: "agent-results-ui",
  name: "成果整理员工",
  shortName: "成果整理员工",
  initials: "成",
  color: "#267d6c",
  strengths: ["整理交付"],
  tools: [],
  reputation: null,
  availability: "真实验证通过",
  imported: true,
  sourceType: "codex",
  adapter: "codex",
  configRef: { checksum: "results-ui" }
};
const createdAt = new Date().toISOString();
const project = {
  id: projectId,
  title: "成果中心界面验收",
  brief: "验证真实成果、检查证据和员工履历能够被清楚查看。",
  deliverable: "文本交付",
  successCriteria: ["成果文件可读取"],
  constraints: [],
  collaborationMode: "formal",
  phase: "execution",
  participants: [agent.id],
  discussionRound: 1,
  meetingChairId: agent.id,
  meetingSession: { status: "ended", stage: "ended", usage: {} },
  candidateProposal: { title: "受控交付方案", summary: "生成文本并交给会长核对。", facts: [], assumptions: [], unknowns: [], verificationSteps: [], failureConditions: [] },
  proposalVote: { status: "passed", passed: true, approvalPercent: 100, yesVotes: 1, totalVotes: 1, requiredYes: 1, votes: [] },
  executionPlan: { status: "chair-approved", mode: "single", modeLabel: "单一成员执行", executors: [{ agentId: agent.id, role: "实施负责人", owns: "生成最终交付" }] },
  implementation: {
    id: "implementation-results-ui",
    status: "awaiting-acceptance",
    summary: "成果整理员工已返回文本成果。",
    artifacts: [{
      path: "deliverable.md",
      bytes: Buffer.byteLength(artifactContent, "utf8"),
      checksum: crypto.createHash("sha256").update(artifactContent).digest("hex"),
      createdAt
    }],
    checks: [{ criterion: "成果文件可读取", status: "passed", evidence: "成员响应中提供了完整文本；仍待会长独立核对。" }],
    openIssues: ["尚未在外部生产环境运行。"],
    memberReports: [{ agentId: agent.id, role: "实施负责人", summary: "已生成一份文本交付。", artifactCount: 1, evidenceSource: "real-executor-response" }],
    updatedAt: createdAt
  },
  createdAt,
  charter: null,
  messages: [{ id: "message-results-ui", sender: agent.id, content: "我建议先形成最小文本交付。", kind: "position", real: true, createdAt }],
  history: [{ id: "event-results-ui", label: "真实成果已返回", detail: "等待会长验收", createdAt }]
};

await writeFile(statePath, `${JSON.stringify({ version: 3, activeProjectId: projectId, agents: [agent], projects: [project] }, null, 2)}\n`, "utf8");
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
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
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
  await page.locator('[data-tab="results"]').click();
  await page.getByRole("heading", { name: "任务成果中心", exact: true }).waitFor();
  const resultsText = await page.locator(".results-view").innerText();
  assert.match(resultsText, /等待会长验收/);
  assert.match(resultsText, /deliverable\.md/);
  assert.match(resultsText, /成员自报/);
  assert.match(resultsText, /尚未在外部生产环境运行/);
  await page.locator(".artifact-preview pre").waitFor();
  assert.match(await page.locator(".artifact-preview pre").innerText(), /这是等待会长核对的文本交付/);
  const artifactResponse = await page.request.get(`http://127.0.0.1:${port}/api/projects/${projectId}/artifacts/deliverable.md`);
  assert.equal(artifactResponse.status(), 200);
  assert.match(await artifactResponse.text(), /等待会长核对/);
  await page.screenshot({ path: path.join(runRoot, "results-center-deliverables.png"), fullPage: true });

  await page.locator("#new-task-button").click();
  assert.equal(await page.locator('input[name="collaborationMode"]').count(), 2);
  assert.equal(await page.locator('input[name="collaborationMode"]:checked').getAttribute("value"), "formal");
  assert.match(await page.locator("#task-flow-note").innerText(), /严格超过八成/);
  await page.locator('input[name="collaborationMode"][value="fast"]').check();
  assert.match(await page.locator("#task-flow-note").innerText(), /快速协作不进行全员投票/);
  assert.doesNotMatch(await page.locator("#task-flow-note").innerText(), /严格超过八成/);
  await page.keyboard.press("Escape");

  await page.locator('.masthead [data-section="employees"]').click();
  await page.locator(".directory-view h1").waitFor();
  await page.locator(".employee-record summary").click();
  const recordText = await page.locator(".employee-record").innerText();
  assert.match(recordText, /成果中心界面验收/);
  assert.match(recordText, /实际生成成果/);
  assert.deepEqual(errors, []);

  await page.screenshot({ path: path.join(runRoot, "employee-evidence.png"), fullPage: true });
  console.log("PASS results center and employee evidence UI");
} finally {
  await browser.close();
  server.kill();
  if (logs.includes("EADDRINUSE")) throw new Error(logs);
}
