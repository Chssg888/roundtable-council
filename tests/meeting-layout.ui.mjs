import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import path from "node:path";
import { launchBrowser } from "./playwright-env.mjs";

const root = path.resolve(import.meta.dirname, "..");
const port = 4212;
const runRoot = path.join(root, "tests", "tmp", crypto.randomUUID());
const statePath = path.join(runRoot, "state.json");
const projectId = "project-meeting-layout";
const agentId = "agent-meeting-layout";
const createdAt = new Date().toISOString();

await mkdir(runRoot, { recursive: true });
await writeFile(statePath, `${JSON.stringify({
  version: 3,
  activeProjectId: projectId,
  agents: [{
    id: agentId,
    name: "Layout Agent",
    shortName: "Layout Agent",
    initials: "LA",
    color: "#267d6c",
    strengths: ["Layout review"],
    tools: [],
    imported: true,
    sourceType: "codex",
    adapter: "codex",
    configRef: { checksum: "meeting-layout" }
  }],
  projects: [{
    id: projectId,
    title: "Meeting layout verification",
    brief: "Verify that a long meeting can be read without being clipped by the viewport.",
    deliverable: "Readable meeting page",
    successCriteria: ["Every meeting message remains reachable"],
    constraints: [],
    collaborationMode: "formal",
    phase: "deliberation",
    participants: [agentId],
    discussionRound: 1,
    meetingChairId: agentId,
    meetingSession: { status: "ended", stage: "ended", usage: { invocations: 20 } },
    candidateProposal: null,
    proposalVote: null,
    executionPlan: null,
    implementation: null,
    createdAt,
    charter: null,
    messages: Array.from({ length: 20 }, (_, index) => ({
      id: `message-${index}`,
      sender: agentId,
      content: `Meeting contribution ${index + 1}. ${"A long verified discussion record must stay reachable. ".repeat(8)}`,
      kind: "position",
      real: true,
      meetingRound: 1,
      meetingStage: "independent",
      createdAt
    })),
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

async function waitForServer() {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/state`);
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  throw new Error(`Meeting layout test server did not start.\n${logs}`);
}

try {
  await waitForServer();
  const page = await browser.newPage({ viewport: { width: 1365, height: 768 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (entry) => { if (entry.type() === "error") errors.push(entry.text()); });
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });
  await page.locator('[data-action="open-tasks"]').click();
  await page.locator(".agenda-row").first().click();
  await page.locator('[data-tab="discussion"]').click();

  const desktop = await page.evaluate(() => {
    const main = document.querySelector(".main-panel");
    const content = document.querySelector(".content-view");
    const composer = document.querySelector(".composer");
    const context = document.querySelector(".context-panel");
    const mainRect = main.getBoundingClientRect();
    const contentRect = content.getBoundingClientRect();
    const composerRect = composer.getBoundingClientRect();
    const contextRect = context.getBoundingClientRect();
    const projectHeader = document.querySelector(".project-header");
    const brandMark = document.querySelector(".brand-mark");
    content.scrollTop = content.scrollHeight;
    return {
      viewportHeight: innerHeight,
      mainBottom: Math.round(mainRect.bottom),
      contextBottom: Math.round(contextRect.bottom),
      contentBottom: Math.round(contentRect.bottom),
      composerTop: Math.round(composerRect.top),
      composerBottom: Math.round(composerRect.bottom),
      contentClientHeight: content.clientHeight,
      contentScrollHeight: content.scrollHeight,
      contentScrollTop: content.scrollTop,
      overflowY: getComputedStyle(content).overflowY,
      brandReady: brandMark?.complete && brandMark.naturalWidth > 0,
      hallBackground: getComputedStyle(document.body).backgroundImage,
      headerBackground: getComputedStyle(projectHeader).backgroundImage,
      contentBackground: getComputedStyle(content).backgroundImage,
      contextBackground: getComputedStyle(context).backgroundImage
    };
  });

  assert.ok(desktop.mainBottom <= desktop.viewportHeight + 1, JSON.stringify(desktop));
  assert.ok(desktop.contextBottom <= desktop.viewportHeight + 1, JSON.stringify(desktop));
  assert.ok(desktop.contentBottom <= desktop.composerTop + 1, JSON.stringify(desktop));
  assert.ok(desktop.composerBottom <= desktop.viewportHeight + 1, JSON.stringify(desktop));
  assert.ok(desktop.contentScrollHeight > desktop.contentClientHeight, JSON.stringify(desktop));
  assert.ok(desktop.contentScrollTop > 0, JSON.stringify(desktop));
  assert.equal(desktop.overflowY, "auto");
  assert.equal(desktop.brandReady, true);
  assert.match(desktop.hallBackground, /gradient/i);
  assert.match(desktop.headerBackground, /gradient/i);
  assert.match(desktop.contentBackground, /gradient/i);
  assert.match(desktop.contextBackground, /gradient/i);
  assert.deepEqual(errors, []);
  await page.close();

  const mobilePage = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mobilePage.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });
  await mobilePage.locator('[data-action="open-tasks"]').click();
  await mobilePage.locator(".agenda-row").first().click();
  const mobile = await mobilePage.evaluate(() => ({
    viewportHeight: innerHeight,
    bodyScrollHeight: document.body.scrollHeight,
    viewportWidth: innerWidth,
    documentScrollWidth: document.documentElement.scrollWidth,
    shellOverflow: getComputedStyle(document.querySelector(".app-shell")).overflowY,
    mainOverflow: getComputedStyle(document.querySelector(".main-panel")).overflowY
  }));
  assert.ok(mobile.bodyScrollHeight > mobile.viewportHeight, JSON.stringify(mobile));
  assert.ok(mobile.documentScrollWidth <= mobile.viewportWidth + 1, JSON.stringify(mobile));
  assert.equal(mobile.shellOverflow, "visible");
  assert.equal(mobile.mainOverflow, "visible");
  await mobilePage.close();

  console.log("PASS meeting page scrolling and viewport layout");
} finally {
  await browser.close();
  server.kill();
  if (logs.includes("EADDRINUSE")) throw new Error(logs);
}
